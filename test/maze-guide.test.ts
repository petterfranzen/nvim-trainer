import { describe, expect, it } from 'vitest';
import { Guide } from '../src/maze/guide.ts';
import { Maze, newSave } from '../src/maze/maze.ts';
import { AREAS } from '../src/maze/world.ts';
import type { CommandId } from '../src/game/types.ts';

function start(save = newSave()) {
  const maze = new Maze(save);
  const guide = new Guide(maze);
  const press = (id: CommandId, target?: string) => guide.after(maze.press(id, 1, target));
  return { maze, guide, press };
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
    expect(guide.text).toMatch(/^The way on needs w\. w hops/);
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
});
