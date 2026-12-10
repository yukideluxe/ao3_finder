# Changelog

What changed in each version of AO3 Finder. The version is the one shown in the Chrome Web Store and in `manifest.json`.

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
