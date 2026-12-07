// Chrome only: the hidden page that reads images for background.js.
import { findAo3Work } from './ocr.js';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== 'ocr-and-search') return;
  findAo3Work(message.imageUrl).then(
    (work) => sendResponse({ work }),
    (error) => sendResponse({ error: String(error) }),
  );
  return true;
});
