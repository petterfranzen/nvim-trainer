import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173/';

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + msg);
  console.log('  ok - ' + msg);
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  await page.goto(new URL('levels.html', BASE_URL).href);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.click('#start-btn');
  await page.waitForSelector('#hud');

  console.log('== Locked command feedback ==');
  await page.keyboard.press('w'); // not unlocked until level 3
  await page.waitForTimeout(50);
  const msg = await page.locator('#message').textContent();
  assert(msg.includes("isn't unlocked"), `pressing a locked command shows a message (got "${msg}")`);
  const moves = await page.locator('.moves').textContent();
  assert(moves.includes('moves: 0'), 'locked command does not move the player');

  console.log('== Commands the game does not have ==');
  for (const k of ['d', 'l', 'g', 'l', 'd', 'f', 'l', 'c', 'l', 'c', '$', 'r', 'l', 'F', 'l', 'm', 'l', 'z', 'l', '>', 'l']) await page.keyboard.press(k);
  await page.waitForTimeout(50);
  assert((await page.locator('.moves').textContent()).includes('moves: 0'), 'dl, gl, dfl, cl, c$, rl, Fl, ml, zl and >l do not move the player, as in Neovim');

  console.log('== Locked character finds ==');
  await page.keyboard.press(';');
  await page.waitForTimeout(50);
  assert((await page.locator('#message').textContent()).includes("isn't unlocked"), 'pressing ; before it is unlocked shows the locked message');
  for (const k of ['f', 'x']) await page.keyboard.press(k);
  await page.waitForTimeout(50);
  assert((await page.locator('.moves').textContent()).includes('moves: 0'), 'a find pressed before it is unlocked does not move the player');

  console.log('== Mid-game persistence (reload keeps you on the title, not mid-level) ==');
  for (const k of ['l', 'l', 'l', 'j', 'j', 'j', 'h', 'h', 'k']) {
    await page.keyboard.press(k);
  }
  await page.waitForSelector('.overlay-box');
  await page.keyboard.press('Enter'); // -> level 2
  await page.waitForTimeout(50);
  await page.reload();
  // Reload rebuilds the app fresh at the title screen (v1 has no mid-level
  // resume - only level-complete progress is persisted). Confirm that
  // progress from level 1 nonetheless survived the reload.
  await assert(page.locator('h1:has-text("VIM QUEST")').isVisible(), 'reload lands back on title screen');
  const progressText = await page.locator('.title-progress').textContent();
  assert(progressText.includes('1/19'), `progress after 1 completed level persisted (got "${progressText}")`);
  assert((await page.locator('.level-btn').count()) === 2, 'level-select shows exactly the 2 unlocked levels (1 done, 1 next)');
  await page.click('.level-btn[data-level="1"]'); // pick level 2 directly, not just "Continue"
  await page.waitForSelector('#hud');
  const hudText = await page.locator('#hud .level-name').textContent();
  assert(hudText.includes('Line Endings'), `picking level 2 from the level-select screen opens it (got "${hudText}")`);

  console.log('== Keyboards that are not American ==');
  const line = () => page.locator('#message').textContent();
  const moveCount = () => page.locator('.moves').textContent();
  await page.keyboard.press('Alt+l');
  await page.keyboard.press('Control+l');
  assert((await moveCount()).includes('moves: 0'), 'shortcuts of the browser are left alone');
  await page.keyboard.press('Alt+$');
  assert((await moveCount()).includes('moves: 1'), '$ counts with Option held, as on a Mac');
  await page.keyboard.press('0');
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: '$', modifierAltGraph: true, bubbles: true })));
  assert((await moveCount()).includes('moves: 3'), 'and with AltGr');
  await page.keyboard.press('ArrowLeft');
  assert(/^Arrow keys rest here/.test(await line()), 'an arrow key gets an answer');
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'H', modifierCapsLock: true, bubbles: true })));
  assert(/^Caps Lock is on/.test(await line()), 'and so does Caps Lock');
  assert((await moveCount()).includes('moves: 3'), 'neither of them moves you');
  await page.click('.keys-btn');
  await page.keyboard.press('0');
  assert(await page.locator('.keypad').isVisible(), 'Keys puts the keys on the screen, and typing leaves them there');
  await page.click('.pad-key[data-keys="$"]');
  assert((await moveCount()).includes('moves: 5'), 'they work with a mouse');
  await page.click('.keys-btn');
  assert(!(await page.locator('.keypad').isVisible()), 'Keys puts them away again');

  console.log('== The Levels button ==');
  await page.click('#levels-btn');
  assert(await page.locator('.level-select').isVisible(), 'Levels goes back to the level list');
  await page.waitForSelector('.level-btn:focus'); // the start page takes half a second to settle
  await page.keyboard.press('j');
  await page.keyboard.press('Enter');
  assert((await page.locator('.moves').textContent()).includes('moves: 0'), 'Enter opens the next level, and the game left behind hears no keys');

  console.log('== <space>ff finder ==');
  // Jump straight to level 9 (index 8) rather than replaying levels 1-8
  // again here - playtest.mjs already covers the happy path of actually
  // unlocking it level by level.
  await page.evaluate(() => {
    localStorage.setItem('nvim-trainer:progress', JSON.stringify({ highestUnlocked: 8, completed: [0, 1, 2, 3, 4, 5, 6, 7] }));
  });
  await page.reload();
  await page.click('.level-btn[data-level="8"]');
  await page.waitForSelector('#hud');
  const level9Hud = await page.locator('#hud .level-name').textContent();
  assert(level9Hud.includes('Find Files'), `picking level 9 from level-select opens it (got "${level9Hud}")`);

  for (const k of [' ', 'f', 'f']) await page.keyboard.press(k);
  await page.waitForTimeout(50);
  assert(await page.locator('.finder-box').isVisible(), 'finder opens on <space>ff');
  assert((await page.locator('.finder-item').count()) === 4, 'finder lists all 4 files with an empty query');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);
  assert(!(await page.locator('.finder-box').isVisible()), 'Escape closes the finder');
  const movesAfterCancel = await page.locator('.moves').textContent();
  assert(movesAfterCancel.includes('moves: 0'), 'cancelling the finder does not move the player');

  for (const k of [' ', 'f', 'f', 'c', 'o', 'n']) await page.keyboard.press(k);
  await page.waitForTimeout(50);
  assert((await page.locator('.finder-item').count()) === 1, '"con" narrows the list to just config.ts');
  assert((await page.locator('.finder-item').first().textContent()).includes('config.ts'), 'the one remaining match is config.ts');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(50);
  assert(!(await page.locator('.finder-box').isVisible()), 'Enter closes the finder after warping');
  assert((await page.locator('.moves').textContent()).includes('moves: 1'), 'warp counts as exactly one move');

  console.log('== Backtracking: abilities persist onto an earlier level ==');
  // Simulate having reached level 17 (index 16) without replaying every
  // level for real - playtest.mjs's full run already covers that. Level
  // 10 ("Deeper In", index 9) has two dormant shafts sealed by a chasm
  // and a phase wall respectively, each hiding a secret unreachable the
  // first time through (see levels.ts) - the actual point of Far Jump
  // and Phase persisting across levels via GameController.recomputeUnlocked
  // rather than resetting to whatever the *current* level alone unlocks.
  await page.evaluate(() => {
    localStorage.setItem('nvim-trainer:progress', JSON.stringify({
      highestUnlocked: 16,
      completed: Array.from({ length: 16 }, (_, i) => i),
    }));
  });
  await page.reload();
  assert((await page.locator('.level-btn').count()) === 17, 'level-select shows all 17 unlocked levels');
  await page.click('.level-btn[data-level="9"]'); // "Deeper In"
  await page.waitForSelector('#hud');
  const level10Hud = await page.locator('#hud .level-name').textContent();
  assert(level10Hud.includes('Deeper In'), `picking level 10 from level-select opens it (got "${level10Hud}")`);
  assert((await page.locator('.badge-ability').count()) === 2, 'both abilities show as HUD badges when revisiting an earlier level');

  // An ability is the reward for finishing its level, so it is not there yet
  // while that level is being played for the first time.
  await page.evaluate(() => {
    localStorage.setItem('nvim-trainer:progress', JSON.stringify({ highestUnlocked: 13, completed: Array.from({ length: 13 }, (_, i) => i) }));
  });
  await page.reload();
  await page.click('.level-btn[data-level="13"]'); // "Phase"
  await page.waitForSelector('#hud');
  assert((await page.locator('.badge-ability').allTextContents()).join() === 'Far Jump', 'level 14 is played without the Phase it is about to grant');
  await page.evaluate(() => {
    localStorage.setItem('nvim-trainer:progress', JSON.stringify({ highestUnlocked: 16, completed: Array.from({ length: 16 }, (_, i) => i) }));
  });
  await page.reload();
  await page.click('.level-btn[data-level="9"]');
  await page.waitForSelector('#hud');

  // Walk the open top row to the chasm shaft's column and descend.
  for (let i = 0; i < 15; i++) await page.keyboard.press('l');
  await page.keyboard.press('G');
  await page.waitForTimeout(50);
  assert((await page.locator('#message').textContent()).includes('Secret found'), 'Far Jump reaches the chasm-sealed secret on revisit');

  // Back up out of the chasm shaft (gg crosses the same chasm upward,
  // same as G crossed it downward), then over to the phase shaft's
  // column and down again.
  await page.keyboard.press('g'); await page.keyboard.press('g');
  for (let i = 0; i < 3; i++) await page.keyboard.press('l');
  await page.keyboard.press('G');
  await page.waitForTimeout(50);
  assert((await page.locator('#message').textContent()).includes('Secret found'), 'Phase reaches the phase-wall-sealed secret on revisit');

  console.log('== f/t/; once unlocked (level 18) ==');
  await page.evaluate(() => {
    localStorage.setItem('nvim-trainer:progress', JSON.stringify({
      highestUnlocked: 17,
      completed: Array.from({ length: 17 }, (_, i) => i),
    }));
  });
  await page.reload();
  assert((await page.locator('.level-btn').count()) === 18, 'level-select shows all 18 unlocked levels');
  await page.click('.level-btn[data-level="17"]'); // "Sight Lines"
  await page.waitForSelector('#hud');
  assert((await page.locator('#hud .level-name').textContent()).includes('Sight Lines'), 'picking level 18 from level-select opens it');

  // Esc cancels a pending find: no target, no move.
  for (const k of ['f', 'Escape']) await page.keyboard.press(k);
  await page.waitForTimeout(50);
  assert((await page.locator('.moves').textContent()).includes('moves: 0'), 'Escape cancels a pending find without moving');
  // f{x} lands on the first x mark, and ; carries on to the second.
  for (const k of ['f', 'x']) await page.keyboard.press(k);
  await page.waitForTimeout(50);
  assert((await page.locator('.moves').textContent()).includes('moves: 1'), 'fx counts as exactly one move');
  await page.keyboard.press(';');
  await page.waitForTimeout(50);
  assert((await page.locator('.moves').textContent()).includes('moves: 2'), '; repeats the find as one more move');

  // Down the rest of the level with a real keyboard's Shift in the way:
  // t<Shift>> must find >, not Shift, and stop one tile short of the goal.
  for (const k of ['G', ';', 'G']) await page.keyboard.press(k);
  await page.keyboard.press('t');
  await page.keyboard.down('Shift');
  await page.keyboard.press('>');
  await page.keyboard.up('Shift');
  await page.waitForTimeout(50);
  assert((await page.locator('.moves').textContent()).includes('moves: 6'), 't with a Shift keydown in front of > finds >, not Shift');
  await page.keyboard.press('l'); // one step on to the goal
  await page.waitForSelector('.overlay-box');
  const findOverlay = await page.locator('.overlay-box').textContent();
  assert(findOverlay.includes('Level Complete'), `level 18 finishes with f, ; and t (got "${findOverlay.slice(0, 60)}")`);

  console.log('== A save that finished all 18 levels gets level 19 ==');
  await page.evaluate(() => {
    localStorage.setItem('nvim-trainer:progress', JSON.stringify({
      highestUnlocked: 17,
      completed: Array.from({ length: 18 }, (_, i) => i),
    }));
  });
  await page.reload();
  await page.click('.level-btn[data-level="18"]'); // "Look Back", the last level
  await page.waitForSelector('#hud');
  // F with a Shift keydown before it, out to the key; ; one too few would land on the mine shaft.
  await page.keyboard.down('Shift');
  await page.keyboard.press('F');
  await page.keyboard.up('Shift');
  for (const k of ['x', ';', 'G']) await page.keyboard.press(k);
  await page.waitForTimeout(50);
  assert((await page.locator('#message').textContent()).includes('Zapped'), 'dropping down the middle shaft lands on the mine');
  for (const k of ['3', 'F', 'x', 'G', 'y', 'y', 'g', 'g', '2', ',', 'p', 'G', 'T', 'X', 'G']) await page.keyboard.press(k);
  await page.waitForSelector('.overlay-box');
  const lastOverlay = await page.locator('.overlay-box').textContent();
  assert(lastOverlay.includes('completed Vim Quest'), `level 19 finishes with counts on F and , (got "${lastOverlay.slice(0, 60)}")`);

  await browser.close();
  console.log('\nALL EDGE-CASE CHECKS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
