import { readFileSync } from 'node:fs';
import { importPdfs, openBook, openTablet, readerApi, touchApi, wait } from '../helpers.mjs';

/** Internal storage name of the previous version (only to recreate an old library). */
const PREVIOUS = 'folio';

/** Natural voice: download, offline synthesis and playback. Take-over of a library stored under the previous name. */
export default async function voiceTakeover(ctx) {
  const { check } = ctx;

  // --- Take-over: a library saved by the previous version (old database name) -------------
  {
    const { page, cdp, context } = await openTablet(ctx);
    await page.goto(ctx.base, { waitUntil: 'networkidle0' });
    const pdf = readFileSync(ctx.fixtures.roman).toString('base64');
    // Recreate the previous version's database exactly (Dexie schema v3 = IndexedDB version 30).
    await page.evaluate(
      (b64, name) =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open(name, 30);
          req.onupgradeneeded = () => {
            const d = req.result;
            const books = d.createObjectStore('books', { keyPath: 'id' });
            for (const i of ['title', 'author', 'addedAt', 'lastOpenedAt', 'progress']) books.createIndex(i, i);
            books.createIndex('hash', 'hash', { unique: true });
            books.createIndex('collectionIds', 'collectionIds', { multiEntry: true });
            d.createObjectStore('files', { keyPath: 'bookId' });
            d.createObjectStore('covers', { keyPath: 'bookId' });
            const bm = d.createObjectStore('bookmarks', { keyPath: 'id' });
            bm.createIndex('bookId', 'bookId');
            bm.createIndex('[bookId+page]', ['bookId', 'page']);
            bm.createIndex('createdAt', 'createdAt');
            d.createObjectStore('collections', { keyPath: 'id' }).createIndex('name', 'name');
            const rd = d.createObjectStore('readingDays', { keyPath: ['bookId', 'day'] });
            rd.createIndex('bookId', 'bookId');
            rd.createIndex('day', 'day');
            d.createObjectStore('pageBoxes', { keyPath: ['bookId', 'page'] }).createIndex('bookId', 'bookId');
          };
          req.onsuccess = () => {
            const d = req.result;
            const tx = d.transaction(['books', 'files', 'bookmarks'], 'readwrite');
            const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
            tx.objectStore('books').put({
              id: 'old1', title: 'Alter Roman', author: 'Vorgänger', pageCount: 40, pageAspect: 0.707, currentPage: 12, progress: 0.3,
              addedAt: Date.now() - 1000, lastOpenedAt: Date.now() - 500, hash: 'h-old', fileSize: bytes.length, favorite: true,
              collectionIds: [], readingTimeMs: 3_600_000, reader: { mode: 'single' },
            });
            tx.objectStore('files').put({ bookId: 'old1', blob: new Blob([bytes], { type: 'application/pdf' }) });
            tx.objectStore('bookmarks').put({ id: 'bm1', bookId: 'old1', page: 12, note: 'Wichtig', createdAt: 1 });
            tx.oncomplete = () => {
              d.close();
              localStorage.setItem(`${name}.theme`, 'paper');
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
        }),
      pdf,
      PREVIOUS,
    );
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('a[aria-label="Alter Roman öffnen"]', { timeout: 20000 }).catch(() => {});
    check('take-over: old library appears under the new name', !!(await page.$('a[aria-label="Alter Roman öffnen"]')));
    const after = await page.evaluate(async (name) => ({
      dbs: (await indexedDB.databases()).map((d) => d.name),
      theme: document.documentElement.dataset.theme,
      oldKeys: Object.keys(localStorage).filter((k) => k.startsWith(`${name}.`)).length,
    }), PREVIOUS);
    check('take-over: old storage removed, settings kept', !after.dbs.includes(PREVIOUS) && after.dbs.includes('liesl') && after.theme === 'paper' && after.oldKeys === 0, JSON.stringify(after));
    await openBook(page, 'Alter Roman');
    const r = readerApi(page, touchApi(cdp));
    check('take-over: book opens at its saved page', (await r.pageValue()) === '12', await r.pageValue());
    await context.close();
  }

  // --- Natural voice ------------------------------------------------------------------------
  const { page, cdp, context } = await openTablet(ctx);
  const r = readerApi(page, touchApi(cdp));
  // Count what is actually played through the audio output.
  await page.evaluateOnNewDocument(() => {
    window.__played = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.__played.push(this.buffer ? this.buffer.duration : 0);
      return start.apply(this, args);
    };
  });
  await page.goto(ctx.base, { waitUntil: 'networkidle0' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await importPdfs(page, [ctx.fixtures.roman], '1 Buch importiert');
  await openBook(page, 'Roman der Woche');
  await r.setMode('Einzelseite');
  await r.goTo(3);
  await r.showUi();
  await page.click('button[aria-label="Leseeinstellungen"]');
  await page.waitForSelector('[data-testid="voice-status"]');
  const button = await page.waitForSelector('xpath/.//button[contains(., "Stimme laden")]', { timeout: 5000 });
  const t0 = Date.now();
  await button.click();
  await page.waitForFunction(() => document.querySelector('[data-testid="voice-status"]')?.textContent.includes('Installiert'), { timeout: 120000 });
  const status = await page.$eval('[data-testid="voice-status"]', (e) => e.textContent);
  check('voice: downloads into the device storage', /Installiert · 9\d(,\d)? MB/.test(status), `${status} in ${Date.now() - t0} ms`);
  await page.click('button[aria-label="Leseeinstellungen schließen"]');

  // Fully offline from here on.
  await page.setOfflineMode(true);
  // Chrome fetches the tab icon itself, past the service worker – offline that fails; not the app's doing.
  let iconMisses = 0;
  page.on('requestfailed', (q) => {
    if (q.url().endsWith('/favicon.ico')) iconMisses++;
  });
  await r.showUi();
  const started = Date.now();
  await page.click('button[aria-label="Vorlesen"]');
  await page.waitForFunction(() => window.__played.length > 0, { timeout: 30000 }).catch(() => {});
  const firstSound = Date.now() - started;
  await page.waitForFunction(() => window.__played.length >= 3, { timeout: 30000 }).catch(() => {});
  const played = await page.evaluate(() => window.__played);
  const notice = await page.$eval('[data-testid="reader-notice"]', (e) => e.textContent).catch(() => '');
  check('voice: reads aloud offline with the natural voice', played.length >= 1 && played[0] > 1 && !notice.includes('Systemstimme'), `first sound after ${firstSound} ms, chunks ${played.map((d) => d.toFixed(1)).join(', ')} s`);
  check('voice: continues sentence after sentence', played.length >= 3, String(played.length));
  await page.click('button[aria-label="Vorlesen"]').catch(async () => {
    await r.showUi();
    await page.click('button[aria-label="Vorlesen"]');
  });
  const pressed = await page.$eval('button[aria-label="Vorlesen"]', (b) => b.getAttribute('aria-pressed'));
  check('voice: second tap stops', pressed === 'false', pressed);
  await page.setOfflineMode(false);
  for (let i = 0; i < iconMisses; i++) {
    const at = ctx.errors.findIndex((e) => e.includes('ERR_INTERNET_DISCONNECTED'));
    if (at >= 0) ctx.errors.splice(at, 1);
  }
  await context.close();
}
