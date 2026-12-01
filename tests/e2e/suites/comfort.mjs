import { importPdfs, openBook, openTablet, readerApi, touchApi, wait } from '../helpers.mjs';

/** Bookmarks, search, table of contents, collections, statistics, "always on", continue reading. */
export default async function comfort(ctx) {
  const { page, cdp, context } = await openTablet(ctx);
  const touch = touchApi(cdp);
  const r = readerApi(page, touch);
  const { check } = ctx;
  const clickText = (selector, text) =>
    page.evaluate(
      (sel, t) => {
        const el = [...document.querySelectorAll(sel)].find((e) => e.textContent?.trim() === t);
        if (!el) throw new Error(`not found: ${t}`);
        el.click();
      },
      selector,
      text,
    );

  await page.goto(ctx.base, { waitUntil: 'networkidle0' });
  await importPdfs(page, [ctx.fixtures.roman, ctx.fixtures.atlas], '2 Bücher importiert');

  // Favourite + collection.
  await page.click('button[aria-label="Atlas bearbeiten"]');
  await page.waitForSelector('[role="dialog"]');
  await clickText('[role="dialog"] button', 'Favorit');
  await page.type('input[aria-label="Neue Sammlung für dieses Buch"]', 'Reise');
  await page.keyboard.press('Enter');
  await wait(400);
  await clickText('[role="dialog"] button', 'Abbrechen');
  await wait(300);
  await page.click('[role="radiogroup"][aria-label="Regal"] [role="radio"]:nth-child(2)');
  await wait(300);
  const favourites = await page.$$eval('a[aria-label$="öffnen"]', (a) => a.map((x) => x.getAttribute('aria-label')));
  check('favourites shelf', JSON.stringify(favourites) === '["Atlas öffnen"]', JSON.stringify(favourites));
  check('collection shelf', !!(await page.$('text/Reise')));
  await page.click('[role="radiogroup"][aria-label="Regal"] [role="radio"]:nth-child(1)');

  await openBook(page, 'Roman der Woche');
  await r.setMode('Einzelseite');

  // Search.
  await r.showUi();
  await page.click('button[aria-label="Im Buch suchen"]');
  await page.type('input[aria-label="Im Buch suchen"]', 'schatzkarte');
  await page.keyboard.press('Enter');
  await page.waitForSelector('text/1 Treffer', { timeout: 20000 });
  await clickText('[role="dialog"][aria-label="Suche"] button span', 'S. 23');
  await wait(600);
  check('search finds the word and jumps to its page', (await r.pageValue()) === '23', await r.pageValue());

  // Table of contents.
  await r.showUi();
  await page.click('button[aria-label="Seitenübersicht"]');
  await page.waitForSelector('[aria-label="Ansicht der Übersicht"]');
  await clickText('[aria-label="Ansicht der Übersicht"] [role="radio"]', 'Kapitel');
  await page.waitForSelector('nav[aria-label="Inhaltsverzeichnis"]');
  const chapters = await page.$$eval('nav[aria-label="Inhaltsverzeichnis"] button', (b) => b.map((x) => x.textContent));
  check('table of contents from the PDF', chapters.length === 3, JSON.stringify(chapters));
  await clickText('nav[aria-label="Inhaltsverzeichnis"] button span', 'Kapitel Zwei');
  await wait(600);
  check('chapter jump', (await r.pageValue()) === '10');

  // Bookmark with note.
  await r.showUi();
  await page.click('button[aria-label="Lesezeichen setzen"]');
  await wait(300);
  check('bookmark ribbon', !!(await page.$('[data-testid="bookmark-ribbon"]')));
  await page.click('button[aria-label="Lesezeichen anzeigen"]');
  await page.click('button[aria-label="Seite 10 bearbeiten"]');
  await page.type('textarea[aria-label="Notiz"]', 'Hier beginnt Kapitel zwei.');
  await clickText('[role="dialog"] button', 'Speichern');
  await wait(300);
  await page.click('button[aria-label="Lesezeichen schließen"]');

  // "Always on".
  const alwaysOn = await page.$('button[aria-label="Display immer an"]');
  if (alwaysOn) {
    await alwaysOn.click();
    await wait(200);
    const notice = await page.$eval('[data-testid="reader-notice"]', (e) => e.textContent).catch(() => '');
    check('"Display immer an" explains itself', notice.includes('schaltet beim Lesen nicht ab'), notice);
  }

  // Leave, keep reading in the library, bookmarks overview.
  await r.showUi();
  await page.click('a[aria-label="Zur Bibliothek"]');
  await page.waitForSelector('section[aria-label="Weiterlesen"]');
  check('"Weiterlesen" card for the book in progress', (await page.$eval('section[aria-label="Weiterlesen"]', (s) => s.textContent)).includes('Roman der Woche'));

  await page.click('a[href$="/lesezeichen"]');
  await page.waitForSelector('text/Hier beginnt Kapitel zwei.');
  await page.click('button[aria-label="Seite 10 weiterlesen"]');
  await page.waitForSelector('[data-page] canvas');
  await wait(600);
  check('"Weiterlesen" from the bookmarks opens the page', (await r.pageValue()) === '10');

  await r.showUi();
  await page.click('a[aria-label="Zur Bibliothek"]');
  await page.waitForSelector('nav a[href$="/statistik"]');
  await page.click('nav a[href$="/statistik"]');
  await page.waitForSelector('text/Lesezeit gesamt');
  check('statistics page with reading data', !!(await page.$('svg[role="img"]')));

  await context.close();
}
