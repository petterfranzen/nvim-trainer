// Headless Playwright playtest for Vim Quest. Verifies the app is actually
// playable end-to-end: title screen -> all 19 levels -> game complete,
// exercising every command family and the hazard/reset mechanic.
//
// Run with the dev server already up: `npm run dev` in one terminal, then
// `node scripts/playtest.mjs` (optionally BASE_URL=http://localhost:PORT).
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173/';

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

  await page.goto(BASE_URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  console.log('== Title screen ==');
  await assert(await page.locator('h1:has-text("VIM QUEST")').isVisible(), 'title screen shows VIM QUEST');

  console.log('== What a shared link and the browser tab show ==');
  const pictures = await page.evaluate(async () => {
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
      share: share.startsWith('https://petterfranzen.github.io/nvim-trainer/') && (await size(share.split('/').pop())),
      touch: await size(attr('link[rel="apple-touch-icon"]', 'href')),
      icon: await size(attr('link[rel="icon"]', 'href')).then(() => 'loads'),
    };
  });
  assert(pictures.share === '1200x630', `the share picture is 1200x630 (got ${pictures.share})`);
  assert(pictures.touch === '180x180' && pictures.icon === 'loads', `both icons load (got ${pictures.touch}, ${pictures.icon})`);

  await page.click('#start-btn');
  await page.waitForSelector('#hud');

  const levelSequences = [
    { title: 'First Steps', keys: ['8', 'l', '2', 'j', '8', 'h', '2', 'j', '8', 'l', '2', 'j'] },
    { title: 'Line Endings', keys: ['$', 'j', 'j', '0', 'j', 'j', '$', 'j', 'j', '0'] },
    // Step up to the pit, then hop it with w - the pits sit on both sides of
    // the goal so a line jump ($) only lands past it, never on it.
    { title: 'Word Hops', keys: ['l', 'l', 'w'] },
    { title: 'Top and Bottom', keys: ['G', 'l', 'l', 'l', 'l', 'g', 'g'] },
    { title: 'Clear the Rubble', keys: ['8', 'l', '2', 'j', '8', 'h', '2', 'j', '8', 'l', '2', 'j', 'd', 'd'] },
    { title: 'Fetch and Place', keys: ['l', 'l', 'l', 'y', 'y', 'l', 'l', 'l', 'l', 'l', 'p', 'j', 'j'] },
    { title: 'Combined Trial', keys: ['w', 'G', '0', 'G', '$', 'd', 'd'] },
    { title: 'The Gauntlet', keys: ['G', 'h', 'h', 'y', 'y', 'l', 'l', 'p', 'j', 'j'] },
    // <space>ff, then "in" - already an unambiguous fuzzy match for
    // "index.ts" among the level's decoy files (utils.ts/router.ts have
    // no 'n' at all; config.ts's only 'n' comes before its only 'i') -
    // then Enter to warp straight onto the sealed vault's goal.
    { title: 'Find Files', keys: [' ', 'f', 'f', 'i', 'n', 'Enter'] },
    // Levels 10-17: no new keybindings, just chasms ('C', needs Far
    // Jump) and phase walls ('P', needs Phase) alongside everything
    // already known. See levels.ts's own header comment on this batch.
    { title: 'Deeper In', keys: ['j', '$', 'j', 'j', '0', 'j', 'j', 'l', 'l', 'l', 'y', 'y', 'l', 'l', 'l', 'l', 'l', 'p', 'l', 'l', 'l', 'l', 'j', 'j'] },
    { title: 'Far Jump', keys: ['w', 'e', 'G', 'e', 'y', 'y', 'b', 'b', 'j', 'p', 'G', 'e'] },
    { title: 'The Chasm', keys: ['G', 'w', 'g', 'g', 'w', 'e', 'G', 'b', 'G', 'w'] },
    // The whole point of this level is that ff needs no walking at all -
    // straight from the start tile to the vault.
    { title: 'Cross-Reference', keys: [' ', 'f', 'f', 'v', 'Enter'] },
    { title: 'Phase', keys: ['$', '3', 'j', '5', 'h', '2', 'k', '3', 'h', '2', 'j', 'h', 'y', 'y', '$', 'g', 'g', '0', 'l', 'G', '2', 'k', '$', 'p', '$'] },
    { title: 'Through the Wall', keys: ['l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'j', 'j', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'j', 'j', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'j', 'j'] },
// w lands on the shaft where $ would fly past it; gg jumps over the door
    // room, which is then reached on foot through the phase walls.
    { title: 'Compound Interest', keys: ['w', 'G', '3', 'l', 'y', 'y', 'b', 'g', 'g', '3', 'j', '$', 'p', '$'] },
    { title: 'The Grid', keys: ['j', '$', 'j', 'j', '0', 'j', 'j', '$', 'j', 'j', '0', 'y', 'y', ' ', 'f', 'f', 'x', 'Enter', 'p', 'l', 'l'] },
    // The finds, one of each: f{x} onto the first x mark, ; on to the second
    // (the shaft column), G down, ; again to the next corridor's mark, G down
    // once more, then t{G} to stop just short of the goal and l on to it.
    { title: 'Sight Lines', keys: ['f', 'x', ';', 'G', ';', 'G', 't', 'G', 'l'] },
    // One find out to the key and , back to the door, then T{X} to the last shaft.
    { title: 'Look Back', keys: ['F', 'x', ';', ';', 'G', 'y', 'y', 'g', 'g', ',', ',', 'p', 'G', 'T', 'X', 'G'] },
  ];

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
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
  }

  console.log('== Back at title screen after finishing ==');
  await assert(await page.locator('h1:has-text("VIM QUEST")').isVisible(), 'returned to title screen');
  const progressText = await page.locator('.title-progress').textContent();
  assert(progressText.includes('19/19'), `localStorage progress shows 19/19 complete (got "${progressText}")`);

  console.log('== Phone layout (390x844) ==');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);

  const noSidewaysScroll = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  const titleScrollW = await page.evaluate(() => document.documentElement.scrollWidth);
  assert(await noSidewaysScroll(), `title screen does not scroll sideways (scrollWidth ${titleScrollW} <= 390)`);

  const btnHeights = await page.$$eval('.title-screen button', (btns) =>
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
