import { describe, expect, it } from 'vitest';
import { Maze, newSave, readSave } from '../src/maze/maze.ts';
import { FIRST_SPOT, has, type Spot } from '../src/maze/rules.ts';
import { atEnd, deadEnds, explore, type Move, movesFrom, type Node, spotId, wayOn } from '../src/maze/way.ts';
import { AREAS, areaAt, END, type Find, FINDS, KEY_HINTS, MAP, pointKey, SECRETS, START } from '../src/maze/world.ts';
import type { CommandId } from '../src/game/types.ts';

/**
 * The maze is proven, not played. `all` holds every state a player can bring
 * about: every place, with everything found, taken and opened by then, by any
 * command the game accepts and by any jump of the map.
 */
const all = explore(FIRST_SPOT, { map: true });
const ids = new Set(all.map((node) => spotId(node.spot)));
/** Enough of them to try one by one. */
const sample = all.filter(({ id }) => id % 151 === 0);
const ownedIn = (spot: Spot) => FINDS.filter((find) => has(spot, find));
const show = (nodes: Node[]) => nodes.map(({ spot }) => `${pointKey(spot)} with ${ownedIn(spot).join(' ') || 'nothing'}`);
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
  });

  it('never leaves those states, whatever a player does', () => {
    // The game itself, played by a monkey: commands, counts, undo, the map and reloading.
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let game = 0; game < 40; game++) {
      let maze = new Maze();
      for (let i = 0; i < 600; i++) {
        const moves = movesFrom(maze.here);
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
  });
});

/** One step on, so that the monkey gets somewhere. */
function followWay(maze: Maze) {
  const way: Move[] = wayOn(maze.here) ?? [];
  if (way.length) maze.press(...way[0]);
}

describe('the maze', () => {
  it('is a closed rectangle', () => {
    expect(new Set(MAP.map((row) => row.length)).size).toBe(1);
    expect(MAP[0] + MAP.at(-1)).toMatch(/^#+$/);
    for (const row of MAP) expect(row).toMatch(/^#.*#$/);
  });

  it('teaches the basics in one order, and then lets you choose', () => {
    const first: Find[] = ['$', '0', 'w', 'e', 'b', 'G'];
    for (const { spot } of all) {
      const owned = ownedIn(spot);
      expect(owned.slice(0, first.length)).toHaveLength(Math.min(owned.length, first.length));
      expect(first.slice(0, owned.length).every((find) => owned.includes(find))).toBe(true);
    }
  });

  /** What stays out of reach on foot until you have found each thing; the end always does. */
  const OPENS: Partial<Record<Find, Find[]>> = { $: ['0'], '0': ['w'], w: ['e'], e: ['b'], b: ['G'], G: ['gg', 'dd'], gg: ['f'], dd: ['yy', 'p'] };
  it.each(FINDS)('asks for %s', (find) => {
    const reached = explore(FIRST_SPOT, { without: [find] });
    expect(reached.some(({ spot }) => has(spot, find))).toBe(true);
    for (const after of OPENS[find] ?? []) expect(reached.some(({ spot }) => has(spot, after))).toBe(false);
    expect(reached.some(({ spot }) => atEnd(spot))).toBe(false);
  });

  it('keeps each secret until its motion is found', () => {
    const opens = SECRETS.map((secret) => {
      const sets = all.filter(({ spot }) => pointKey(spot) === secret).map(({ spot }) => ownedIn(spot));
      return FINDS.filter((find) => sets.every((owned) => owned.includes(find)));
    });
    expect(opens.map((finds) => finds.join(' '))).toEqual(['$ 0 w', '$ 0 w e b f G', '$ 0 w e b G gg', '$ 0 w e b f G']);
  });

  it('folds back on itself: from the end you are at the start in a few moves', () => {
    const nodes = explore(all.find(({ spot }) => atEnd(spot))!.spot, {}, isAt('13,1'));
    expect(nodes.at(-1)!.moves).toBeLessThan(AREAS.reduce((sum, area) => sum + area.par, 0) / 2);
  });

  it.each(AREAS.map((area, i) => [area.name, i] as const))('%s: the par is the fewest moves with what is taught', (_, i) => {
    const goal = pointKey(AREAS[i + 1]?.entry ?? END);
    const before = AREAS.slice(0, i).flatMap((area) => area.teaches).filter((find) => FINDS.includes(find));
    const first = all.find(({ spot }) => isAt(pointKey(AREAS[i].entry))(spot) && spot.things === 0 && before.every((find) => has(spot, find)))!;
    expect(AREAS[i].par).toBe(explore(first.spot, { onlyTaught: true }, isAt(goal)).at(-1)!.moves);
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
    expect(maze.save.best[1]).toBe(6);
    maze.goTo(1);
    maze.press('$');
    maze.press('j', 2);
    maze.press('0');
    maze.press('j');
    expect(maze.save.best[1]).toBe(5);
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

  it('can go on from wherever it was left', () => {
    for (const { spot } of all.filter(({ spot }) => spot.y < 36 && spot.things === 0 && spot.x > 16 && spot.owned < 256)) {
      const save = readSave(saved(spot.x, spot.y, ownedIn(spot)))!;
      expect(save.at).toEqual({ x: spot.x, y: spot.y });
    }
  });
});
