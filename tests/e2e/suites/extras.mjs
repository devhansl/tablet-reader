import { readFileSync } from 'node:fs';
import { openBook, openTablet, readerApi, touchApi, wait } from '../helpers.mjs';

/** Sharing into the app, slider preview, info display, read aloud, daily goal. */
export default async function extras(ctx) {
  const { page, cdp, context } = await openTablet(ctx);
  const r = readerApi(page, touchApi(cdp));
  const { check } = ctx;

  await page.goto(ctx.base, { waitUntil: 'networkidle0' });
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
  check('manifest offers the app in the share menu for PDFs', manifest.share_target?.params?.files?.[0]?.accept?.includes('application/pdf'), JSON.stringify(manifest.share_target));

  // What Android does when a PDF is shared to the installed app: POST to the share action.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'networkidle0' }); // controlled by the service worker now
  const pdf = readFileSync(ctx.fixtures.roman).toString('base64');
  const redirected = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const form = new FormData();
    form.append('pdf', new File([bytes], 'Geteilter Roman.pdf', { type: 'application/pdf' }));
    const res = await fetch('./teilen', { method: 'POST', body: form });
    return res.url;
  }, pdf);
  check('service worker accepts the shared file', redirected.includes('?geteilt'), redirected);
  await page.goto(redirected, { waitUntil: 'networkidle0' });
  await page.waitForSelector('a[aria-label="Roman der Woche öffnen"]', { timeout: 15000 }).catch(() => {});
  check('shared PDF lands in the library', !!(await page.$('a[aria-label="Roman der Woche öffnen"]')));
  check('address cleaned up after import', !page.url().includes('geteilt'), page.url());
  await page.reload({ waitUntil: 'networkidle0' });
  await wait(800);
  const count = await page.$$eval('a[aria-label$="öffnen"]', (as) => as.filter((a) => a.getAttribute('aria-label').includes('Roman der Woche')).length);
  check('imported only once', count === 1, String(count));

  // Reader: slider preview, info display, read aloud button.
  await openBook(page, 'Roman der Woche');
  await r.setMode('Einzelseite');
  await r.showUi();
  const box = await page.$eval('input[aria-label="Seite wählen"]', (e) => {
    const b = e.getBoundingClientRect();
    return { x: b.x, y: b.y + b.height / 2, w: b.width };
  });
  await page.mouse.move(box.x + 4, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.w * 0.5, box.y, { steps: 8 });
  await wait(900);
  const preview = await page.$eval('[data-testid="slider-preview"]', (e) => {
    const c = e.querySelector('canvas');
    if (!c) return { text: e.textContent, ink: 0 };
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let ink = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i] < 100) ink++;
    return { text: e.textContent, ink };
  });
  check('slider shows a rendered page picture while dragging', preview.ink > 20 && /Seite \d+/.test(preview.text), JSON.stringify(preview));
  await page.mouse.up();
  await wait(700);
  const target = Number(await r.pageValue());
  check('releasing jumps to the previewed page', preview.text.includes(`Seite ${target}`), `${preview.text} → ${target}`);

  check('read aloud button present', !!(await page.$('button[aria-label="Vorlesen"]')));

  await page.click('button[aria-label="Leseeinstellungen"]');
  await page.click('input[role="switch"][aria-label="Fortschritt in Prozent"]').catch(async () => {
    await page.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent.includes('Fortschritt in Prozent')).click());
  });
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"]')].find((b) => b.textContent === 'Rechts').click());
  await wait(400);
  const live = await page.evaluate(() => {
    const pill = document.querySelector('[data-testid="info-overlay"]').getBoundingClientRect();
    const panel = document.querySelector('[data-panel] [role="dialog"]').getBoundingClientRect();
    const footer = document.querySelector('footer').getBoundingClientRect();
    const backdrop = getComputedStyle(document.querySelector('[data-testid="panel-backdrop"]')).backgroundColor;
    return { pillRight: pill.right, panelLeft: panel.left, pillBottom: pill.bottom, footerTop: footer.top, backdrop };
  });
  check('info display visible next to the open settings (live)', live.pillRight <= live.panelLeft && live.pillRight > live.panelLeft - 40, JSON.stringify(live));
  check('info display sits above the shown bottom bar', live.pillBottom <= live.footerTop, JSON.stringify(live));
  check('page not darkened behind the reading settings', /rgba\(0, 0, 0, 0\)|transparent/.test(live.backdrop), live.backdrop);
  await page.click('button[aria-label="Leseeinstellungen schließen"]');
  await page.keyboard.press('ArrowRight');
  await wait(600);
  const info = await page.$eval('[data-testid="info-overlay"]', (e) => {
    const b = e.getBoundingClientRect();
    return { text: e.textContent, right: innerWidth - b.right };
  });
  check('info display shows page and percent at the chosen position', /\d+ \/ 40.*%/.test(info.text) && info.right < 30, JSON.stringify(info));

  // Statistics: unit and daily goal.
  await page.goto(`${ctx.base}statistik`, { waitUntil: 'networkidle0' }).catch(() => {});
  await page.waitForSelector('[aria-label="Tagesziel"]', { timeout: 10000 });
  await page.evaluate(() => [...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent === 'Minuten').click());
  await page.click('button[aria-label="Tagesziel erhöhen"]');
  const goal = await page.$eval('[aria-label="Tagesziel"]', (e) => e.textContent);
  check('daily goal adjustable', goal.includes('25 Min.'), goal);
  const tile = await page.evaluate(() => [...document.querySelectorAll('div')].find((d) => d.textContent === 'Lesezeit gesamt')?.nextElementSibling?.textContent);
  check('statistics in the chosen unit', /Minute/.test(tile ?? ''), tile);

  await context.close();
}
