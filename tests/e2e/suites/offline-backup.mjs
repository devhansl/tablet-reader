import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { importPdfs, openBook, openTablet, readerApi, touchApi, wait } from '../helpers.mjs';

/** Service worker offline mode, backup and restore into a fresh browser profile. */
export default async function offlineBackup(ctx) {
  const { check } = ctx;
  const downloads = join(ctx.work, 'downloads');
  mkdirSync(downloads, { recursive: true });

  // --- Session 1: offline use and backup ---
  const first = await openTablet(ctx);
  const page = first.page;
  const r = readerApi(page, touchApi(first.cdp));
  await page.goto(ctx.base, { waitUntil: 'networkidle0' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cached = await page.evaluate(async () => {
    let urls = [];
    for (const n of await caches.keys()) urls = urls.concat((await (await caches.open(n)).keys()).map((q) => q.url));
    return { bcmap: urls.filter((u) => u.includes('.bcmap')).length, wasm: urls.filter((u) => u.includes('.wasm')).length, worker: urls.some((u) => u.includes('pdf.worker')) };
  });
  check('pdf.js assets precached for offline use', cached.bcmap > 100 && cached.wasm > 0 && cached.worker, JSON.stringify(cached));

  await importPdfs(page, [ctx.fixtures.roman, ctx.fixtures.atlas], '2 Bücher importiert');
  await openBook(page, 'Roman der Woche');
  await r.setMode('Einzelseite');
  await r.goTo(15);
  await r.showUi();
  await page.click('button[aria-label="Lesezeichen setzen"]');
  await wait(900);
  const readerUrl = page.url();

  await page.setOfflineMode(true);
  await page.goto(ctx.base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('a[aria-label="Roman der Woche öffnen"]', { timeout: 10000 });
  check('offline: library loads', true);
  await page.goto(readerUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-page] canvas', { timeout: 15000 });
  await wait(500);
  check('offline: book opens at the saved page', (await r.pageValue()) === '15');

  await page.goto(`${ctx.base}einstellungen`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text/Datensicherung');
  // Per page: isolated browser contexts ignore the browser-wide download setting.
  await first.cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Sicherung erstellen')).click());
  await page.waitForSelector('text/Sicherung mit 2 Büchern', { timeout: 20000 });
  let file;
  for (let i = 0; i < 40 && !file; i++) {
    await wait(250);
    file = readdirSync(downloads).find((f) => f.endsWith('.liesl'));
  }
  check('backup created offline', !!file, file ?? 'no file');
  await page.setOfflineMode(false);
  await first.context.close();
  if (!file) return;

  // --- Session 2: fresh profile, restore ---
  const second = await openTablet(ctx);
  const p2 = second.page;
  const r2 = readerApi(p2, touchApi(second.cdp));
  await p2.goto(`${ctx.base}einstellungen`, { waitUntil: 'networkidle0' });
  const input = await p2.$('[data-testid="backup-input"]');
  await input.uploadFile(join(downloads, file));
  await p2.waitForSelector('[role="dialog"]');
  await p2.evaluate(() => [...document.querySelectorAll('[role="dialog"] label')].find((l) => l.textContent.includes('ersetzen')).click());
  await p2.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === 'Wiederherstellen').click());
  await p2.waitForSelector('text/Bücher wiederhergestellt', { timeout: 30000 });
  check('restore reports books and bookmarks', !!(await p2.$('text/2 Bücher wiederhergestellt, 1 Lesezeichen, 0 Sammlungen.')));

  await p2.click('a[href$="/lesezeichen"]');
  await p2.waitForSelector('text/Roman der Woche');
  await p2.click('button[aria-label="Seite 15 weiterlesen"]');
  await p2.waitForSelector('[data-page] canvas', { timeout: 20000 });
  await wait(600);
  check('restored book opens at the bookmark', (await r2.pageValue()) === '15');
  await second.context.close();
}
