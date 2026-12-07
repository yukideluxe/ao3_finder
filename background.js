// Two jobs:
//   1. Get each image read. Where that happens depends on the browser, see readImage below.
//   2. When the button on a screenshot is clicked, ask AO3 for the work and open it in a new tab.
// AO3 is contacted in one place only: the 'open-ao3-work' handler below, which runs when
// the badge on a screenshot is clicked.
const AO3_SEARCH_PAGE = 'https://archiveofourown.org/works/search?';
const AO3_WORK_PAGE = 'https://archiveofourown.org/works/';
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
    let reply;
    try {
      reply = await chrome.runtime.sendMessage({ type: 'ocr-and-search', imageUrl });
    } catch (error) {
      // Nobody answered: Chrome closed the offscreen page. Make the next image open a new one.
      offscreenDocumentReady = undefined;
      throw error;
    }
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
  if (message.knownWorkUrl && !message.knownWorkUrl.startsWith(AO3_WORK_PAGE)) return;

  // An earlier click on this page already found the work: open it without searching again.
  const findingWorkUrl = message.knownWorkUrl ? Promise.resolve(message.knownWorkUrl) : findWorkUrl(message.searchUrl);
  findingWorkUrl.then((workUrl) => {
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
