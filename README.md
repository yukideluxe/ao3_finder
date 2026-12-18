# AO3 Finder

A browser extension that spots screenshots of [Archive of Our Own](https://archiveofourown.org) works on social networks and puts a button on them to find the work.

People share AO3 screenshots without a link. AO3 Finder reads the title and author out of the picture, so one click takes you to the work.

![A post with an AO3 screenshot. A red button on the picture says "Find on AO3: An Example Story".](screenshot.png)

**Get it:** [AO3 Finder in the Chrome Web Store](https://chromewebstore.google.com/detail/ao3-finder/dlegbkmioaghaenpdohdpbaeejedmmlm), for screenshots on Instagram and Threads.

**On a phone:** [the AO3 Finder page](https://yukideluxe.github.io/ao3_finder/) reads screenshots you pick, on your device, and gives you the AO3 searches to try.

Unofficial project. Not affiliated with AO3 or the Organization for Transformative Works.

## What it does

1. You scroll past an image on a supported site.
2. The extension reads the text in the image, on your computer. Images are read one at a time. An image that left the screen before its turn is skipped, so after a fast scroll the image you stopped on is read next; a skipped image is read when it comes back on screen. Reading the title and author takes a few seconds, so once the image looks like an AO3 screenshot it shows `⏳ Reading AO3 screenshot…` until they are known.
3. If the image is an AO3 screenshot, a red button appears on its top-left corner: `🔎 Find on AO3: <title>`.
4. You click the button. Only now does the extension ask AO3's search for that title and author.
   - **One work found:** the work opens in a new tab. The button turns into `📖 <title> on AO3`, a direct link.
   - **Several found, or AO3 does not answer within 8 seconds:** the AO3 search page opens in a new tab.
   - **None found:** the text was probably misread, so the extension tries other searches, one at a time, and stops at the first that finds something. One click never sends AO3 more than 4 searches in total, so the last guesses in this list are left out when the earlier ones apply:
     1. the author with look-alike letters read as digits (`namell` becomes `name11`, `namegg` becomes `name99`),
     2. the title with a word that was split across two lines glued back together,
     3. the title alone, in case the author was misread,
     4. the title and the author line together as the title, in case the author is cut off the screenshot,
     5. the author alone, which lists their works.

     If none finds anything, the first search page opens.
   - **Clicking the same button again** opens the same page without asking AO3 again.

**Screenshots saved on your computer:** click the AO3 Finder icon in the browser's toolbar. A small window opens with a link to [the AO3 Finder page](https://yukideluxe.github.io/ao3_finder/), which reads several screenshots at once.

## Where it runs

**Browsers**

| Browser | Works |
|---|---|
| Chrome, and Chrome-based browsers (Edge, Brave, Arc) | Yes |
| Firefox 128 or newer | Yes |
| Safari | No |

**Sites:** Threads and Instagram.

It is meant for places where people post screenshots because links are not allowed or are discouraged. Sites where a post can simply carry the link (Reddit, X/Twitter, Tumblr, Bluesky, Facebook) are left out on purpose.

To add a site, add its address to both `host_permissions` and `content_scripts.matches` in `manifest.json`. If the site serves its images from a different address (a CDN), add that address to `host_permissions` too.

## Which screenshots it recognises

| Screenshot shows | Example |
|---|---|
| Stats box, then title, author and "Summary:" | A full work page header |
| Stats box, then title and author, cut right below the author | No "Summary:" visible |
| Title, author and "Summary:", cut above the title | No stats box visible |
| Title, author, then an "Edit Chapter" button or a "Chapter 5" heading | The author's own view, or a later chapter |
| A listing: "Title by Author", tags, then the stats | Search results or a tag page |
| A listing cut above the stats: "Title by Author" with its date, and an archive warning tag such as "No Archive Warnings Apply" | The top of a search result |
| A comment: "commenter on Title", then "2 hours ago" | The author's comment inbox. The picture must also show the AO3 address bar or the inbox's "Reply" and "Select" buttons. The author is not shown, so the search uses the title only |

The stats box is the block with `Words:`, `Chapters:`, `Kudos:`, `Hits:`, `Bookmarks:`.

It works with AO3's light and dark themes.

The AO3 part can also be one box inside a bigger picture, such as a collage or a card with drawings around it, as long as the box shows "Summary:" and has a plain background. The extension cuts that box out and reads only it.

## Install

**Chrome, and Chrome-based browsers:** install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/ao3-finder/dlegbkmioaghaenpdohdpbaeejedmmlm).

**Firefox, or to run your own copy of the code:** download this folder and load it yourself, as below.

**First, fetch the text reader** (needs [Node.js](https://nodejs.org)):

```bash
npm install
```

This downloads Tesseract and copies the files the extension needs into `lib/`. Without this step the extension loads but never shows a button.

**Chrome (from the folder)**

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this folder.

**Firefox**

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Pick the `manifest.json` file in this folder.

Firefox removes temporary add-ons when it closes, so repeat these steps after a restart. A permanent install needs the extension to be signed by Mozilla.

After changing any file, click the reload button for the extension on the same page, then reload the website.

## Privacy

- Text reading happens on your computer. Images are not uploaded anywhere.
- To read an image, the extension downloads it a second time from the site that serves it.
- AO3 is contacted only when you click a button. Until then the page holds no link to AO3, and an image hosted on AO3 itself is never downloaded. That request uses your AO3 login if you have one, so you see the same results as on the site.
- The extension runs only on the sites listed above.
- Only a real click counts. A web page cannot press the button with its own script.
- An image is downloaded only from the server the page already loaded it from, and never through an address that forwards elsewhere. So a page cannot make the extension contact AO3, or any other address, by listing it as an image.

## Known limits

- **Words with an apostrophe are left out of the AO3 search,** such as "Don’t" or "I'll". AO3 only finds them when the apostrophe is the same kind as in the work's own title, curly or straight, and the read does not tell which it is. The rest of the title and the author still find the work. A title with few other words can match several works; the click then opens the search page.
- **A big title is read up to three times,** at full size and shrunk to two sizes, because each size has its own misreads ("I’ll" as "ru", "a year" as "ayear", "it)" as "1t)"). The two shrunk reads are compared with the full-size one and the closer one is used. When all three misread the same word, the title is wrong.
- **A card in a collage whose "Summary:" is not read** is still found when two lines of its text follow each other and are read clearly. The cost: any picture with a paragraph in a box of its own, AO3 or not, is read a second time.
- **Large decorative title fonts can be misread.** In one test screenshot a word in the title came out as three broken pieces. The button still appears, and when the author was read correctly the click ends on the list of their works.
- **A digit `1` in the middle of an author name can be read as a letter `l`, and a `9` as a `g`.** Only look-alike letters at the end of a name or next to a digit are retried as digits. The title-only search covers the rest.
- **Several underscores in a row in an author name** (`some___name`) come back as one when they are read as a space.
- **A work page with no summary** shows story text right under the author. When the screenshot includes more than 4 lines after the stats box and no "Summary:", it gets no button.
- **A listing header that wraps** is read when it wraps as on a phone: the title and the date on one line, "by Author" on the next. When that first line itself has " by " in it, it is taken for the whole header.
- **Listing screenshots** were only tested with typed text, not with a real screenshot.
- **Other pictures can still get a button** when they look like a work page: a centered title and name above a "Summary:" line, or two lines above a "Chapter 1" heading, such as a book's title page.
- **A comment cut down to just the comment** gets no button, because nothing in it says AO3.
- **A work whose title is "Chapter 1: something"** is taken for a chapter heading when the stats box is cut off.
- **The blue lock before a restricted work's title** is left out of the title on a work page. Next to a search result's title it is still read as a letter.
- **Full phone screenshots cut above the title** show the top of the phone's screen above the title. The address bar and everything above it are left out when the address reads as `archiveofourown.org`. Without an address bar, the line with the phone's clock is left out when it sits far above the title and the author (further than the height of a line), or when the clock is read as a time, such as `1:14 AM` or `13:28`.
- **Images inside embedded frames** are skipped.
- **English only.** The text reader ships with English data.
- **Not tested on the real social sites yet.** It was tested on a local page that imitates a feed: small thumbnails, posts that are removed and rebuilt, images that load late.
- In Chrome, the automated test browser was refused by AO3 as a robot, so the "one work found" step was only confirmed in Firefox.

When something fails, the browser console shows a message starting with `[AO3 Finder]`.

## How it works

| File | Job |
|---|---|
| `manifest.json` | Tells the browser which file does what, and which sites the extension may run on. |
| `content.js` | Runs inside the web page. Watches images as they scroll into view, asks for them to be read, and adds the button. |
| `background.js` | Gets each image read, and on click asks AO3 and opens the tab. |
| `ocr.js` | Downloads an image and reads its text with Tesseract. |
| `offscreen.html`, `offscreen.js` | Chrome only. A hidden page that runs `ocr.js`. |
| `popup.html` | The small window behind the toolbar icon. It links to the AO3 Finder page. |
| `parse.js` | Decides from the text whether the image is an AO3 screenshot, and picks out the title and author. |
| `index.html` | A web page, not part of the extension, published to GitHub Pages by `.github/workflows/pages.yml`. Pick one or more screenshots and it reads them on the device with `ocr.js`, then lists AO3 searches to try for each. It also takes text already read, as `?text=<the text>`, for an iPhone Shortcut. |
| `parse.test.js` | Tests for `parse.js`. The works and authors in it are made up; the layout copies real screenshots. |
| `lib/` | Tesseract, the program that turns pictures of letters into text. Not in git: `npm install` fills it. |
| `copy-ocr-files.js` | Runs after `npm install` and copies the Tesseract files from `node_modules/` into `lib/`. |
| `package.json` | Lists the exact Tesseract versions to download. |
| `icons/` | The extension icon. `icon.svg` is the drawing, the `.png` files are made from it. |

Chrome and Firefox differ in one place. Chrome runs `background.js` as a service worker, which cannot run Tesseract, so the reading is handed to the hidden offscreen page. Firefox runs `background.js` as a normal hidden page, so the reading happens there directly. `background.js` picks the right path by checking whether `chrome.offscreen` exists.

Details worth knowing:

- Feeds show small thumbnails. The extension reads the largest copy listed in the image's `srcset`, so the letters are sharp enough.
- Feeds delete a post when it scrolls away and rebuild it later. Answers are remembered per image address, so the rebuilt post gets its button back without reading the image again.
- Images smaller than 100 pixels on either side are skipped. So are images shown smaller than 80 pixels on the page, which skips profile pictures.
- An image is read only after it has stayed on screen for 0.4 seconds, so a fast scroll does not queue up everything that flew past.
- A second click while AO3 is answering is ignored.
- Each AO3-looking image is read twice: once whole, then only the strip that holds the title and author. Read as part of the whole image, the text reader sometimes skips a big title line. Other images are read once.
- A button exists only while its image is on screen. It is removed when the image scrolls away, is hidden or is deleted (for example when an enlarged image is closed), and comes back when the image does.
- An image that could not be read (for example a failed download) is tried again the next time it comes on screen.

## Development

Run the parser tests:

```bash
npm test
```

To handle a new kind of screenshot, add its text to `parse.test.js` first, then change `parse.js` until the test passes. Use made-up titles and authors in the tests, not real works.

To update Tesseract, change the version in `package.json` and run `npm install` again.

Build the zip for the Chrome Web Store:

```bash
npm run pack:chrome
```

This writes `dist/ao3-finder-chrome-<version>.zip` with only the files the extension loads, this project's license and Tesseract's licence texts, and a manifest without the Firefox-only keys. The privacy policy the store asks for is [PRIVACY.md](PRIVACY.md).

## Credits

- Text reading by [Tesseract.js](https://github.com/naptha/tesseract.js) 7.0.0 and tesseract.js-core 7.0.0, with English data from `@tesseract.js-data/eng`. All Apache-2.0 licensed and downloaded by `npm install`.
- "Archive of Our Own" and "AO3" belong to the Organization for Transformative Works. The icon uses plain "AO3" lettering, not the official logo.

## License

Copyright (C) 2026 Julia López

AO3 Finder is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

AO3 Finder is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

The full text is in [LICENSE](LICENSE). In short: you may use, copy and change AO3 Finder, and if you hand out a changed copy you must share its source under the same license.

Tesseract keeps its own license, Apache-2.0, which the GPL version 3 allows alongside it. Its license texts are copied into `lib/` and into the store package.
