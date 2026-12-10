// Two jobs:
//   1. Get each image read. Where that happens depends on the browser, see readImage below.
//   2. When the button on a screenshot is clicked, ask AO3 for the work and open it in a new tab.
// AO3 is contacted in one place only: the 'open-ao3-work' handler below, which runs when
// the badge on a screenshot is clicked.
const AO3_SEARCH_PAGE = 'https://archiveofourown.org/works/search?';
const AO3_WORK_PAGE = 'https://archiveofourown.org/works/';
const AO3_SEARCH_TIME_LIMIT = 8000; // ms; AO3 can be slow, and the button shouldn't hang

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'find-ao3-work') return;
  const askedBy = { tabId: sender.tab.id, frameId: sender.frameId };
  readImage(message.imageUrl, askedBy).then(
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
async function readImage(imageUrl, askedBy) {
  if (chrome.offscreen) {
    await ensureOffscreenDocument();
    let reply;
    try {
      reply = await chrome.runtime.sendMessage({ type: 'ocr-and-search', imageUrl, askedBy });
    } catch (error) {
      // Nobody answered: Chrome closed the offscreen page. Make the next image open a new one.
      offscreenDocumentReady = undefined;
      throw error;
    }
    if (reply.error) throw new Error(reply.error);
    return reply.work;
  }
  const { findAo3Work } = await import('./ocr.js');
  return findAo3Work(imageUrl, () => tellPageItLooksLikeAo3(imageUrl, askedBy));
}

// Reading an AO3 screenshot takes several reads. After the first one the page that asked is
// told, so it can show "Reading AO3 screenshot…" on the picture until the answer arrives.
function tellPageItLooksLikeAo3(imageUrl, { tabId, frameId }) {
  chrome.tabs.sendMessage(tabId, { type: 'looks-like-ao3', imageUrl }, { frameId }).catch(() => {}); // the tab was closed
}

// Chrome: the offscreen page does the reading and cannot message a tab, so it sends the
// news here. `sender.tab` is set for messages from web pages' tabs, which have no say in this.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type !== 'looks-like-ao3' || sender.tab) return;
  tellPageItLooksLikeAo3(message.imageUrl, message.askedBy);
});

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
  if (!message.searchUrls.every((searchUrl) => searchUrl.startsWith(AO3_SEARCH_PAGE))) return;
  const knownPage = message.knownPage;
  if (knownPage?.workUrl && !knownPage.workUrl.startsWith(AO3_WORK_PAGE)) return;
  if (knownPage?.searchUrl && !knownPage.searchUrl.startsWith(AO3_SEARCH_PAGE)) return;

  // An earlier click on this page already asked AO3: open the same page without searching again.
  const findingPage = knownPage ? Promise.resolve(knownPage) : findPageToOpen(message.searchUrls);
  findingPage.then((ao3Page) => {
    // Opened from here, not from the page: a page may not open a tab this long after the click.
    chrome.tabs.create({ url: ao3Page.workUrl ?? ao3Page.searchUrl, index: sender.tab.index + 1 });
    sendResponse(ao3Page);
  });
  return true;
});

// Asks AO3 each search in turn until one finds something. Returns { workUrl } when a search
// finds exactly one work, { searchUrl } for the first search that finds several, and the
// first search when none finds anything or AO3 does not answer (then with
// `ao3DidNotAnswer`, so the page knows a later click should ask again).
async function findPageToOpen(searchUrls) {
  for (const searchUrl of searchUrls) {
    const workIds = await findWorkIds(searchUrl);
    if (!workIds) return { searchUrl: searchUrls[0], ao3DidNotAnswer: true }; // stop asking
    if (workIds.length === 1) return { workUrl: `${AO3_WORK_PAGE}${workIds[0]}` };
    if (workIds.length > 1) return { searchUrl };
  }
  return { searchUrl: searchUrls[0] };
}

// The ids of the works AO3's search finds, or null when AO3 does not answer.
async function findWorkIds(searchUrl) {
  try {
    const searchResponse = await fetch(searchUrl, { credentials: 'include', signal: AbortSignal.timeout(AO3_SEARCH_TIME_LIMIT) });
    if (!searchResponse.ok) throw new Error(`AO3 answered ${searchResponse.status}`);
    const searchPage = await searchResponse.text();
    return [...searchPage.matchAll(/<li id="work_(\d+)"/g)].map((match) => match[1]);
  } catch (error) {
    console.warn('[AO3 Finder] AO3 search failed, opening the search page instead', searchUrl, error);
    return null;
  }
}
