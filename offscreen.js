// Chrome only: the hidden page that reads images for background.js.
import { findAo3Work } from './ocr.js';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== 'ocr-and-search') return;
  findAo3Work(message.imageUrl).then(sendResponse, (error) => {
    console.warn('[AO3 Finder] could not read image', message.imageUrl, error);
    sendResponse(null);
  });
  return true;
});
