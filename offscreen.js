// Chrome only: the hidden page that reads images for background.js.
import { findAo3Work } from './ocr.js';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== 'ocr-and-search') return;
  // This page cannot message a tab itself, so background.js passes the news on to `askedBy`.
  const tellItLooksLikeAo3 = () => {
    const news = { type: 'looks-like-ao3', imageUrl: message.imageUrl, askedBy: message.askedBy };
    chrome.runtime.sendMessage(news).catch(() => {}); // only news: the answer follows either way
  };
  findAo3Work(message.imageUrl, tellItLooksLikeAo3).then(
    (work) => sendResponse({ work }),
    (error) => sendResponse({ error: String(error) }),
  );
  return true;
});
