import { readFileSync } from 'node:fs';
import { importPdfs, openBook, openTablet, readerApi, touchApi, wait } from '../helpers.mjs';

/** Internal storage name of the previous version (only to recreate an old library). */
const PREVIOUS = 'folio';

/** Take-over of a library stored under the previous name; reading aloud with the player. */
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

  // --- Reading aloud (system voice, simulated) and the player ------------------------------
  const { page, cdp, context } = await openTablet(ctx);
  const r = readerApi(page, touchApi(cdp));
  // The device's speech output, simulated: speaks ~40 characters per second, in a real queue.
  await page.evaluateOnNewDocument(() => {
    const queue = [];
    let timer = 0;
    window.__spoken = [];
    const next = () => {
      const u = queue[0];
      if (!u) return;
      window.__spoken.push(u.text);
      u.onstart?.();
      timer = setTimeout(() => {
        queue.shift();
        u.onend?.();
        next();
      }, u.text.length * 25);
    };
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'de-DE', localService: true }],
        speak: (u) => {
          queue.push(u);
          if (queue.length === 1) next();
        },
        cancel: () => {
          clearTimeout(timer);
          const dropped = queue.splice(0);
          for (const u of dropped) u.onerror?.({ error: 'interrupted' });
        },
      },
    });
  });
  await page.goto(ctx.base, { waitUntil: 'networkidle0' });
  await importPdfs(page, [ctx.fixtures.roman], '1 Buch importiert');
  await openBook(page, 'Roman der Woche');
  await r.setMode('Einzelseite');
  await r.goTo(3);
  await r.showUi();
  await page.click('button[aria-label="Leseeinstellungen"]');
  const settings = await page.$eval('#voice-heading', (e) => e.parentElement.textContent);
  check('read aloud settings: speaking speed only, no voice downloads', settings.includes('Sprechtempo') && !/Thorsten|Lila|laden/i.test(settings), settings.slice(0, 80));
  await page.click('button[aria-label="Leseeinstellungen schließen"]');

  await r.showUi();
  await page.click('button[aria-label="Vorlesen"]');
  await page.waitForSelector('[data-testid="read-aloud-player"] button[aria-label="Vorlesen pausieren"]', { timeout: 10000 });
  await page.waitForFunction(() => window.__spoken.length >= 2, { timeout: 15000 }).catch(() => {});
  const spoken = await page.evaluate(() => window.__spoken.slice());
  check('reads page 3 with the system voice, sentence after sentence without restarts', spoken.length >= 2 && spoken[0].startsWith('Seite 3, Zeile 1'), spoken.slice(0, 3).join(' | '));

  const player = () =>
    page.$eval('[data-testid="read-aloud-player"]', (e) => ({
      position: Number(e.querySelector('input[type=range]').value),
      max: Number(e.querySelector('input[type=range]').max),
      playing: !!e.querySelector('button[aria-label="Vorlesen pausieren"]'),
    }));
  await page.click('button[aria-label="Vorlesen pausieren"]');
  const paused = await player();
  await wait(800);
  check('pause holds the position', !paused.playing && (await player()).position === paused.position, JSON.stringify(paused));
  await page.click('button[aria-label="10 Sekunden vor"]');
  const forward = await player();
  check('+10 s moves on', forward.position >= paused.position + 9.5, `${paused.position} → ${forward.position}`);
  await page.click('button[aria-label="Vorlesen fortsetzen"]');
  await wait(500);

  // Seeking like on the tablet: the slider moves, but no release event (pointerup) arrives.
  const target = Math.round((await player()).max * 0.7);
  const before = await page.evaluate(() => window.__spoken.length);
  await page.$eval(
    '[data-testid="read-aloud-player"] input[type=range]',
    (input, value) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    target,
  );
  await wait(1500);
  const afterSeek = await player();
  const jumped = await page.evaluate((n) => window.__spoken.slice(n), before);
  check('seeking without a release still jumps there (no stuck bar)', jumped.length > 0 && afterSeek.position >= target - 1, `target ${target}, now ${afterSeek.position.toFixed(1)}, speaking “${jumped[0]?.slice(0, 30)}”`);
  await wait(1500);
  check('the bar follows the voice after seeking', (await player()).position > afterSeek.position, `${afterSeek.position.toFixed(1)} → ${(await player()).position.toFixed(1)}`);

  await page.click('button[aria-label="Vorlesen beenden"]');
  check('player closes when reading stops', !(await page.$('[data-testid="read-aloud-player"]')));
  await context.close();
}
