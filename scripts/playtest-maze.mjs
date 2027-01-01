// Walks the maze from the first tile to the last in a real browser: typed on a
// desktop, and tapped on the keys on the screen on phones.
//
// Needs the app running, like playtest.mjs. PICTURES=some/folder also saves
// screenshots along the way.
import { chromium } from 'playwright';
import { shortestWalk } from '../src/maze/way.ts';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173/';
const PICTURES = process.env.PICTURES;
const SIZES = [
  { width: 1280, height: 800 },
  { width: 390, height: 844, touch: true },
  { width: 360, height: 640, touch: true },
  { width: 375, height: 553, touch: true },
  { width: 844, height: 390, touch: true },
];
const WALK = shortestWalk();
const END = 'This is as far as the maze goes';

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + msg);
  console.log('  ok - ' + msg);
}

/** Everything that is wrong with where things are on the screen, as text. */
const layoutProblems = (page) =>
  page.evaluate(() => {
    const problems = [];
    const { scrollWidth, scrollHeight } = document.documentElement;
    if (scrollWidth > innerWidth || scrollHeight > innerHeight) problems.push(`page is ${scrollWidth}x${scrollHeight}`);
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    const board = box('.board');
    const you = box('.cell.player');
    const off = Math.hypot((you.left + you.right - board.left - board.right) / 2, (you.top + you.bottom - board.top - board.bottom) / 2);
    if (off > 3) problems.push(`you are ${Math.round(off)} px from the middle of the picture`);
    const message = document.querySelector('.message');
    if (message.scrollHeight > message.clientHeight + 1) problems.push(`text cut off: ${message.textContent}`);
    for (const key of document.querySelectorAll('.pad-key')) {
      const r = key.getBoundingClientRect();
      if (r.width && (r.height < 44 || r.width < 40 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)) problems.push(`key ${key.textContent} is ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.right)},${Math.round(r.bottom)}`);
    }
    return problems;
  });

/** The same, once the camera has had the time it takes to arrive. */
async function settledProblems(page) {
  let problems = await layoutProblems(page);
  for (let wait = 0; problems.length && wait < 15; wait++) {
    await page.waitForTimeout(100);
    problems = await layoutProblems(page);
  }
  return problems;
}

/** Someone who does not know what to do: the hint, the step back and the room's restart. */
async function beLost(page, press, tap, picture) {
  const message = () => page.locator('.message').textContent();
  const place = () => page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('nvim-trainer-maze:save')).at));
  await page.clock.install();
  await page.goto(new URL('maze.html', BASE_URL).href);
  await tap('#enter');
  await press('l');
  await press('h');
  const before = await place();
  await press('l');
  await press('u');
  assert(before === (await place()), 'u takes back a move');
  await page.clock.fastForward(21_000);
  assert(/^Something new lies/.test(await message()), `after a pause the hint says where to look: ${await message()}`);
  await page.clock.fastForward(25_000);
  assert(/^Press l, 2 times/.test(await message()), `and then what to press: ${await message()}`);
  await picture('hint');
  const problems = await settledProblems(page);
  assert(problems.length === 0, `the hint fits ${problems.join('; ')}`);
  await press('l');
  await press('l');
  for (let i = 0; i < 3; i++) await press('l');
  await tap('#map-btn');
  assert((await page.locator('.map-area').count()) === 1, 'the map lists only where you have been');
  await tap('.map-again');
  assert(before === (await place()), 'the map starts the room again');
}

const browser = await chromium.launch();
try {
  for (const { touch = false, ...viewport } of SIZES) {
    const size = `${viewport.width}x${viewport.height}`;
    console.log(size);
    const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const press = touch
      ? (keys) => page.locator(`.pad-key[data-keys="${keys}"]:visible`).tap()
      : async (keys) => {
          for (const key of keys.split(' ')) await page.keyboard.press(key);
        };
    const picture = (name) => PICTURES && page.screenshot({ path: `${PICTURES}/${size}-${name}.png` });
    const area = () => page.locator('.status .moves').textContent();

    await page.goto(new URL('maze.html', BASE_URL).href);
    await picture('start');
    if (touch) await page.locator('#enter').tap();
    else await page.keyboard.press('Enter');

    const problems = new Set();
    let last = '';
    for (const [i, [id, count, target]] of WALK.entries()) {
      if (count > 1) throw new Error('the walk needs no counts yet');
      await press([...id].join(' '));
      if (id === 'f') {
        if (i > WALK.length - 5) await picture('which-character');
        await press(target);
      }
      if (last !== (last = await area())) {
        await page.waitForTimeout(400);
        await picture(`area-${last.replaceAll(' ', '-')}`);
      }
      if (i === WALK.length >> 1) {
        await page.reload();
        await page.locator('#enter')[touch ? 'tap' : 'click']();
        assert((await area()) === last, `one press goes on where you stood: ${last}`);
      }
      if (i % 5 === 0) for (const problem of await settledProblems(page)) problems.add(problem);
    }
    assert((await page.locator('.message').textContent()).startsWith(END), `${WALK.length} commands lead from the first tile to the last`);
    assert(problems.size === 0, `you stay in the middle, and all text and keys fit ${[...problems].join('; ')}`);
    await page.waitForTimeout(500);
    await picture('end');

    if (touch) await page.locator('#map-btn').tap();
    else await page.keyboard.press('M');
    assert((await page.locator('.map-area').count()) === 7, 'the map shows all seven areas');
    await picture('map');
    const before = await page.evaluate(() => localStorage.getItem('nvim-trainer-maze:save'));
    await page.keyboard.press('l');
    assert(before === (await page.evaluate(() => localStorage.getItem('nvim-trainer-maze:save'))), 'behind the map you stand still');
    const long = page.locator('.map-area', { hasText: 'The Long Hall' });
    await (touch ? long.tap() : long.click());
    assert((await area()) === 'The Long Hall', 'the map takes you back to an area');
    await press('$');
    await page.waitForTimeout(400);
    await picture('trail');
    assert(await page.evaluate(() => Object.keys(localStorage).every((key) => key.startsWith('nvim-trainer-maze:'))), "the levels' progress is left alone");
    await page.evaluate(() => localStorage.clear());
    await beLost(page, press, (selector) => page.locator(selector)[touch ? 'tap' : 'click'](), picture);
    assert(errors.length === 0, `no errors ${errors.join('; ')}`);
    await page.close();
  }
  console.log('maze playtest passed');
} finally {
  await browser.close();
}
