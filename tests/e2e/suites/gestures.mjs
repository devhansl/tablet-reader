import { TABLET_LANDSCAPE, TABLET_PORTRAIT, importPdfs, openBook, openTablet, readerApi, touchApi, wait } from '../helpers.mjs';

/** Touch gestures and rotation on the emulated Android tablet, plus installability. */
export default async function gestures(ctx) {
  const { page, cdp, context } = await openTablet(ctx);
  const touch = touchApi(cdp);
  const r = readerApi(page, touch);
  const { check } = ctx;
  const pagedScale = async () => {
    const t = await page.$eval('[data-testid="paged-view"] > div', (d) => d.style.transform);
    return Number(/scale\(([\d.]+)\)/.exec(t)?.[1] ?? 1);
  };

  // Installability can only be checked in a normal (non-incognito) browser context.
  const normal = await ctx.browser.newPage();
  await normal.goto(ctx.base, { waitUntil: 'networkidle0' });
  await normal.evaluate(() => navigator.serviceWorker.ready);
  await normal.reload({ waitUntil: 'networkidle0' });
  const install = await (await normal.createCDPSession()).send('Page.getInstallabilityErrors');
  check('installable as app', install.installabilityErrors.length === 0, JSON.stringify(install.installabilityErrors.map((e) => e.errorId)));
  await normal.close();

  await page.goto(ctx.base, { waitUntil: 'networkidle0' });

  await importPdfs(page, [ctx.fixtures.roman], '1 Buch importiert');
  await openBook(page, 'Roman der Woche');
  await r.setMode('Einzelseite');
  await r.goTo(10);

  await touch.tap(1420, 460);
  await wait(400);
  check('tap right edge -> next page', (await r.pageValue()) === '11');
  await touch.tap(60, 460);
  await wait(400);
  check('tap left edge -> previous page', (await r.pageValue()) === '10');
  await touch.drag(1100, 500, 500, 510, 10);
  await wait(500);
  check('swipe left -> next page', (await r.pageValue()) === '11');
  await touch.drag(500, 500, 1100, 505, 10);
  await wait(500);
  check('swipe right -> previous page', (await r.pageValue()) === '10');
  check('toolbars hide while paging', await r.toolbarHidden());
  await touch.tap(740, 460);
  await wait(500);
  check('tap centre shows toolbars', !(await r.toolbarHidden()));

  const widthBefore = await page.$eval('[data-page] canvas', (c) => c.width);
  await touch.pinch(740, 460, 80, 260);
  await wait(900);
  const widthAfter = await page.$eval('[data-page] canvas', (c) => c.width);
  check('pinch zoom', (await pagedScale()) > 2.5, String(await pagedScale()));
  check('sharper re-render after pinch', widthAfter > widthBefore * 2, `${widthBefore} -> ${widthAfter}`);
  await touch.tap(740, 460);
  await wait(80);
  await touch.tap(740, 460);
  await wait(600);
  check('double tap resets zoom', (await pagedScale()) === 1);

  for (const mode of ['Einzelseite', 'Doppelseite', 'Mehrseitig', 'Fortlaufend']) {
    await page.setViewport(TABLET_LANDSCAPE);
    await wait(300);
    await r.setMode(mode);
    await r.goTo(20);
    const landscape = Number(await r.pageValue());
    await page.setViewport(TABLET_PORTRAIT);
    await wait(900);
    const portrait = Number(await r.pageValue());
    const fits = await page.$$eval('[data-page]', (els) =>
      els
        .map((e) => e.getBoundingClientRect())
        .filter((b) => b.width > 0 && b.right > 0 && b.left < innerWidth)
        .every((b) => b.left >= -1 && b.right <= innerWidth + 1),
    );
    check(`rotation keeps position: ${mode}`, Math.abs(portrait - landscape) <= 1 && fits, `${landscape} -> ${portrait}`);
  }
  await page.setViewport(TABLET_LANDSCAPE);
  await wait(600);

  await r.setMode('Fortlaufend');
  await r.goTo(5);
  const top0 = await page.$eval('[data-testid="scroll-view"]', (e) => e.scrollTop);
  for (let i = 0; i < 3; i++) await touch.drag(740, 800, 740, 200, 15);
  await wait(800);
  const top1 = await page.$eval('[data-testid="scroll-view"]', (e) => e.scrollTop);
  check('native touch scrolling', top1 - top0 > 1500, `${Math.round(top1 - top0)} px`);
  // Let the fling settle: page changes during it hide the toolbars again.
  await wait(1500);

  await r.setMode('Doppelseite');
  await page.waitForSelector('[data-testid="flip-view"] [data-page] canvas');
  await r.goTo(10);
  // A short jump is animated: wait until the page turn has finished before swiping.
  await wait(1500);
  const start = Number(await r.pageValue());
  await touch.drag(1200, 500, 600, 505, 6);
  await wait(1100);
  check('flip: quick swipe turns forward', Number(await r.pageValue()) === start + 2, `${start} -> ${await r.pageValue()}`);
  await touch.drag(500, 500, 1100, 505, 6);
  await wait(1100);
  check('flip: quick swipe turns back', Number(await r.pageValue()) === start);
  await touch.drag(1300, 800, 400, 700, 25, 320);
  await wait(1100);
  check('flip: corner drag turns forward', Number(await r.pageValue()) === start + 2);

  await context.close();
}
