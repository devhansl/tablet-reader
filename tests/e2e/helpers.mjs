import { existsSync } from 'node:fs';

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Chrome/Chromium executable: CHROME_PATH or the usual install locations. */
export function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('No Chrome found – set CHROME_PATH.');
  return found;
}

/** A large Android tablet: 2960×1848 px at device pixel ratio 2. */
export const TABLET_LANDSCAPE = { width: 1480, height: 924, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true };
export const TABLET_PORTRAIT = { width: 924, height: 1480, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: false };
// Chrome's reduced user agent on Android (no device model).
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

/** A fresh, isolated browser context (own IndexedDB, service worker) emulating the tablet. */
export async function openTablet(ctx, viewport = TABLET_LANDSCAPE) {
  const context = await ctx.browser.createBrowserContext();
  const page = await context.newPage();
  await page.setUserAgent(ANDROID_UA);
  await page.setViewport(viewport);
  const cdp = await page.createCDPSession();
  page.on('console', (m) => m.type() === 'error' && ctx.errors.push(m.text()));
  page.on('pageerror', (e) => ctx.errors.push(String(e)));
  return { page, cdp, context };
}

/** Multi-touch helpers via the DevTools protocol (real touch events). */
export function touchApi(cdp) {
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  return {
    tap: async (x, y) => {
      await touch('touchStart', [[x, y]]);
      await touch('touchEnd', []);
    },
    drag: async (x1, y1, x2, y2, steps = 12, hold = 0) => {
      await touch('touchStart', [[x1, y1]]);
      if (hold) await wait(hold);
      for (let i = 1; i <= steps; i++) {
        await touch('touchMove', [[x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps]]);
        await wait(16);
      }
      await touch('touchEnd', []);
    },
    pinch: async (cx, cy, from, to, steps = 10) => {
      await touch('touchStart', [
        [cx - from, cy],
        [cx + from, cy],
      ]);
      for (let i = 1; i <= steps; i++) {
        const d = from + ((to - from) * i) / steps;
        await touch('touchMove', [
          [cx - d, cy],
          [cx + d, cy],
        ]);
        await wait(16);
      }
      await touch('touchEnd', []);
    },
  };
}

/** Reader helpers that do not depend on toolbar visibility. */
export function readerApi(page, touch) {
  const api = {
    pageValue: () => page.$eval('input[aria-label="Seitennummer"]', (i) => i.value),
    renderedPages: () => page.$$eval('[data-page]', (els) => els.map((e) => Number(e.dataset.page))),
    toolbarHidden: () => page.$eval('header', (h) => h.getAttribute('aria-hidden') === 'true'),
    showUi: async () => {
      if (await api.toolbarHidden()) {
        await touch.tap(740, 460);
        await wait(600);
      }
    },
    setMode: async (label) => {
      await api.showUi();
      await page.click(`[aria-label="Ansichtsmodus"] [aria-label="${label}"]`);
      await wait(600);
    },
    goTo: async (n) => {
      await api.showUi();
      const input = await page.$('input[aria-label="Seitennummer"]');
      await input.click();
      await input.evaluate((i) => i.select());
      await input.type(String(n));
      await page.keyboard.press('Enter');
      await input.evaluate((i) => i.blur());
      await wait(700);
    },
    setRange: (selector, value) =>
      page.$eval(
        selector,
        (el, v) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v));
          el.dispatchEvent(new Event('input', { bubbles: true }));
        },
        value,
      ),
    /** Share of dark pixels on each rendered page canvas. */
    ink: () =>
      page.$$eval('[data-page] canvas', (cs) =>
        cs
          .filter((c) => c.width > 0)
          .map((c) => {
            const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            let dark = 0;
            for (let i = 0; i < d.length; i += 16) if (d[i] < 128) dark++;
            return dark / (d.length / 16);
          }),
      ),
  };
  return api;
}

/** Imports PDFs through the file input and waits for the result. */
export async function importPdfs(page, files, expectedText) {
  await page.waitForSelector('[data-testid="pdf-input"]');
  const input = await page.$('[data-testid="pdf-input"]');
  await input.uploadFile(...files);
  await page.waitForSelector(`text/${expectedText}`, { timeout: 60000 });
}

export async function openBook(page, title) {
  await page.waitForSelector(`a[aria-label="${title} öffnen"]`);
  await page.click(`a[aria-label="${title} öffnen"]`);
  await page.waitForSelector('[data-page] canvas', { timeout: 30000 });
  await wait(500);
}

/** Reads the stored reader settings of the first book straight from IndexedDB. */
export function storedReader(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open('liesl');
        r.onsuccess = () => {
          const q = r.result.transaction('books').objectStore('books').getAll();
          q.onsuccess = () => resolve(q.result.map((b) => ({ title: b.title, currentPage: b.currentPage, reader: b.reader })));
        };
      }),
  );
}
