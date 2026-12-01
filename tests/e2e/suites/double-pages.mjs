import { importPdfs, openBook, openTablet, readerApi, storedReader, touchApi, wait } from '../helpers.mjs';

/** Double pages: centred title page, page-turn vs. sliding, paper look. */
export default async function doublePages(ctx) {
  const { page, cdp, context } = await openTablet(ctx);
  const touch = touchApi(cdp);
  const r = readerApi(page, touch);
  const { check } = ctx;
  const stageShift = () => page.$eval('[data-testid="flip-stage"]', (e) => Number(/translateX\((-?[\d.]+)px\)/.exec(e.style.transform)?.[1] ?? 0));

  await page.goto(ctx.base, { waitUntil: 'networkidle0' });
  await importPdfs(page, [ctx.fixtures.roman], '1 Buch importiert');
  await openBook(page, 'Roman der Woche');
  await page.waitForSelector('[data-testid="flip-view"]');

  // Title page stands alone: moved half a page to the left, i.e. centred.
  await wait(600);
  check('title page centred', (await stageShift()) < -100, String(await stageShift()));
  const sheet = await page.$eval('.flip-sheet', (e) => {
    const b = e.getBoundingClientRect();
    return { left: b.left, width: b.width };
  });
  check('no white sheet next to the title page', Math.abs(sheet.left + sheet.width / 2 - 740) < 30, `${Math.round(sheet.left)}+${Math.round(sheet.width)}`);

  await touch.tap(1420, 460);
  await wait(1300);
  check('spread after the title page is not shifted', (await stageShift()) === 0 && (await r.pageValue()) === '2');

  await r.goTo(40);
  await wait(800);
  check('single last page centred', (await stageShift()) > 100, String(await stageShift()));

  // Switch to sliding.
  await r.showUi();
  await page.click('button[aria-label="Leseeinstellungen"]');
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((b) => b.textContent === 'Sliden').click());
  await page.click('button[aria-label="Leseeinstellungen schließen"]');
  await page.waitForSelector('[data-testid="paged-view"] [data-page] canvas');
  check('sliding uses the paged view', true);
  await r.goTo(6);
  check('slide: spread 6–7', JSON.stringify(await r.renderedPages()) === '[6,7]', JSON.stringify(await r.renderedPages()));
  await touch.drag(1100, 500, 450, 505, 10);
  await wait(600);
  check('slide: swipe to next spread', JSON.stringify(await r.renderedPages()) === '[8,9]', JSON.stringify(await r.renderedPages()));
  await page.keyboard.press('Home');
  await wait(600);
  const cols = await page.$eval('[data-testid="paged-view"] .grid', (g) => g.style.gridTemplateColumns);
  check('slide: title page alone and centred', JSON.stringify(await r.renderedPages()) === '[1]' && cols.startsWith('repeat(1,'), cols);
  const stored = (await storedReader(page))[0].reader;
  check('transition stored per book', stored.pageTransition === 'slide');

  // Paper look on the pages.
  await r.showUi();
  await page.click('button[aria-label="Leseeinstellungen"]');
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((b) => b.textContent === 'Papier').click());
  await page.click('button[aria-label="Leseeinstellungen schließen"]');
  const after = await page.$eval('[data-page]', (e) => getComputedStyle(e, '::after').mixBlendMode);
  check('paper theme overlays the pages', after === 'multiply', after);

  await context.close();
}
