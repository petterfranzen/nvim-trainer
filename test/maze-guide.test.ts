import { describe, expect, it } from 'vitest';
import { Guide, signLine } from '../src/maze/guide.ts';
import { Maze, type MazeEvent, newSave } from '../src/maze/maze.ts';
import { AREAS, type Find, KEY_HINTS } from '../src/maze/world.ts';
import { shortestWalk } from '../src/maze/way.ts';
import type { CommandId } from '../src/game/types.ts';

function start(save = newSave()) {
  const maze = new Maze(save);
  const guide = new Guide(maze);
  const press = (id: CommandId, target?: string) => guide.after(maze.press(id, 1, target));
  return { maze, guide, press };
}

/** Looking for it takes a while, so once is enough. */
const WALK = shortestWalk();

type Until = (maze: Maze, event: MazeEvent | undefined, guide: Guide) => boolean | undefined;
const walkTo = (find: Find): Until => (_, event) => event?.found === find;

/** Plays the shortest walk until something has happened, the way the view does it. */
function at(until: Until) {
  const { maze, guide, press } = start();
  let commands = 0;
  let event: MazeEvent | undefined;
  for (const [id, count, target] of WALK) {
    if (until(maze, event, guide)) break;
    event = maze.press(id, count, target);
    guide.after(event);
    commands++;
  }
  return { maze, guide, commands, press };
}

describe('the hint', () => {
  it('starts with the keys you have, and is silent once you use them', () => {
    const { guide, press } = start();
    expect(guide.text).toBe('h left, j down, k up, l right.');
    for (const id of ['l', 'h', 'l', 'l', 'j', 'k'] as const) press(id);
    expect(guide.text).toBe('');
  });

  it('grows after misses, even with moves in between, until you find something', () => {
    const { guide, press } = start();
    for (let i = 0; i < 3; i++) press('k');
    expect(guide.text).toBe('Something new lies down and to the right from here. You can walk there.');
    press('l');
    press('h');
    for (let i = 0; i < 3; i++) press('k');
    expect(guide.text).toBe('Press l, 2 times.');
    press('l');
    expect(guide.text).toBe('Press l.');
  });

  it('grows after a pause, and steps back when you go your own way', () => {
    const { guide, press } = start();
    guide.pause(2);
    expect(guide.next?.[0]).toBe('l');
    press('l');
    expect(guide.level).toBe(2);
    press('h');
    expect(guide.level).toBe(0);
  });

  it('grows when you wander without finding anything', () => {
    const { guide, press } = start();
    for (let i = 0; i < 20; i++) ['l', 'h'].forEach((id) => press(id as CommandId));
    expect(guide.level).toBe(1);
    for (let i = 0; i < 20; i++) ['l', 'h'].forEach((id) => press(id as CommandId));
    expect(guide.level).toBe(2);
  });

  it('names the motion that the place asks for', () => {
    const { maze, guide } = start({ ...newSave(), at: AREAS[2].entry, been: [0, 1, 2], owned: ['h', 'j', 'k', 'l', '$', '0', 'w'] });
    guide.pause(1);
    expect(guide.text).toMatch(/^The way on: w hops/);
    expect(maze.save.owned).toHaveLength(7);
  });

  it('leads someone who only follows it to the end of the maze', () => {
    const { maze, guide } = start();
    let end: boolean | undefined = false;
    for (let i = 0; i < 500 && !end; i++) {
      guide.pause(2);
      const [id, count, target] = guide.next!;
      const event = maze.press(id, count, target);
      guide.after(event);
      end = event.end;
    }
    expect(end).toBe(true);
  });

  it('never talks of a key you do not hold', () => {
    const { guide } = at(walkTo('p'));
    expect(guide.text).toBe('p opens a door. First press yy on a K, in the Gatehouse below the Well.');
    const holding = at(walkTo('p'));
    for (const [id, , target] of WALK.slice(holding.commands)) {
      holding.press(id, target);
      if (holding.maze.holdsKey) break;
    }
    expect(holding.guide.text).toMatch(/with the key you hold\.$/);
  });

  it('says where to try $, which does nothing where it lies', () => {
    const { maze, guide, press } = at(walkTo('$'));
    expect(guide.text).toBe('$ goes to the end of the row, over every X and ~ on the way. Try it one row down.');
    const { x, y } = maze.player;
    press('$');
    expect(maze.player).toEqual({ x, y });
    press('j');
    expect(guide.text).not.toContain('one row down');
    press('$');
    expect(maze.player.x).toBeGreaterThan(x);
  });

  it('says where to try 0, which does nothing where it lies', () => {
    const { maze, guide, press } = at(walkTo('0'));
    expect(guide.text).toBe('0 goes back to the start of the row. Try it one row down.');
    const { x, y } = maze.player;
    press('0');
    expect(maze.player).toEqual({ x, y });
    press('j');
    expect(guide.text).toBe('0 goes back to the start of the row.');
    press('0');
    expect(maze.player.x).toBeLessThan(x);
  });

  it('has something to say on the way into each area', () => {
    for (let area = 0; area < AREAS.length; area++) {
      const { maze, guide } = at((maze) => maze.area === area);
      expect([maze.area, guide.text]).toEqual([area, expect.stringMatching(/.{20}/)]);
    }
  });

  it('names each thing on the floor by its letter, and says what to do about it', () => {
    const fresh = new Maze(newSave());
    const all = at((_, event) => event?.end).maze;
    for (const tile of 'X~CKDO!') {
      expect(signLine(tile, fresh).startsWith(`${tile} `)).toBe(true);
      expect(signLine(tile, all)).not.toMatch(/cannot (take|clear|pass)|No jump/);
    }
    expect(signLine('P', fresh)).toMatch(/^P is a dashed wall/);
    expect(KEY_HINTS.dd).toContain('an O');
    expect(KEY_HINTS.phase).toContain('P, the dashed walls');
    expect(signLine('.', fresh) + signLine('#', fresh)).toBe('');
  });

  it('explains a thing beside you once', () => {
    const said: string[] = [];
    at((maze, _, guide) => {
      said.push(guide.text);
      return maze.save.owned.includes('$');
    });
    expect(said.filter((line) => line.startsWith('~ is a pit.'))).toHaveLength(1);
  });

  it('spells out a comma and a semicolon', () => {
    for (const find of [';', ','] as const) expect(KEY_HINTS[find]).toMatch(/^(Semicolon|Comma) does/);
    const lines = new Set<string>();
    const { guide } = at((_maze, _event, guide) => {
      lines.add(new Guide(guide.maze).text);
      const helped = new Guide(guide.maze);
      helped.pause(2);
      lines.add(helped.text);
      return false;
    });
    expect(guide).toBeDefined();
    expect([...lines].filter((line) => /Press [,;]/.test(line))).toEqual([]);
    expect([...lines].some((line) => line.startsWith('Press the comma'))).toBe(true);
  }, 30_000);
});
