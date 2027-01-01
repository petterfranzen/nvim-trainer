// Headless Playwright playtest for Vim Quest. Verifies the app is actually
// playable end-to-end: title screen -> all 19 levels -> game complete,
// exercising every command family and the hazard/reset mechanic.
//
// Run with the dev server already up: `npm run dev` in one terminal, then
// `node scripts/playtest.mjs` (optionally BASE_URL=http://localhost:PORT).
import { chromium } from 'playwright';
import { levelSequences } from './solutions.mjs';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173/';
process.loadEnvFile(new URL('../.env', import.meta.url)); // VITE_SITE, where the game is played

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + msg);
  console.log('  ok - ' + msg);
}

async function pressAll(page, keys) {
  for (const k of keys) {
    await page.keyboard.press(k);
  }
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.goto(new URL('levels.html', BASE_URL).href);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  console.log('== Title screen ==');
  await assert(await page.locator('h1:has-text("VIM QUEST")').isVisible(), 'title screen shows VIM QUEST');

  console.log('== What a shared link and the browser tab show ==');
  const pictures = await page.evaluate(async (site) => {
    const attr = (selector, name) => document.querySelector(selector).getAttribute(name);
    const size = async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return `${img.naturalWidth}x${img.naturalHeight}`;
    };
    // The share picture's address is a full one, as sharing needs; look the file up here.
    const share = attr('meta[property="og:image"]', 'content');
    return {
      share: share.startsWith(`${site}/`) && (await size(share.slice(site.length + 1))),
      touch: await size(attr('link[rel="apple-touch-icon"]', 'href')),
      icon: await size(attr('link[rel="icon"]', 'href')).then(() => 'loads'),
    };
  }, process.env.VITE_SITE);
  assert(pictures.share === '1200x630', `the share picture is 1200x630 (got ${pictures.share})`);
  assert(pictures.touch === '180x180' && pictures.icon === 'loads', `both icons load (got ${pictures.touch}, ${pictures.icon})`);

  await page.click('#start-btn');
  await page.waitForSelector('#hud');

  for (let i = 0; i < levelSequences.length; i++) {
    const { title, keys } = levelSequences[i];
    console.log(`== Level ${i + 1}: ${title} ==`);
    const hudText = await page.locator('#hud .level-name').textContent();
    assert(hudText.includes(title), `HUD shows "${title}" (got "${hudText}")`);

    if (i === 1) {
      // Extra check: walking into a hazard resets the level.
      await pressAll(page, ['l', 'l']);
      await page.waitForTimeout(50);
      const msg = await page.locator('#message').textContent();
      assert(msg.includes('Zapped'), 'hazard tile zaps the player back to start');
      const moves = await page.locator('.moves').textContent();
      assert(moves.includes('moves: 0'), 'move counter reset after zap');
    }

    await pressAll(page, keys);
    await page.waitForTimeout(50);

    const isLast = i === levelSequences.length - 1;
    await page.waitForSelector('.overlay-box', { timeout: 2000 });
    const overlayText = await page.locator('.overlay-box').textContent();
    if (isLast) {
      assert(overlayText.includes("completed Vim Quest"), 'final overlay shows game-complete message');
    } else {
      assert(overlayText.includes('Level Complete'), `level ${i + 1} shows Level Complete overlay`);
    }
    if (title === 'Clear the Rubble') assert(overlayText.includes('In real Vim: dd deletes the whole line'), 'the card says how dd differs in real Vim');
    if (isLast) break;
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
  }

  console.log('== Back at title screen after finishing ==');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  await page.keyboard.press('Enter'); // a double press
  for (let i = 0; i < 16; i++) {
    await page.keyboard.down('Enter'); // then held down until well after the page has settled
    await page.waitForTimeout(50);
  }
  await page.keyboard.up('Enter');
  await assert(await page.locator('h1:has-text("VIM QUEST")').isVisible(), 'returned to title screen');
  const progressText = await page.locator('.title-progress').textContent();
  assert(progressText.includes('19/19'), `localStorage progress shows 19/19 complete (got "${progressText}")`);

  const focusedLevel = await page.evaluate(() => document.activeElement.dataset.level);
  assert(focusedLevel === '18', 'the last level has the focus on the start page');
  await page.keyboard.press('Enter');
  assert(await page.locator('.grid[data-level="19"]').isVisible(), 'a new press of Enter opens it');
  await page.click('#levels-btn');

  console.log('== Start Over asks first (keyboard and mouse) ==');
  const saved = () => page.evaluate(() => localStorage.getItem('vim-quest.levels'));
  const before = await saved();
  await page.reload();
  await page.focus('#restart-btn');
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter'); // held down, so it repeats
  await page.keyboard.up('Enter');
  assert((await saved()) === before && (await page.locator('.title-screen').isVisible()), 'holding Enter on Start Over erases nothing');
  await page.reload();
  await page.dblclick('#restart-btn');
  assert((await saved()) === before && (await page.locator('#restart-ask').isVisible()), 'a double click on Start Over only asks');
  await page.keyboard.press('Escape');
  assert(await page.locator('#restart-btn').isVisible(), 'Escape takes the question away');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  assert((await saved()) !== before && (await page.locator('.grid[data-level="1"]').isVisible()), 'the second answer starts over');
  await page.evaluate((progress) => localStorage.setItem('vim-quest.levels', progress), before);
  await page.reload();

  console.log('== Phone layout (390x844) ==');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);

  const noSidewaysScroll = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  const titleScrollW = await page.evaluate(() => document.documentElement.scrollWidth);
  assert(await noSidewaysScroll(), `title screen does not scroll sideways (scrollWidth ${titleScrollW} <= 390)`);

  const btnHeights = await page.$$eval('.title-screen button:visible', (btns) =>
    btns.map((b) => Math.round(b.getBoundingClientRect().height)));
  assert(
    btnHeights.length > 0 && btnHeights.every((h) => h >= 44),
    `every title button is at least 44px tall (got ${btnHeights.join(', ')}px)`,
  );

  for (let i = 0; i < levelSequences.length; i++) {
    await page.reload();
    await page.click(`.level-btn[data-level="${i}"]`);
    await page.waitForSelector(`.grid[data-level="${i + 1}"]`);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    assert(await noSidewaysScroll(), `level ${i + 1} does not scroll sideways (scrollWidth ${width} <= 390)`);
  }

  if (consoleErrors.length) {
    console.log('Console errors observed:', consoleErrors);
    throw new Error('Console errors were logged during the playtest');
  }

  await browser.close();
  console.log('\nALL PLAYTEST CHECKS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
