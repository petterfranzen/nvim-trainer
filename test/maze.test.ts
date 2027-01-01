import { describe, expect, it } from 'vitest';
import { fromLevels, Maze, newSave, readSave } from '../src/maze/maze.ts';
import { filesFor, FIRST_SPOT, has, type Spot } from '../src/maze/rules.ts';
import { atEnd, deadEnds, explore, movesFrom, type Node, spotId, wayOn, wayTo } from '../src/maze/way.ts';
import { AREAS, areaAt, END, type Find, FINDS, FIRST_KEYS, KEY_HINTS, KEYS, MAP, pointKey, SECRETS, START, THINGS } from '../src/maze/world.ts';
import type { CommandId } from '../src/game/types.ts';

/**
 * The maze is proven, not played. `all` holds every state a player can bring
 * about: every place, with everything found, taken and opened by then, by any
 * command the game accepts and by any jump of the map.
 */
const all = explore(FIRST_SPOT, { map: true });
const ids = new Set(all.map((node) => spotId(node.spot)));
/** Enough of them to try one by one. */
const sample = all.filter(({ id }) => id % 1999 === 0);
const ownedIn = (spot: Spot) => FINDS.filter((find) => has(spot, find));
const show = (nodes: Node[]) => nodes.map(({ spot }) => `${pointKey(spot)} with ${ownedIn(spot).join(' ') || 'nothing'}`);
/** Every key and door is where the map has it; the rubble does not matter. */
const untouched = (spot: Spot) => THINGS.every(({ tile }, i) => tile === 'O' || !(spot.things & (1 << i)));
const isAt = (place: string) => (spot: Spot) => pointKey(spot) === place;

describe('you cannot get stuck', () => {
  it('can go on from everywhere, by the keys you have and without the map or undo', () => {
    expect(all.length).toBeGreaterThan(1000);
    expect(show(deadEnds(all, ({ spot }) => atEnd(spot)))).toEqual([]);
  });

  it('can go back to where you woke up from everywhere too', () => {
    expect(show(deadEnds(all, ({ spot }) => isAt(pointKey(START))(spot)))).toEqual([]);
  });

  it('always knows a next step to show, made of what the maze has taught', () => {
    const last = (1 << FINDS.length) - 1;
    const goal = ({ spot, taught }: Node) => (spot.owned === last ? atEnd(spot) : taught.some((to) => all[to].spot.owned !== spot.owned));
    expect(show(deadEnds(all, goal, 'taught'))).toEqual([]);
    for (const { spot } of sample) if (!atEnd(spot)) expect(wayOn(spot)?.length).toBeGreaterThan(0);
  }, 60_000);

  it('never leaves those states, whatever a player does', () => {
    // The game itself, played by a monkey: commands, counts, undo, the map and reloading.
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let game = 0; game < 40; game++) {
      let maze = new Maze();
      for (let i = 0; i < 600; i++) {
        const moves = movesFrom(maze.here, {}, maze.lastFind);
        const [id, , target] = moves[random(moves.length)];
        const what = random(30);
        if (what === 0) maze.undo();
        else if (what === 1) maze.goTo(maze.save.been[random(maze.save.been.length)]);
        else if (what === 2) maze = new Maze(readSave(JSON.stringify(maze.save))!);
        else if (what < 9) followWay(maze);
        else maze.press(id, 1 + random(3), target);
        if (!ids.has(spotId(maze.here))) expect.fail(`game ${game}: ${spotId(maze.here)} is not a proven state`);
      }
    }
  }, 120_000);
});

/** One step on, so that the monkey gets somewhere. */
function followWay(maze: Maze) {
  const way = wayOn(maze.here, maze.lastFind) ?? [];
  if (way.length) maze.press(...(way[0].move.slice(0, 3) as [CommandId, number, string?]));
}

describe('the maze', () => {
  it('is a closed rectangle', () => {
    expect(new Set(MAP.map((row) => row.length)).size).toBe(1);
    expect(MAP[0] + MAP.at(-1)).toMatch(/^#+$/);
    for (const row of MAP) expect(row).toMatch(/^#.*#$/);
  });

  it('teaches the basics in one order, and then lets you choose', () => {
    const first: Find[] = ['$', '0', 'w', 'e', 'b', 'G'];
    const wrong = all.filter(({ spot }) => {
      const missing = first.findIndex((find) => !has(spot, find));
      return missing >= 0 && ownedIn(spot).length !== missing;
    });
    expect(show(wrong)).toEqual([]);
  });

  /** What stays out of reach on foot until you have found each thing. */
  const LATE: Find[] = ['F', ',', 'phase', 'T', 't', ';'];
  const AFTER_FILES: Find[] = ['farjump', ...LATE];
  const AFTER_DOORS: Find[] = ['count', 'ff', ...AFTER_FILES];
  const OPENS: [Find, Find[]][] = [
    ['$', ['0', 'w', 'e', 'b', 'G', 'gg', 'f', 'dd', 'yy', 'p', ...AFTER_DOORS]],
    ['0', ['w', 'e', 'b', 'G', 'gg', 'f', 'dd', 'yy', 'p', ...AFTER_DOORS]],
    ['w', ['e', 'b', 'G', 'gg', 'f', 'dd', 'yy', 'p', ...AFTER_DOORS]],
    ['e', ['b', 'G', 'gg', 'f', 'dd', 'yy', 'p', ...AFTER_DOORS]],
    ['b', ['G', 'gg', 'f', 'dd', 'yy', 'p', ...AFTER_DOORS]],
    ['G', ['gg', 'f', 'dd', 'yy', 'p', ...AFTER_DOORS]],
    ['gg', ['f', 'dd', 'yy', 'p', ...AFTER_DOORS]],
    ['f', ['dd', 'yy', 'p', ...AFTER_DOORS]],
    ['dd', ['yy', 'p', ...AFTER_DOORS]],
    ['yy', AFTER_DOORS],
    ['p', AFTER_DOORS],
    ['ff', AFTER_FILES],
    ['farjump', LATE],
    ['F', [',', 'phase', 'T']],
    ['phase', []],
  ];
  const outOfReach = (find: Find, onlyTaught: boolean) => {
    const reached = explore(FIRST_SPOT, { without: [find], onlyTaught });
    // It is there to be found, though nobody in this search ever owns it.
    expect(reached.some(({ spot }) => KEYS.get(pointKey(spot)) === find)).toBe(true);
    expect(reached.some(({ spot }) => atEnd(spot))).toBe(false);
    return FINDS.filter((other) => other !== find && !reached.some(({ spot }) => has(spot, other)));
  };
  it.each(OPENS)('asks for %s, and nothing gets you past it', (find, after) => {
    expect(outOfReach(find, false)).toEqual(FINDS.filter((other) => after.includes(other)));
  });

  // Someone who knows Vim can do these with fX or a count; nobody has to know that.
  it.each([['t', ['F', 'T', ',', 'phase']], [';', ['F', 'T', ',', 'phase']], [',', ['phase', 'T']]] as [Find, Find[]][])('asks for %s, as far as the maze has taught', (find, after) => {
    expect(outOfReach(find, true)).toEqual(FINDS.filter((other) => after.includes(other)));
  });

  // A number and T only ever save moves.
  it('asks for everything else you find, but for a number and T', () => {
    const asked = [...OPENS.map(([find]) => find), 't', ';', ','];
    expect(FINDS.filter((find) => !asked.includes(find)).sort()).toEqual(['T', 'count']);
  });

  it('keeps each secret until its motion is found', () => {
    const opens = SECRETS.map((secret) => {
      const sets = all.filter(({ spot }) => pointKey(spot) === secret).map(({ spot }) => ownedIn(spot));
      return FINDS.filter((find) => sets.every((owned) => owned.includes(find)));
    });
    const late = 'e b f G p yy dd gg farjump ff';
    expect(Object.fromEntries(opens.map((finds, i) => [SECRETS[i], finds.join(' ')]))).toEqual({
      '50,3': `F t $ 0 w ${late}`,
      '26,4': `F t $ 0 w ${late}`,
      '16,5': '$ 0 w',
      '81,8': `t $ 0 w ${late}`,
      '28,9': '$ 0 w e b f G gg',
      '60,12': `$ 0 w ${late}`,
      '10,15': '$ 0 w e b G gg',
      '34,25': '$ 0 w e b f G gg',
      '52,45': '$ 0 w e b f G p yy dd gg ff',
    });
  });

  it('folds back on itself: from the end you are at the start in a few moves', () => {
    const nodes = explore(all.find(({ spot }) => atEnd(spot))!.spot, {}, isAt('13,1'));
    expect(nodes.at(-1)!.moves).toBeLessThan(AREAS.reduce((sum, area) => sum + area.par, 0) / 2);
  });

  it.each(AREAS.map((area, i) => [area.name, i] as const))('%s: the par is the fewest moves with what is taught', (_, i) => {
    const goal = pointKey(AREAS[i + 1]?.entry ?? END);
    const before = AREAS.slice(0, i).flatMap((area) => area.teaches).filter((find) => FINDS.includes(find));
    const first = all.find(({ spot }) => isAt(pointKey(AREAS[i].entry))(spot) && untouched(spot) && before.every((find) => has(spot, find)))!;
    // At the entry of any other area the count starts over.
    const around = AREAS.map(({ entry }) => pointKey(entry)).filter((entry) => entry !== goal);
    const nodes = explore(first.spot, { onlyTaught: true, around }, isAt(goal));
    expect(AREAS[i].par).toBe(nodes.at(-1)!.moves);
    // And it is what the map shows for whoever does it in the fewest.
    const maze = new Maze({ ...newSave(), at: AREAS[i].entry, been: AREAS.map((_, area) => area).slice(0, i + 1), owned: [...FIRST_KEYS, ...FINDS.filter((find) => has(first.spot, find))], run: { area: i, moves: 0 } });
    for (const [id, count, target] of wayTo(nodes, nodes.at(-1)!)) maze.press(id, count, target);
    expect(maze.save.best[i]).toBe(AREAS[i].par);
  });

  it('has a line for everything you find', () => {
    for (const find of FINDS) expect(KEY_HINTS[find]).toBeTruthy();
  });
});

describe('walking the maze', () => {
  const at = (x: number, y: number, owned: CommandId[]) =>
    new Maze({ ...newSave(), unused: [], at: { x, y }, been: [areaAt({ x, y })], owned: ['h', 'j', 'k', 'l', ...owned] });

  it('throws you back to where the motion began, whatever was in the way', () => {
    const maze = at(5, 17, ['w']);
    expect(maze.press('w')).toMatchObject({ kind: 'thrown' });
    expect(maze.player).toEqual({ x: 5, y: 17 });
    // Finding a pit is a landing like any other.
    const finder = at(5, 17, ['f']);
    expect(finder.press('f', 1, '~')).toMatchObject({ kind: 'thrown' });
    expect(finder.player).toEqual({ x: 5, y: 17 });
  });

  it('keeps the secrets you have when you are thrown back', () => {
    const maze = at(13, 5, ['w', '$']);
    expect(maze.press('w')).toMatchObject({ secret: true });
    maze.press('$');
    expect(maze.save.secrets).toEqual(['16,5']);
    expect(maze.grid[5][16]).toBe('.');
  });

  it('explains a number and the powers until you have used them', () => {
    const maze = new Maze({ ...newSave(), unused: ['phase', 'farjump', 'count'], at: { x: 43, y: 12 }, been: [0], owned: [...FIRST_KEYS, '$', '0', 'count', 'farjump', 'phase'] });
    maze.press('l');
    expect(maze.save.unused).toEqual(['phase', 'farjump', 'count']);
    maze.press('$');
    expect(maze.save.unused).toEqual(['phase', 'count']);
    const wall = new Maze({ ...maze.save, at: { x: 21, y: 5 } });
    wall.press('h', 2);
    expect(wall.save.unused).toEqual([]);
  });

  it('picks up a key passed on a counted walk', () => {
    const maze = at(13, 8, []);
    expect(maze.press('j', 3)).toMatchObject({ found: '$', area: 1 });
    expect(maze.player).toEqual({ x: 13, y: 11 });
    expect(maze.save.unused).toEqual(['$']);
    maze.press('$');
    expect(maze.save.unused).toEqual([]);
  });

  it('counts a crossing from entry to entry and keeps the best', () => {
    const maze = at(13, 11, ['$', '0', 'w', 'e', 'b']);
    maze.goTo(1);
    maze.press('l');
    maze.press('$');
    maze.press('j', 2);
    maze.press('0');
    maze.press('j');
    // j twice at once is one command.
    expect(maze.save.best[1]).toBe(5);
    maze.goTo(1);
    maze.press('$');
    maze.press('j', 2);
    maze.press('0');
    maze.press('j');
    expect(maze.save.best[1]).toBe(4);
  });

  it('comes back from a saved game as it was, and refuses a broken one', () => {
    const maze = at(13, 5, ['$', '0', 'w']);
    maze.press('w');
    expect(readSave(JSON.stringify(maze.save))).toEqual(maze.save);
    for (const bad of [null, '', '{}', '[]', '5', JSON.stringify({ ...maze.save, at: { x: 0, y: 0 } }), JSON.stringify({ ...maze.save, seen: 1 })]) {
      expect(readSave(bad)).toBeNull();
    }
    expect(readSave(JSON.stringify({ ...maze.save, owned: ['nonsense', 'w'] }))!.owned).toEqual(['h', 'j', 'k', 'l', 'w']);
  });

  it('stops a counted walk in front of what would throw you back', () => {
    const maze = at(13, 11, ['$']);
    expect(maze.press('l', 3)).toMatchObject({ kind: 'thrown' });
    expect(maze.player).toEqual({ x: 13, y: 11 });
  });

  it('undoes moves and jumps of the map, but never what you found', () => {
    const maze = at(13, 7, []);
    expect(maze.undo()).toBe(false);
    maze.press('j');
    maze.press('k');
    maze.goTo(0);
    expect(maze.undo()).toBe(true);
    expect(maze.player).toEqual({ x: 13, y: 7 });
    expect(maze.undo()).toBe(true);
    expect(maze.player).toEqual({ x: 13, y: 8 });
    maze.press('j', 3);
    expect(maze.canUndo).toBe(false);
    expect(maze.save.owned).toContain('$');
  });
});

describe('a game saved by the first trial', () => {
  /** What that trial stored: no `cols`, `been`, `gone` or `held`, and rows of 45 tiles. */
  const saved = (x: number, y: number, owned: string[], more = {}) =>
    JSON.stringify({ at: { x, y }, owned: ['h', 'j', 'k', 'l', ...owned], unused: [], secrets: [], seen: '01'.padEnd(45, '0').repeat(37), best: [34, null, null, null, 9], run: null, ...more });

  it('goes on where you stood, with what you had seen', () => {
    const save = readSave(saved(5, 17, ['$', '0', 'w', 'e']))!;
    expect(save).toMatchObject({ at: { x: 5, y: 17 }, been: [0, 1, 2, 4] });
    // The Hall of Marks leads somewhere else now, so its score starts over.
    expect(save.best).toEqual([34, ...AREAS.slice(1).map(() => null)]);
    // The second trial ended in the Gatehouse.
    const later = readSave(saved(5, 17, ['$', '0', 'w', 'e'], { cols: 45, best: [34, 5, 14, 8, 10, 10, 9], been: [0, 1, 2], gone: [], held: null }))!;
    expect(later.best).toEqual([34, 5, 14, 8, 10, 10, null, null, null, null, null, null]);
    const maze = new Maze(save);
    expect(maze.isSeen({ x: 1, y: 36 })).toBe(true);
    expect(maze.isSeen({ x: 2, y: 36 })).toBe(false);
  });

  it('gets you off the ledge that it could strand you on', () => {
    // The map offered the Broken Bridge before you had been there: take w
    // before 0, hop from the Cell to the secret ledge, and nothing led back.
    const save = readSave(saved(16, 5, ['w'], { secrets: ['16,5'] }))!;
    expect(save).toMatchObject({ at: { x: 1, y: 1 }, secrets: ['16,5'] });
    expect(save.owned).toContain('w');
    expect(wayOn(new Maze(save).here)).toBeTruthy();
  });

  const FIRST_FINDS: Find[] = ['$', '0', 'w', 'e', 'b', 'G', 'gg', 'f'];
  it('can go on from wherever it was left', () => {
    const spots = all.filter(({ spot }) => untouched(spot) && spot.x > 16 && spot.x < 45 && spot.y < 37 && ownedIn(spot).every((find) => FIRST_FINDS.includes(find)));
    expect(spots.length).toBeGreaterThan(200);
    for (const { spot } of spots) {
      const save = readSave(saved(spot.x, spot.y, ownedIn(spot)))!;
      expect(save.at).toEqual({ x: spot.x, y: spot.y });
    }
  }, 60_000);

  it('goes on from where the trials ended, and from floor that is gone', () => {
    const places = [[31, 29, '31,29'], [31, 28, '1,29']] as const;
    for (const [x, y, to] of places) {
      const maze = new Maze(readSave(saved(x, y, FIRST_FINDS)));
      expect(pointKey(maze.player)).toBe(to);
      expect(ids.has(spotId(maze.here))).toBe(true);
    }
    const gate = new Maze(readSave(saved(29, 41, [...FIRST_FINDS, 'dd', 'yy', 'p'], { cols: 45, gone: ['29,38', '29,40', '23,37', '39,37'] })));
    expect(pointKey(gate.player)).toBe('29,41');
    expect(ids.has(spotId(gate.here))).toBe(true);
  });
});

describe('whoever has played the levels', () => {
  const levels = (done: number) => JSON.stringify({ highestUnlocked: Math.min(done, 18), completed: Array.from({ length: done }, (_, i) => i) });
  const start = (done: number) => new Maze(fromLevels(levels(done))!);

  it('starts at the place that comes after them', () => {
    const places = Array.from({ length: 20 }, (_, done) => fromLevels(levels(done))).map((save) => save && AREAS[areaAt(save.at)].name);
    const from = (done: number, to: number) => new Set(places.slice(done, to + 1));
    expect(from(0, 0)).toEqual(new Set([null]));
    expect(from(1, 1)).toEqual(new Set(['The Long Hall']));
    expect(from(2, 2)).toEqual(new Set(['The Broken Bridge']));
    expect(from(3, 3)).toEqual(new Set(['The Well']));
    expect(from(4, 8)).toEqual(new Set(['The Hall of Marks']));
    expect(from(9, 10)).toEqual(new Set(['The Archive']));
    expect(from(11, 16)).toEqual(new Set(['The Rift']));
    expect(from(17, 17)).toEqual(new Set(['The Gallery']));
    expect(from(18, 19)).toEqual(new Set(['The Look Back']));
  });

  it('has the motions it learnt, and hears about those it did not', () => {
    expect(fromLevels(levels(5))).toMatchObject({ unused: [] });
    expect(fromLevels(levels(5))!.owned).toContain('dd');
    expect(fromLevels(levels(8))!.owned).toEqual(expect.arrayContaining(['dd', 'yy', 'p', 'gg']));
    expect(fromLevels(levels(9))!.unused).toEqual(['count', 'f']);
    expect(fromLevels(levels(17))!.unused).toEqual(['f']);
    expect(fromLevels(levels(19))!.owned).not.toContain('phase');
  });

  it.each([1, 2, 3, 4, 5, 6, 9, 11, 17, 18])('cannot get stuck either, after %i levels', (done) => {
    const { here } = start(done);
    const known = all.find(({ spot }) => spotId(spot) === spotId(here));
    if (known) {
      // One of the states proven above, from where the map offers no more than it did there.
      expect(here.been & ~known.spot.been).toBe(0);
      return;
    }
    const nodes = explore(here, { map: true });
    expect(show(deadEnds(nodes, ({ spot }) => atEnd(spot)))).toEqual([]);
  }, 120_000);

  it('is not fooled by a broken save', () => {
    for (const bad of [null, '', '5', '[]', '{"completed":"x"}', '{"completed":[null]}', '{"completed":["a"]}', '{"highestUnlocked":99}']) expect(fromLevels(bad)).toBeNull();
  });
});

describe('the end of the maze', () => {
  it('lights up the whole map', () => {
    const maze = new Maze({ ...newSave(), at: { x: END.x - 1, y: END.y }, been: [0, 11], owned: ['h', 'j', 'k', 'l', ...FINDS] });
    const before = [...maze.save.seen].filter((seen) => seen === '1').length;
    // Whichever side the last step comes from, one of these takes it.
    const ended = (['l', 'h', 'j', 'k'] as const).some((id) => maze.press(id).end);
    expect(ended).toBe(true);
    expect(before).toBeLessThan(maze.save.seen.length);
    expect(maze.save.seen).toMatch(/^1+$/);
  });
});

describe('the file finder', () => {
  it('lists the files of the places you have been, and takes you there', () => {
    const maze = new Maze({ ...newSave(), been: [0, 8], owned: ['h', 'j', 'k', 'l', 'ff'] });
    expect(filesFor(maze.here).map(({ name }) => name)).toEqual(['dock.ts', 'index.ts', 'stacks.ts', 'vault.ts']);
    expect(maze.press('ff', 1, 'dock.ts')).toMatchObject({ kind: 'moved', area: 8 });
    expect(maze.player).toEqual({ x: 43, y: 49 });
    expect(filesFor(new Maze().here)).toEqual([]);
  });
});
