// Reads the text in an image and returns { title, author } when it is an AO3 screenshot.
// Loaded by offscreen.js in Chrome and by background.js in Firefox. Both load
// lib/tesseract.min.js first, which defines the global `Tesseract`.
import { parseAo3Screenshot } from './parse.js';

// lib/ is filled by `npm install` (see copy-ocr-files.js) with Tesseract and its English data.
// One OCR worker, reused for every image. Tesseract queues jobs, so images are read one at a time.
const ocrWorker = Tesseract.createWorker('eng', 1, {
  workerPath: chrome.runtime.getURL('lib/worker.min.js'),
  corePath: chrome.runtime.getURL('lib/'),
  langPath: chrome.runtime.getURL('lib'),
  workerBlobURL: false,
});

export async function findAo3Work(imageUrl) {
  if (!/^https?:/.test(imageUrl)) return null;

  const worker = await ocrWorker;
  const imageBlob = await (await fetch(imageUrl)).blob();
  const { data } = await worker.recognize(imageBlob);
  return parseAo3Screenshot(data.text);
}
