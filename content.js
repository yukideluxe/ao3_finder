// Watches images on the page. While an image is on screen and is an AO3 screenshot,
// a link badge sits on top of it. The badge goes away when the image leaves the screen,
// is hidden or is deleted (for example when an enlarged Threads image is closed).
const MIN_SCREENSHOT_SIZE = 100; // px; skips small icons and emoji

// The same picture can show up in many <img> elements: feeds like Threads delete a post
// when it scrolls away and rebuild it when it scrolls back. So the answer is remembered
// per image address, and reading the image happens once.
const workLookupByImageUrl = new Map(); // image address -> Promise of { title, author } or null
const badgeByImage = new WeakMap(); // <img> -> its badge element
const imagesOnScreen = new WeakSet();
const workUrlBySearchUrl = new Map(); // filled once a click has found the work on AO3

const visibilityObserver = new IntersectionObserver((entries) => {
  for (const { target: image, isIntersecting } of entries) {
    if (isIntersecting) {
      imagesOnScreen.add(image);
      checkImage(image);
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

function removeBadge(image) {
  badgeByImage.get(image)?.remove();
  badgeByImage.delete(image);
}

async function checkImage(image) {
  // Still loading: the 'load' listener at the bottom of this file checks it again once it's ready.
  if (!image.complete) return;
  if (image.naturalWidth < MIN_SCREENSHOT_SIZE || image.naturalHeight < MIN_SCREENSHOT_SIZE) return;

  const imageUrl = largestImageUrl(image);
  if (!/^https?:/.test(imageUrl)) return;

  if (!workLookupByImageUrl.has(imageUrl)) workLookupByImageUrl.set(imageUrl, askForWork(imageUrl));
  const work = await workLookupByImageUrl.get(imageUrl);

  // While waiting, the image may have left the screen or switched to another picture.
  if (!imagesOnScreen.has(image) || largestImageUrl(image) !== imageUrl) return;
  removeBadge(image);
  if (work) badgeByImage.set(image, addBadge(image, work));
}

// { title, author } when the image is an AO3 screenshot, otherwise null.
async function askForWork(imageUrl) {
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
  }
}

// Feeds like Threads show a small thumbnail but list bigger copies in `srcset`
// ("a.jpg 320w, b.jpg 1080w"). The biggest copy gives the text reader sharper letters.
function largestImageUrl(image) {
  const sizedCopies = image.srcset
    .split(',')
    .map((candidate) => candidate.trim().split(/\s+/))
    .filter(([url, width]) => url && width?.endsWith('w'))
    .map(([url, width]) => ({ url: new URL(url, document.baseURI).href, width: parseInt(width) }));
  if (sizedCopies.length === 0) return image.currentSrc || image.src;
  return sizedCopies.reduce((biggest, copy) => (copy.width > biggest.width ? copy : biggest)).url;
}

function addBadge(image, work) {
  // Some screenshots (a comment in the inbox) show the title but not the author.
  const searchFields = { 'work_search[title]': work.title };
  if (work.author) searchFields['work_search[creators]'] = work.author;
  const searchUrl = 'https://archiveofourown.org/works/search?' + new URLSearchParams(searchFields);

  const badge = document.createElement('a');
  const showOnBadge = (workUrl) => {
    badge.href = workUrl ?? searchUrl;
    badge.textContent = workUrl ? `📖 ${work.title} on AO3` : `🔎 Find on AO3: ${work.title}`;
  };
  showOnBadge(workUrlBySearchUrl.get(searchUrl));
  badge.target = '_blank';
  badge.rel = 'noopener';
  badge.title = work.author ? `${work.title} by ${work.author}` : work.title;
  Object.assign(badge.style, {
    position: 'absolute', zIndex: 2147483647, padding: '6px 10px', borderRadius: '6px',
    background: '#990000', color: '#fff', font: 'bold 13px sans-serif', textDecoration: 'none',
    boxShadow: '0 2px 6px rgba(0,0,0,.4)', maxWidth: '300px',
  });
  // AO3 is only contacted on this click. The first click asks AO3 for the work and opens
  // it (or the search page when AO3 finds none or several). After that the badge is a
  // plain link to the work.
  badge.addEventListener('click', async (event) => {
    event.stopPropagation(); // keep the post's own click handler (e.g. Threads opening the post) out of it
    if (workUrlBySearchUrl.has(searchUrl)) return; // already a plain link to the work
    event.preventDefault();
    badge.textContent = '⏳ Asking AO3…';
    try {
      const workUrl = await chrome.runtime.sendMessage({ type: 'open-ao3-work', searchUrl });
      if (workUrl) workUrlBySearchUrl.set(searchUrl, workUrl);
      showOnBadge(workUrl);
    } catch (error) {
      // The extension was reloaded while this page stayed open: fall back to a plain link.
      console.warn('[AO3 Finder] could not ask AO3', error);
      showOnBadge(null);
      window.open(searchUrl, '_blank', 'noopener');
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
  for (const mutation of mutations) mutation.addedNodes.forEach((node) => node.nodeType === 1 && watchImages(node));
}).observe(document.documentElement, { childList: true, subtree: true });

// An image can start as a tiny placeholder and swap in the real picture later.
// 'load' fires each time an <img> finishes loading a picture, so check it again then.
// ('load' doesn't bubble, hence the capture flag.)
document.addEventListener('load', (event) => imagesOnScreen.has(event.target) && checkImage(event.target), true);
