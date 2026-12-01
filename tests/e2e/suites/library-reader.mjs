import { TABLET_PORTRAIT, importPdfs, openBook, openTablet, readerApi, storedReader, touchApi, wait } from '../helpers.mjs';

/** Import, library views, all reading modes, navigation and saved position. */
export default async function libraryReader(ctx) {
  const { page, cdp, context } = await openTablet(ctx);
  const touch = touchApi(cdp);
  const r = readerApi(page, touch);
  const { check, fixtures } = ctx;

  await page.goto(ctx.base, { waitUntil: 'networkidle0' });
  check('empty library', !!(await page.$('text/Noch keine Bücher')));

  await importPdfs(page, [fixtures.roman, fixtures.atlas, fixtures.romanCopy], '2 Bücher importiert');
  check('duplicate detected', !!(await page.$('text/Bereits vorhanden als „Roman der Woche“')));
  await page.waitForFunction(() => [...document.querySelectorAll('main img')].filter((i) => i.complete && i.naturalWidth > 0).length >= 2, { timeout: 10000 });
  check('covers generated', true);
  await page.click('[aria-label="Listenansicht"]');
  check('list view', !!(await page.$('text/40 S.')));
  await page.click('[aria-label="Rasteransicht"]');

  await openBook(page, 'Roman der Woche');
  const mode = await page.$eval('[aria-label="Ansichtsmodus"] [aria-checked="true"]', (b) => b.getAttribute('aria-label'));
  check('landscape opens double pages', mode === 'Doppelseite', mode);

  await r.setMode('Einzelseite');
  await r.goTo(12);
  check('page input jumps', (await r.pageValue()) === '12');
  const ink = await r.ink();
  check('page rendered with content', ink.length === 1 && ink[0] > 0.01, JSON.stringify(ink));

  await r.setMode('Mehrseitig');
  await page.waitForFunction(() => document.querySelectorAll('[data-page] canvas').length === 4);
  check('multi-page shows 4 pages', true);

  await r.setMode('Fortlaufend');
  await page.waitForSelector('[data-testid="scroll-view"] [data-page] canvas');
  const before = Number(await r.pageValue());
  await page.$eval('[data-testid="scroll-view"]', (el) => el.scrollBy(0, 4000));
  await wait(700);
  check('continuous scrolling advances', Number(await r.pageValue()) > before, `${before} -> ${await r.pageValue()}`);

  await r.showUi();
  await page.click('button[aria-label="Seitenübersicht"]');
  await page.waitForSelector('[role="dialog"][aria-label="Seitenübersicht"] canvas');
  await page.click('button[aria-label="Seite 20"]');
  await wait(1200);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-page] canvas');
  await wait(500);
  const restoredMode = await page.$eval('[aria-label="Ansichtsmodus"] [aria-checked="true"]', (b) => b.getAttribute('aria-label'));
  check('position and mode restored after reload', (await r.pageValue()) === '20' && restoredMode === 'Fortlaufend', `${await r.pageValue()} ${restoredMode}`);

  await r.showUi();
  await page.click('a[aria-label="Zur Bibliothek"]');
  await page.waitForSelector('a[aria-label="Roman der Woche öffnen"]');
  check('progress shown in library', !!(await page.$('text/50 % · S. 20 von 40')));
  check('position stored', (await storedReader(page)).some((b) => b.title === 'Roman der Woche' && b.currentPage === 20));

  await page.setViewport(TABLET_PORTRAIT);
  await wait(300);
  await openBook(page, 'Atlas');
  const portraitMode = await page.$eval('[aria-label="Ansichtsmodus"] [aria-checked="true"]', (b) => b.getAttribute('aria-label'));
  check('portrait opens single pages', portraitMode === 'Einzelseite', portraitMode);

  await context.close();
}
