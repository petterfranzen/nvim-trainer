// Checks the image as the server runs it: both pages load without an error,
// and every response has the headers it should. Needs BASE_URL.
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:8080/';
const get = (path) => fetch(new URL(path, BASE_URL), { redirect: 'manual' });
const ok = (msg) => console.log('  ok - ' + msg);

const html = await (await get('/')).text();
const asset = html.match(/\/assets\/[^"]+\.js/)[0];

for (const [path, status, cache] of [
  ['/', 200, 'no-cache'],
  ['/levels.html', 200, 'no-cache'],
  ['/share.png', 200, 'no-cache'],
  [asset, 200, 'public, max-age=31536000, immutable'],
  ['/healthz', 200, null],
  // A file that is gone must not be answered with a page, or be remembered.
  ['/assets/gone.js', 404, null],
  ['/gone', 404, null],
]) {
  const answer = await get(path);
  assert.equal(answer.status, status, path);
  assert.equal(answer.headers.get('cache-control'), cache, path);
  const policy = answer.headers.get('content-security-policy') ?? '';
  assert.match(policy, /default-src 'none'/, path);
  assert.doesNotMatch(policy, /unsafe/, path);
  assert.equal(answer.headers.get('x-content-type-options'), 'nosniff', path);
  ok(`${path} answers ${status}, cache: ${cache ?? 'not set'}`);
}

const redirect = await get('/assets');
assert.equal(redirect.headers.get('location'), '/assets/');
ok('a redirect does not name a host or port');

const browser = await chromium.launch();
for (const [path, selector] of [['/', '#app button'], ['/levels.html', '#start-btn']]) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('requestfailed', (r) => errors.push(`${r.url()} failed`));
  await page.goto(new URL(path, BASE_URL).href);
  await page.locator(selector).first().waitFor();
  // Into the game, and a move: the glow sets styles, which the policy limits.
  await page.keyboard.press('Enter');
  await page.keyboard.press('l');
  await page.locator('.glow i').first().waitFor({ state: 'attached' });
  const placed = await page.locator('.glow i').first().evaluate((el) => el.style.left !== '');
  assert.ok(placed, `${path}: the glow is where the player was`);
  assert.deepEqual(errors, [], path);
  ok(`${path} loads and plays without an error`);
  await page.close();
}
await browser.close();
console.log('\nSITE CHECKS PASSED');
