// Reads the text in an image and returns { title, author } when it is an AO3 screenshot.
// `author` is null when the screenshot does not show it.
// Loaded by offscreen.js in Chrome and by background.js in Firefox. Both load
// lib/tesseract.min.js first, which defines the global `Tesseract`.
import { parseAo3Screenshot, findWorkHeader } from './parse.js';

// lib/ is filled by `npm install` (see copy-ocr-files.js) with Tesseract and its English data.
// One OCR worker, reused for every image. Tesseract queues jobs, so images are read one at a time.
const ocrWorker = Tesseract.createWorker('eng', 1, {
  workerPath: chrome.runtime.getURL('lib/worker.min.js'),
  corePath: chrome.runtime.getURL('lib/'),
  langPath: chrome.runtime.getURL('lib'),
  workerBlobURL: false,
});

const MIN_HEADER_BAND_HEIGHT = 20; // px; anything shorter cannot hold a title and an author

export async function findAo3Work(imageUrl) {
  if (!/^https?:/.test(imageUrl)) return null;

  const worker = await ocrWorker;
  const imageBlob = await (await fetch(imageUrl)).blob();

  // First read: the whole image.
  const wholeImage = (await worker.recognize(imageBlob)).data;
  const lines = wholeImage.lines
    .map((line) => ({ text: line.text.trim(), top: line.bbox.y0, bottom: line.bbox.y1 }))
    .filter((line) => line.text);
  const lineTexts = lines.map((line) => line.text);

  const { headerStart, headerEnd, hasSummary } = findWorkHeader(lineTexts);
  const hasStatsAboveHeader = headerStart > 0;
  // No work page header to read again: the one read is enough to decide.
  if (!hasStatsAboveHeader && !hasSummary) return parseAo3Screenshot(wholeImage.text);

  // Second read: only the band that holds the title and author, between the stats box and
  // "Summary:". Read as part of the whole image, Tesseract sometimes skips a big title
  // line; read on its own, it gets it.
  const picture = await createImageBitmap(imageBlob);
  const bandTop = lines[headerStart - 1]?.bottom ?? 0;
  const bandBottom = lines[headerEnd]?.top ?? picture.height;
  const bandHeight = bandBottom - bandTop;
  if (bandHeight < MIN_HEADER_BAND_HEIGHT) return parseAo3Screenshot(wholeImage.text);

  const band = new OffscreenCanvas(picture.width, bandHeight);
  band.getContext('2d').drawImage(picture, 0, bandTop, picture.width, bandHeight, 0, 0, picture.width, bandHeight);
  const bandText = (await worker.recognize(await band.convertToBlob())).data.text;
  const headerLines = bandText.split('\n').map((line) => line.trim()).filter(Boolean);

  // Swap the header lines of the first read for the ones from the second read.
  const textWithRereadHeader = [...lineTexts.slice(0, headerStart), ...headerLines, ...lineTexts.slice(headerEnd)].join('\n');
  return parseAo3Screenshot(textWithRereadHeader) ?? parseAo3Screenshot(wholeImage.text);
}
