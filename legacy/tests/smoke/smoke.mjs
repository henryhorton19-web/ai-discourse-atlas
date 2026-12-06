// tests/smoke/smoke.mjs
// Optional browser smoke test with Playwright. Not part of `npm test` because it needs a browser.
//
//   npm install --no-save playwright
//   npx playwright install chromium
//   npm run smoke
//
// It starts the dev server, loads the site, checks the main interactions, fails on any console
// error, and saves screenshots to docs/screenshots/.

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const PORT = 5199, URL = `http://localhost:${PORT}/`;
const server = spawn(process.execPath, ['scripts/serve.mjs', 'site'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = msg => { console.error('SMOKE FAILED: ' + msg); server.kill(); process.exit(1); };
mkdirSync('docs/screenshots', { recursive: true });

await sleep(800);
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 880 } });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__atlas !== undefined, null, { timeout: 10000 });
  await sleep(400);

  const study = await page.locator('path.c.study').count();
  if (study < 20) fail(`expected about 25 study countries on the map, found ${study}`);
  if (await page.locator('#banner').isVisible()) fail('the data-check banner is showing; run npm run check');
  await page.screenshot({ path: 'docs/screenshots/landing.png' });

  await page.evaluate(() => window.__atlas.actions.selectCountry('BRA'));
  await sleep(900);
  if ((await page.locator('#sheet h2').textContent()) !== 'Brazil') fail('country sheet did not open for Brazil');
  await page.screenshot({ path: 'docs/screenshots/country-sheet.png' });
  await page.keyboard.press('Escape');

  await page.keyboard.press('[');
  await sleep(600);
  if (!(await page.locator('#sidebar').evaluate(el => el.classList.contains('open')))) fail('sidebar did not open with [');
  for (const tab of ['overview', 'method', 'data', 'findings', 'implications', 'limits', 'about']) {
    await page.click(`.tab[data-tab="${tab}"]`);
    await sleep(300);
    const h2 = await page.locator('#sbContent h2').first().textContent().catch(() => null);
    if (!h2) fail(`tab ${tab} rendered no heading`);
    if (await page.locator('#sbContent .sc-unknown').count()) fail(`tab ${tab} has an unknown shortcode`);
    if (await page.locator('#sbContent h3:has-text("###")').count()) fail(`tab ${tab} has an unrendered heading`);
  }
  await page.click('.tab[data-tab="findings"]');
  await sleep(300);
  await page.screenshot({ path: 'docs/screenshots/sidebar-findings.png' });
  await page.keyboard.press('[');

  await page.keyboard.press('t');
  await sleep(300);
  const rows = await page.locator('#tableview tr.row').count();
  if (rows < 20) fail(`table view shows ${rows} rows`);
  await page.screenshot({ path: 'docs/screenshots/table.png' });
  await page.keyboard.press('Escape');

  // Explore smoke check: open Explore, check wide sidebar, search, and record sheet
  await page.keyboard.press('e');
  await sleep(600);
  const isWide = await page.locator('#sidebar').evaluate(el => el.classList.contains('wide'));
  if (!isWide) fail('Explore did not set wide class on sidebar');
  await page.locator('#exSearchInput').fill('AI');
  await sleep(400);
  const cardCount = await page.locator('.ex-card').count();
  if (cardCount === 0) fail('Explore search returned no cards');
  await page.locator('.ex-card').first().click();
  await sleep(500);
  if (!(await page.evaluate(() => window.__atlas.store.get().record))) fail('record sheet did not open from Explore card click');
  await page.screenshot({ path: 'docs/screenshots/explore-record.png' });
  await page.keyboard.press('Escape'); // close record sheet
  await sleep(300);
  await page.keyboard.press('['); // close sidebar

  // Pulse ambient card check
  await sleep(4000);
  const pulseVisible = await page.locator('.pulse-card').count();
  if (pulseVisible > 0) {
    await page.screenshot({ path: 'docs/screenshots/pulse-card.png' });
  }

  // Reduced motion check
  const reduced = await browser.newPage({ viewport: { width: 1440, height: 880 } });
  await reduced.emulateMedia({ reducedMotion: 'reduce' });
  await reduced.goto(URL);
  await reduced.waitForFunction(() => window.__atlas !== undefined);
  await sleep(600);
  const staticStrip = await reduced.locator('.pulse-static-strip').count();
  if (staticStrip === 0) fail('reduced motion mode did not render static strip');
  await reduced.close();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  mobile.on('pageerror', e => errors.push('mobile: ' + e));
  await mobile.goto(URL);
  await mobile.waitForFunction(() => window.__atlas !== undefined);
  await sleep(500);
  await mobile.screenshot({ path: 'docs/screenshots/mobile.png' });

  if (errors.length) fail('console errors:\n  ' + errors.join('\n  '));
  console.log('Smoke test passed. Screenshots in docs/screenshots/.');
} finally {
  await browser.close();
  server.kill();
}
