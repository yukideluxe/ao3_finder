// Reads the text in an image and returns { title, author, otherGuesses } when it is an AO3 screenshot.
// `author` is null when the screenshot does not show it.
// Loaded by offscreen.js in Chrome and by background.js in Firefox. Both load
// lib/tesseract.min.js first, which defines the global `Tesseract`.
import { worksToSearchFor, findWorkHeader, headerLooksCentered } from './parse.js';

// lib/ is filled by `npm install` (see copy-ocr-files.js) with Tesseract and its English data.
// One OCR worker, reused for every image. Tesseract queues jobs, so images are read one at a time.
let ocrWorkerStarting;
function getOcrWorker() {
  ocrWorkerStarting ??= Tesseract.createWorker('eng', 1, {
    workerPath: chrome.runtime.getURL('lib/worker.min.js'),
    corePath: chrome.runtime.getURL('lib/'),
    langPath: chrome.runtime.getURL('lib'),
    workerBlobURL: false,
  }).catch((error) => {
    ocrWorkerStarting = undefined; // let the next image try to start it again
    throw error;
  });
  return ocrWorkerStarting;
}

function isAo3Address(url) {
  const hostname = url.hostname.replace(/\.$/, ''); // "archiveofourown.org." is the same site
  return hostname === 'archiveofourown.org' || hostname.endsWith('.archiveofourown.org');
}

const MIN_HEADER_BAND_HEIGHT = 20; // px; anything shorter cannot hold a title and an author

// The work as read, plus the other guesses to search for when AO3 does not find it
// (see worksToSearchFor). Null when the text is not an AO3 screenshot.
function workWithOtherGuesses(ocrText) {
  const [work, ...otherGuesses] = worksToSearchFor(ocrText);
  return work ? { ...work, otherGuesses } : null;
}

export async function findAo3Work(imageUrl) {
  const imageAddress = URL.parse(imageUrl);
  if (!imageAddress || !/^https?:$/.test(imageAddress.protocol)) return null;
  // Reading an image means downloading it. AO3 must not be contacted before a click, so:
  // never download from AO3 itself, and refuse an address that forwards somewhere else
  // (it could forward to AO3).
  if (isAo3Address(imageAddress)) return null;

  const worker = await getOcrWorker();
  const imageResponse = await fetch(imageUrl, { redirect: 'error' });
  if (!imageResponse.ok) throw new Error(`image download answered ${imageResponse.status}`);
  const imageBlob = await imageResponse.blob();
  // A GIF is an animation or a sticker, not a screenshot. Tesseract would read its first
  // frame and warn about the rest.
  if (imageBlob.type === 'image/gif') return null;

  // First read: the whole image.
  const wholeImage = (await worker.recognize(imageBlob)).data;
  const lines = wholeImage.lines
    .map((line) => ({ text: line.text.trim(), left: line.bbox.x0, top: line.bbox.y0, bottom: line.bbox.y1 }))
    .filter((line) => line.text);
  const lineTexts = lines.map((line) => line.text);

  const { headerStart, headerEnd, hasSummary } = findWorkHeader(lineTexts);
  const hasStatsAboveHeader = headerStart > 0;
  // No work page header to read again: the one read is enough to decide.
  if (!hasStatsAboveHeader && !hasSummary) return workWithOtherGuesses(wholeImage.text);
  // Without a stats box, "Summary:" under two lines of text is the only clue. Plenty of
  // other pictures have that too; AO3's centered title and author tell them apart.
  if (!hasStatsAboveHeader && !headerLooksCentered(lines, headerStart, headerEnd)) return null;

  // Second read: only the band that holds the title and author, between the stats box and
  // "Summary:". Read as part of the whole image, Tesseract sometimes skips a big title
  // line; read on its own, it gets it.
  const picture = await createImageBitmap(imageBlob);
  const bandTop = lines[headerStart - 1]?.bottom ?? 0;
  const bandBottom = lines[headerEnd]?.top ?? picture.height;
  const bandHeight = bandBottom - bandTop;
  if (bandHeight < MIN_HEADER_BAND_HEIGHT) return workWithOtherGuesses(wholeImage.text);

  const band = new OffscreenCanvas(picture.width, bandHeight);
  band.getContext('2d').drawImage(picture, 0, bandTop, picture.width, bandHeight, 0, 0, picture.width, bandHeight);
  picture.close(); // frees the decoded picture now instead of whenever the browser gets to it
  const bandText = (await worker.recognize(await band.convertToBlob())).data.text;
  const headerLines = bandText.split('\n').map((line) => line.trim()).filter(Boolean);

  // Swap the header lines of the first read for the ones from the second read.
  const textWithRereadHeader = [...lineTexts.slice(0, headerStart), ...headerLines, ...lineTexts.slice(headerEnd)].join('\n');
  return workWithOtherGuesses(textWithRereadHeader) ?? workWithOtherGuesses(wholeImage.text);
}
