// Reads the text in an image and returns { title, author, otherGuesses } when it is an AO3 screenshot.
// `author` is null when the screenshot does not show it.
// Loaded by offscreen.js in Chrome, by background.js in Firefox, and by index.html (the phone
// page). All of them load lib/tesseract.min.js first, which defines the global `Tesseract`.
import { worksToSearchFor, ao3SearchUrl, findWorkHeader, headerLooksCentered, countLinesFarAboveTitle, countWordsNotShared, findGapBetweenTextLines } from './parse.js';

// lib/ is filled by `npm install` (see copy-ocr-files.js) with Tesseract and its English data.
// One OCR worker, reused for every image. Tesseract queues jobs, so images are read one at a time.
let ocrWorkerStarting;
function getOcrWorker() {
  ocrWorkerStarting ??= Tesseract.createWorker('eng', 1, {
    // Next to this file, so the same paths work in the extension and on index.html.
    workerPath: new URL('lib/worker.min.js', import.meta.url).href,
    corePath: new URL('lib/', import.meta.url).href,
    langPath: new URL('lib', import.meta.url).href,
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
// Tesseract misreads letters that are very tall: the big title "it)" alone on a line comes out
// as "1t)". The title band is shrunk until its typical line is at most this tall.
const MAX_HEADER_LINE_HEIGHT = 40; // px
// Shrinking has its own misreads: a big "I’ll" came out as "ru" and "a year" as "ayear".
// When the shrunk band and the first read disagree, the band is read once more, shrunk
// less: until its typical line is at most this tall.
const MAX_LESS_SHRUNK_HEADER_LINE_HEIGHT = 60; // px
// How far a color is from the background (red + green + blue difference) to be drawn as
// full black ink. AO3's dark theme shows the author in green about this far from its gray.
const FULL_INK_COLOR_DIFFERENCE = 90;

// A collage or a decorated card can hold an AO3 page as one box among pictures. Read as a
// whole, Tesseract glues the AO3 lines to the junk it reads in the pictures beside them.
// The AO3 box has one plain background, so starting next to "Summary:" and walking out until
// the color changes finds the box.
const SUMMARY_LABEL_WORD = /^(Summary|Notes):$/;
// AO3 draws a line under "Summary:", and a grainy collage adds noise: Tesseract was 69%
// sure of the word there, and over 80% in clean pictures.
const MIN_LABEL_CONFIDENCE = 60;
const MAX_COLOR_DIFFERENCE = 60; // red + green + blue difference that still counts as background
const EDGE_WIDTH = 3; // px of another color in a row: the box ends there. Fewer is a speck.
// A normal screenshot's page fills the picture's width, or reaches at least one side (a
// scroll bar can sit on the other). A box that is narrow, or clear of both sides, is cut out.
const MAX_BOX_SHARE_OF_WIDTH = 0.75;
const MIN_SIDE_GAP_SHARE = 0.03;

// AO3 shows a blue lock before the title of a work that only logged-in users can read.
// Tesseract reads the lock as a letter: "a Example Title". The lock is a solid blue shape,
// so most of its box is blue (75% in a real screenshot); the strokes of a letter fill less.
const MIN_LOCK_BLUE_MARGIN = 60; // how much more blue than red or green a lock pixel has
const MIN_LOCK_BLUE_SHARE = 0.5;

// The work as read, plus the other guesses to search for when AO3 does not find it
// (see worksToSearchFor), each with the address of its AO3 search as `searchUrl`.
// Null when the text is not an AO3 screenshot.
function workWithOtherGuesses(ocrText) {
  const [work, ...otherGuesses] = worksToSearchFor(ocrText).map((guess) => ({ ...guess, searchUrl: ao3SearchUrl(guess) }));
  return work ? { ...work, otherGuesses } : null;
}

// `onLooksLikeAo3` is called, at most once, when the first read shows signs of an AO3 page
// and more reads are needed to get the title and author. Those take a while, so the caller
// can show that it is busy. It is not a promise: the answer can still be "not AO3".
export async function findAo3Work(imageUrl, onLooksLikeAo3) {
  const imageAddress = URL.parse(imageUrl);
  if (!imageAddress || !/^https?:$/.test(imageAddress.protocol)) return null;
  // Reading an image means downloading it. AO3 must not be contacted before a click, so:
  // never download from AO3 itself, and refuse an address that forwards somewhere else
  // (it could forward to AO3).
  if (isAo3Address(imageAddress)) return null;

  const imageResponse = await fetch(imageUrl, { redirect: 'error' });
  if (!imageResponse.ok) throw new Error(`image download answered ${imageResponse.status}`);
  return readAo3Screenshot(await imageResponse.blob(), onLooksLikeAo3);
}

// What Tesseract reads in a picture: the whole `text`, and its `lines`, each with its text,
// its box in pixels and its words. Tesseract only returns lines when asked for `blocks`,
// and then nests them: blocks hold paragraphs, paragraphs hold lines.
async function readTextLines(worker, imageBlob) {
  const { text, blocks } = (await worker.recognize(imageBlob, {}, { blocks: true })).data;
  const lines = (blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines));
  return { text, lines };
}

// Same answer as findAo3Work, for a picture that is already on this device.
export async function readAo3Screenshot(imageBlob, onLooksLikeAo3 = () => {}) {
  const worker = await getOcrWorker();
  // A GIF is an animation or a sticker, not a screenshot. Tesseract would read its first
  // frame and warn about the rest.
  if (imageBlob.type === 'image/gif') return null;

  // First read: the whole image.
  const wholeImage = await readTextLines(worker, imageBlob);
  const lines = wholeImage.lines
    .map((line) => ({ text: line.text.trim(), left: line.bbox.x0, top: line.bbox.y0, bottom: line.bbox.y1 }))
    .filter((line) => line.text);
  const lineTexts = lines.map((line) => line.text);

  const box = await findAo3BoxInPicture(imageBlob, wholeImage.lines.flatMap((line) => line.words));
  if (box) {
    onLooksLikeAo3();
    return readAo3Screenshot(box); // without `onLooksLikeAo3`: it has been called
  }

  const { headerStart, headerEnd, hasSummary } = findWorkHeader(lineTexts);
  const hasStatsAboveHeader = headerStart > 0;
  // No work page header to read again: the one read is enough to decide.
  if (!hasStatsAboveHeader && !hasSummary) {
    const workFromWholeImage = workWithOtherGuesses(wholeImage.text);
    if (workFromWholeImage) return workFromWholeImage;
    // Next to photos Tesseract can skip "Summary:" altogether, though it reads the summary
    // under it. Cut out the box that text sits in and read that on its own.
    const textBox = await findTextBoxInPicture(imageBlob, wholeImage.lines);
    return textBox ? readAo3Screenshot(textBox, onLooksLikeAo3) : null;
  }
  // Without a stats box, "Summary:" under two lines of text is the only clue. Plenty of
  // other pictures have that too; AO3's centered title and author tell them apart.
  // Without a stats box the header starts at the top of the picture, so a phone's status
  // bar would be its first line. The title starts below it.
  const titleStart = hasStatsAboveHeader ? headerStart : countLinesFarAboveTitle(lines, headerStart, headerEnd);
  if (!hasStatsAboveHeader && !headerLooksCentered(lines, titleStart, headerEnd)) return null;
  onLooksLikeAo3();

  // Second read: only the band that holds the title and author, between the stats box and
  // "Summary:". Read as part of the whole image, Tesseract sometimes skips a big title
  // line; read on its own, it gets it.
  const picture = await createImageBitmap(imageBlob);
  const bandTop = lines[titleStart - 1]?.bottom ?? 0;
  const bandBottom = lines[headerEnd]?.top ?? picture.height;
  const bandHeight = bandBottom - bandTop;
  if (bandHeight < MIN_HEADER_BAND_HEIGHT) return workWithOtherGuesses(wholeImage.text);

  // The median, because a line the first read glued to a speck nearby looks far taller.
  const headerLineHeights = lines.slice(titleStart, headerEnd).map((line) => line.bottom - line.top).sort((a, b) => a - b);
  const typicalLineHeight = headerLineHeights[Math.floor(headerLineHeights.length / 2)] ?? 0;
  // The band, shrunk until its typical line is at most `maxLineHeight` tall.
  const drawBand = (maxLineHeight) => {
    const shrink = Math.min(1, maxLineHeight / (typicalLineHeight || maxLineHeight));
    const band = new OffscreenCanvas(Math.round(picture.width * shrink), Math.round(bandHeight * shrink));
    band.getContext('2d').drawImage(picture, 0, bandTop, picture.width, bandHeight, 0, 0, band.width, band.height);
    return band;
  };
  const colorsOf = (band) => band.getContext('2d').getImageData(0, 0, band.width, band.height);
  // The band's lines of text. `bandColors` are the band's own colors, to spot the lock icon.
  const readBandLines = async (band, bandColors) => {
    const bandLines = (await readTextLines(worker, await band.convertToBlob())).lines;
    return bandLines.map((line) => lineTextWithoutLockIcon(line, bandColors).trim()).filter(Boolean);
  };
  // The work when the header lines of the first read are swapped for the band's lines.
  const workWithHeaderLines = (headerLines) =>
    workWithOtherGuesses([...lineTexts.slice(0, headerStart), ...headerLines, ...lineTexts.slice(headerEnd)].join('\n'));

  const band = drawBand(MAX_HEADER_LINE_HEIGHT);
  // The band's colors as they are now: the last read below redraws the band in black and white.
  const bandColors = colorsOf(band);
  let headerLines = await readBandLines(band, bandColors);

  // The first read and the shrunk band disagree on a word: one of them misread it. A band
  // shrunk less is the third opinion, and wins when it is closer to the first read.
  // A tie keeps the more shrunk band: it is the one that gets very tall letters right.
  const firstReadHeaderLines = lineTexts.slice(titleStart, headerEnd);
  const wordsNotSharedWithFirstRead = countWordsNotShared(headerLines, firstReadHeaderLines);
  if (wordsNotSharedWithFirstRead > 0 && typicalLineHeight > MAX_HEADER_LINE_HEIGHT) {
    const lessShrunkBand = drawBand(MAX_LESS_SHRUNK_HEADER_LINE_HEIGHT);
    const lessShrunkHeaderLines = await readBandLines(lessShrunkBand, colorsOf(lessShrunkBand));
    if (countWordsNotShared(lessShrunkHeaderLines, firstReadHeaderLines) < wordsNotSharedWithFirstRead) headerLines = lessShrunkHeaderLines;
  }
  picture.close(); // frees the decoded picture now instead of whenever the browser gets to it

  const workFromBand = workWithHeaderLines(headerLines);
  if (workFromBand) return workFromBand;

  // Last read, only when the ones above found no title and author: the band again, redrawn
  // so that text in a faint color shows (see redrawAsBlackInkOnWhite).
  // ponytail: a faint author under a title of two or more lines is not caught: the read
  // above succeeds with the title's last line as the author. Always redrawing would catch it,
  // but borders and buttons then come out as black shapes and add junk to other titles.
  redrawAsBlackInkOnWhite(band);
  return workWithHeaderLines(await readBandLines(band, bandColors)) ?? workWithOtherGuesses(wholeImage.text);
}

// The line's text without the lock icon in front of it. The line starts with the lock when
// its first word is a solid blue shape and its second word is not blue.
// ponytail: only the title band is checked. A lock next to a search result's title, or in a
// picture whose header is not read a second time, is still read as a letter.
export function lineTextWithoutLockIcon(line, colors) {
  const [firstWord, secondWord] = line.words;
  const startsWithLockIcon = secondWord && lockBlueShare(colors, firstWord.bbox) >= MIN_LOCK_BLUE_SHARE && lockBlueShare(colors, secondWord.bbox) === 0;
  return startsWithLockIcon ? line.words.slice(1).map((word) => word.text).join(' ') : line.text;
}

// How much of a word's box, from 0 to 1, has the blue of AO3's lock icon.
function lockBlueShare(colors, wordBox) {
  let bluePixelCount = 0;
  for (let y = wordBox.y0; y < wordBox.y1; y++) {
    for (let x = wordBox.x0; x < wordBox.x1; x++) {
      const [red, green, blue] = colorAt(colors, x, y);
      if (blue - Math.max(red, green) >= MIN_LOCK_BLUE_MARGIN) bluePixelCount++;
    }
  }
  return bluePixelCount / ((wordBox.x1 - wordBox.x0) * (wordBox.y1 - wordBox.y0));
}

// The part of the picture holding the AO3 page, as a PNG blob, or null when the AO3 page fills
// the picture (or there is no "Summary:" to start from).
async function findAo3BoxInPicture(imageBlob, words) {
  const label = words.find((word) => SUMMARY_LABEL_WORD.test(word.text) && word.confidence >= MIN_LABEL_CONFIDENCE);
  if (!label) return null;

  // The row through the middle of "Summary:" is plain background on both sides of the word.
  // The background is the most common color in the empty margin left of it. One pixel next
  // to the word is not enough: a JPEG leaves gray smudges around letters.
  const labelHeight = label.bbox.y1 - label.bbox.y0;
  const marginLeft = Math.max(0, label.bbox.x0 - labelHeight);
  return cutOutPlainBox(imageBlob, {
    row: Math.round((label.bbox.y0 + label.bbox.y1) / 2),
    walkLeftFrom: label.bbox.x0 - EDGE_WIDTH,
    walkRightFrom: label.bbox.x1 + EDGE_WIDTH,
    backgroundArea: { left: marginLeft, top: label.bbox.y0, width: Math.max(1, label.bbox.x0 - marginLeft), height: labelHeight },
  });
}

// The same box, found without "Summary:": the empty row between two lines of text is plain
// background from one side of the box to the other. Null when there are no such lines, the
// text fills the picture, or the plain color ends before the text does (text over a photo).
// ponytail: any picture with a paragraph in a box of its own is read a second time, AO3 or
// not. Only the first two such lines are tried.
async function findTextBoxInPicture(imageBlob, lines) {
  const gap = findGapBetweenTextLines(lines);
  if (!gap) return null;
  return cutOutPlainBox(imageBlob, {
    row: Math.round((gap.top + gap.bottom) / 2),
    walkLeftFrom: gap.textLeft,
    walkRightFrom: gap.textLeft,
    backgroundArea: { left: gap.textLeft, top: gap.top, width: gap.textRight - gap.textLeft, height: gap.bottom - gap.top },
    mustReachRight: gap.textRight,
  });
}

// Walks out from `row`, to the left and to the right, until the background color ends, then
// up and down the left margin. Returns the box found as a PNG blob, or null when it is the
// whole picture or ends left of `mustReachRight`.
async function cutOutPlainBox(imageBlob, { row, walkLeftFrom, walkRightFrom, backgroundArea, mustReachRight = 0 }) {
  const picture = await createImageBitmap(imageBlob);
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(picture, 0, 0);
  picture.close();
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const background = mostCommonColor(context.getImageData(backgroundArea.left, backgroundArea.top, backgroundArea.width, backgroundArea.height));

  const left = lastBackgroundPixel(pixels, background, walkLeftFrom, row, -1, 0);
  const right = lastBackgroundPixel(pixels, background, walkRightFrom, row, 1, 0);
  if (right < mustReachRight) return null;
  const isNarrow = right - left < pixels.width * MAX_BOX_SHARE_OF_WIDTH;
  const minSideGap = pixels.width * MIN_SIDE_GAP_SHARE;
  const isClearOfBothSides = left > minSideGap && right < pixels.width - 1 - minSideGap;
  if (!isNarrow && !isClearOfBothSides) return null;

  // The box's left margin is empty, so walking up and down it finds the top and bottom.
  const marginX = left + EDGE_WIDTH;
  const top = lastBackgroundPixel(pixels, background, marginX, row, 0, -1);
  const bottom = lastBackgroundPixel(pixels, background, marginX, row, 0, 1);

  const box = new OffscreenCanvas(right - left + 1, bottom - top + 1);
  box.getContext('2d').drawImage(canvas, left, top, box.width, box.height, 0, 0, box.width, box.height);
  return box.convertToBlob();
}

function colorAt(pixels, x, y) {
  const start = (y * pixels.width + x) * 4;
  return pixels.data.slice(start, start + 3);
}

// Walks from (x, y) one pixel at a time in the direction (stepX, stepY) and returns the last
// x or y still on the background before an edge or the end of the picture.
function lastBackgroundPixel(pixels, background, x, y, stepX, stepY) {
  let lastOnBackground = stepX ? x : y;
  let otherColorRun = 0;
  while (x >= 0 && y >= 0 && x < pixels.width && y < pixels.height) {
    const [red, green, blue] = colorAt(pixels, x, y);
    const difference = Math.abs(red - background[0]) + Math.abs(green - background[1]) + Math.abs(blue - background[2]);
    if (difference <= MAX_COLOR_DIFFERENCE) {
      otherColorRun = 0;
      lastOnBackground = stepX ? x : y;
    } else if (++otherColorRun >= EDGE_WIDTH) {
      break;
    }
    x += stepX;
    y += stepY;
  }
  return lastOnBackground;
}

// Tesseract splits a picture into text and background by brightness. On an AO3 dark skin
// the title is white and the author is a green link, about as bright as the gray behind it,
// so the author counts as background and is not read. Here a pixel is ink by how far its
// color is from the background color, whatever the colors are: every text color comes out
// black on white.
function redrawAsBlackInkOnWhite(canvas) {
  const context = canvas.getContext('2d');
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const background = mostCommonColor(pixels);
  for (let start = 0; start < pixels.data.length; start += 4) {
    const difference =
      Math.abs(pixels.data[start] - background[0]) +
      Math.abs(pixels.data[start + 1] - background[1]) +
      Math.abs(pixels.data[start + 2] - background[2]);
    const inkShare = Math.min(1, difference / FULL_INK_COLOR_DIFFERENCE);
    const gray = Math.round(255 * (1 - inkShare));
    pixels.data.set([gray, gray, gray, 255], start);
  }
  context.putImageData(pixels, 0, 0);
}

// The color most pixels have, as [red, green, blue]. Colors are counted in groups of 8
// shades per channel, so the slight noise of a JPEG background still counts as one color.
function mostCommonColor(pixels) {
  const pixelCountByColorGroup = new Map();
  let mostCommon = { count: 0, color: [255, 255, 255] };
  for (let start = 0; start < pixels.data.length; start += 4) {
    const [red, green, blue] = pixels.data.subarray(start, start + 3);
    const colorGroup = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
    const count = (pixelCountByColorGroup.get(colorGroup) ?? 0) + 1;
    pixelCountByColorGroup.set(colorGroup, count);
    if (count > mostCommon.count) mostCommon = { count, color: [red, green, blue] };
  }
  return mostCommon.color;
}
