import { importPdfs, openBook, openTablet, readerApi, touchApi, wait } from '../helpers.mjs';

/** Double pages: centred title page, smooth opening, paper look. */
export default async function doublePages(ctx) {
  const { page, cdp, context } = await openTablet(ctx);
  const touch = touchApi(cdp);
  const r = readerApi(page, touch);
  const { check } = ctx;
  // Current (animated) horizontal position of the stage.
  const stageX = () => page.$eval('[data-testid="flip-stage"]', (e) => new DOMMatrix(getComputedStyle(e).transform).m41);

  await page.goto(ctx.base, { waitUntil: 'networkidle0' });
  await importPdfs(page, [ctx.fixtures.roman], '1 Buch importiert');
  await openBook(page, 'Roman der Woche');
  await page.waitForSelector('[data-testid="flip-view"]');
  await wait(600);

  const closed = await stageX();
  check('title page centred', closed < -100, String(Math.round(closed)));
  const sheet = await page.$eval('.flip-sheet', (e) => {
    const b = e.getBoundingClientRect();
    return { left: b.left, width: b.width };
  });
  check('no white sheet next to the title page', Math.abs(sheet.left + sheet.width / 2 - 740) < 30, `${Math.round(sheet.left)}+${Math.round(sheet.width)}`);

  // Opening: the book must already be moving while the title page turns.
  await r.showUi();
  await page.click('button[aria-label="Nächste Seite"]');
  const samples = [];
  for (let i = 0; i < 6; i++) {
    await wait(110);
    samples.push(Math.round(await stageX()));
  }
  await wait(900);
  const open = await stageX();
  const moving = samples.filter((x) => x > closed + 5 && x < open - 5).length;
  check('book moves together with the opening title page', moving >= 2, `${Math.round(closed)} → ${samples.join(' → ')} → ${Math.round(open)}`);
  check('open spread is not shifted', Math.abs(open) < 1 && (await r.pageValue()) === '2', String(open));
  const monotonic = samples.every((x, i) => i === 0 || x >= samples[i - 1]);
  check('no jerk while opening (movement only in one direction)', monotonic, samples.join(' '));

  await r.goTo(40);
  await wait(1200);
  check('single last page centred', (await stageX()) > 100, String(Math.round(await stageX())));

  // No choice between flipping and sliding any more.
  await r.showUi();
  await page.click('button[aria-label="Leseeinstellungen"]');
  check('no "Sliden" option', !(await page.$('text/Sliden')));
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((b) => b.textContent === 'Papier').click());
  await page.click('button[aria-label="Leseeinstellungen schließen"]');
  const after = await page.$eval('[data-page]', (e) => getComputedStyle(e, '::after').mixBlendMode);
  check('paper theme overlays the pages', after === 'multiply', after);

  await context.close();
}
