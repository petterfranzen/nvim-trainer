// Plays all 19 levels on five phone sizes using only the keys on the screen:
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
  // Small phones with the browser's bars showing.
  { width: 375, height: 553 },
  { width: 667, height: 331 },
];
/** More sizes for the checks that nothing is pressed by accident. */
const MORE_SIZES = [
  { width: 320, height: 568 },
  { width: 412, height: 915 },
  { width: 430, height: 932 },
  { width: 568, height: 320 },
  { width: 932, height: 430 },
];
const PROGRESS_KEY = 'nvim-trainer:progress';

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
    const [grid, pad, hud] = [box('.board'), box('.keypad'), box('#hud')];
    const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    if (overlap(grid, pad) || overlap(grid, hud) || overlap(hud, pad)) problems.push('board, hint and keys overlap');
    for (const [name, r] of Object.entries({ grid, pad, hud })) {
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) problems.push(`${name} leaves the screen`);
    }
    const cell = box('.cell').width;
    if (cell < 18) problems.push(`a tile is only ${cell.toFixed(1)} px`);
    const player = box('.player');
    if (player.left < grid.left - 1 || player.right > grid.right + 1 || player.top < grid.top - 1 || player.bottom > grid.bottom + 1) {
      problems.push('the player is out of sight');
    }
    const rows = Math.min(7, document.querySelectorAll('.cell').length / getComputedStyle(document.querySelector('.grid')).getPropertyValue('--cols'));
    if (grid.height < rows * cell - 1) problems.push(`only ${(grid.height / cell).toFixed(1)} rows in sight`);
    for (const key of document.querySelectorAll('.pad-key')) {
      const r = key.getBoundingClientRect();
      if (r.width && (r.width < 44 || r.height < 44)) problems.push(`key ${key.textContent} is ${r.width}x${r.height}`);
    }
    return problems.join('; ');
  });

/** The board glides after the player, so give it a moment before complaining. */
async function settledLayout(page) {
  let problems = await layoutProblems(page);
  for (let i = 0; problems && i < 20; i++) {
    await page.waitForTimeout(50);
    problems = await layoutProblems(page);
  }
  return problems;
}

async function playthrough(browser, size) {
  const name = `${size.width}x${size.height}`;
  console.log(`== ${name} ==`);
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  const picture = (file) => PICTURES && page.screenshot({ path: `${PICTURES}/${name}-${file}.png` });
  const key = (keys) => page.locator(`.pad-key[data-keys="${keys}"]:visible`);

  await page.goto(new URL('levels.html', BASE_URL).href);
  assert(await page.locator('.touch-note').isVisible(), 'the start page says a real keyboard is the real way');
  await picture('start');
  await page.tap('#start-btn');

  for (const [i, { title, keys }] of levelSequences.entries()) {
    await page.waitForSelector(`.grid[data-level="${i + 1}"]`);
    await picture(`level-${String(i + 1).padStart(2, '0')}`);
    let problems = await settledLayout(page);
    let lastTap;
    const boardSize = async () => JSON.stringify(await page.locator('.board').boundingBox());
    const sizeAtStart = await boardSize();
    for (const tap of toTaps(keys)) {
      if (/^[1-9]$/.test(tap)) {
        await page.tap('[data-digits]');
        problems ||= (await boardSize()) !== sizeAtStart && 'the board moved for the numbers';
      }
      if (i === 0) {
        const r = await key(tap).boundingBox();
        lastTap = [r.x + r.width / 2, r.y + r.height / 2];
      }
      await key(tap).tap();
      if (!problems) {
        problems = await settledLayout(page);
        if (!problems && (await boardSize()) !== sizeAtStart) problems = 'the board moved';
        if (problems) problems = `after ${tap}: ${problems}`;
      }
      if (tap === 'Space f f' || (i === 17 && tap === 't')) await picture(`level-${i + 1}-after-${tap.replaceAll(' ', '')}`);
    }
    await page.waitForSelector('.overlay-box');
    if (i === 0) {
      // One tap too many, on the spot of the last one.
      await page.touchscreen.tap(...lastTap);
      await page.waitForTimeout(150);
      assert(await page.locator('.overlay-box').isVisible(), 'one tap too many does not skip the level card');
    }
    if (i === 4) await picture('card');
    assert(!problems, `level ${i + 1} (${title}) is finished by thumb and fits${problems ? `: ${problems}` : ''}`);
    await key('Enter').tap();
  }
  assert((await page.locator('.title-progress').textContent()).includes('19/19'), 'all 19 levels are saved as done');

  for (const level of [9, 10, 17, 18]) {
    await page.tap(`.level-btn[data-level="${level - 1}"]`);
    await page.waitForSelector(`.grid[data-level="${level}"]`);
    let problems = await settledLayout(page);
    // What does not fit has to say so.
    const silent = await page.evaluate(() => {
      const goesOn = (frame, scroller) => {
        const { scrollTop, scrollHeight, clientHeight } = document.querySelector(scroller);
        const hidden = scrollTop + clientHeight < scrollHeight - 2;
        return hidden === document.querySelector(frame).dataset.more.split(' ').includes('down');
      };
      return goesOn('#hud', '.hint') && goesOn('.frame', '.board') ? '' : 'a hint or board goes on and does not say so';
    });
    problems ||= silent;
    await picture(`replay-${level}`);
    assert(!problems, `level ${level} replayed with every key fits${problems ? `: ${problems}` : ''}`);
    await page.tap('#levels-btn');
  }

  await page.tap('.level-btn[data-level="0"]');
  const boardBox = async () => JSON.stringify(await page.locator('.board').boundingBox());
  const before = await boardBox();
  await page.tap('[data-digits]');
  assert((await boardBox()) === before, 'the numbers do not move the board');
  await key('5').tap();
  assert((await page.locator('.buffer').textContent()) === '5', 'a count shows in the status line');
  await key('Escape').tap();
  assert((await page.locator('.buffer').textContent()) === '', 'and Esc, in sight, cancels it');

  // The way a screen reader presses keys: a click without a pointer.
  await key('f').evaluate((button) => button.click());
  assert((await page.locator('#keypad-note').textContent()) !== '', 'a find says what it waits for');
  const focused = () => page.evaluate(() => document.activeElement.dataset.keys ?? document.activeElement.tagName);
  assert((await focused()) !== 'BODY', 'focus stays on the keys when they change');
  await page.keyboard.press('Space');
  assert((await page.locator('#keypad-note').textContent()) === '', 'Space presses the focused key');

  // Level 5 starts on a row long enough to still be walking when the finger lifts.
  await page.tap('#levels-btn');
  await page.tap('.level-btn[data-level="4"]');
  const moves = async () => Number((await page.locator('.moves').textContent()).match(/\d+/)[0]);
  const l = await key('l').boundingBox();
  await page.mouse.move(l.x + 10, l.y + 10);
  await page.mouse.down();
  await page.waitForTimeout(900);
  await page.mouse.up();
  const held = await moves();
  assert(held > 2 && held < 8, `holding a walk key keeps walking (${held} moves)`);
  await page.waitForTimeout(300);
  assert((await moves()) === held, 'and lifting the finger stops');

  await page.keyboard.press('h');
  assert(!(await page.locator('.keypad').isVisible()), 'typing on a real keyboard puts the keys away');
  await page.touchscreen.tap(size.width / 2, 100);
  assert(await page.locator('.keypad').isVisible(), 'and touching the screen brings them back');
  assert(errors.length === 0, `no errors on the page ${errors.join('; ')}`);
  await context.close();
}

/**
 * A key acts when the finger lands, so the start page can appear under a
 * finger that has yet to lift. Whatever is there must not be pressed, wherever
 * on Enter the finger was, and nothing erases progress in one go.
 */
async function strayTaps(browser, size) {
  const name = `${size.width}x${size.height}`;
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).completed.length, PROGRESS_KEY);
  const onStartPage = () => page.locator('.title-screen').isVisible();
  const focusedId = () => page.evaluate(() => document.activeElement.id);
  await page.goto(new URL('levels.html', BASE_URL).href);
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ highestUnlocked: 18, completed: [...Array(19).keys()] })), PROGRESS_KEY);
  await page.reload();

  const wrong = [];
  for (const across of [0.02, 0.25, 0.6, 0.98]) {
    for (const down of [0.05, 0.5]) {
      await page.tap('.level-btn[data-level="18"]');
      await page.evaluate((keys) => {
        for (const key of keys) document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      }, levelSequences[18].keys);
      const enter = page.locator('.pad-key[data-keys="Enter"]');
      await enter.click({ trial: true }); // it waits a moment before it can be pressed
      const box = await enter.boundingBox();
      await page.touchscreen.tap(box.x + box.width * across, box.y + box.height * down);
      await page.waitForTimeout(60);
      const untouched = async () =>
        (await onStartPage()) && !(await page.locator('#restart-ask').isVisible()) && (await saved()) === 19;
      if (!(await untouched())) wrong.push(`${across},${down}`);
      await page.touchscreen.tap(box.x + box.width * across, box.y + box.height * down);
      await page.waitForTimeout(60);
      if (!(await untouched())) wrong.push(`${across},${down} (second tap)`);
      if (!(await onStartPage())) await page.reload();
    }
  }
  assert(!wrong.length, `${name}: the last Enter presses nothing on the start page ${wrong.join(' ')}`);

  await page.tap('.level-btn[data-level="18"]');
  const levels = await page.locator('#levels-btn').boundingBox();
  for (let i = 0; i < 2; i++) {
    await page.touchscreen.tap(levels.x + levels.width / 2, levels.y + levels.height / 2);
    await page.waitForTimeout(60);
  }
  assert((await onStartPage()) && !(await page.locator('#restart-ask').isVisible()), `${name}: a double tap on Levels only opens the start page`);

  // The page is where it will stay, so a finger finds the level it aimed at.
  const place = () => page.evaluate(() => {
    const { top, bottom } = document.querySelector('[autofocus]').getBoundingClientRect();
    return { scrollY, inSight: top >= 0 && bottom <= innerHeight };
  });
  const atFirst = await place();
  assert(atFirst.inSight, `${name}: the start page opens at the newest level`);
  await page.waitForSelector('.level-btn:focus');
  await page.waitForTimeout(100);
  assert((await place()).scrollY === atFirst.scrollY, `${name}: the start page does not move when it gets the focus`);

  // Start Over: a double tap, then each answer.
  await page.locator('#restart-btn').scrollIntoViewIfNeeded();
  const box = await page.locator('#restart-btn').boundingBox();
  for (const across of [0.1, 0.5, 0.9]) {
    const spot = [box.x + box.width * across, box.y + box.height / 2];
    for (let i = 0; i < 3; i++) await page.touchscreen.tap(...spot);
    await page.waitForTimeout(50);
    assert((await onStartPage()) && (await saved()) === 19, `${name}: tapping Start Over three times quickly erases nothing`);
    if (await page.locator('#restart-ask').isVisible()) await page.locator('#restart-keep').tap();
  }
  await page.tap('#restart-btn');
  assert((await focusedId()) === 'restart-keep', `${name}: Start Over asks, with the safe answer in focus`);
  const tooSmall = await page.$$eval('#restart-ask button', (all) => all.some((b) => b.offsetHeight < 44 || b.getBoundingClientRect().right > innerWidth));
  assert(!tooSmall, `${name}: both answers fit`);
  if (PICTURES) await page.waitForTimeout(700).then(() => page.screenshot({ path: `${PICTURES}/${name}-start-over.png` }));
  await page.tap('#restart-keep');
  assert((await saved()) === 19 && (await focusedId()) === 'restart-btn', `${name}: "Keep my progress" keeps it`);
  await page.tap('#restart-btn');
  await page.tap('#restart-erase');
  assert((await saved()) === 0 && (await page.locator('.grid[data-level="1"]').isVisible()), `${name}: "Erase it" starts over from level 1`);
  await context.close();
}

/** On a laptop with a touch screen, the first touch changes the page: it still has to count. */
async function touchLaptop(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  for (const at of [0.1, 0.5, 0.9]) {
    const page = await context.newPage();
    await page.goto(new URL('levels.html', BASE_URL).href);
    const box = await page.locator('#start-btn').boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height * at);
    await page.waitForTimeout(100);
    assert(await page.locator('.grid').isVisible(), `touch laptop: the first tap on Start counts (${at * 100}% down)`);
    await page.close();
  }
  await context.close();
}

const browser = await chromium.launch();
try {
  for (const size of SIZES) await playthrough(browser, size);
  console.log('== nothing pressed by accident ==');
  for (const size of [...SIZES, ...MORE_SIZES]) await strayTaps(browser, size);
  await touchLaptop(browser);
  console.log('\nALL THUMB CHECKS PASSED');
} catch (err) {
  console.error(err);
  process.exitCode = 1;
}
await browser.close();
