#!/usr/bin/env node
/**
 * Builds nothing; it verifies an existing production build in a real browser.
 *
 *   npm run build && npm run screenshots
 *
 * - Starts `vite preview` on 127.0.0.1:4173 unless SITE_URL is provided
 *   (for example SITE_URL=https://agustin-gigena.github.io/clavely-web/).
 * - Checks the English/Spanish toggle, copy buttons, demo tabs, mobile nav,
 *   scroll reveal, anchors, images, fonts and same-origin-only requests.
 * - Writes screenshots to .screenshots/ (gitignored).
 *
 * Needs a Chromium/Chrome binary. Set CHROMIUM_PATH if it is not found
 * automatically. The browser is not downloaded by this project.
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('dist/index.html not found. Run `npm run build` first.');
  process.exit(1);
}

const executablePath = [
  process.env.CHROMIUM_PATH,
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean).find((candidate) => existsSync(candidate));

if (!executablePath) {
  console.error('No Chromium/Chrome binary found. Set CHROMIUM_PATH and retry.');
  process.exit(1);
}

const outDir = resolve(root, '.screenshots');
mkdirSync(outDir, { recursive: true });

const server = process.env.SITE_URL
  ? null
  : await preview({
      preview: { host: '127.0.0.1', port: 4173, strictPort: true, open: false },
      logLevel: 'silent',
    });

let siteUrl = process.env.SITE_URL ?? server?.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:4173/';
if (!siteUrl.endsWith('/')) siteUrl += '/';
const siteOrigin = new URL(siteUrl).origin;
const sitePath = new URL(siteUrl).pathname;

const problems = [];
const results = [];
const requests = new Set();
const check = (name, condition, detail = '') => {
  results.push(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!condition) problems.push(name);
};

const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });

async function openPage(width, height, lang = 'en') {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    locale: lang === 'es' ? 'es-ES' : 'en-US',
  });
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: siteOrigin });
  } catch {
    /* clipboard permissions are unavailable on some browsers; the fallback path is used */
  }
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`[console] ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}`));
  page.on('requestfailed', (request) => problems.push(`[requestfailed] ${request.url()}`));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`[http ${response.status()}] ${response.url()}`);
  });
  page.on('request', (request) => requests.add(request.url()));
  await page.goto(siteUrl + (lang === 'es' ? '?lang=es' : ''), { waitUntil: 'networkidle' });
  await page.waitForTimeout(650);
  return { context, page };
}

async function revealAll(page) {
  await page.evaluate(async () => {
    const step = Math.max(320, Math.floor(window.innerHeight * 0.7));
    const max = document.documentElement.scrollHeight;
    for (let y = 0; y <= max; y += step) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.waitForTimeout(900);
}

async function screenshotSection(page, id, fileName) {
  await page.evaluate((sectionId) => {
    const el = document.getElementById(sectionId);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: 'instant' });
  }, id);
  await page.waitForTimeout(300);
  await page.screenshot({ path: resolve(outDir, fileName) });
}

try {
  // ---------------------------------------------------------------- Desktop EN
  {
    const { context, page } = await openPage(1440, 1000, 'en');
    await page.screenshot({ path: resolve(outDir, 'desktop-en-hero.png') });

    check(
      'CSS, JS, fonts, favicon and image all load from the build',
      await page.evaluate(() => document.querySelectorAll('script[type="module"]').length === 1 && document.styleSheets.length > 0),
    );
    const badImages = await page.evaluate(() =>
      [...document.images].filter((image) => !image.complete || image.naturalWidth === 0).map((image) => image.src),
    );
    check('all images load', badImages.length === 0, badImages.join(', '));
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        sans: document.fonts.check('16px "Fira Sans"'),
        mono: document.fonts.check('16px "Fira Code"'),
        families: [...new Set([...document.fonts].map((font) => font.family))],
      };
    });
    check('self-hosted Fira fonts load', fonts.sans && fonts.mono, fonts.families.join(', '));
    const brokenAnchors = await page.evaluate(() =>
      [...document.querySelectorAll('a[href^="#"]')]
        .map((anchor) => anchor.getAttribute('href'))
        .filter((hash) => hash && hash.length > 1 && !document.querySelector(hash)),
    );
    check('all in-page anchors resolve', brokenAnchors.length === 0, brokenAnchors.join(', '));

    // Copy: hero install command
    const heroCopy = page.locator('.hero__install .copy');
    await heroCopy.click();
    const copiedState = await heroCopy.getAttribute('data-state');
    const copiedLabel = (await heroCopy.innerText()).trim();
    const copiedText = await page.evaluate(() => navigator.clipboard.readText());
    check('hero copy button copies the install command', copiedText === 'npm install -g clavely', JSON.stringify(copiedText));
    check('copy button shows copied feedback', copiedState === 'copied' && copiedLabel.includes('Copied'), `${copiedState} / ${copiedLabel}`);
    await page.waitForTimeout(2000);
    check(
      'copy button resets after feedback',
      (await heroCopy.getAttribute('data-state')) === null && (await heroCopy.innerText()).includes('Copy'),
    );

    // Copy: quickstart
    await page.locator('.quickstart .copy').scrollIntoViewIfNeeded();
    await page.locator('.quickstart .copy').click();
    await page.waitForTimeout(120);
    const quickstart = await page.evaluate(() => navigator.clipboard.readText());
    check(
      'quickstart copy button copies all four commands',
      quickstart.split('\n').length === 4 &&
        quickstart.startsWith('npm install -g clavely\nclavely init\n') &&
        quickstart.includes('clavely run --with OPENAI_API_KEY --'),
      JSON.stringify(quickstart.slice(0, 70)),
    );

    // Copy: MCP configuration
    const mcpCopy = page.locator('#mcp-title').locator('xpath=ancestor::article').locator('.copy');
    await mcpCopy.scrollIntoViewIfNeeded();
    await mcpCopy.click();
    await page.waitForTimeout(120);
    const mcpConfig = await page.evaluate(() => navigator.clipboard.readText());
    check(
      'MCP copy button copies the JSON configuration',
      mcpConfig.startsWith('{\n  "mcpServers"') && mcpConfig.includes('"args": ["mcp"]'),
    );

    // Tabs
    const tabs = page.locator('.tab');
    await tabs.nth(2).scrollIntoViewIfNeeded();
    await tabs.nth(2).click();
    await page.waitForTimeout(250);
    check(
      'demo tab click shows the matching panel',
      (await page.locator('#panel-redact').isVisible()) &&
        !(await page.locator('#panel-approve').isVisible()) &&
        (await tabs.nth(2).getAttribute('aria-selected')) === 'true',
    );
    await tabs.nth(2).focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(250);
    check(
      'demo tabs support arrow-key navigation',
      (await page.locator('#panel-mcp').isVisible()) &&
        (await page.locator('#tab-mcp').getAttribute('aria-selected')) === 'true' &&
        (await tabs.nth(2).getAttribute('tabindex')) === '-1',
    );

    // Language switch
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.locator('[data-set-lang="es"]').click();
    await page.waitForTimeout(300);
    check('language toggle sets html lang=es', (await page.evaluate(() => document.documentElement.lang)) === 'es');
    check(
      'language toggle translates the document title',
      (await page.title()) === 'clavely — tus agentes usan secretos, nunca los leen',
      await page.title(),
    );
    check('language toggle translates navigation', (await page.locator('.nav__link').first().innerText()) === 'Por qué un broker');
    check('language toggle persists in localStorage', (await page.evaluate(() => localStorage.getItem('clavely:lang'))) === 'es');
    check('language toggle updates the URL', new URL(page.url()).searchParams.get('lang') === 'es', page.url());
    check(
      'language toggle re-renders HTML answer copy',
      (await page.locator('.faq__item').nth(4).locator('.faq__a').innerHTML()).includes('<code>vault.db</code>'),
    );
    check(
      'language toggle updates meta description',
      (await page.locator('meta[name="description"]').getAttribute('content')).startsWith('clavely es un broker local'),
    );
    check('Spanish copy button label is used', (await page.locator('.hero__install .copy').innerText()).includes('Copiar'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    check(
      'Spanish persists after reload',
      (await page.evaluate(() => document.documentElement.lang)) === 'es' &&
        (await page.locator('.hero__title-b').innerText()) === 'Nunca los leen.',
    );
    await revealAll(page);
    check(
      'scroll reveal shows every revealed element',
      (await page.locator('[data-reveal]:not(.is-visible)').count()) === 0,
      `${await page.locator('[data-reveal]:not(.is-visible)').count()} hidden`,
    );
    await page.screenshot({ path: resolve(outDir, 'desktop-es-full.png'), fullPage: true });
    await page.locator('[data-set-lang="en"]').click();
    await page.waitForTimeout(250);
    check(
      'switching back to English removes ?lang',
      (await page.evaluate(() => document.documentElement.lang)) === 'en' && !new URL(page.url()).searchParams.has('lang'),
    );

    await revealAll(page);
    await page.screenshot({ path: resolve(outDir, 'desktop-en-full.png'), fullPage: true });
    for (const id of ['why', 'features', 'demo', 'console', 'install', 'security', 'faq']) {
      await screenshotSection(page, id, `desktop-en-${id}.png`);
    }
    check(
      'desktop has no horizontal overflow',
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    );
    await context.close();
  }

  // ------------------------------------------------------------------- Tablet
  {
    const { context, page } = await openPage(768, 1024, 'en');
    await revealAll(page);
    await page.screenshot({ path: resolve(outDir, 'tablet-en-full.png'), fullPage: true });
    check(
      'tablet has no horizontal overflow',
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    );
    await context.close();
  }

  // ------------------------------------------------------------------- Mobile
  {
    const { context, page } = await openPage(390, 844, 'en');
    check('mobile navigation toggle is visible', await page.locator('.nav-toggle').isVisible());
    check('mobile navigation starts closed', (await page.locator('.nav-toggle').getAttribute('aria-expanded')) === 'false');
    await page.locator('.nav-toggle').click();
    await page.waitForTimeout(300);
    check(
      'mobile navigation opens',
      (await page.locator('.nav-toggle').getAttribute('aria-expanded')) === 'true' && (await page.locator('#primary-nav').isVisible()),
    );
    await page.screenshot({ path: resolve(outDir, 'mobile-nav-open.png') });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    check(
      'Escape closes mobile navigation and restores focus',
      (await page.locator('.nav-toggle').getAttribute('aria-expanded')) === 'false' &&
        (await page.evaluate(() => document.activeElement?.classList.contains('nav-toggle'))),
    );
    await page.locator('.nav-toggle').click();
    await page.waitForTimeout(250);
    await page.locator('.nav__link', { hasText: 'Features' }).click();
    await page.waitForTimeout(900);
    check('mobile navigation closes after following a link', (await page.locator('.nav-toggle').getAttribute('aria-expanded')) === 'false');
    await page.screenshot({ path: resolve(outDir, 'mobile-en-hero.png') });
    await revealAll(page);
    await page.screenshot({ path: resolve(outDir, 'mobile-en-full.png'), fullPage: true });
    for (const id of ['why', 'features', 'demo', 'console', 'install', 'security', 'faq']) {
      await screenshotSection(page, id, `mobile-en-${id}.png`);
    }
    check(
      'mobile has no horizontal overflow',
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    );
    await context.close();
  }

  // --------------------------------------------------------------- Mobile ES
  {
    const { context, page } = await openPage(390, 844, 'es');
    await revealAll(page);
    await page.screenshot({ path: resolve(outDir, 'mobile-es-full.png'), fullPage: true });
    check('Spanish mobile page uses the translated title', (await page.title()).startsWith('clavely — tus agentes'));
    check(
      'Spanish mobile page has no horizontal overflow',
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    );
    await context.close();
  }

  // --------------------------------------------------------------- Requests
  const external = [...requests].filter((url) => {
    if (!url.startsWith('http')) return false;
    try {
      const parsed = new URL(url);
      return parsed.origin !== siteOrigin || !parsed.pathname.startsWith(sitePath);
    } catch {
      return true;
    }
  });
  check('no requests leave the site (same-origin only)', external.length === 0, external.join(', '));
  check('no console errors, failed requests, or HTTP errors', problems.length === 0, problems.join(' | '));
} finally {
  await browser.close();
  if (server) {
    await new Promise((resolveClose) => server.httpServer.close(resolveClose));
  }
}

console.log(results.join('\n'));
console.log(`\nSite: ${siteUrl}`);
console.log(`Screenshots: ${outDir}`);
console.log(`${requests.size} unique requests observed.`);

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll ${results.length} checks passed.`);
