#!/usr/bin/env node
// Level-invariant tests for VIM QUEST.
//
// The Playwright playtests (scripts/playtest.mjs, playtest-edge.mjs) walk the
// *intended* path through every level. They prove the game is winnable, but
// they cannot prove a level only *accepts* its intended solution: a level
// whose new command turns out to be unnecessary - some earlier, already
// unlocked motion happens to reach the goal on its own - still ships green.
//
// These invariants close that gap. They do not drive a browser: they import
// the real Engine and the real LevelDefs, search the level's whole state space
// with the game's own motion rules, and assert:
//
//   1. every level is solvable with the commands/abilities unlocked by the
//      time it is reached (nothing is an impossible level);
//   2. a level that teaches a new command cannot be completed with only the
//      commands unlocked *before* it - the new command is strictly required,
//      the contract README.md states ("requires you to use that command to
//      solve the level");
//   3. the ability-gated levels really need their ability (chasm 'C' -> Far
//      Jump, phase wall 'P' -> Phase), while level 10's two sealed shafts stay
//      optional so reaching them by backtracking is still the reward it is;
//   4. chasms and phase walls behave as designed at the tile level - a chasm
//      blocks walking always and jumps until Far Jump; a phase wall blocks
//      every motion until Phase, then none;
//   5. revisiting an older level with everything unlocked still does not get
//      round its lock: the key is needed for its door, or <space>ff for its
//      vault;
//   6. the levels built around a motion really need it, and w, b and e each
//      have a place where they are the best move, not just one that works;
//   7. where the way to a key is a walk, no jump gets round any part of it.
//
// Node runs the TypeScript sources directly (type stripping; Node >= 23.6, or
// 22.6+ with --experimental-strip-types), so there is no build step:
// `npm run invariants`.
import { Engine } from '../src/game/engine.ts';
import { LEVELS } from '../src/game/levels.ts';

// ---------------------------------------------------------------------------
// Motion catalogue - the same engine calls GameController.dispatch() wires keys
// to (see src/game/controller.ts).
// ---------------------------------------------------------------------------
const ACTIONS = {
  h: (e) => e.step(-1, 0),
  j: (e) => e.step(0, 1),
  k: (e) => e.step(0, -1),
  l: (e) => e.step(1, 0),
  w: (e) => e.wordForward(),
  b: (e) => e.wordBack(),
  e: (e) => e.wordEnd(),
  0: (e) => e.lineStart(),
  $: (e) => e.lineEnd(),
  gg: (e) => e.top(),
  G: (e) => e.bottom(),
  dd: (e) => e.destroy(),
  yy: (e) => e.yank(),
  p: (e) => e.put(),
  ';': (e) => e.repeatFind(1),
  ',': (e) => e.repeatFind(1, true),
};

// Commands that are not a motion a later level could be forced to require.
// 'count' is the repeat-a-motion tip level 17 hands over: it is an ordinary
// unlock there, so like every other unlock it is simply in force from that
// level on and never needs a "last level" special case.
const NON_TEACHING = new Set(['count']);

// ---------------------------------------------------------------------------
// Unlock bookkeeping - mirrors GameController.recomputeUnlocked(): the commands
// available on reaching level `index` are every unlocks at or before it, and the
// abilities every grantsAbility before it, since finishing a level grants those.
// ---------------------------------------------------------------------------
function unlockedUpTo(index) {
  const commands = new Set();
  const abilities = new Set();
  for (let i = 0; i <= index && i < LEVELS.length; i++) {
    for (const c of LEVELS[i].unlocks) commands.add(c);
    if (LEVELS[i].grantsAbility && i < index) abilities.add(LEVELS[i].grantsAbility);
  }
  return { commands, abilities };
}

function without(set, drop) {
  const next = new Set(set);
  next.delete(drop);
  return next;
}

/**
 * Breadth-first search of a level's reachable states, using the real Engine so
 * the rules under test are the rules that ship. Moves are the given command
 * ids, plus one warp action per named file when `<space>ff` is available.
 * Returns which commands can reach the goal, each with one shortest move list,
 * and whether the goal is reachable at all.
 */
function explore(def, abilities, commands) {
  const actions = buildActions(def, commands);
  const engine = new Engine(def, abilities);
  const queue = [{ state: structuredClone(engine.state), path: [] }];
  const seen = new Set([stateKey(engine.state)]);
  const winners = new Map(); // command id -> a shortest move list that wins with it

  while (queue.length) {
    const from = queue.shift();
    for (const action of actions) {
      const next = tryAction(engine, def, from, action, winners);
      if (next && isNewState(seen, next.state)) queue.push(next);
    }
  }

  const paths = [...winners.values()].sort((a, b) => a.length - b.length);
  return {
    solvable: winners.size > 0,
    winners: [...winners.keys()].sort(),
    paths,
    shortest: paths[0] ?? null,
  };
}

/** The moves a search may make: one per known command, one warp per named file. */
function buildActions(def, commands) {
  const actions = [...commands]
    .filter((id) => ACTIONS[id])
    .map((id) => ({ id, label: id, run: ACTIONS[id] }));
  const finds = buildFindActions(def, commands);
  const warps = commands.has('ff')
    ? (def.files ?? []).map((file) => ({ id: 'ff', label: `ff->${file.name}`, run: (e) => e.warp(file.pos) }))
    : [];
  return [...actions, ...finds, ...warps];
}

/**
 * The character finds take an argument, so a search needs one action per
 * (f, t, F or T) x (character the player could name) pair; the candidate set is
 * every distinct tile character in the level except the walls ('#', which
 * the player starts off standing on) and the start marker ('@').
 *
 * Counts need no actions of their own: '2fx' lands on the second x, which is
 * exactly where 'fx' followed by ';' lands, and ';' is in the catalogue
 * whenever a find is unlocked - so the single-action find plus ';' already
 * covers every count.
 */
function buildFindActions(def, commands) {
  const finds = ['f', 't', 'F', 'T'].filter((id) => commands.has(id));
  if (finds.length === 0) return [];
  const chars = new Set(def.grid.join('').split('').filter((ch) => ch !== '#' && ch !== '@'));
  const actions = [];
  for (const ch of chars) {
    for (const id of finds) {
      const before = id.toLowerCase() === 't';
      const dir = id === id.toLowerCase() ? 1 : -1;
      actions.push({ id, label: `${id}->${ch}`, run: (e) => e.find(ch, before, 1, dir) });
    }
  }
  return actions;
}

const stateKey = (s) => JSON.stringify([s.player, s.hasItem, s.grid, s.lastFind]);

/** Records `state` as seen; true when it had not been reached before. */
function isNewState(seen, state) {
  const k = stateKey(state);
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
}

/**
 * Applies one action from a queued state. A win is recorded in `winners`
 * (first, so shortest, path per command) and yields nothing to explore;
 * anything else yields the resulting state and the path that reached it.
 */
function tryAction(engine, def, from, action, winners) {
  engine.state = structuredClone(from.state);
  const path = [...from.path, action.label];
  if (runAction(engine, def, action).kind !== 'won') return { state: structuredClone(engine.state), path };
  if (!winners.has(action.id)) winners.set(action.id, path);
  return null;
}

function runAction(engine, def, action) {
  try {
    return action.run(engine);
  } catch (err) {
    throw new Error(`level "${def.title}": moving with ${action.id} threw: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Synthetic one-row probes for the tile rules themselves. Start is x1, the
// terrain sits at x5..x8, the goal is the far end, walls close both rows above
// and below so only horizontal motion matters.
// ---------------------------------------------------------------------------
const probeRow = (row) => ({ id: 0, title: 'probe', unlocks: [], hint: '', grid: ['#'.repeat(row.length), row, '#'.repeat(row.length)] });
const CHASM_ROW = '#@..CCCC..G#';
const PHASE_ROW = '#@..PPPP..G#';

const ALL_MOTIONS = ['h', 'j', 'k', 'l', '0', '$', 'gg', 'G', 'w', 'b', 'e'];

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------
let passes = 0;
let failures = 0;
const section = (t) => console.log(`\n${t}`);
const ok = (m) => { passes++; console.log(`  ok   - ${m}`); };
const fail = (m) => { failures++; console.log(`  FAIL - ${m}`); };
const check = (cond, m) => cond ? ok(m) : fail(m);

// A probe engine with the player placed at column `x` of the single open row.
function probeAt(def, abilities, x) {
  const engine = new Engine(def, new Set(abilities));
  engine.state.player = { x, y: 1 };
  return engine;
}

const probeSolvable = (def, abilities, motions) => explore(def, new Set(abilities), new Set(motions)).solvable;

function checkLevel(i) {
  const def = LEVELS[i];
  const label = `L${def.id} "${def.title}"`;
  const own = unlockedUpTo(i);
  const self = explore(def, own.abilities, own.commands);
  const example = self.shortest ? ` (e.g. ${self.shortest.join(' ')})` : '';
  check(self.solvable, `${label}: solvable with the commands unlocked by this level${example}`);

  const taught = def.unlocks.filter((c) => !NON_TEACHING.has(c));
  if (taught.length === 0) return;

  // The new command must appear somewhere in a winning solution (it is not
  // a dead unlock), and the level must not be winnable without it.
  const usesNew = self.paths.some((p) => p.some((m) => taught.includes(m.split('->')[0])));
  check(usesNew, `${label}: a winning solution uses a new command (${taught.join('/')})`);

  const before = unlockedUpTo(i - 1);
  const pre = explore(def, before.abilities, before.commands);
  check(!pre.solvable, bypassMessage(label, taught, pre));
}

function bypassMessage(label, taught, pre) {
  if (!pre.solvable) return `${label}: cannot be completed with only the commands unlocked before it`;
  return `${label}: bypassable without ${taught.join('/')} - ${pre.winners.join(', ')} reaches the goal alone (e.g. ${pre.shortest.join(' ')})`;
}

const REQUIRES = {
  12: { abilities: ['farjump'] },
  15: { abilities: ['phase'] },
  16: { abilities: ['farjump', 'phase'] },
  17: { abilities: ['farjump', 'phase'] },
};

function checkRequiredAbilities(id, spec) {
  const def = LEVELS[id - 1];
  const label = `L${def.id} "${def.title}"`;
  const own = unlockedUpTo(def.id - 1);
  for (const ability of spec.abilities) {
    check(own.abilities.has(ability), `${label}: ${ability} is granted before this level`);
    check(!explore(def, without(own.abilities, ability), own.commands).solvable, `${label}: requires ${ability} (unsolvable without it)`);
  }
}

// Unlocks persist, so an older level can be replayed with every later command.
// checkLevel() never sees that: it stops at the commands a level is reached with.
const REVISIT_REQUIRES = { 6: ['yy'], 8: ['yy'], 9: ['ff'], 10: ['yy'], 11: ['yy'], 13: ['ff'], 14: ['yy'], 16: ['yy'], 17: ['yy', 'ff'], 19: ['yy'] };

function checkRevisits() {
  const all = unlockedUpTo(LEVELS.length - 1);
  for (const [id, command] of Object.entries(REVISIT_REQUIRES).flatMap(([id, cs]) => cs.map((c) => [id, c]))) {
    const def = LEVELS[id - 1];
    const { solvable, shortest } = explore(def, all.abilities, without(all.commands, command));
    const bypass = solvable ? ` - bypassed by ${shortest.join(' ')}` : '';
    check(!solvable, `L${def.id} "${def.title}": still requires ${command} with everything else unlocked${bypass}`);
  }
}

// Motions a level is built around: with every command in a group taken away, the
// level cannot be finished with what is unlocked on reaching it.
const REQUIRES_MOTIONS = {
  7: [['w', 'b', 'e']],
  11: [['e'], ['gg', 'G']],
  12: [['e'], ['gg'], ['G']],
  14: [['h'], ['j'], ['k'], ['gg', 'G']],
  16: [['h', 'j', 'k', 'l'], ['gg']],
};

// Motions that are the best move: without them the level takes more moves.
const BEST_MOVES = { 7: ['w'], 11: ['b', 'e'], 12: ['w', 'b', 'e'] };

function checkMotions() {
  for (const [id, groups] of Object.entries(REQUIRES_MOTIONS)) {
    const def = LEVELS[id - 1];
    const own = unlockedUpTo(id - 1);
    for (const group of groups) {
      const { solvable, shortest } = explore(def, own.abilities, group.reduce(without, own.commands));
      const bypass = solvable ? ` - bypassed by ${shortest.join(' ')}` : '';
      check(!solvable, `L${id} "${def.title}": cannot be finished without ${group.join('/')}${bypass}`);
    }
  }
  for (const [id, commands] of Object.entries(BEST_MOVES)) {
    const def = LEVELS[id - 1];
    const own = unlockedUpTo(id - 1);
    const best = explore(def, own.abilities, own.commands).shortest?.length ?? Infinity;
    for (const command of commands) {
      const rest = explore(def, own.abilities, without(own.commands, command)).shortest?.length ?? Infinity;
      check(rest > best, `L${id} "${def.title}": ${command} is the best move (${best} moves with it, ${rest === Infinity ? 'no way' : rest} without)`);
    }
  }
}

// Levels whose key is at the end of a walk: the h/j/k/l steps the drawn path takes.
// No route may reach the key with fewer, on a first visit or on a replay with what
// comes later. The one exception is level 19's F, T and ,: they look left, the way
// this path runs, so a replay with them can skip most of the walk (F. then FK).
// That is a perk of having reached the last level, and it is not checked here.
const STEPS_TO_KEY = { 14: 16 };
const STEPS = new Set(['h', 'j', 'k', 'l']);

/** The fewest h/j/k/l steps on any route to the key (jumps are free), with that route. */
function fewestStepsToKey(def, abilities, commands) {
  const actions = buildActions(def, commands);
  const engine = new Engine(def, abilities);
  const seen = new Set();
  let layer = [{ state: structuredClone(engine.state), path: [] }];
  for (let steps = 0; layer.length; steps++) {
    const nextLayer = [];
    // A jump adds to the layer being walked through, a step to the next one.
    for (const from of layer) {
      if (from.state.hasItem) return { steps, path: from.path };
      if (!isNewState(seen, from.state)) continue;
      for (const action of actions) {
        const next = tryAction(engine, def, from, action, new Map());
        if (next) (STEPS.has(action.id) ? nextLayer : layer).push(next);
      }
    }
    layer = nextLayer;
  }
  return { steps: Infinity, path: [] };
}

function beforeLookBack() {
  const { commands, abilities } = unlockedUpTo(LEVELS.length);
  return { commands: ['F', 'T', ','].reduce(without, commands), abilities };
}

function checkWalks() {
  const visits = (id) => [['on a first visit', unlockedUpTo(id - 1)], ['on a replay with everything but F, T and ,', beforeLookBack()]];
  for (const [id, drawn] of Object.entries(STEPS_TO_KEY)) {
    const def = LEVELS[id - 1];
    for (const [when, known] of visits(id)) {
      const { steps, path } = fewestStepsToKey(def, known.abilities, known.commands);
      const found = steps === drawn ? '' : ` - found ${steps}: ${path.join(' ')}`;
      check(steps === drawn, `L${id} "${def.title}": the whole path to the key is walked (${drawn} steps) ${when}${found}`);
    }
  }
}

// Level 18 teaches t as well as f, so tG has to be a safe way to finish, not a mine.
function checkTillIsSafe() {
  const def = LEVELS[17];
  const own = unlockedUpTo(17);
  const engine = new Engine(def, own.abilities);
  engine.state.player = { x: 8, y: 5 };
  const landed = engine.find('G', true, 1).kind;
  check(landed === 'moved' && engine.step(1, 0).kind === 'won', `L18 "${def.title}": tG stops on a safe tile, one step from the goal (${landed})`);
}

/** Level 19: one find goes out to the key, ; carries on, , comes back, and T ends on the shaft beside a mine. */
function checkLookBack() {
  const def = LEVELS[18];
  const engine = new Engine(def, unlockedUpTo(18).abilities);
  const at = () => engine.state.player.x;
  const label = `L19 "${def.title}"`;
  const out = [engine.find('x', false, 1, -1), engine.repeatFind(1), engine.repeatFind(1)].map((r) => r.kind);
  check(at() === 2 && out.every((k) => k === 'moved'), `${label}: Fx ; ; goes out to the key's shaft`);
  engine.repeatFind(1, true);
  engine.repeatFind(1, true);
  check(at() === 6, `${label}: , , comes back to the door's shaft`);
  engine.state.player = { x: 6, y: 4 };
  const landed = engine.find('X', true, 1, -1).kind;
  check(landed === 'moved' && engine.bottom().kind === 'won', `${label}: TX stops on the shaft to the goal (${landed})`);
}

function checkOptionalShafts() {
  const def = LEVELS[9];
  const own = unlockedUpTo(9);
  for (const ability of ['farjump', 'phase']) {
    check(explore(def, without(own.abilities, ability), own.commands).solvable, `L${def.id} "${def.title}": clearable without ${ability} (its sealed shaft is optional, not a gate)`);
  }
}

function checkChasmTiles() {
  const def = probeRow(CHASM_ROW);
  check(probeAt(def, [], 4).step(1, 0).kind === 'blocked', 'a chasm blocks a step (h/j/k/l) before Far Jump');
  check(probeAt(def, ['farjump'], 3).step(1, 0).kind === 'blocked', 'a chasm still blocks a step after Far Jump');
  const noFarJump = probeAt(def, [], 3);
  noFarJump.lineEnd();
  check(noFarJump.state.player.x === 3, 'before Far Jump, $ cannot cross a chasm');
  check(!probeSolvable(def, [], ALL_MOTIONS), 'before Far Jump, the chasm row is unsolvable by any motion');
  check(probeAt(def, ['farjump'], 3).lineEnd().kind === 'won', 'after Far Jump, $ crosses the chasm to the goal');
  check(probeSolvable(def, ['farjump'], ALL_MOTIONS), 'after Far Jump, the chasm row is solvable');
}

function checkPhaseTiles() {
  const def = probeRow(PHASE_ROW);
  const noPhase = probeAt(def, [], 4);
  check(noPhase.step(1, 0).kind === 'blocked', 'a phase wall blocks a step before Phase');
  noPhase.lineEnd();
  check(noPhase.state.player.x === 4, 'before Phase, a jump cannot cross a phase wall');
  check(!probeSolvable(def, [], ALL_MOTIONS), 'before Phase, the phase-wall row is unsolvable by any motion');
  const phase = probeAt(def, ['phase'], 4);
  const walked = phase.step(1, 0).kind === 'moved';
  check(walked && phase.state.player.x === 5, 'after Phase, a step walks onto a phase wall');
  check(probeAt(def, ['phase'], 1).lineEnd().kind === 'won', 'after Phase, $ crosses the phase wall to the goal');
  check(probeSolvable(def, ['phase'], ['h', 'j', 'k', 'l']), 'after Phase, plain h/j/k/l alone cross the phase-wall row');
}

function findLanding(def, x, run) {
  const engine = probeAt(def, [], x);
  const kind = run(engine).kind;
  return { kind, x: engine.state.player.x };
}

function checkFindMotion() {
  // x sits at columns 3 and 5; the player starts at 1.
  const two = probeRow('#@.x.x..G#');
  check(findLanding(two, 1, (e) => e.find('x', false, 1)).x === 3, 'f{x} moves to the next x to the right');
  check(findLanding(two, 1, (e) => e.find('x', false, 2)).x === 5, 'a count finds the Nth occurrence: 2fx reaches the second x');
  check(findLanding(two, 1, (e) => e.find('x', true, 1)).x === 2, 't{x} stops one tile before the next x');
  check(findLanding(two, 1, (e) => { e.find('x', false, 1); return e.repeatFind(1); }).x === 5, '; repeats the last find (fx then ; reaches the second x)');
  check(findLanding(two, 1, (e) => { e.find('x', true, 1); return e.repeatFind(1); }).x === 4, '; repeats a t too (tx then ; reaches the next x\u2019s left edge)');
  check(findLanding(two, 1, (e) => e.find('Q', false, 1)).kind === 'blocked', 'a find for a character that is not there leaves you put');
  check(findLanding(probeRow('#@.#.x..G#'), 1, (e) => e.find('x', false, 1)).kind === 'blocked', 'a wall ends the search: f cannot find past it');
  for (const [name, barrier] of [['wall', '#'], ['closed door', 'D']]) {
    const beside = findLanding(probeRow(`#@.x.${barrier}.xG#`), 1, (e) => { e.find('x', true, 1); e.step(1, 0); e.step(1, 0); return e.repeatFind(1); });
    check(beside.kind === 'blocked' && beside.x === 4, `; after a t is stopped by a ${name} right beside the player`);
  }
  // The same row from its right end: x at 5 is the first one back, 3 the second.
  check(findLanding(two, 7, (e) => e.find('x', false, 1, -1)).x === 5, 'F{x} moves back to the nearest x on the left');
  check(findLanding(two, 7, (e) => e.find('x', false, 2, -1)).x === 3, '2Fx reaches the second x back');
  check(findLanding(two, 7, (e) => e.find('x', true, 1, -1)).x === 6, 'T{x} stops one tile short, on the right of the x');
  check(findLanding(two, 7, (e) => { e.find('x', true, 1, -1); return e.repeatFind(1); }).x === 4, '; after a T goes on to the left');
  check(findLanding(two, 1, (e) => { e.find('x', false, 2); return e.repeatFind(1, true); }).x === 3, ', repeats the last find the other way');
  check(findLanding(two, 1, (e) => { e.find('x', false, 2); e.repeatFind(1, true); return e.repeatFind(1); }).x === 5, '; after a , still goes the original way');
  check(findLanding(probeRow('#@x.#..G#'), 6, (e) => e.find('x', false, 1, -1)).kind === 'blocked', 'a wall ends the search to the left too');
  check(findLanding(two, 1, (e) => e.repeatFind(1)).kind === 'noop', '; with no previous find does nothing');
}

function checkBaselineTiles() {
  const hazard = probeRow('#@.X..G#');
  check(probeAt(hazard, [], 2).step(1, 0).kind === 'zapped', 'stepping onto a hazard (X) zaps you back to the start');
  check(probeAt(hazard, [], 1).lineEnd().kind === 'won', 'a jump sails clean over a hazard');
  for (const [name, move] of [['$', (e) => e.lineEnd()], ['w', (e) => e.wordForward()], ['e', (e) => e.wordEnd()], ['f', (e) => e.find('X', false, 1)]]) {
    check(move(probeAt(probeRow('#@.~~X#'), [], 2)).kind === 'zapped', `a jump that lands on a hazard zaps you too (${name})`);
  }
  const pit = probeRow('#@.~~.G#');
  check(probeAt(pit, [], 2).step(1, 0).kind === 'blocked', 'a pit (~) blocks a step');
  check(probeAt(pit, [], 1).lineEnd().kind === 'won', 'a jump crosses a pit');
}

function main() {
  section('== per level: solvable, and the new command is actually required ==');
  for (let i = 0; i < LEVELS.length; i++) checkLevel(i);

  section('== chasm and phase-wall gates ==');
  for (const [id, spec] of Object.entries(REQUIRES)) checkRequiredAbilities(id, spec);
  checkOptionalShafts();

  section('== levels built around a motion ==');
  checkMotions();
  checkWalks();
  checkTillIsSafe();
  checkLookBack();

  section('== revisits with everything unlocked ==');
  checkRevisits();

  section('== chasm tile behaviour ==');
  checkChasmTiles();

  section('== phase-wall tile behaviour ==');
  checkPhaseTiles();

  section('== find-motion behaviour (f t ; F T ,) ==');
  checkFindMotion();

  section('== baseline tile rules the levels rely on ==');
  checkBaselineTiles();

  console.log(`\n${passes} passed, ${failures} failed`);
  if (failures) {
    console.error('\nINVARIANT FAILURES');
    process.exit(1);
  }
}

main();
