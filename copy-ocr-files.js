// Runs after `npm install`. Copies the few Tesseract files the extension loads from
// node_modules/ into lib/, which is where manifest.json and ocr.js look for them.
// lib/ is not in git: it is rebuilt by this script.
import { copyFileSync, mkdirSync } from 'node:fs';
import { basename } from 'node:path';

const ocrFiles = [
  'node_modules/tesseract.js/dist/tesseract.min.js', // the Tesseract API, loaded by the extension pages
  'node_modules/tesseract.js/dist/worker.min.js', // the Web Worker that Tesseract starts
  'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', // the OCR engine
  'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', // the same engine, faster on newer processors
  'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', // faster again, on the newest browsers
  'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', // what English letters look like
];

mkdirSync('lib', { recursive: true });
for (const ocrFile of ocrFiles) copyFileSync(ocrFile, `lib/${basename(ocrFile)}`);

// Tesseract is Apache-2.0: its licence text has to travel with every copy we hand out.
copyFileSync('node_modules/tesseract.js/LICENSE.md', 'lib/LICENSE-tesseract.js.md');
copyFileSync('node_modules/tesseract.js-core/LICENSE', 'lib/LICENSE-tesseract.js-core.txt');
console.log(`Copied ${ocrFiles.length} Tesseract files into lib/`);
