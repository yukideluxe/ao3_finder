// Every work, author and character below is made up. The line breaks and stats layout
// copy what the OCR produces for real AO3 screenshots.
import assert from 'node:assert/strict';
import { parseAo3Screenshot } from './parse.js';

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
  parseAo3Screenshot('examplecommenter on An example work title that\nwraps here.\n3 days ago\nLoved it'),
  { title: 'An example work title that wraps here.', author: null },
  'comment whose title wraps onto a second line',
);

assert.equal(
  parseAo3Screenshot('Person A on Vacation\nLook at this beach\nSo sunny\nBest trip ever\n2 hours ago'),
  null,
  '"someone on something" without an age right below it gets no button',
);

assert.equal(parseAo3Screenshot('a cat photo taken by me'), null, 'non-AO3 image is ignored');
console.log('ok');
