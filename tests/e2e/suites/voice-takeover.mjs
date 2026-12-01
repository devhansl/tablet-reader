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
  // Once the service worker serves the page, it is cross-origin isolated: several cores for speech.
  await page.reload({ waitUntil: 'networkidle0' });
  const isolated = await page.evaluate(() => self.crossOriginIsolated);
  check('voice: app is cross-origin isolated via the service worker (several cores)', isolated === true, String(isolated));
  await importPdfs(page, [ctx.fixtures.roman], '1 Buch importiert');
  await openBook(page, 'Roman der Woche');
  await r.setMode('Einzelseite');
  await r.goTo(3);
  await r.showUi();
  await page.click('button[aria-label="Leseeinstellungen"]');
  await page.waitForSelector('[data-testid="voice-list"]');
  const names = await page.$$eval('[data-testid="voice-name"]', (e) => e.map((x) => x.textContent.trim()));
  check('voice: Thorsten (m) and Lila (w) in high quality, plus the system voice', JSON.stringify(names) === JSON.stringify(['Thorsten · männlich', 'Lila · weiblich', 'Systemstimme']), JSON.stringify(names));
  const sample = page.waitForResponse((res) => res.url().includes('voice-samples/lila-high.wav'));
  await page.click('button[aria-label="Probe von Lila hören"]');
  // Audio is fetched in ranges (206) or whole (200).
  const sampleStatus = (await sample).status();
  check('voice: sample can be heard before downloading', [200, 206].includes(sampleStatus), String(sampleStatus));
  await page.click('button[aria-label="Probe von Lila hören"]');

  const t0 = Date.now();
  await page.click('button[aria-label="Lila laden"]');
  await page.waitForSelector('button[aria-label="Lila entfernen"]', { timeout: 180000 });
  const lila = await page.$eval('[data-testid="voice-lila-high"]', (e) => e.textContent);
  const selected = await page.$eval('button[aria-label="Lila verwenden"]', (e) => e.getAttribute('aria-checked'));
  const sizes = await page.$eval('button[aria-label="Thorsten laden"]', (e) => e.textContent);
  check('voice: Lila downloaded (in parts, checked) and selected', lila.includes('Auf dem Gerät') && selected === 'true', `${Date.now() - t0} ms`);
  // The first voice brings the shared runtime (~141 MB in all); further voices only the model (~109 MB).
  const nextSize = Number(/\((\d+) MB\)/.exec(sizes)?.[1]);
  check('voice: next voice needs no second runtime download', nextSize > 100 && nextSize < 120, sizes);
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
  await page.waitForFunction(() => window.__played.length > 0, { timeout: 60000 }).catch(() => {});
  const firstSound = Date.now() - started;
  await page.waitForFunction(() => window.__played.length >= 2, { timeout: 60000 }).catch(() => {});
  const played = await page.evaluate(() => window.__played);
  const notice = await page.$eval('[data-testid="reader-notice"]', (e) => e.textContent).catch(() => '');
  check('voice: Lila reads aloud offline', played.length >= 2 && played[0] > 1 && !notice.includes('Systemstimme'), `first sound after ${firstSound} ms, chunks ${played.map((d) => d.toFixed(1)).join(', ')} s`);

  // Player: pause, resume, ±10 s, seek bar.
  const player = () => page.$eval('[data-testid="read-aloud-player"]', (e) => ({
    position: e.querySelector('input[type=range]').value,
    max: e.querySelector('input[type=range]').max,
    pause: !!e.querySelector('button[aria-label="Vorlesen pausieren"]'),
  }));
  check('voice: player with seek bar over the page', (await player()).pause && Number((await player()).max) > 5, JSON.stringify(await player()));
  await page.click('button[aria-label="Vorlesen pausieren"]');
  await wait(300);
  const paused = await player();
  await wait(1200);
  check('voice: pause holds the position', !paused.pause && (await player()).position === paused.position, JSON.stringify(paused));
  await page.click('button[aria-label="10 Sekunden vor"]');
  await wait(300);
  const forward = (await player()).position;
  check('voice: +10 s moves on', Number(forward) >= Number(paused.position) + 9.5, `${paused.position} → ${forward}`);
  await page.click('button[aria-label="10 Sekunden zurück"]');
  await wait(300);
  const back = (await player()).position;
  check('voice: −10 s goes back', Math.abs(Number(back) - Number(paused.position)) < 0.6, `${forward} → ${back}`);
  const playedBefore = (await page.evaluate(() => window.__played.length));
  await page.click('button[aria-label="Vorlesen fortsetzen"]');
  await page.waitForFunction((n) => window.__played.length > n, { timeout: 30000 }, playedBefore).catch(() => {});
  check('voice: resumes playing', (await page.evaluate(() => window.__played.length)) > playedBefore && (await player()).pause);
  await page.click('button[aria-label="Vorlesen beenden"]');
  check('voice: player closes when reading stops', !(await page.$('[data-testid="read-aloud-player"]')));

  // With the voice already loaded (the usual case: it is prepared after opening a book).
  await wait(3000);
  await r.showUi();
  const count = await page.evaluate(() => window.__played.length);
  const again = Date.now();
  await page.click('button[aria-label="Vorlesen"]');
  await page.waitForFunction((n) => window.__played.length > n, { timeout: 30000 }, count).catch(() => {});
  const warm = Date.now() - again;
  check('voice: starts quickly once the voice is loaded', warm < 2500, `first sound after ${warm} ms`);
  await page.click('button[aria-label="Vorlesen beenden"]');
  await r.showUi();
  await page.click('button[aria-label="Leseeinstellungen"]');
  const engine = await page.$eval('[data-testid="engine-info"]', (e) => e.textContent).catch(() => '');
  check('voice: engine state shown – runs on several cores', /läuft · [2-9] Kerne/.test(engine), engine);
  await page.click('button[aria-label="Leseeinstellungen schließen"]');
  await page.setOfflineMode(false);
  for (let i = 0; i < iconMisses; i++) {
    const at = ctx.errors.findIndex((e) => e.includes('ERR_INTERNET_DISCONNECTED'));
    if (at >= 0) ctx.errors.splice(at, 1);
  }
  await context.close();
}
