// Turns the OCR text of an AO3 screenshot into { title, author }, or null when the
// image is not an AO3 screenshot. `author` is null when the screenshot does not show it.
//
// Three kinds of screenshot are understood:
//
//   Work page:  stats box ("... Hits: 1,055"), then the title (can wrap over several
//               lines), then the author, then "Summary:" / "Notes:".
//               The screenshot may be cut so the stats box or the summary is missing.
//   Listing:    one line "Title by Author", then tags and summary, then the stats.
//   Comment:    one line "commenter on Title", then "2 hours ago", then the comment.
//               This is the author's inbox, so the work's author is not shown.
const AO3_STAT_LABELS = ['Words:', 'Chapters:', 'Kudos:', 'Hits:', 'Bookmarks:', 'Published:'];

// What can come right after the title and author of a work page.
// The colon is required, so a work titled "Notes on an Example" is not taken for the label.
const SUMMARY_OR_NOTES_LABEL = /^(Summary|Notes):[\s_.—-]*$/i;
// "Edit Chapter" is a button AO3 shows the author, right under their name.
const EDIT_CHAPTER_BUTTON = /Edit Chapter$/i;
// "Chapter 5" or "Chapter 5: Example". Only counts below a title line and an author line,
// so a work titled "Chapter 3" is not taken for the heading.
const CHAPTER_HEADING = /^Chapter \d+\b/i;

const LISTING_HEADER = /^(.+) by (.+)$/;
// "03 Dec 2026" sits right of the header. OCR can put a stray mark like "~" before it.
const TRAILING_LISTING_DATE = /\s+[^\p{L}\p{N}\s]*\s*\d{1,2} [A-Z][a-z]{2} \d{4}$/u;
// On a narrow screen the header wraps. The first line keeps the start of the title and the
// date; the second line has the rest of the title, often none, and "by Author".
const WRAPPED_LISTING_BYLINE = /^(?:(.+) )?by (.+)$/;
// Every listing shows one of these as its first tag. Without a stats box (the screenshot is
// cut above it), this and the dated "Title by Author" line are what say it is AO3.
const ARCHIVE_WARNING = /No Archive Warnings Apply|Creator Chose Not To Use Archive Warnings|Graphic Depictions Of Violence|Major Character Death|Rape\/Non-Con|Underage/i;
const LISTING_PAGE_HEADING = /^(\d+ - \d+ of [\d,]+ )?(Works|Bookmarks|Series) (by|in) /i; // "1 - 20 of 45 Works by someone"

const COMMENT_HEADER = /^\S+ on (.+)$/;
const COMMENT_AGE = /\b\d+ (second|minute|hour|day|week|month|year)s? ago\b/;
const MAX_LINES_FROM_COMMENT_HEADER_TO_AGE = 3; // a long title wraps before the "2 hours ago" line

// Cut below the author: nothing marks where the title and author end, so only trust it
// when little text follows the stats: up to 3 title lines plus the author.
// ponytail: a work page with no summary shows story text right under the author and is
// skipped. Reading font sizes from Tesseract (the title is the biggest text) would fix that.
const MAX_HEADER_LINES_WITHOUT_SUMMARY = 4;
// The exception: on a phone a big title wraps every word or two, even in the middle of a
// word, so it takes more lines. Those lines are short; lines of story text are not.
const MAX_LENGTH_OF_A_BIG_TITLE_LINE = 16;
// A line with no two letters or digits in a row is not text: it is what OCR makes of the
// phone's buttons under the page, such as "[1 @) <".
const HAS_A_WORD = /[\p{L}\p{N}]{2}/u;

// One click never sends AO3 more searches than this, however many guesses there are.
const MAX_SEARCHES_PER_CLICK = 4;

// Cut above the title: no stats box says "this is AO3", so the only clue is a "Summary:"
// line with a short title and author above it. Big titles wrap, hence up to 6 title lines.
const MAX_HEADER_LINES_WITHOUT_STATS = 7;
// "1:14 AM" or "13:28": the clock in a phone's status bar. OCR often drops the colon of a
// small clock ("114 AM"), so it is optional when AM or PM follows.
const PHONE_CLOCK = /\b\d{1,2}:?\d{2} ?[AP]M\b|\b\d{1,2}:\d{2}\b/i;
// The phone browser's address bar: "archiveofourown.org", with or without the rest of the address.
const AO3_ADDRESS = /archiveofourown/i;

// The title and author as read, or null when the image is not an AO3 screenshot.
export function parseAo3Screenshot(ocrText) {
  return worksToSearchFor(ocrText)[0] ?? null;
}

// Every { title, author } worth asking AO3 for, best guess first. The first one is the
// text as read, with the underscores OCR missed in the author put back (see
// authorWithUnderscores). The others undo the usual ways a screenshot is misread, and are
// meant to be searched one by one only after AO3 finds nothing for the guesses before. At most
// MAX_SEARCHES_PER_CLICK guesses, so the least likely ones can be left out. Either
// `title` or `author` can be null, never both. Empty when this is not an AO3 screenshot.
export function worksToSearchFor(ocrText) {
  const work = readWork(ocrText);
  if (!work) return [];
  const { title, author: authorLine, titleWithSplitWordsJoined } = work;
  if (!authorLine) return [{ title, author: null }];

  const author = authorWithUnderscores(authorLine);
  const guesses = [{ title, author }];
  const authorWithDigits = authorWithLookAlikeDigits(author);
  if (authorWithDigits) guesses.push({ title, author: authorWithDigits });
  if (titleWithSplitWordsJoined) guesses.push({ title: titleWithSplitWordsJoined, author });
  guesses.push({ title, author: null }); // the author was misread some other way
  if (titleWithSplitWordsJoined) guesses.push({ title: titleWithSplitWordsJoined, author: null });
  guesses.push({ title: `${title} ${authorLine}`, author: null }); // the author is cut off: the last line was title
  guesses.push({ title: null, author }); // the title was misread: AO3 lists the author's works
  return guesses.slice(0, MAX_SEARCHES_PER_CLICK);
}

// The address of AO3's search for one guess of worksToSearchFor.
export function ao3SearchUrl({ title, author }) {
  const searchFields = {};
  if (title) searchFields['work_search[title]'] = titleWithoutApostropheWords(title);
  if (author) searchFields['work_search[creators]'] = author;
  return 'https://archiveofourown.org/works/search?' + new URLSearchParams(searchFields);
}

// AO3's search only finds "Don’t" when its apostrophe is the kind the work's own title has,
// curly or straight, and the read of a screenshot does not tell the two apart. AO3 looks
// for each word of the title on its own, so the search finds the work without that word.
// A title made of such words only is searched as read.
function titleWithoutApostropheWords(title) {
  return title.split(/\s+/).filter((word) => !/['‘’]/.test(word)).join(' ') || title;
}

function readWork(ocrText) {
  const lines = ocrText.split('\n').map((line) => line.trim()).filter(Boolean);
  const hasStatsBox = AO3_STAT_LABELS.filter((label) => ocrText.includes(label)).length >= 2;

  // A work page's stats box has "Published:", and "Summary:" follows its title and author.
  // A listing has neither: its date and summary carry no label.
  const isWorkPage = ocrText.includes('Published:') || findWorkHeader(lines).hasSummary;
  const showsArchiveWarning = ARCHIVE_WARNING.test(ocrText);
  if ((hasStatsBox || showsArchiveWarning) && !isWorkPage) {
    const listedWork = parseListing(lines, hasStatsBox);
    if (listedWork) return listedWork;
  }
  return parseWorkPage(lines, hasStatsBox) ?? parseComment(lines, ocrText);
}

function hasStatLabel(line) {
  return AO3_STAT_LABELS.some((label) => line.includes(label));
}

function parseListing(lines, hasStatsBox) {
  const lastStatsLine = hasStatsBox ? lines.findLastIndex(hasStatLabel) : lines.length;
  const workHeaders = lines
    .slice(0, lastStatsLine)
    .map((_line, lineNumber) => listingHeaderAt(lines, lineNumber))
    .filter(Boolean);

  // The date sits on the same line as "Title by Author", so a dated line is the surest
  // header. A tag or summary line can also contain " by ".
  // Without a stats box an undated "by" line is too weak a clue: plenty of text has " by ".
  const workHeader = workHeaders.find(({ hasDate }) => hasDate) ?? (hasStatsBox ? workHeaders[0] : undefined);
  return workHeader ? { title: workHeader.title, author: workHeader.author } : null;
}

// The work header on this line as { title, author, hasDate }, or null when the line is not one.
function listingHeaderAt(lines, lineNumber) {
  const hasDate = TRAILING_LISTING_DATE.test(lines[lineNumber]);
  const withoutDate = lines[lineNumber].replace(TRAILING_LISTING_DATE, '');
  if (LISTING_PAGE_HEADING.test(withoutDate)) return null;

  // Wrapped: the line above ends with the date and has no "by Author" of its own.
  // ponytail: a first title line that itself has " by " in it ("Saved by Example 8 Dec 2026")
  // is taken for the whole header. The positions of the words would tell the two apart.
  const lineAbove = lines[lineNumber - 1] ?? '';
  const lineAboveWithoutDate = lineAbove.replace(TRAILING_LISTING_DATE, '');
  const titleStartsOnLineAbove = !hasDate && TRAILING_LISTING_DATE.test(lineAbove) && !LISTING_HEADER.test(lineAboveWithoutDate);
  const byline = titleStartsOnLineAbove && withoutDate.match(WRAPPED_LISTING_BYLINE);
  if (byline) {
    const [, restOfTitle = '', author] = byline;
    const titleParts = [withoutRatingSquares(lineAboveWithoutDate), withoutRatingSquares(restOfTitle)];
    return { title: titleParts.filter(Boolean).join(' '), author, hasDate: true };
  }

  const header = withoutDate.match(LISTING_HEADER);
  if (!header) return null;
  const [, titleAsRead, author] = header;
  return { title: withoutRatingSquares(titleAsRead) || titleAsRead, author, hasDate };
}

// The rating and warning squares left of the header read as junk words such as "EJ)", "="
// or "p=" in front of the title. A junk word has a symbol in it and either no lowercase
// letter or no two letters in a row. Real title words like "(Not)", "A" and "I'm" stay.
function withoutRatingSquares(titlePart) {
  const words = titlePart.split(/\s+/).filter(Boolean);
  const isJunkOfRatingSquares = (word) => /[^\p{L}\p{N}'’]/u.test(word) && (!/\p{Ll}/u.test(word) || !HAS_A_WORD.test(word));
  while (words.length && isJunkOfRatingSquares(words[0])) words.shift();
  return words.join(' ');
}

function parseComment(lines, ocrText) {
  // "someone on something, 2 hours ago" is common on other sites too. Only trust it with a
  // sign of AO3: the address bar, or the inbox's "Reply" and "Select" buttons.
  const showsAo3Address = AO3_ADDRESS.test(ocrText);
  const showsInboxButtons = lines.some((line) => line.includes('Reply') && line.includes('Select'));
  if (!showsAo3Address && !showsInboxButtons) return null;

  for (let headerLine = 0; headerLine < lines.length; headerLine++) {
    const header = lines[headerLine].match(COMMENT_HEADER);
    if (!header) continue;

    const linesAfterHeader = lines.slice(headerLine + 1, headerLine + 1 + MAX_LINES_FROM_COMMENT_HEADER_TO_AGE);
    const ageLine = linesAfterHeader.findIndex((line) => COMMENT_AGE.test(line));
    if (ageLine === -1) continue;

    const wrappedTitleLines = linesAfterHeader.slice(0, ageLine);
    return { title: [header[1], ...wrappedTitleLines].join(' '), author: null };
  }
  return null;
}

// Where the title and author sit in a work page: the lines from `headerStart` up to,
// but not including, `headerEnd`. `hasSummary` is false when nothing marks the end.
export function findWorkHeader(lines) {
  let lastStatsLine = lines.findLastIndex(hasStatLabel); // -1 when the stats box is cut off
  // The last number can wrap onto its own line: "... Hits:" then "133,492".
  const lastNumberWrapped = lines[lastStatsLine]?.endsWith(':') && /^[\d,]+$/.test(lines[lastStatsLine + 1] ?? '');
  if (lastNumberWrapped) lastStatsLine++;

  const headerStart = lastStatsLine + 1;
  const lineAfterHeader = lines.findIndex((line, index) => {
    if (index < headerStart) return false;
    if (SUMMARY_OR_NOTES_LABEL.test(line) || EDIT_CHAPTER_BUTTON.test(line)) return true;
    return index >= headerStart + 2 && CHAPTER_HEADING.test(line);
  });
  const hasSummary = lineAfterHeader !== -1;
  return { headerStart, headerEnd: hasSummary ? lineAfterHeader : lines.length, hasSummary };
}

// AO3 centers the title and author, and starts "Summary:" at the left edge of the text
// column. So on a real work page a title or author line begins clearly to the right of
// "Summary:". A very long author name can fill the column, which is why one such line is
// enough. A shopping list or a page of notes with a "Summary:" line has every line at
// the left edge.
//
// `positionedLines` are OCR lines as { text, left, top, bottom } in pixels.
// Returns true when there is nothing to judge (no header lines, or the header ends with
// something other than "Summary:" / "Notes:", such as a centered chapter heading).
export function headerLooksCentered(positionedLines, headerStart, headerEnd) {
  const labelLine = positionedLines[headerEnd];
  const headerLines = positionedLines.slice(headerStart, headerEnd);
  if (!labelLine || !SUMMARY_OR_NOTES_LABEL.test(labelLine.text)) return true;
  if (headerLines.length === 0) return true;

  const labelHeight = labelLine.bottom - labelLine.top;
  return headerLines.some((headerLine) => headerLine.left - labelLine.left > labelHeight);
}

// A full phone screenshot shows the phone's status bar above the title: the clock, the
// signal and the battery. Its text cannot be trusted to look like a clock: over a blurred
// page, "7:28" was read as "417:28" and as "41728". Its place can: it sits far above the
// title, while AO3 puts a title's lines, and the author under them, close together.
// Returns how many lines at the top of the header are that far above the next line: more
// than the height of the taller of the two.
//
// `positionedLines` are OCR lines as { text, left, top, bottom } in pixels.
// ponytail: a status bar is only told from the title when two lines stay below it. With the
// author cut off or not read, the clock pattern in parseWorkPage is the only check.
export function countLinesFarAboveTitle(positionedLines, headerStart, headerEnd) {
  const headerLines = positionedLines.slice(headerStart, headerEnd);
  let linesFarAbove = 0;
  while (headerLines.length - linesFarAbove > 2) {
    const line = headerLines[linesFarAbove];
    const lineBelow = headerLines[linesFarAbove + 1];
    const gap = lineBelow.top - line.bottom;
    const tallerLineHeight = Math.max(line.bottom - line.top, lineBelow.bottom - lineBelow.top);
    if (gap <= tallerLineHeight) break;
    linesFarAbove++;
  }
  return linesFarAbove;
}

// How many words one list of lines has that the other lacks, counted both ways. Only letters
// and digits count, in any case: of the same title, one read gives "I’ll" and "That)" and
// another "I'll" and "That".
export function countWordsNotShared(lines, otherLines) {
  const wordsOf = (someLines) => new Set(someLines.join(' ').toLowerCase().split(/\s+/).map((word) => word.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean));
  return wordsOf(lines).symmetricDifference(wordsOf(otherLines)).size;
}

// A line counts as text when Tesseract is sure of this many of its words.
const MIN_SURE_WORDS_IN_A_TEXT_LINE = 3;
const MIN_SURE_WORD_CONFIDENCE = 90; // junk read in a photo next to the text mostly scores lower

// The empty strip between the first two lines of text that follow each other, as
// { top, bottom, textLeft, textRight } in pixels, or null when there are no such lines.
// `textLeft` is where the lower line starts and `textRight` where the longer line ends.
// Only words Tesseract is sure of count, so junk glued to a line's end is left out.
//
// `ocrLines` are Tesseract lines: { words: [{ text, confidence, bbox: { x0, y0, x1, y1 } }] }.
export function findGapBetweenTextLines(ocrLines) {
  const sureWordsOf = (line) => line.words.filter((word) => word.confidence >= MIN_SURE_WORD_CONFIDENCE && HAS_A_WORD.test(word.text));
  for (let lineNumber = 0; lineNumber + 1 < ocrLines.length; lineNumber++) {
    const wordsAbove = sureWordsOf(ocrLines[lineNumber]);
    const wordsBelow = sureWordsOf(ocrLines[lineNumber + 1]);
    if (wordsAbove.length < MIN_SURE_WORDS_IN_A_TEXT_LINE || wordsBelow.length < MIN_SURE_WORDS_IN_A_TEXT_LINE) continue;

    const top = Math.max(...wordsAbove.map((word) => word.bbox.y1));
    const bottom = Math.min(...wordsBelow.map((word) => word.bbox.y0));
    if (bottom <= top) continue; // the lines overlap: no empty strip between them
    const textRight = Math.max(...[...wordsAbove, ...wordsBelow].map((word) => word.bbox.x1));
    return { top, bottom, textLeft: wordsBelow[0].bbox.x0, textRight };
  }
  return null;
}

// An AO3 user name has only letters, digits and underscores, so a space in one is an
// underscore OCR missed: a thin underscore reads as "sample author" or "sample_ author".
// Spaces stay in "Pen Name (user_name)" and "first_author, second_author": a pen name can
// have spaces, and AO3 always shows the user name in brackets after it.
// ponytail: "sample___author" read as "sample author" gets one underscore back, not three.
// The width of the gap in the picture would tell how many there were.
function authorWithUnderscores(authorLine) {
  const isPlainUserName = !/[(),]/.test(authorLine);
  return isPlainUserName ? authorLine.replace(/\s*_\s*|\s+/g, '_') : authorLine;
}

// In the serif fonts AO3 screenshots often use, the digit 1 looks like a lowercase L or a
// capital i, and the digit 9 hangs below the line like a g. Tesseract reads "name11" as
// "namell" and "name99" as "namegg". Returns the author name with those letters turned
// into digits where a digit is likely (at the end of the name, or next to a digit), or
// null when that changes nothing. Only a second guess: "hazel" becomes "haze1" and
// "darling" becomes "darlin9", so it is searched for only after AO3 finds nothing under
// the name as read.
// ponytail: only l/I -> 1 and g -> 9. O -> 0 and S -> 5 would follow the same pattern if they show up.
export function authorWithLookAlikeDigits(author) {
  const withDigits = author.replace(/[lI|g]+(?=\d|$)|(?<=\d)[lI|g]+/g, (letters) => letters.replaceAll('g', '9').replace(/[lI|]/g, '1'));
  return withDigits === author ? null : withDigits;
}

function parseWorkPage(lines, hasStatsBox) {
  const { headerStart: lineAfterStats, headerEnd: lineAfterHeader, hasSummary } = findWorkHeader(lines);
  if (!hasStatsBox && !hasSummary) return null; // nothing says this is AO3

  // With no "Summary:" the header runs to the end of the picture, phone buttons included.
  let headerEnd = lineAfterHeader;
  while (!hasSummary && headerEnd > lineAfterStats && !HAS_A_WORD.test(lines[headerEnd - 1])) headerEnd--;

  // With no stats line above it the header starts at the top of the picture, the top of the
  // phone's screen included. Two things there are not title:
  //   - the browser's address bar and all above it: "09:50", "◀ Threads", "archiveofourown.org",
  //   - else the status bar: its clock and battery read as a line like "all 1:14 AM 64%".
  //     Only skipped when a title line and the author are left: a work can be titled "3:15 AM".
  let headerStart = lineAfterStats;
  if (lineAfterStats === 0) {
    const addressBarLine = lines.slice(0, headerEnd).findLastIndex((line) => AO3_ADDRESS.test(line));
    const linesBelowFirstLine = headerEnd - 1;
    if (addressBarLine !== -1) headerStart = addressBarLine + 1;
    else if (PHONE_CLOCK.test(lines[0]) && linesBelowFirstLine >= 2) headerStart = 1;
  }

  const headerLineCount = headerEnd - headerStart;
  const titleLines = lines.slice(headerStart, headerEnd - 1);
  const isBigWrappedTitle = titleLines.every((titleLine) => titleLine.length <= MAX_LENGTH_OF_A_BIG_TITLE_LINE);
  const mostLinesWithoutSummary = isBigWrappedTitle ? MAX_HEADER_LINES_WITHOUT_STATS : MAX_HEADER_LINES_WITHOUT_SUMMARY;
  if (!hasSummary && headerLineCount > mostLinesWithoutSummary) return null;
  if (!hasStatsBox && headerLineCount > MAX_HEADER_LINES_WITHOUT_STATS) return null;
  if (headerLineCount < 2) return null; // need at least one title line and the author

  const title = titleLines.join(' ');
  // AO3 names have no space next to an underscore; OCR sometimes reads "sample_ author".
  const author = lines[headerEnd - 1].replace(/\s*_\s*/g, '_');
  return { title, author, titleWithSplitWordsJoined: joinSplitWords(titleLines) };
}

// A big title can wrap in the middle of a long word: "Exampl" / "ary work". A line break
// tells nothing about that, so this is a guess: a line holding a single word is glued to
// the line below. Returns null when no line holds a single word.
function joinSplitWords(titleLines) {
  let joinedTitle = '';
  titleLines.forEach((titleLine, position) => {
    const isLastLine = position === titleLines.length - 1;
    joinedTitle += titleLine + (titleLine.includes(' ') || isLastLine ? ' ' : '');
  });
  joinedTitle = joinedTitle.trim();
  return joinedTitle === titleLines.join(' ') ? null : joinedTitle;
}
