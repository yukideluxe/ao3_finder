// Every work, author and character below is made up. The line breaks and stats layout
// copy what the OCR produces for real AO3 screenshots.
import assert from 'node:assert/strict';
import { parseAo3Screenshot, headerLooksCentered, countLinesFarAboveTitle, countWordsNotShared, findGapBetweenTextLines, authorWithLookAlikeDigits, worksToSearchFor, ao3SearchUrl } from './parse.js';
import { lineTextWithoutLockIcon } from './ocr.js';

const workPage = `Stats:
Published: 2025-03-14 Words: 12,480 Chapters:
1/1 Comments: 21 Kudos: 94 Bookmarks: 18
Hits: 1,203
an example title that
wraps here
example_author
Summary:
This is an example summary line, and
it was written by no one in particular.
Notes:
These are example notes that are all very`;
assert.deepEqual(
  parseAo3Screenshot(workPage),
  { title: 'an example title that wraps here', author: 'example_author' },
  'work page with a wrapped title, and "by" in the summary',
);

const workPageCroppedAfterAuthor =
  'Stats:\nPublished: 2025-01-09 Updated: 2025-06-21\nWords: 120,315 Chapters: 14/20 Comments:\n1,048 Kudos: 2,310 Bookmarks: 1,122 Hits:\n118,764\nExample Work One\nExampleAuthor\n';
assert.deepEqual(
  parseAo3Screenshot(workPageCroppedAfterAuthor),
  { title: 'Example Work One', author: 'ExampleAuthor' },
  'cropped after the author, hit count wrapped onto its own line',
);

assert.deepEqual(
  parseAo3Screenshot('Kudos: 94 Bookmarks: 18\nHits: 1,203\n1234\nsomeauthor\nSummary:\nx'),
  { title: '1234', author: 'someauthor' },
  'a title made only of digits is not mistaken for a stat',
);

assert.equal(
  parseAo3Screenshot('Kudos: 94 Hits: 1,203\nThis is example story text that\ngoes on for a while.\nSecond sentence.\nThird sentence.\nFourth sentence.'),
  null,
  'stats followed by story text gets no button',
);

const listing = `1 - 20 of 312 Works in Example Fandom
Example Work One by ExampleAuthor 21 Jun 2025
Example Fandom - Example Creator
Person A/Person B, Example Tag, Another Tag
An example summary written by nobody.
Language: English Words: 120,315 Chapters: 14/20 Comments: 1,048
Kudos: 2,310 Bookmarks: 1,122 Hits: 118,764
Another Work by Someone Else 19 Jun 2025
Language: English Words: 2,000 Chapters: 1/1 Kudos: 10 Hits: 90`;
assert.deepEqual(
  parseAo3Screenshot(listing),
  { title: 'Example Work One', author: 'ExampleAuthor' },
  'listing page: first work, date stripped from the header line',
);

assert.deepEqual(
  parseAo3Screenshot('Rating: Mature\nAdditional Tags: Inspired by Music\nStats:\nPublished: 2025-01-01 Words: 500\nKudos: 3 Hits: 9\nSample\nsomeauthor\nSummary:\nx'),
  { title: 'Sample', author: 'someauthor' },
  'work page with "by" in a tag above the stats is not read as a listing',
);

assert.deepEqual(
  parseAo3Screenshot('another example title\nwrapped\nsampleauthor\nSummary:\n\nAn example summary that\n\nwraps onto a second line.'),
  { title: 'another example title wrapped', author: 'sampleauthor' },
  'cut above the title: no stats box, recognised by the "Summary:" line',
);

assert.deepEqual(
  parseAo3Screenshot('An Example\nTitle That\nWraps (Over\n\nFive Short\n\nLines)\nexample_author_two\nSummary:\n\nExample summary text'),
  { title: 'An Example Title That Wraps (Over Five Short Lines)', author: 'example_author_two' },
  'no stats box, title wrapped over five lines',
);

assert.deepEqual(
  parseAo3Screenshot('Example\nsample_ author\nSummary:\nAn example summary line that is cut in the'),
  { title: 'Example', author: 'sample_author' },
  'OCR space after the underscore in the author name is removed',
);

assert.equal(
  parseAo3Screenshot('Dear diary\ntoday was long\nI went out\nthen home\nand slept\nand woke\nand ate\nagain\nSummary:\nfine'),
  null,
  'no stats box and too much text above "Summary:" gets no button',
);

assert.deepEqual(
  parseAo3Screenshot('Example Work\nTitle Two\nExampleAuthor42\n\n— Edit Chapter\n\nChapter 3: Chapter 3:\n\nExample\n< hd Mm O\nExample story text that is cut'),
  { title: 'Example Work Title Two', author: 'ExampleAuthor42' },
  'the author\'s own view: an "Edit Chapter" button sits between the author and the chapter heading',
);

assert.deepEqual(
  parseAo3Screenshot('Series:\nPart 1 of An Example Series\nStats:\nPublished: 2025-11-18 Words: 3,150 Chapters: 1/1\nHits: 0\nexample title\nexample__author_three\nSummary:\n\nExample summary text.'),
  { title: 'example title', author: 'example__author_three' },
  'series line above the stats, double underscore in the author name',
);

const commentInInbox = `« AL = TRC 100,
4 archiveofourown.org coe
Vv Reply () Select
examplecommenter on An example work title.
yes 2 hours ago
This is an example comment and
it has a second line.`;
assert.deepEqual(
  parseAo3Screenshot(commentInInbox),
  { title: 'An example work title.', author: null },
  'comment in the inbox: "commenter on Title" then its age, no author shown',
);

assert.deepEqual(
  parseAo3Screenshot('archiveofourown.org\nexamplecommenter on An example work title that\nwraps here.\n3 days ago\nLoved it'),
  { title: 'An example work title that wraps here.', author: null },
  'comment whose title wraps onto a second line',
);

assert.equal(
  parseAo3Screenshot('Person A on Vacation\nLook at this beach\nSo sunny\nBest trip ever\n2 hours ago'),
  null,
  '"someone on something" without an age right below it gets no button',
);

assert.equal(
  parseAo3Screenshot('u/example_user on r/ExampleForum\n2 hours ago\nAn example question?'),
  null,
  'a "someone on something, 2 hours ago" header from another site gets no button',
);

assert.equal(
  parseAo3Screenshot('Update on the example topic\nmore details soon\n15 minutes ago'),
  null,
  'a news line with an age gets no button',
);

assert.deepEqual(
  parseAo3Screenshot('Example Work One by 21 Jun 2025\nWords: 12,000 Chapters: 1/1 Kudos: 50 Hits: 400'),
  null,
  'listing whose author is missing before the date does not crash',
);

assert.deepEqual(
  parseAo3Screenshot('1 - 20 of 45 Works by ExampleAuthor\nExample Work One by ExampleAuthor 21 Jun 2025\nLanguage: English Words: 12,000 Chapters: 1/1 Kudos: 50 Hits: 400'),
  { title: 'Example Work One', author: 'ExampleAuthor' },
  'listing: the "Works by someone" page heading is not taken for the work',
);

assert.deepEqual(
  parseAo3Screenshot('Works by ExampleAuthor\nExample Work One by ExampleAuthor\nLanguage: English Words: 12,000 Chapters: 1/1 Kudos: 50 Hits: 400'),
  { title: 'Example Work One', author: 'ExampleAuthor' },
  'listing without a date on the header line still skips the page heading',
);

assert.deepEqual(
  parseAo3Screenshot('Additional Tags: Inspired by Music\nWords: 12,480 Chapters: 1/1\nKudos: 94 Bookmarks: 18 Hits: 1,203\nan example title that\nwraps here\nexample_author\nSummary:\nThis is an example summary line.'),
  { title: 'an example title that wraps here', author: 'example_author' },
  'work page cut above "Published:" with "by" in a tag is not read as a listing',
);

assert.deepEqual(
  parseAo3Screenshot('Stats:\nPublished: 2025-03-14 Words: 5,000 Chapters: 1/1 Kudos: 42 Hits: 300\nNotes on an Example\nexample_author\nSummary:\nA story.'),
  { title: 'Notes on an Example', author: 'example_author' },
  'a title that starts with "Notes" is not taken for the "Notes:" label',
);

assert.deepEqual(
  parseAo3Screenshot('Stats:\nPublished: 2025-01-02 Words: 100\nKudos: 1 Hits: 2\nChapter 3\nsomeauthor\nSummary:\nText'),
  { title: 'Chapter 3', author: 'someauthor' },
  'a work titled "Chapter 3" is not taken for a chapter heading',
);

assert.deepEqual(
  parseAo3Screenshot('Stats:\nPublished: 2025-01-02 Words: 100\nKudos: 1 Hits: 2\nExample Work Three\nNotes\nSummary:\nText'),
  { title: 'Example Work Three', author: 'Notes' },
  'an author named "Notes" is not taken for the "Notes:" label',
);

// Positions are pixels, as the OCR reports them: { text, left, top, bottom }.
const centeredWorkHeader = [
  { text: 'another example title', left: 220, top: 80, bottom: 150 },
  { text: 'sampleauthor', left: 465, top: 280, bottom: 330 },
  { text: 'Summary:', left: 195, top: 360, bottom: 410 },
];
assert.equal(headerLooksCentered(centeredWorkHeader, 0, 2), true, 'AO3 header: the author starts well right of "Summary:"');

const headerWithVeryLongAuthor = [
  { text: 'An Example', left: 370, top: 80, bottom: 150 },
  { text: 'Title That', left: 330, top: 160, bottom: 230 },
  { text: 'example_author_with_a_long_name', left: 250, top: 280, bottom: 330 },
  { text: 'Summary:', left: 220, top: 360, bottom: 405 },
];
assert.equal(headerLooksCentered(headerWithVeryLongAuthor, 0, 3), true, 'a long author name fills the column, the centered title lines still count');

const leftAlignedNotes = [
  { text: 'Example note', left: 40, top: 20, bottom: 60 },
  { text: 'Example Name', left: 42, top: 70, bottom: 110 },
  { text: 'Summary:', left: 40, top: 120, bottom: 160 },
];
assert.equal(headerLooksCentered(leftAlignedNotes, 0, 2), false, 'a left-aligned note with a "Summary:" line is not an AO3 header');

const headerEndingInChapterHeading = [
  { text: 'Example Work Title Two', left: 280, top: 80, bottom: 150 },
  { text: 'ExampleAuthor42', left: 300, top: 180, bottom: 230 },
  { text: 'Chapter 3: Example', left: 290, top: 300, bottom: 350 },
];
assert.equal(headerLooksCentered(headerEndingInChapterHeading, 0, 2), true, 'a centered chapter heading says nothing about alignment, so it is not judged');

assert.equal(authorWithLookAlikeDigits('ExampleAuthorll'), 'ExampleAuthor11', 'letters that look like 1 at the end of a name become digits');
assert.equal(authorWithLookAlikeDigits('example2Il4'), 'example2114', 'also next to a digit');
assert.equal(authorWithLookAlikeDigits('lilac_Illusion'), null, 'letters inside a name are left alone');
assert.equal(authorWithLookAlikeDigits('sample_authorgg'), 'sample_author99', 'a g at the end of a name is a 9 that hangs below the line');
assert.equal(authorWithLookAlikeDigits('ExampleWriterg1'), 'ExampleWriter91', 'a g next to a digit too');
assert.equal(authorWithLookAlikeDigits('ExampleWritergl'), 'ExampleWriter91', 'a g and a look-alike 1 together');
assert.equal(authorWithLookAlikeDigits('singing_garden'), null, 'a g inside a name is left alone');

// A phone screenshot cut under the author: the big title wraps in the middle of a word,
// and the phone's buttons at the bottom are read as symbols.
const bigTitleSplitMidWord = 'Published: 2026-01-01\nKudos: 12 Bookmarks:\n3 Hits: 456\nExampl\nary work\nto be\nread\nexample_author\n[1 @) <';
assert.deepEqual(
  parseAo3Screenshot(bigTitleSplitMidWord),
  { title: 'Exampl ary work to be read', author: 'example_author' },
  'big title over four short lines, no summary, phone buttons below the author',
);
assert.deepEqual(
  worksToSearchFor(bigTitleSplitMidWord),
  [
    { title: 'Exampl ary work to be read', author: 'example_author' },
    { title: 'Examplary work to be read', author: 'example_author' },
    { title: 'Exampl ary work to be read', author: null },
    { title: 'Examplary work to be read', author: null },
  ],
  'guesses in order: as read, split word glued, each title alone; never more than four',
);
assert.deepEqual(
  worksToSearchFor('Kudos: 12 Hits: 456\nExample Work\nexample_author\nSummary:\nx'),
  [
    { title: 'Example Work', author: 'example_author' },
    { title: 'Example Work', author: null },
    { title: 'Example Work example_author', author: null },
    { title: null, author: 'example_author' },
  ],
  'plain work: as read, title alone, author line taken as title, author alone',
);
assert.deepEqual(
  worksToSearchFor('Kudos: 12 Hits: 456\nExample Work\nExampleAuthorll\nSummary:\nx')[1],
  { title: 'Example Work', author: 'ExampleAuthor11' },
  'second guess reads look-alike letters at the end of the author as digits',
);
assert.deepEqual(
  worksToSearchFor('Kudos: 12 Hits: 456\nExample Work\nexample_song\nSummary:\nx').slice(0, 2),
  [
    { title: 'Example Work', author: 'example_song' },
    { title: 'Example Work', author: 'example_son9' },
  ],
  'a name ending in g is searched as read first: the g read as 9 is only the second guess',
);
assert.deepEqual(worksToSearchFor('a cat photo taken by me'), [], 'no guesses for a non-AO3 image');

// A thin underscore is read as a space. Which of the underscores goes missing changes from
// one read of the same picture to the next.
assert.deepEqual(
  worksToSearchFor('Kudos: 12 Hits: 456\nExample Work\nSample Example_Author\nSummary:\nx'),
  [
    { title: 'Example Work', author: 'Sample_Example_Author' },
    { title: 'Example Work', author: null },
    { title: 'Example Work Sample Example_Author', author: null },
    { title: null, author: 'Sample_Example_Author' },
  ],
  'a space in a user name is an underscore; the "author line was title" guess keeps the line as read',
);
assert.equal(
  parseAo3Screenshot('Kudos: 12 Hits: 456\nExample Work\nPen Name (example_author)\nSummary:\nx').author,
  'Pen Name (example_author)',
  'a pen name shown before the user name keeps its spaces',
);
assert.equal(
  parseAo3Screenshot('Kudos: 12 Hits: 456\nExample Work\nfirst_author, second_author\nSummary:\nx').author,
  'first_author, second_author',
  'two authors keep the space after the comma',
);

// A phone screenshot cut above the title, as one box in a bigger picture: the first line is
// the phone's status bar (signal, clock, battery), read with the colon of the clock missing.
assert.deepEqual(
  parseAo3Screenshot('anil = 114 AM 047%\nan example\ntitle?\nsample_author\nSummary:\nAn example summary.'),
  { title: 'an example title?', author: 'sample_author' },
  'the status bar line above the title is not part of the title',
);
assert.deepEqual(
  parseAo3Screenshot('13:28 all 5G 81\nan example title\nsample_author\nSummary:\nAn example summary.'),
  { title: 'an example title', author: 'sample_author' },
  'a 24-hour clock marks the status bar too',
);
assert.deepEqual(
  parseAo3Screenshot('3:15 AM\nsample_author\nSummary:\nAn example summary.'),
  { title: '3:15 AM', author: 'sample_author' },
  'a clock time is kept when it is the only title line',
);
assert.deepEqual(
  parseAo3Screenshot('Kudos: 12 Hits: 456\nExample at 3:15 AM\nwraps here\nsample_author\nSummary:\nx'),
  { title: 'Example at 3:15 AM wraps here', author: 'sample_author' },
  'a clock time in a title right below the stats box is kept',
);

assert.equal(parseAo3Screenshot('a cat photo taken by me'), null, 'non-AO3 image is ignored');
console.log('ok');

// Listing cut above the stats box: OCR as read from a real screenshot, names made up.
const listingWithoutStats = `EJ) Example Ache by sample teeth ~ 26 Dec 2026
Example Fandom | Another Fandom - All
S Media Types, Example Fandom (TV),
No Archive Warnings Apply, Person A/Person B
Pining, Second Chances, Happy Ending
An example summary that goes on by the sea.`;
assert.deepEqual(
  parseAo3Screenshot(listingWithoutStats),
  { title: 'Example Ache', author: 'sample_teeth' },
  'listing cut above the stats: rating squares and the mark before the date are dropped, the underscore read as a space is put back',
);
assert.equal(
  parseAo3Screenshot('No Archive Warnings Apply\nA walk by the sea\nmore text'),
  null,
  'without a stats box, an undated "by" line is not taken for a listing header',
);

// A phone browser's screen top above the title: clock, the link back to the app the reader
// came from, and the address bar. OCR as read from a real screenshot, names made up.
assert.deepEqual(
  parseAo3Screenshot('09:50 all T @&\n4 Threads\narchiveofourown.org\nExample Holiday,\nPlease Do Call\nsampleauthor\nSummary:\nx'),
  { title: 'Example Holiday, Please Do Call', author: 'sampleauthor' },
  'the address bar and the lines above it are not title',
);
assert.deepEqual(
  parseAo3Screenshot('ERY wl TH\n< Threads\narchiveofourown.org\nExample Holiday\nsampleauthor\nSummary:\nx'),
  { title: 'Example Holiday', author: 'sampleauthor' },
  'the address bar marks the top of the screen even when the clock is misread',
);
assert.equal(
  parseAo3Screenshot('archiveofourown.org\nsampleauthor\nSummary:\nx'),
  null,
  'the address bar is never the title: one line below it is not a title and an author',
);

// A listing on a phone: the header wraps, so the title keeps the date on its line and
// "by Author" comes on the next, after junk from the rating squares. OCR as read from a
// real screenshot, names made up.
const listingWrappedOnPhone = `8:52 THR 48 1
archiveofourown.org
an example time (when it was fine) 8 Dec 2026
= p= by sampleauthorname
- Example Fandom (TV), Another Fandom |
No Archive Warnings Apply, Person A/Person B
An example summary that goes on by the sea.
Language: English Words: 32,962 Chapters: 3/4`;
assert.deepEqual(
  parseAo3Screenshot(listingWrappedOnPhone),
  { title: 'an example time (when it was fine)', author: 'sampleauthorname' },
  'listing header wrapped on a phone: title from the dated line, author from the "by" line',
);
assert.deepEqual(
  parseAo3Screenshot('a long example title that 8 Dec 2026\nwraps here by sampleauthor\nNo Archive Warnings Apply\nKudos: 1 Hits: 2'),
  { title: 'a long example title that wraps here', author: 'sampleauthor' },
  'wrapped listing header: the title goes on before "by" on the second line',
);
assert.deepEqual(
  parseAo3Screenshot('Example Title 8 Dec 2026\nby sampleauthor\nNo Archive Warnings Apply, Person A/Person B'),
  { title: 'Example Title', author: 'sampleauthor' },
  'wrapped listing header cut above the stats, with "by Author" alone on its line',
);
assert.deepEqual(
  parseAo3Screenshot('A Study in Examples by sampleauthor 8 Dec 2026\nNo Archive Warnings Apply\nKudos: 1 Hits: 2'),
  { title: 'A Study in Examples', author: 'sampleauthor' },
  'a title starting with a one-letter word keeps it',
);

// The lock icon in front of a title (ocr.js), on a made-up picture 30 pixels wide and 10 tall:
// the first word's box is filled with the lock's blue, or with the gray of the other words.
function titleLineStartingWith(firstWordColor) {
  const gray = [42, 42, 42];
  const colors = { width: 30, data: new Uint8ClampedArray(30 * 10 * 4).fill(255) };
  const words = [
    { text: 'a', color: firstWordColor, bbox: { x0: 0, y0: 0, x1: 8, y1: 10 } },
    { text: 'Example', color: gray, bbox: { x0: 10, y0: 0, x1: 20, y1: 10 } },
    { text: 'Title', color: gray, bbox: { x0: 22, y0: 0, x1: 30, y1: 10 } },
  ];
  for (const word of words) {
    for (let y = word.bbox.y0; y < word.bbox.y1; y++) {
      for (let x = word.bbox.x0; x < word.bbox.x1; x++) colors.data.set(word.color, (y * colors.width + x) * 4);
    }
  }
  return lineTextWithoutLockIcon({ text: 'a Example Title\n', words }, colors).trim();
}
assert.equal(titleLineStartingWith([20, 10, 190]), 'Example Title', 'a blue lock read as "a" is dropped from the title');
assert.equal(titleLineStartingWith([42, 42, 42]), 'a Example Title', 'a real "a" in the color of the other words stays');

// A phone's status bar far above the title, with made-up line positions. Its clock, "7:28",
// is misread here as it was over a blurred page, so its text does not give it away.
const statusBarThenHeader = [
  { text: '417:28 oF', left: 60, top: 35, bottom: 70 },
  { text: 'Example Title', left: 120, top: 170, bottom: 215 },
  { text: 'sampleauthor', left: 170, top: 235, bottom: 262 },
];
assert.equal(countLinesFarAboveTitle(statusBarThenHeader, 0, 3), 1, 'a line far above the title and author is left out');
assert.equal(countLinesFarAboveTitle(statusBarThenHeader, 0, 2), 0, 'with only two lines, both stay: they can be a title and an author');
const titleOnTwoLinesThenAuthor = [
  { text: 'An Example Title', left: 120, top: 170, bottom: 215 },
  { text: 'That Wraps', left: 150, top: 225, bottom: 270 },
  { text: 'sampleauthor', left: 170, top: 290, bottom: 317 },
];
assert.equal(countLinesFarAboveTitle(titleOnTwoLinesThenAuthor, 0, 3), 0, 'the lines of a wrapped title are close together and all stay');

// Two reads of the same made-up header: which one is closer to a third read?
const firstReadOfHeader = ['I\'ll Borrow', 'An Example', 'sampleauthor'];
assert.equal(countWordsNotShared(['ru Borrow', 'An Example', 'sampleauthor'], firstReadOfHeader), 2, '"ru" is in one read and "I\'ll" in the other');
assert.equal(countWordsNotShared(['I’ll borrow', 'An Example)', 'sampleauthor'], firstReadOfHeader), 0, 'the kind of apostrophe, a bracket and capitals do not count');
assert.equal(countWordsNotShared(['I\'ll Borrow', 'An Example'], firstReadOfHeader), 1, 'a read that lost the author line is not closer');

// A made-up summary beside a photo, as Tesseract returns it: words with boxes and confidence.
const ocrLine = (top, bottom, ...words) => ({ words: words.map(([text, x0, x1, confidence = 96]) => ({ text, confidence, bbox: { x0, y0: top, x1, y1: bottom } })) });
const summaryBesideAPhoto = [
  ocrLine(100, 140, ['Example', 400, 560], ['Title', 580, 680], ['5', 990, 1000, 69]), // two sure words: not enough
  ocrLine(200, 228, ['Sam', 330, 380], ['has', 394, 440], ['spent', 455, 530], ['years', 545, 620], ['fa', 930, 980, 35]),
  ocrLine(243, 271, ['building', 332, 440], ['a', 453, 466], ['made-up', 480, 590], ['career', 600, 690], ['as', 700, 730], ['\\', 999, 1011, 92]),
];
assert.deepEqual(
  findGapBetweenTextLines(summaryBesideAPhoto),
  { top: 228, bottom: 243, textLeft: 332, textRight: 730 },
  'the strip between two summary lines, without the junk read in the photo at their ends',
);
assert.equal(findGapBetweenTextLines(summaryBesideAPhoto.slice(0, 2)), null, 'a title line with two words and one text line: no two lines of text');

assert.equal(
  ao3SearchUrl({ title: 'Don’t Call It (I\'ll Wait) an Example', author: 'example_author' }),
  'https://archiveofourown.org/works/search?work_search%5Btitle%5D=Call+It+Wait%29+an+Example&work_search%5Bcreators%5D=example_author',
  'words with an apostrophe, curly or straight, are left out of the search',
);
assert.equal(ao3SearchUrl({ title: "Don't", author: null }), 'https://archiveofourown.org/works/search?work_search%5Btitle%5D=Don%27t', 'a title of such words only is searched as read');
assert.equal(ao3SearchUrl({ title: null, author: 'example_author' }), 'https://archiveofourown.org/works/search?work_search%5Bcreators%5D=example_author', 'an author alone');
