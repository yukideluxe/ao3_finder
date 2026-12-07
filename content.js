// Watches images on the page. When an image scrolls into view, asks the extension to
// read it; if it's an AO3 screenshot, puts a link badge on top of it.
const MIN_SCREENSHOT_SIZE = 100; // px; skips small icons and emoji

// The same picture can show up in many <img> elements: feeds like Threads delete a post
// when it scrolls away and rebuild it when it scrolls back. So the answer is remembered
// per image address, and every element showing that address gets its own badge.
const workLookupByImageUrl = new Map(); // image address -> Promise of { title, author } or null
const badgeByImage = new WeakMap(); // <img> -> { imageUrl, badge }

const visibilityObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    visibilityObserver.unobserve(entry.target);
    checkImage(entry.target);
  }
});

function watchImages(root) {
  root.querySelectorAll?.('img').forEach((image) => visibilityObserver.observe(image));
  if (root.tagName === 'IMG') visibilityObserver.observe(root);
}

async function checkImage(image) {
  // Still loading: the 'load' listener at the bottom of this file watches it again once it's ready.
  if (!image.complete) return;
  if (image.naturalWidth < MIN_SCREENSHOT_SIZE || image.naturalHeight < MIN_SCREENSHOT_SIZE) return;

  const imageUrl = largestImageUrl(image);
  if (!/^https?:/.test(imageUrl)) return;
  if (badgeByImage.get(image)?.imageUrl === imageUrl) return;

  if (!workLookupByImageUrl.has(imageUrl)) {
    workLookupByImageUrl.set(imageUrl, chrome.runtime.sendMessage({ type: 'find-ao3-work', imageUrl }));
  }

  let work;
  try {
    work = await workLookupByImageUrl.get(imageUrl);
  } catch (error) {
    // Happens when the extension was reloaded while this page stayed open.
    workLookupByImageUrl.delete(imageUrl);
    console.warn('[AO3 Finder] could not check image', imageUrl, error);
    return;
  }

  badgeByImage.get(image)?.badge.remove(); // the image now shows a different picture
  badgeByImage.delete(image);
  if (work) badgeByImage.set(image, { imageUrl, badge: addBadge(image, work) });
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
  const searchUrl =
    'https://archiveofourown.org/works/search?' +
    new URLSearchParams({ 'work_search[title]': work.title, 'work_search[creators]': work.author });

  const badge = document.createElement('a');
  badge.href = searchUrl;
  badge.target = '_blank';
  badge.rel = 'noopener';
  badge.textContent = `🔎 Find on AO3: ${work.title}`;
  badge.title = `${work.title} by ${work.author}`;
  Object.assign(badge.style, {
    position: 'absolute', zIndex: 2147483647, padding: '6px 10px', borderRadius: '6px',
    background: '#990000', color: '#fff', font: 'bold 13px sans-serif', textDecoration: 'none',
    boxShadow: '0 2px 6px rgba(0,0,0,.4)', maxWidth: '300px',
  });
  // AO3 is only contacted on this click. The first click asks AO3 for the work and opens
  // it (or the search page when AO3 finds none or several). After that the badge is a
  // plain link to the work.
  let workUrlIsKnown = false;
  badge.addEventListener('click', async (event) => {
    event.stopPropagation(); // keep the post's own click handler (e.g. Threads opening the post) out of it
    if (workUrlIsKnown) return;
    event.preventDefault();
    badge.textContent = '⏳ Asking AO3…';
    try {
      const workUrl = await chrome.runtime.sendMessage({ type: 'open-ao3-work', searchUrl });
      if (workUrl) {
        badge.href = workUrl;
        workUrlIsKnown = true;
      }
      badge.textContent = workUrl ? `📖 ${work.title} on AO3` : `🔎 Find on AO3: ${work.title}`;
    } catch (error) {
      // The extension was reloaded while this page stayed open: fall back to a plain link.
      console.warn('[AO3 Finder] could not ask AO3', error);
      badge.textContent = `🔎 Find on AO3: ${work.title}`;
      window.open(searchUrl, '_blank', 'noopener');
    }
  });

  // Put the badge in the same box the image is positioned in, so it moves with the image
  // when the feed or a sideways image carousel scrolls.
  const imageContainer = image.offsetParent ?? document.body;
  badge.style.top = `${image.offsetTop + 8}px`;
  badge.style.left = `${image.offsetLeft + 8}px`;
  imageContainer.appendChild(badge);
  return badge;
}

watchImages(document);

new MutationObserver((mutations) => {
  for (const mutation of mutations) mutation.addedNodes.forEach((node) => node.nodeType === 1 && watchImages(node));
}).observe(document.documentElement, { childList: true, subtree: true });

// An image can start as a tiny placeholder and swap in the real picture later.
// 'load' fires each time an <img> finishes loading a picture, so look at it again then.
// ('load' doesn't bubble, hence the capture flag.)
document.addEventListener('load', (event) => event.target.tagName === 'IMG' && visibilityObserver.observe(event.target), true);
