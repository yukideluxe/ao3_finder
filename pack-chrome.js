// `npm run pack:chrome` builds dist/ao3-finder-chrome-<version>.zip, the file to upload
// to the Chrome Web Store. It holds only what the extension loads, the license (the GPL
// asks that its text travels with every copy), and a manifest without the Firefox-only
// keys (Chrome warns about those).
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const extensionFiles = ['background.js', 'content.js', 'ocr.js', 'parse.js', 'offscreen.html', 'offscreen.js', 'popup.html', 'icons', 'lib', 'LICENSE'];

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/chrome', { recursive: true });
for (const extensionFile of extensionFiles) cpSync(extensionFile, `dist/chrome/${extensionFile}`, { recursive: true });

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
delete manifest.background.scripts;
delete manifest.browser_specific_settings;
writeFileSync('dist/chrome/manifest.json', JSON.stringify(manifest, null, 2));

const zipName = `ao3-finder-chrome-${manifest.version}.zip`;
execFileSync('zip', ['-r', '-q', `../${zipName}`, '.', '-x', '*.DS_Store'], { cwd: 'dist/chrome' });
console.log(`Built dist/${zipName}`);
