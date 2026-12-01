import { importPdfs, openBook, openTablet, readerApi, storedReader, touchApi, wait } from '../helpers.mjs';

/** Page zoom, sections, automatic centring, margin removal, page colours. */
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
  await r.setRange('input[aria-label="Seitenzoom"]', 1.8);
  await wait(1500);
  const all = await inkCentres();
  check('"Alle gleich": text sits differently on each page', Math.max(...all.map((c) => c[0])) - Math.min(...all.map((c) => c[0])) > 0.3, fmt(all));

  await page.click('button[aria-label="Ausschnitt verschieben"]');
  await page.waitForSelector('[role="dialog"][aria-label="Ausschnitt"]');
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((b) => b.textContent === 'Automatisch').click());
  await wait(2000);
  const auto = await inkCentres();
  check('"Automatisch": every page centred', centred(auto), fmt(auto));

  // Own adjustment for one page.
  await page.click('[role="dialog"] [role="radio"][aria-checked="true"]');
  await page.click('button[aria-label="Ausschnitt nach rechts"]');
  await page.click('button[aria-label="Ausschnitt nach rechts"]');
  await wait(1200);
  const reader = (await storedReader(page))[0].reader;
  const own = Object.values(reader.pageOffsets ?? {});
  check('single-page adjustment stored', reader.pageAlign === 'auto' && own.length === 1, JSON.stringify(reader.pageOffsets));
  check('adjusted page marked', !!(await page.$('[aria-label="eigene Anpassung"]')));
  await page.keyboard.press('Escape');

  // Remove margins automatically.
  await r.showUi();
  await page.click('button[aria-label="Ränder automatisch entfernen"]');
  await wait(2000);
  const zooms = await page.$$eval('[data-page] canvas', (cs) => cs.filter((c) => c.width > 300).map((c) => Number(c.dataset.zoom)));
  check('margins removed: pages zoomed to their content', zooms.length > 0 && zooms.every((z) => z > 1.4), JSON.stringify(zooms.map((z) => z.toFixed(2))));
  check('zoom shows "Auto"', !!(await page.$('button[aria-label="Seitenzoom automatisch, zurücksetzen"]')));
  const boxes = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open('folio');
        r.onsuccess = () => {
          const q = r.result.transaction('pageBoxes').objectStore('pageBoxes').count();
          q.onsuccess = () => resolve(q.result);
        };
      }),
  );
  check('margin detection stored for next time', boxes >= 4, String(boxes));

  // Page colours.
  await page.click('button[aria-label="Leseeinstellungen"]');
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((b) => b.textContent === 'Sepia').click());
  await r.setRange('input[aria-label="Sepia-Stärke"]', 0.95);
  check('sepia strength applied', (await page.$eval('[data-testid="reader"]', (e) => e.style.getPropertyValue('--sepia'))) === '0.95');
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((b) => b.textContent === 'Nacht').click());
  await r.setRange('input[aria-label="Helligkeit"]', 0.6);
  check('night brightness applied', (await page.$eval('[data-testid="reader"]', (e) => e.style.getPropertyValue('--night'))) === '0.6');

  await context.close();
}
