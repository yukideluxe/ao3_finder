// Watches images on the page. While an image is on screen and is an AO3 screenshot,
// a "Find on AO3" badge sits on top of it. AO3 is contacted only when the badge is clicked.
// Reading a screenshot takes a while, so once it looks like AO3 the image shows a
// "Reading AO3 screenshot…" badge until the title is known.
// The badge goes away when the image leaves the screen, is hidden or is deleted (for
// example when an enlarged Threads image is closed).
const MIN_SCREENSHOT_SIZE = 100; // px of the picture itself; skips small icons and emoji
const MIN_SHOWN_SIZE = 80; // px on the page; skips profile pictures, which are big files shown small
const MIN_TIME_ON_SCREEN = 400; // ms; images flying past during a fast scroll are not read
const MAX_REMEMBERED_IMAGES = 2000; // oldest answers are forgotten beyond this

// The same picture can show up in many <img> elements: feeds like Threads delete a post
// when it scrolls away and rebuild it when it scrolls back. So the answer is remembered
// per image address, and reading the image happens once.
const workLookupByImageUrl = new Map(); // image address -> Promise of { title, author } or null
// <img> -> { badge, imageUrl } for the picture the badge belongs to, plus `isStillReading`
// while the badge is the "Reading AO3 screenshot…" one.
const badgeByImage = new WeakMap();
// Images the extension is reading right now: image address -> whether the first read
// looked like AO3, which is when the "Reading…" badge shows.
const looksLikeAo3ByImageUrlBeingRead = new Map();
const BADGE_STYLE = {
  position: 'absolute', zIndex: 2147483647, padding: '6px 10px', borderRadius: '6px', border: 'none',
  background: '#990000', color: '#fff', font: 'bold 13px sans-serif', textAlign: 'left',
  boxShadow: '0 2px 6px rgba(0,0,0,.4)', maxWidth: '300px',
};
const imagesOnScreen = new WeakSet();
const ao3PageBySearchUrl = new Map(); // { workUrl } or { searchUrl }: what AO3 answered to a click, so a later click does not ask again

const visibilityObserver = new IntersectionObserver((entries) => {
  for (const { target: image, isIntersecting } of entries) {
    if (isIntersecting) {
      imagesOnScreen.add(image);
      setTimeout(() => imagesOnScreen.has(image) && checkImage(image), MIN_TIME_ON_SCREEN);
    } else {
      imagesOnScreen.delete(image);
      removeBadge(image);
    }
  }
});

function watchImages(root) {
  root.querySelectorAll?.('img').forEach((image) => visibilityObserver.observe(image));
  if (root.tagName === 'IMG') visibilityObserver.observe(root);
}

function stopWatchingImages(root) {
  const images = root.tagName === 'IMG' ? [root] : root.querySelectorAll?.('img') ?? [];
  for (const image of images) {
    visibilityObserver.unobserve(image);
    imagesOnScreen.delete(image);
    removeBadge(image);
  }
}

function removeBadge(image) {
  badgeByImage.get(image)?.badge.remove();
  badgeByImage.delete(image);
}

async function checkImage(image) {
  // Still loading: the 'load' listener at the bottom of this file checks it again once it's ready.
  if (!image.complete) return;
  if (image.naturalWidth < MIN_SCREENSHOT_SIZE || image.naturalHeight < MIN_SCREENSHOT_SIZE) return;
  const shownBox = image.getBoundingClientRect();
  if (shownBox.width < MIN_SHOWN_SIZE || shownBox.height < MIN_SHOWN_SIZE) return;

  const imageUrl = largestImageUrl(image);
  if (!/^https?:/.test(imageUrl)) return;

  // The page swapped another picture into this <img>: its old badge no longer applies.
  const currentBadge = badgeByImage.get(image);
  if (currentBadge && currentBadge.imageUrl !== imageUrl) removeBadge(image);
  if (currentBadge?.imageUrl === imageUrl && !currentBadge.isStillReading) return;

  if (!workLookupByImageUrl.has(imageUrl)) rememberLookup(imageUrl, askForWorkInTurn(imageUrl));
  // The image scrolled away and came back while its picture is still being read.
  if (looksLikeAo3ByImageUrlBeingRead.get(imageUrl)) showReadingBadge(image, imageUrl);
  const work = await workLookupByImageUrl.get(imageUrl);

  // While waiting, the image may have left the screen or switched to another picture.
  if (!imagesOnScreen.has(image) || largestImageUrl(image) !== imageUrl) return;
  removeBadge(image);
  if (work) badgeByImage.set(image, { badge: addBadge(image, work), imageUrl });
}

function rememberLookup(imageUrl, workLookup) {
  workLookupByImageUrl.set(imageUrl, workLookup);
  // A Map lists its keys oldest first, so this drops the image seen longest ago.
  if (workLookupByImageUrl.size > MAX_REMEMBERED_IMAGES) {
    workLookupByImageUrl.delete(workLookupByImageUrl.keys().next().value);
  }
}

// Reading a picture takes seconds, and the reader takes one picture at a time. So pictures
// wait in line here, and a picture is only read if it is still on screen when its turn
// comes. After a fast scroll, the pictures left behind are skipped and the one being looked
// at is read next. A skipped picture is read when it comes back on screen.
// ponytail: the picture being read when the scroll happens is still read to the end, and
// every tab and frame has its own line. Cancelling a read would fix the first.
let pictureAheadInLine = Promise.resolve();

function askForWorkInTurn(imageUrl) {
  const workLookup = pictureAheadInLine.then(() => {
    if (isShownOnScreen(imageUrl)) return askForWork(imageUrl);
    workLookupByImageUrl.delete(imageUrl); // not read, so not remembered as "not AO3"
    return null;
  });
  pictureAheadInLine = workLookup.catch(() => {}); // a failure must not stop the line
  return workLookup;
}

function isShownOnScreen(imageUrl) {
  return [...document.images].some((image) => imagesOnScreen.has(image) && largestImageUrl(image) === imageUrl);
}

// { title, author } when the image is an AO3 screenshot, otherwise null.
async function askForWork(imageUrl) {
  looksLikeAo3ByImageUrlBeingRead.set(imageUrl, false);
  try {
    const reply = await chrome.runtime.sendMessage({ type: 'find-ao3-work', imageUrl });
    if (reply.failed) throw new Error('the image could not be read');
    return reply.work;
  } catch (error) {
    // Forget the failure so the image is read again the next time it comes on screen.
    // Also lands here when the extension was reloaded while this page stayed open.
    workLookupByImageUrl.delete(imageUrl);
    console.warn('[AO3 Finder] could not check image', imageUrl, error);
    return null;
  } finally {
    looksLikeAo3ByImageUrlBeingRead.delete(imageUrl);
    // The reading is over. checkImage puts the real badge on the images that wait for this answer.
    for (const image of document.images) {
      const badge = badgeByImage.get(image);
      if (badge?.isStillReading && badge.imageUrl === imageUrl) removeBadge(image);
    }
  }
}

// The extension says the first read of this picture looks like AO3 (see `onLooksLikeAo3` in
// ocr.js). The title needs more reads, so every image on screen showing that picture gets
// the "Reading…" badge. askForWork removes it when the answer arrives.
chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== 'looks-like-ao3') return;
  if (!looksLikeAo3ByImageUrlBeingRead.has(message.imageUrl)) return; // the answer already arrived
  looksLikeAo3ByImageUrlBeingRead.set(message.imageUrl, true);
  for (const image of document.images) {
    if (imagesOnScreen.has(image) && largestImageUrl(image) === message.imageUrl) showReadingBadge(image, message.imageUrl);
  }
});

function showReadingBadge(image, imageUrl) {
  if (badgeByImage.has(image)) return;
  const readingBadge = document.createElement('div');
  readingBadge.setAttribute('role', 'status'); // screen readers announce it
  readingBadge.textContent = '⏳ Reading AO3 screenshot…';
  Object.assign(readingBadge.style, BADGE_STYLE);
  placeBadge(readingBadge, image);
  badgeByImage.set(image, { badge: readingBadge, imageUrl, isStillReading: true });
}

// Feeds like Threads show a small thumbnail but list bigger copies in `srcset`
// ("a.jpg 320w, b.jpg 1080w"). The biggest copy gives the text reader sharper letters.
//
// Only copies on the same server as the picture the browser already loaded are used.
// Otherwise a page could list any address as a "bigger copy" and make the extension
// download it.
function largestImageUrl(image) {
  const shownUrl = image.currentSrc || image.src;
  let biggestCopy = { url: shownUrl, width: 0 };

  // Copies are separated by a comma and a space. A bare comma can be part of an address.
  for (const candidate of image.srcset.split(/,\s+/)) {
    const [address, width] = candidate.trim().split(/\s+/);
    const copyWidth = parseInt(width);
    if (!address || !width?.endsWith('w') || !(copyWidth > biggestCopy.width)) continue;

    const copyUrl = URL.parse(address, document.baseURI);
    if (copyUrl && copyUrl.origin === URL.parse(shownUrl, document.baseURI)?.origin) {
      biggestCopy = { url: copyUrl.href, width: copyWidth };
    }
  }
  return biggestCopy.url;
}

function addBadge(image, work) {
  // Some screenshots (a comment in the inbox) show the title but not the author.
  // After a click, AO3 is asked these searches in order until one finds something: the
  // title and author as read, then the other guesses (see worksToSearchFor in parse.js).
  // A guess can lack the title or the author, as can the work itself: a comment in the
  // inbox shows the title but not the author.
  const searchUrls = [work, ...work.otherGuesses].map(({ title, author }) => {
    const searchFields = {};
    if (title) searchFields['work_search[title]'] = title;
    if (author) searchFields['work_search[creators]'] = author;
    return 'https://archiveofourown.org/works/search?' + new URLSearchParams(searchFields);
  });
  const searchUrl = searchUrls[0];

  // The badge is a button, not a link: a link to AO3 in the page would let the browser
  // warm up a connection to AO3 on hover. Nothing reaches AO3 until the click below.
  const badge = document.createElement('button');
  badge.type = 'button';
  const showOnBadge = (workUrl) => {
    badge.textContent = workUrl ? `📖 ${work.title} on AO3` : `🔎 Find on AO3: ${work.title}`;
  };
  showOnBadge(ao3PageBySearchUrl.get(searchUrl)?.workUrl);
  badge.title = work.author ? `${work.title} by ${work.author}` : work.title;
  Object.assign(badge.style, BADGE_STYLE, { cursor: 'pointer' });
  // The first click asks AO3's search for the work and opens it, or opens the search page
  // when AO3 finds none or several. Later clicks open that same page without asking AO3 again.
  let isAskingAo3 = false;
  badge.addEventListener('click', async (event) => {
    event.stopPropagation(); // keep the post's own click handler (e.g. Threads opening the post) out of it
    event.preventDefault();
    // Only a real click by the person counts. The badge lives in the page, so the page's
    // own scripts could "click" it; those clicks have isTrusted === false.
    if (!event.isTrusted) return;
    if (isAskingAo3) return; // a second click while AO3 is answering
    isAskingAo3 = true;
    badge.textContent = '⏳ Asking AO3…';
    try {
      const knownPage = ao3PageBySearchUrl.get(searchUrl);
      const ao3Page = await chrome.runtime.sendMessage({ type: 'open-ao3-work', searchUrls, knownPage });
      if (!ao3Page.ao3DidNotAnswer) ao3PageBySearchUrl.set(searchUrl, ao3Page);
      showOnBadge(ao3Page.workUrl);
    } catch (error) {
      // The extension was reloaded while this page stayed open: open the search page directly.
      console.warn('[AO3 Finder] could not ask AO3', error);
      showOnBadge(null);
      window.open(searchUrl, '_blank', 'noopener');
    } finally {
      isAskingAo3 = false;
    }
  });

  placeBadge(badge, image);
  return badge;
}

function placeBadge(badge, image) {
  // An image with no positioned box around it is usually in a full-screen viewer that
  // stays put while the page scrolls, so the badge stays put on the screen too.
  if (!image.offsetParent) {
    const imageBox = image.getBoundingClientRect();
    badge.style.position = 'fixed';
    badge.style.top = `${imageBox.top + 8}px`;
    badge.style.left = `${imageBox.left + 8}px`;
    document.body.appendChild(badge);
    return;
  }
  // Otherwise put the badge in the same box the image is positioned in, so it moves with
  // the image when the feed or a sideways image carousel scrolls.
  badge.style.top = `${image.offsetTop + 8}px`;
  badge.style.left = `${image.offsetLeft + 8}px`;
  image.offsetParent.appendChild(badge);
}

watchImages(document);

new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    // Removed first: a node that is moved shows up as removed and added in the same batch.
    mutation.removedNodes.forEach((node) => node.nodeType === 1 && stopWatchingImages(node));
    mutation.addedNodes.forEach((node) => node.nodeType === 1 && watchImages(node));
  }
}).observe(document.documentElement, { childList: true, subtree: true });

// An image can start as a tiny placeholder and swap in the real picture later.
// 'load' fires each time an <img> finishes loading a picture, so check it again then.
// ('load' doesn't bubble, hence the capture flag.)
document.addEventListener('load', (event) => imagesOnScreen.has(event.target) && checkImage(event.target), true);
