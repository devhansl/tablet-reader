// Browser tests against the production build (npm run build first, or use npm run test:e2e).
// Usage: node tests/e2e/run.mjs [suite-name …]
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preview } from 'vite';
import puppeteer from 'puppeteer-core';
import { chromePath } from './helpers.mjs';
import { writeFixtures } from './fixtures.mjs';
import libraryReader from './suites/library-reader.mjs';
import gestures from './suites/gestures.mjs';
import doublePages from './suites/double-pages.mjs';
import pageView from './suites/page-view.mjs';
import comfort from './suites/comfort.mjs';
import offlineBackup from './suites/offline-backup.mjs';
import extras from './suites/extras.mjs';
import voiceTakeover from './suites/voice-takeover.mjs';

const suites = { 'library-reader': libraryReader, gestures, 'double-pages': doublePages, 'page-view': pageView, comfort, 'offline-backup': offlineBackup, extras, 'voice-takeover': voiceTakeover };

if (!existsSync('dist/index.html')) {
  console.error('dist/ fehlt – zuerst "npm run build" ausführen.');
  process.exit(1);
}

const selected = process.argv.slice(2);
const work = mkdtempSync(join(tmpdir(), 'liesl-e2e-'));
const fixtures = writeFixtures(join(work, 'pdf'));
const server = await preview({ logLevel: 'error', preview: { port: 4410, strictPort: false, host: '127.0.0.1' } });
const base = server.resolvedUrls.local[0];
const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true });

let passed = 0;
let failed = 0;
for (const [name, suite] of Object.entries(suites)) {
  if (selected.length && !selected.includes(name)) continue;
  console.log(`\n▶ ${name}`);
  const ctx = {
    browser,
    base,
    fixtures,
    work,
    errors: [],
    check(label, ok, detail = '') {
      if (ok) passed++;
      else failed++;
      console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
    },
  };
  try {
    await suite(ctx);
  } catch (error) {
    failed++;
    console.log(`  FAIL  suite aborted: ${error instanceof Error ? error.message : error}`);
  }
  ctx.check('no console errors', ctx.errors.length === 0, ctx.errors.slice(0, 3).join(' | '));
}

await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));
rmSync(work, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
