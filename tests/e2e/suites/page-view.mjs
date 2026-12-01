import { importPdfs, openBook, openTablet, readerApi, storedReader, touchApi, wait } from '../helpers.mjs';

/** Auto-Frame (automatic margin removal) and page colours. */
export default async function pageView(ctx) {
  const { page, cdp, context } = await openTablet(ctx);
  const touch = touchApi(cdp);
  const r = readerApi(page, touch);
  const { check } = ctx;
  // Centre of the dark pixels on each rendered page (fractions of the page box).
  const inkCentres = () =>
    page.$$eval('[data-page] canvas', (cs) =>
      cs
        .filter((c) => c.width > 300)
        .map((c) => {
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let sx = 0;
          let sy = 0;
          let n = 0;
          for (let y = 0; y < c.height; y += 3)
            for (let x = 0; x < c.width; x += 3) {
              const i = (y * c.width + x) * 4;
              if (d[i] < 100) {
                sx += x;
                sy += y;
                n++;
              }
            }
          return n ? [sx / n / c.width, sy / n / c.height] : [0.5, 0.5];
        }),
    );
  const centred = (cs) => cs.length > 0 && cs.every(([x, y]) => Math.abs(x - 0.5) < 0.07 && Math.abs(y - 0.5) < 0.07);
  const fmt = (cs) => cs.map(([x, y]) => `(${x.toFixed(2)},${y.toFixed(2)})`).join(' ');

  await page.goto(ctx.base, { waitUntil: 'networkidle0' });
  await importPdfs(page, [ctx.fixtures.wandering], '1 Buch importiert');
  await openBook(page, 'Wandernder Text');
  await r.setMode('Mehrseitig');
  await wait(800);
  check('no zoom slider or section control any more', !(await page.$('input[aria-label="Seitenzoom"]')) && !(await page.$('button[aria-label="Ausschnitt verschieben"]')));
  const before = await inkCentres();
  check('without Auto-Frame the text wanders from page to page', Math.max(...before.map((c) => c[0])) - Math.min(...before.map((c) => c[0])) > 0.3, fmt(before));

  await page.click('button[aria-label="Auto-Frame"]');
  await wait(2000);
  const notice = await page.$eval('[data-testid="reader-notice"]', (e) => e.textContent).catch(() => '');
  check('Auto-Frame explains itself', notice.includes('Ränder werden entfernt'), notice);
  const zooms = await page.$$eval('[data-page] canvas', (cs) => cs.filter((c) => c.width > 300).map((c) => Number(c.dataset.zoom)));
  check('Auto-Frame zooms every page to its content', zooms.length > 0 && zooms.every((z) => z > 1.4), JSON.stringify(zooms.map((z) => z.toFixed(2))));
  const after = await inkCentres();
  check('Auto-Frame centres the text on every page', centred(after), fmt(after));
  check('Auto-Frame stored per book', (await storedReader(page))[0].reader.pageFit === true);
  const boxes = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const q = indexedDB.open('liesl');
        q.onsuccess = () => {
          const c = q.result.transaction('pageBoxes').objectStore('pageBoxes').count();
          c.onsuccess = () => resolve(c.result);
        };
      }),
  );
  check('margin detection stored for next time', boxes >= 4, String(boxes));

  // Page colours.
  await r.showUi();
  await page.click('button[aria-label="Leseeinstellungen"]');
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((b) => b.textContent === '2 Seiten').click());
  await wait(800);
  check('multi-page: 2 pages', (await r.renderedPages()).length === 2, JSON.stringify(await r.renderedPages()));
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((b) => b.textContent === 'Sepia').click());
  await r.setRange('input[aria-label="Sepia-Stärke"]', 0.95);
  check('sepia strength applied', (await page.$eval('[data-testid="reader"]', (e) => e.style.getPropertyValue('--sepia'))) === '0.95');
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((b) => b.textContent === 'Nacht').click());
  await r.setRange('input[aria-label="Helligkeit"]', 0.6);
  check('night brightness applied', (await page.$eval('[data-testid="reader"]', (e) => e.style.getPropertyValue('--night'))) === '0.6');

  await context.close();
}
