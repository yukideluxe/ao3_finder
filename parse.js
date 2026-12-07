// Turns the OCR text of an AO3 screenshot into { title, author }, or null when the
// image is not an AO3 screenshot.
//
// Two kinds of screenshot are understood:
//
//   Work page:  stats box ("... Hits: 1,055"), then the title (can wrap over several
//               lines), then the author, then "Summary:" / "Notes:".
//               The screenshot may be cut so the stats box or the summary is missing.
//   Listing:    one line "Title by Author", then tags and summary, then the stats.
const AO3_STAT_LABELS = ['Words:', 'Chapters:', 'Kudos:', 'Hits:', 'Bookmarks:', 'Published:'];
// "Edit Chapter" is a button AO3 shows the author, right under their name.
const LINE_AFTER_WORK_HEADER = /^(Summary|Notes|Chapter \d+|Chapter Text|Work Text):?|Edit Chapter$/i;
const LISTING_HEADER = /^(.+) by (.+)$/;
const TRAILING_LISTING_DATE = /\s+\d{1,2} [A-Z][a-z]{2} \d{4}$/; // "03 Dec 2026" sits right of the header

// Cut below the author: nothing marks where the title and author end, so only trust it
// when little text follows the stats: up to 3 title lines plus the author.
// ponytail: a work page with no summary shows story text right under the author and is
// skipped. Reading font sizes from Tesseract (the title is the biggest text) would fix that.
const MAX_HEADER_LINES_WITHOUT_SUMMARY = 4;

// Cut above the title: no stats box says "this is AO3", so the only clue is a "Summary:"
// line with a short title and author above it. Big titles wrap, hence up to 6 title lines.
const MAX_HEADER_LINES_WITHOUT_STATS = 7;

export function parseAo3Screenshot(ocrText) {
  const lines = ocrText.split('\n').map((line) => line.trim()).filter(Boolean);
  const hasStatsBox = AO3_STAT_LABELS.filter((label) => ocrText.includes(label)).length >= 2;

  // Only a work page's stats box has "Published:". A listing shows the date without a label.
  const couldBeListing = hasStatsBox && !ocrText.includes('Published:');
  return (couldBeListing && parseListing(lines)) || parseWorkPage(lines, hasStatsBox);
}

function hasStatLabel(line) {
  return AO3_STAT_LABELS.some((label) => line.includes(label));
}

function parseListing(lines) {
  const lastStatsLine = lines.findLastIndex(hasStatLabel);
  const headerLine = lines.findIndex((line, index) => index < lastStatsLine && LISTING_HEADER.test(line));
  if (headerLine === -1) return null;

  // ponytail: a title that wraps onto two lines keeps only its last line.
  const [, title, author] = lines[headerLine].replace(TRAILING_LISTING_DATE, '').match(LISTING_HEADER);
  return { title, author };
}

// Where the title and author sit in a work page: the lines from `headerStart` up to,
// but not including, `headerEnd`. `hasSummary` is false when nothing marks the end.
export function findWorkHeader(lines) {
  let lastStatsLine = lines.findLastIndex(hasStatLabel); // -1 when the stats box is cut off
  // The last number can wrap onto its own line: "... Hits:" then "133,492".
  const lastNumberWrapped = lines[lastStatsLine]?.endsWith(':') && /^[\d,]+$/.test(lines[lastStatsLine + 1] ?? '');
  if (lastNumberWrapped) lastStatsLine++;

  const headerStart = lastStatsLine + 1;
  const lineAfterHeader = lines.findIndex((line, index) => index >= headerStart && LINE_AFTER_WORK_HEADER.test(line));
  const hasSummary = lineAfterHeader !== -1;
  return { headerStart, headerEnd: hasSummary ? lineAfterHeader : lines.length, hasSummary };
}

function parseWorkPage(lines, hasStatsBox) {
  const { headerStart, headerEnd, hasSummary } = findWorkHeader(lines);

  const headerLineCount = headerEnd - headerStart;
  if (!hasStatsBox && !hasSummary) return null; // nothing says this is AO3
  if (!hasSummary && headerLineCount > MAX_HEADER_LINES_WITHOUT_SUMMARY) return null;
  if (!hasStatsBox && headerLineCount > MAX_HEADER_LINES_WITHOUT_STATS) return null;
  if (headerLineCount < 2) return null; // need at least one title line and the author

  const title = lines.slice(headerStart, headerEnd - 1).join(' ');
  // AO3 names have no space next to an underscore; OCR sometimes reads "sample_ author".
  const author = lines[headerEnd - 1].replace(/\s*_\s*/g, '_');
  return { title, author };
}
