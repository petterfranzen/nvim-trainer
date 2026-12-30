import { describe, expect, it } from 'vitest';
import { explore, START_STATE, type State, stateId } from './maze-search.ts';
import { Maze, newSave, readSave, SECRETS, START } from '../src/maze/maze.ts';
import { AREAS, KEY_HINTS, KEY_TILES, MAP, pointKey } from '../src/maze/world.ts';
import type { CommandId } from '../src/game/types.ts';

/**
 * The maze is proven, not played: these tests walk every position with every
 * set of motions you can have there, using the game's own rules.
 */
const all = explore(START_STATE);
const states = [...all.values()].map((node) => node.state);
const motions = Object.values(KEY_TILES);
const order = states.reduce((most, s) => (s.owned.length > most.length ? s.owned : most), START_STATE.owned).slice(4);
const place = (tile: string): string => {
  const y = MAP.findIndex((row) => row.includes(tile));
  return pointKey({ x: MAP[y].indexOf(tile), y });
};
const END = place('>');

describe('the maze', () => {
  it('is a closed rectangle', () => {
    expect(new Set(MAP.map((row) => row.length)).size).toBe(1);
    expect(MAP[0] + MAP.at(-1)).toMatch(/^#+$/);
    for (const row of MAP) expect(row).toMatch(/^#.*#$/);
  });

  it('can be walked from the first key to the last, always in the same order', () => {
    expect(order).toEqual(['$', '0', 'w', 'e', 'b', 'G', 'gg', 'f']);
    for (const s of states) expect(s.owned.slice(4)).toEqual(order.slice(0, s.owned.length - 4));
    expect(states.some((s) => pointKey(s.at) === END)).toBe(true);
  });

  it.each(motions)('asks for %s right where it is taught', (motion) => {
    const after = order[order.indexOf(motion) + 1];
    const reached = [...explore(START_STATE, { without: [motion] }).values()].map((n) => n.state);
    expect(reached.some((s) => s.owned.includes(motion))).toBe(true);
    if (after) expect(reached.some((s) => s.owned.includes(after))).toBe(false);
    else expect(reached.some((s) => pointKey(s.at) === END)).toBe(false);
  });

  it('never strands you: every place leads on to the end, and back to the start', () => {
    const leadsTo = (goal: (s: State) => boolean) => {
      const good = new Set([...all].filter(([, n]) => goal(n.state)).map(([key]) => key));
      for (let size = -1; size !== good.size; ) {
        size = good.size;
        for (const [key, n] of all) if ([...n.next].some((next) => good.has(next))) good.add(key);
      }
      return [...all.keys()].filter((key) => !good.has(key));
    };
    expect(leadsTo((s) => pointKey(s.at) === END)).toEqual([]);
    expect(leadsTo((s) => pointKey(s.at) === pointKey(START))).toEqual([]);
  });

  it('keeps each secret until its motion is found', () => {
    const opens = SECRETS.map((secret) => {
      const least = states.filter((s) => pointKey(s.at) === secret).map((s) => s.owned.length);
      return order[Math.min(...least) - 5];
    });
    expect(opens).toEqual(['w', 'f', 'gg', 'f']);
  });

  it('folds back on itself: from the end you are at the start in a few moves', () => {
    const owned = [...START_STATE.owned, ...order];
    const [x, y] = END.split(',').map(Number);
    const back = explore({ at: { x, y }, owned }).get(stateId({ at: { x: 13, y: 1 }, owned }))!.moves;
    expect(back).toBeLessThan(AREAS.reduce((sum, area) => sum + area.par, 0) / 2);
  });

  it.each(AREAS.map((area, i) => [area.name, i] as const))('%s: the par is the fewest moves with what is taught', (_, i) => {
    const entry = pointKey(AREAS[i].entry);
    const goal = AREAS[i + 1] ? pointKey(AREAS[i + 1].entry) : END;
    const owned = states.filter((s) => pointKey(s.at) === entry).sort((a, b) => a.owned.length - b.owned.length)[0].owned;
    const least = [...explore({ at: AREAS[i].entry, owned }, { onlyTaught: true }).values()].filter((n) => pointKey(n.state.at) === goal);
    expect(AREAS[i].par).toBe(Math.min(...least.map((n) => n.moves)));
  });

  it('has a line for every key', () => {
    for (const motion of motions) expect(KEY_HINTS[motion]).toBeTruthy();
  });
});

describe('walking the maze', () => {
  const at = (x: number, y: number, owned: CommandId[]) => new Maze({ ...newSave(), unused: [], at: { x, y }, owned: ['h', 'j', 'k', 'l', ...owned] });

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
    for (const bad of [null, '', '{}', '[]', '5', JSON.stringify({ ...maze.save, at: { x: 0, y: 0 } }), JSON.stringify({ ...maze.save, seen: '1' })]) {
      expect(readSave(bad)).toBeNull();
    }
    expect(readSave(JSON.stringify({ ...maze.save, owned: ['nonsense', 'w'] }))!.owned).toEqual(['h', 'j', 'k', 'l', 'w']);
  });
});
