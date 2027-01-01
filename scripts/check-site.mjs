// Checks the build in its folder, under the games site's headers: both pages load
// and play without an error, ask for nothing outside the folder, and keep their
// saves under names of their own. Needs BASE_URL; see "Publishing" in README.md.
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4173/vim-quest/';

const browser = await chromium.launch();
for (const [path, selector] of [['', '#app button'], ['levels.html', '#start-btn']]) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => r.url().startsWith(BASE_URL) || errors.push(`${r.url()} is outside the folder`));
  page.on('requestfailed', (r) => errors.push(`${r.url()} failed`));
  const answer = await page.goto(new URL(path, BASE_URL).href);
  assert.match(answer.headers()['content-security-policy'] ?? '', /default-src 'self'/, 'served with the headers');
  await page.locator(selector).first().waitFor();
  // Into the game, and a move: the glow sets styles, which a policy can limit.
  await page.keyboard.press('Enter');
  await page.keyboard.press('l');
  await page.locator('.glow i').first().waitFor({ state: 'attached' });
  const placed = await page.locator('.glow i').first().evaluate((el) => el.style.left !== '');
  assert.ok(placed, `${path}: the glow is where the player was`);
  const saves = await page.evaluate(() => Object.keys(localStorage));
  assert.deepEqual(saves.filter((key) => !key.startsWith('vim-quest.')), [], 'saves have names of their own');
  assert.deepEqual(errors, [], path);
  console.log(`  ok - /${path} loads and plays without an error`);
  await page.close();
}
await browser.close();
console.log('\nSITE CHECKS PASSED');
