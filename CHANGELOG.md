# Changelog

What changed in each version of AO3 Finder. The version is the one shown in the Chrome Web Store and in `manifest.json`.

## Not released yet

- **Big titles misread after shrinking.** A big title is shrunk before it is read a second time, and the shrinking changed some words: "I’ll Borrow an Example" came out as "ru Borrow an Example" and "a year of examples" as "ayear of examples". When the shrunk read and the first read disagree, the title is now read once more, shrunk less, and the read that agrees more with the first one is used.
- **Titles with an apostrophe.** AO3's search only finds a title with "Don’t" in it when the apostrophe is the same kind as in the work's own title, curly or straight, and a screenshot's read often gets the kind wrong. So the first search could find nothing for a title like "I’ll Borrow an Example". Words with an apostrophe are now left out of the search: AO3 looks for each word on its own, so the rest of the title and the author still find the work. The button shows the whole title as before.
- **Collage cards where "Summary:" is not read.** Next to photos, the text reader sometimes skips the word "Summary:", and the extension used that word to find the AO3 card in a collage, so the picture got no button. The card is now also found from the gap between two lines of its summary.
- **A license.** AO3 Finder is now licensed under the GNU General Public License, version 3 or later. Before, it had no license, which meant nobody was allowed to reuse the code. The license text ships in the store package from the next version on.

## 1.3 (2026-12-11)

- **A lock before the title.** AO3 shows a blue lock before the title of a work that only logged-in users can read. The lock was read as a letter, so the title came out as "a Example Title" and the first search found nothing. The lock is now left out of the title.
- **A phone clock that is misread.** In a full phone screenshot the clock sits above the title, and it was only left out when it read as a time. Over a blurred page "7:28" read as "417:28" or "41728", so those numbers ended up in the title. A line far above the title is now left out whatever it reads as.
- **Faster after a fast scroll.** Every picture that had been on screen was read, in order, even after it scrolled away, so the picture you stopped on waited behind all the ones you passed. A picture that left the screen before its turn is now skipped, and read when it comes back. In a test with six pictures, the button on the last one took 2.6 seconds instead of 12.4.
- **Newer text reader.** Tesseract.js, the library that reads the text in pictures, goes from version 5.1.1 to 7.0.0, the latest. What it reads did not change in any of the test pictures.

## 1.2 (2026-12-11)

### New in the extension

- **"Reading AO3 screenshot…" while you wait.** Working out the title and author takes a few seconds. As soon as a picture looks like an AO3 screenshot, it now shows `⏳ Reading AO3 screenshot…` until the "Find on AO3" button is ready. Before, the picture showed nothing during that time.
- **A small window behind the toolbar icon.** Clicking the AO3 Finder icon in the browser's toolbar did nothing. It now opens a small window with a link to [the AO3 Finder page](https://yukideluxe.github.io/ao3_finder/), which reads screenshots saved on your computer, several at once.

### The extension reads more kinds of pictures

- **Authors shown in a faint color.** On AO3's dark skins the author can be a dim green link on dark gray, and it was not read, so the picture got no button. It now gets one.
- **Grainy collages.** In a collage with film grain over it, the extension was not sure enough that it saw the word "Summary:", so it did not look for the AO3 box and the picture got no button. It now accepts the word when Tesseract is 60% sure of it, down from 80%.
- **Plain JPEG screenshots.** JPEG pictures have a gray smudge around letters. That smudge next to "Summary:" made the extension cut the picture down to that one word, so nothing was found. The whole header is now read.
- **Phone search results whose header wraps.** On a narrow phone, a search result shows the title and date on one line and "by Author" on the next. The title was read as junk such as "p=". Both lines are now read as one header.

### The extension reads titles and authors more accurately

- **A phone address bar above the title.** A full phone screenshot shows the clock and "archiveofourown.org" above the title, and those ended up in the title. The title now starts below the address bar.

## 1.1 (2026-12-10)

### The extension reads more kinds of pictures

- **Collages and decorated cards.** An AO3 work header that is one box among photos or drawings now gets a button. Before, the text around the box got mixed into the title and nothing was found. The box needs to show "Summary:" and have a plain background.
- **Search results cut above the stats.** A screenshot of one search result that stops before "Words:" and "Kudos:" now gets a button, as long as it shows the "Title by Author" line with its date and an archive warning tag such as "No Archive Warnings Apply".

### The extension reads titles and authors more accurately

- **Very big titles.** A short last line of a big title, such as "it)", was read as "1t)". It is now read as written.
- **A phone clock above the title.** When the screenshot shows its own status bar right above the title ("1:14 AM 64%"), the clock no longer ends up in the title.
- **Underscores in author names.** A thin underscore was sometimes read as a space (`sample author` for `sample_author`). AO3 user names have no spaces, so a space in the author is now searched as an underscore. Pen names shown as `Pen Name (user_name)` keep their spaces.
- **A 9 read as a g.** When AO3 finds nothing for an author ending in "g", such as `namegg`, the next search tries it with 9s (`name99`).
- **Rating squares in search results.** The colored squares left of a search result's title were read as junk such as "EJ)" at the start of the title. That junk is now dropped.

### Phone page

These are on [the phone page](https://yukideluxe.github.io/ao3_finder/), not in the extension.

- New: the page itself. Pick screenshots, or drop them on the box, and it reads them on your device and lists the AO3 searches to try. It can also take text from an iPhone Shortcut.
- Tap a screenshot's thumbnail to see it bigger; tap again, or press Escape, to shrink it.
- The page links to the extension in the Chrome Web Store.

## 1.0 (2026-12-08)

First version in the Chrome Web Store.

- Puts a "Find on AO3" button on AO3 screenshots in Threads and Instagram.
- Recognises a work page header (with or without the stats box or "Summary:"), a listing with its stats, and a comment in the author's inbox.
- Reads the picture on your computer. AO3 is only contacted when you click the button.
- When AO3 finds nothing, tries other searches that undo common misreads, at most 4 searches per click. Clicking the same button again asks AO3 nothing.
- Skips GIFs.
