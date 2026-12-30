// Redraws the pictures in public/ that can't be written by hand: the one shown
// when the game is shared (share.png) and the phone icon (icon-180.png).
// Run `npm run pictures` after changing this file or icon.svg.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const out = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));
const icon = readFileSync(out('icon.svg'), 'utf8');

const BOARD = [
  '####################',
  '#@....~....x..XX...#',
  '#################..#',
  '#..OO...~~...K.....#',
  '#..#################',
  '#......XX....x...D>#',
  '####################',
];
const KINDS = { '#': 'wall', '@': 'player', '>': 'goal', X: 'hazard', '~': 'pit', O: 'item', K: 'item', D: 'door', x: 'mark' };
const cells = BOARD.join('')
  .split('')
  .map((c) => `<i class="${KINDS[c] ?? ''}">${{ '.': '&middot;', '>': '&gt;' }[c] ?? c}</i>`)
  .join('');

const share = `<style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; background: radial-gradient(ellipse at 50% 40%, #0d1f14, #050a07 75%);
    color: #6cff9a; font: 700 30px 'DejaVu Sans Mono', monospace; padding: 56px 70px; }
  h1 { font-size: 92px; letter-spacing: 10px; line-height: 1; text-shadow: 0 0 34px #6cff9a88; }
  p { color: #a9cdb4; font-weight: 400; margin: 20px 0 34px; }
  div { display: grid; grid-template-columns: repeat(20, 1fr); }
  i { font-style: normal; height: 45px; display: grid; place-items: center; color: #2c5a3c; }
  .wall { color: #3f7d54; background: #0e2216; }
  .player { background: #6cff9a; color: #06100a; box-shadow: 0 0 30px #6cff9a; }
  .goal { color: #eafff0; text-shadow: 0 0 16px #6cff9a; }
  .hazard { color: #ff7a6b; } .pit { color: #d08a3c; } .item { color: #ffd866; } .door { color: #7cc4ff; } .mark { color: #7cc4ff; }
</style><h1>VIM QUEST</h1><p>Escape an ASCII dungeon with real Vim motions.</p><div>${cells}</div>`;

const browser = await chromium.launch();
async function draw(name, width, height, html) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<!doctype html>${html}`);
  await page.screenshot({ path: out(name) });
}
await draw('share.png', 1200, 630, share);
await draw('icon-180.png', 180, 180, `<style>body{margin:0}svg{display:block}</style>${icon}`);
await browser.close();
