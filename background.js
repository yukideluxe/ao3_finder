// Two jobs:
//   1. Get each image read. Where that happens depends on the browser, see readImage below.
//   2. When the button on a screenshot is clicked, ask AO3 for the work and open it in a new tab.
const AO3_SEARCH_PAGE = 'https://archiveofourown.org/works/search?';
const AO3_SEARCH_TIME_LIMIT = 8000; // ms; AO3 can be slow, and the button shouldn't hang

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== 'find-ao3-work') return;
  readImage(message.imageUrl).then(
    (work) => sendResponse({ work }),
    (error) => {
      console.warn('[AO3 Finder] could not read image', message.imageUrl, error);
      sendResponse({ failed: true }); // the page will ask again next time it sees this image
    },
  );
  return true; // keep sendResponse alive for the async reply
});

// Chrome runs this file as a service worker, which can't run Tesseract (no Web Workers),
// so the reading is handed to a hidden "offscreen" page.
// Firefox runs this file as a normal hidden page and has no offscreen pages, so the
// reading happens right here.
async function readImage(imageUrl) {
  if (chrome.offscreen) {
    await ensureOffscreenDocument();
    const reply = await chrome.runtime.sendMessage({ type: 'ocr-and-search', imageUrl });
    if (reply.error) throw new Error(reply.error);
    return reply.work;
  }
  const { findAo3Work } = await import('./ocr.js');
  return findAo3Work(imageUrl);
}

// One promise shared by every image request. Checking `hasDocument()` per request is not
// enough: while the page is still loading it already "exists" but cannot receive messages yet,
// so a request arriving in that moment would be lost.
let offscreenDocumentReady;
function ensureOffscreenDocument() {
  offscreenDocumentReady ??= createOffscreenDocument().catch((error) => {
    offscreenDocumentReady = undefined; // let the next image try again
    throw error;
  });
  return offscreenDocumentReady;
}

async function createOffscreenDocument() {
  if (await chrome.offscreen.hasDocument()) return; // left over from before this service worker restarted
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['WORKERS'],
    justification: 'Run Tesseract OCR on screenshots',
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'open-ao3-work') return;
  if (!message.searchUrl.startsWith(AO3_SEARCH_PAGE)) return;
  findWorkUrl(message.searchUrl).then((workUrl) => {
    // Opened from here, not from the page: a page may not open a tab this long after the click.
    chrome.tabs.create({ url: workUrl ?? message.searchUrl, index: sender.tab.index + 1 });
    sendResponse(workUrl);
  });
  return true;
});

// The address of the work when AO3's search finds exactly one, otherwise null.
async function findWorkUrl(searchUrl) {
  try {
    const searchResponse = await fetch(searchUrl, { credentials: 'include', signal: AbortSignal.timeout(AO3_SEARCH_TIME_LIMIT) });
    if (!searchResponse.ok) throw new Error(`AO3 answered ${searchResponse.status}`);
    const searchPage = await searchResponse.text();
    const workIds = [...searchPage.matchAll(/<li id="work_(\d+)"/g)].map((match) => match[1]);
    if (workIds.length === 1) return `https://archiveofourown.org/works/${workIds[0]}`;
    console.warn(`[AO3 Finder] AO3 search found ${workIds.length} works, opening the search page instead`, searchUrl);
  } catch (error) {
    console.warn('[AO3 Finder] AO3 search failed, opening the search page instead', searchUrl, error);
  }
  return null;
}
