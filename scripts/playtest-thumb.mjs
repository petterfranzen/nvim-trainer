// Plays all 19 levels on three phone sizes using only the keys on the screen:
// the same solutions as playtest.mjs, tapped instead of typed.
//
// Needs the app running, like playtest.mjs. PICTURES=some/folder also saves a
// screenshot of every level.
import { chromium } from 'playwright';
import { levelSequences } from './solutions.mjs';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173/';
const PICTURES = process.env.PICTURES;
const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 844, height: 390 },
];

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + msg);
  console.log('  ok - ' + msg);
}

/** Groups typed keys into taps: g,g is one key on the screen, and so is <space>,f,f. */
function toTaps(keys) {
  const taps = [];
  for (let i = 0; i < keys.length; i++) {
    const rest = keys.slice(i);
    const isFind = ['f', 't', 'F', 'T'].includes(taps.at(-1));
    if (!isFind && 'gdy'.includes(rest[0]) && rest[0] === rest[1]) taps.push(`${rest[0]} ${rest[1]}`), (i += 1);
    else if (rest[0] === ' ') taps.push('Space f f'), (i += 2);
    else taps.push(rest[0]);
  }
  return taps;
}

/** Everything that is wrong with where things are on the screen, as text. */
const layoutProblems = (page) =>
  page.evaluate(() => {
    const problems = [];
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    const { scrollWidth, scrollHeight } = document.documentElement;
    if (scrollWidth > innerWidth || scrollHeight > innerHeight) problems.push(`page is ${scrollWidth}x${scrollHeight}`);
    const [grid, pad, hud] = [box('.grid'), box('.keypad'), box('#hud')];
    const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    if (overlap(grid, pad) || overlap(grid, hud) || overlap(hud, pad)) problems.push('board, hint and keys overlap');
    for (const [name, r] of Object.entries({ grid, pad, hud })) {
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) problems.push(`${name} leaves the screen`);
    }
    const cell = box('.cell').width;
    if (cell < 14) problems.push(`a tile is only ${cell.toFixed(1)} px`);
    for (const key of document.querySelectorAll('.pad-key')) {
      const r = key.getBoundingClientRect();
      if (r.width && (r.width < 44 || r.height < 44)) problems.push(`key ${key.textContent} is ${r.width}x${r.height}`);
    }
    return problems.join('; ');
  });

async function playthrough(browser, size) {
  const name = `${size.width}x${size.height}`;
  console.log(`== ${name} ==`);
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  const picture = (file) => PICTURES && page.screenshot({ path: `${PICTURES}/${name}-${file}.png` });
  const key = (keys) => page.locator(`.pad-key[data-keys="${keys}"]:visible`);

  await page.goto(BASE_URL);
  assert(await page.locator('.touch-note').isVisible(), 'the start page says a real keyboard is the real way');
  await picture('start');
  await page.tap('#start-btn');

  for (const [i, { title, keys }] of levelSequences.entries()) {
    await page.waitForSelector(`.grid[data-level="${i + 1}"]`);
    await picture(`level-${String(i + 1).padStart(2, '0')}`);
    let problems = await layoutProblems(page);
    const boardSize = async () => JSON.stringify(await page.locator('.grid').boundingBox());
    const sizeAtStart = await boardSize();
    for (const tap of toTaps(keys)) {
      if (/^[1-9]$/.test(tap)) await page.tap('[data-digits]');
      await key(tap).tap();
      if (!problems) {
        problems = await layoutProblems(page);
        if (!problems && (await boardSize()) !== sizeAtStart) problems = 'the board moved';
        if (problems) problems = `after ${tap}: ${problems}`;
      }
      if (tap === 'Space f f' || (i === 17 && tap === 't')) await picture(`level-${i + 1}-after-${tap.replaceAll(' ', '')}`);
    }
    await page.waitForSelector('.overlay-box');
    if (i === 4) await picture('card');
    assert(!problems, `level ${i + 1} (${title}) is finished by thumb and fits${problems ? `: ${problems}` : ''}`);
    await key('Enter').tap();
  }
  assert((await page.locator('.title-progress').textContent()).includes('19/19'), 'all 19 levels are saved as done');

  await page.tap('.level-btn[data-level="0"]');
  const moves = async () => Number((await page.locator('.moves').textContent()).match(/\d+/)[0]);
  const l = await key('l').boundingBox();
  await page.mouse.move(l.x + 10, l.y + 10);
  await page.mouse.down();
  await page.waitForTimeout(900);
  await page.mouse.up();
  const held = await moves();
  assert(held > 2, `holding a walk key keeps walking (${held} moves)`);
  await page.waitForTimeout(300);
  assert((await moves()) === held, 'and lifting the finger stops');

  await page.keyboard.press('h');
  assert(!(await page.locator('.keypad').isVisible()), 'typing on a real keyboard puts the keys away');
  await page.touchscreen.tap(size.width / 2, 100);
  assert(await page.locator('.keypad').isVisible(), 'and touching the screen brings them back');
  assert(errors.length === 0, `no errors on the page ${errors.join('; ')}`);
  await context.close();
}

const browser = await chromium.launch();
try {
  for (const size of SIZES) await playthrough(browser, size);
  console.log('\nALL THUMB CHECKS PASSED');
} catch (err) {
  console.error(err);
  process.exitCode = 1;
}
await browser.close();
