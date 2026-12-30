#!/usr/bin/env node
/**
 * Renders the 1200x630 Open Graph card (public/og.png) from scripts/og.html.
 * Fonts and the logo are inlined as data URLs so the page can be rendered
 * without a server; the output is a committed static asset.
 *
 * Usage: npm run og
 * Set CHROMIUM_PATH if Chromium is not in a standard location.
 */
import { chromium } from 'playwright-core';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [
  process.env.CHROMIUM_PATH,
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const executablePath = candidates.find((candidate) => existsSync(candidate));

if (!executablePath) {
  console.error('No Chromium/Chrome binary found. Set CHROMIUM_PATH and retry.');
  process.exit(1);
}

const fontFace = (file, family, weight) => {
  const base64 = readFileSync(resolve(root, 'src/assets/fonts', file)).toString('base64');
  return `@font-face { font-family: "${family}"; font-weight: ${weight}; font-style: normal; font-display: block; src: url(data:font/woff2;base64,${base64}) format("woff2"); }`;
};

const fontCss = [
  fontFace('fira-sans-400.woff2', 'Fira Sans', 400),
  fontFace('fira-sans-600.woff2', 'Fira Sans', 600),
  fontFace('fira-sans-700.woff2', 'Fira Sans', 700),
  fontFace('fira-code-400.woff2', 'Fira Code', 400),
  fontFace('fira-code-500.woff2', 'Fira Code', 500),
].join('\n');

const logoMark = readFileSync(resolve(root, 'src/assets/logo-mark.svg')).toString('base64');

let html = readFileSync(resolve(root, 'scripts/og.html'), 'utf8');
html = html.replace('__FONT_FACES__', fontCss).replace('__LOGO_MARK__', `data:image/svg+xml;base64,${logoMark}`);

const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  const output = resolve(root, 'public/og.png');
  await page.screenshot({ path: output, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log('Wrote public/og.png (1200x630)');
} finally {
  await browser.close();
}
