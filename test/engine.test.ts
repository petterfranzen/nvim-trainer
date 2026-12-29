import { describe, it, expect } from 'vitest';
import { Engine } from '../src/game/engine.ts';
import type { AbilityId, LevelDef } from '../src/game/types.ts';

function level(grid: string[], extra: Partial<LevelDef> = {}): LevelDef {
  return { id: 1, title: 'test', unlocks: [], hint: '', grid, ...extra };
}

const none = new Set<AbilityId>();
const farjump = new Set<AbilityId>(['farjump']);
const phase = new Set<AbilityId>(['phase']);

describe('Engine - ability-gated passability', () => {
  describe('hazard (X): zaps whatever lands on it, but jumps sail over it', () => {
    const def = level(['#######', '#@X..G#', '#######']);

    it('a single-tile step onto a hazard resets the player to the start', () => {
      const e = new Engine(def, none);
      expect(e.step(1, 0)).toEqual({ kind: 'zapped' });
      expect(e.state.player).toEqual({ x: 1, y: 1 });
      expect(e.state.moves).toBe(0);
    });

    it('a jump motion crosses the hazard and lands on the goal', () => {
      const e = new Engine(def, none);
      expect(e.lineEnd()).toEqual({ kind: 'won' });
      expect(e.state.player).toEqual({ x: 5, y: 1 });
    });

    it('a jump that ends on a hazard resets the player and drops the key', () => {
      const field = level(['########', '#@K.~X##', '#.....G#', '########']);
      for (const jump of [(e: Engine) => e.lineEnd(), (e: Engine) => e.wordForward(), (e: Engine) => e.find('X', false, 1)]) {
        const e = new Engine(field, none);
        e.step(1, 0);
        e.yank();
        expect(e.state.hasItem).toBe(true);
        expect(jump(e)).toEqual({ kind: 'zapped' });
        expect(e.state.player).toEqual({ x: 1, y: 1 });
        expect(e.state.hasItem).toBe(false);
      }
    });
  });

  describe('pit (~): blocks steps, always yields to jumps', () => {
    const def = level(['#######', '#@~..G#', '#######']);

    it('blocks a step regardless of abilities', () => {
      expect(new Engine(def, none).step(1, 0)).toEqual({ kind: 'blocked' });
      expect(new Engine(def, farjump).step(1, 0)).toEqual({ kind: 'blocked' });
    });

    it('is crossed by a jump with no ability needed', () => {
      expect(new Engine(def, none).lineEnd()).toEqual({ kind: 'won' });
    });
  });

  describe('chasm (C): impassable to everything until Far Jump', () => {
    const def = level(['#######', '#@C..G#', '#######']);

    it('blocks steps and jumps without the ability', () => {
      const e = new Engine(def, none);
      expect(e.step(1, 0)).toEqual({ kind: 'blocked' });
      expect(e.lineEnd()).toEqual({ kind: 'blocked' });
      expect(e.state.player).toEqual({ x: 1, y: 1 });
      expect(e.state.won).toBe(false);
    });

    it('still blocks a step with Far Jump, but a jump now crosses it', () => {
      const e = new Engine(def, farjump);
      expect(e.step(1, 0)).toEqual({ kind: 'blocked' });
      expect(e.lineEnd()).toEqual({ kind: 'won' });
    });
  });

  describe('phase wall (P): impassable to everything until Phase', () => {
    const def = level(['#######', '#@P..G#', '#######']);

    it('blocks steps and jumps without the ability', () => {
      const e = new Engine(def, none);
      expect(e.step(1, 0)).toEqual({ kind: 'blocked' });
      expect(e.lineEnd()).toEqual({ kind: 'blocked' });
    });

    it('becomes ordinary floor to walking and jumping once Phase is granted', () => {
      const walker = new Engine(def, phase);
      expect(walker.step(1, 0)).toEqual({ kind: 'moved' });
      expect(walker.state.player).toEqual({ x: 2, y: 1 });

      expect(new Engine(def, phase).lineEnd()).toEqual({ kind: 'won' });
    });
  });

  describe('win detection', () => {
    it('wins on arriving at the uncovered goal', () => {
      const e = new Engine(level(['#####', '#@.G#', '#####']), none);
      expect(e.step(1, 0)).toEqual({ kind: 'moved' });
      expect(e.step(1, 0)).toEqual({ kind: 'won' });
      expect(e.state.won).toBe(true);
    });

    it('does not win while the goal is still buried in rubble', () => {
      const e = new Engine(level(['#####', '#@O.#', '#####']), none);
      expect(e.step(1, 0)).toEqual({ kind: 'moved' }); // standing on rubble is fine
      expect(e.state.won).toBe(false);
      expect(e.destroy()).toEqual({ kind: 'won' }); // dd clears it
      expect(e.state.won).toBe(true);
    });

    it('destroy on plain floor is a no-op', () => {
      expect(new Engine(level(['#####', '#@..#', '#####']), none).destroy()).toEqual({ kind: 'noop' });
    });
  });

  describe('other gates', () => {
    it('a door (D) blocks a step until it is opened', () => {
      expect(new Engine(level(['#####', '#@D.#', '#####']), none).step(1, 0)).toEqual({ kind: 'blocked' });
    });

    it('<space>ff warps straight past walls to any in-bounds destination', () => {
      const e = new Engine(level(['#####', '#@#G#', '#####']), none);
      expect(e.warp({ x: 3, y: 1 })).toEqual({ kind: 'won' });
    });

    it('a warp out of bounds is blocked and leaves the player put', () => {
      const e = new Engine(level(['#####', '#@.G#', '#####']), none);
      expect(e.warp({ x: 99, y: 1 })).toEqual({ kind: 'blocked' });
      expect(e.state.player).toEqual({ x: 1, y: 1 });
    });
  });
});

describe('Engine - find motions (f{char}, t{char}, ;)', () => {
  // Two x marks sit at columns 3 and 5 of the open row; the player starts at 1.
  const two = () => new Engine(level(['##########', '#@.x.x..G#', '##########']), none);

  it('f{char} jumps to the next such character to the right', () => {
    const e = two();
    expect(e.find('x', false, 1)).toEqual({ kind: 'moved' });
    expect(e.state.player).toEqual({ x: 3, y: 1 });
  });

  it('t{char} stops one tile before it', () => {
    const e = two();
    expect(e.find('x', true, 1)).toEqual({ kind: 'moved' });
    expect(e.state.player).toEqual({ x: 2, y: 1 });
  });

  it('a count picks the Nth occurrence: 2fx lands on the second x', () => {
    const e = two();
    expect(e.find('x', false, 2)).toEqual({ kind: 'moved' });
    expect(e.state.player).toEqual({ x: 5, y: 1 });
  });

  it('leaves the player put when the character is not on the row', () => {
    const e = two();
    expect(e.find('Q', false, 1)).toEqual({ kind: 'blocked' });
    expect(e.state.player).toEqual({ x: 1, y: 1 });
  });

  it('leaves the player put when a wall comes before the character', () => {
    const e = new Engine(level(['########', '#@.#.x.#', '########']), none);
    expect(e.find('x', false, 1)).toEqual({ kind: 'blocked' });
    expect(e.state.player).toEqual({ x: 1, y: 1 });
  });

  it('hops clean over a hazard, like every other jump', () => {
    const e = new Engine(level(['#########', '#@.Xx..G#', '#########']), none);
    expect(e.find('x', false, 1)).toEqual({ kind: 'moved' });
    expect(e.state.player).toEqual({ x: 4, y: 1 });
  });

  it('wins when the find lands on the uncovered goal', () => {
    const e = new Engine(level(['#######', '#@..G..#', '#######']), none);
    expect(e.find('G', false, 1)).toEqual({ kind: 'won' });
    expect(e.state.won).toBe(true);
  });

  it('; repeats the last find - for an f and for a t alike', () => {
    const f = two();
    f.find('x', false, 1);
    expect(f.repeatFind(1)).toEqual({ kind: 'moved' });
    expect(f.state.player).toEqual({ x: 5, y: 1 });

    const t = two();
    t.find('x', true, 1); // stops just left of the x at column 3
    expect(t.repeatFind(1)).toEqual({ kind: 'moved' });
    expect(t.state.player).toEqual({ x: 4, y: 1 }); // ...and again left of the x at 5
  });

  // Checked against Neovim 0.9.5: a failed find still becomes the one ; repeats.
  it('; repeats the last find even when that find failed', () => {
    const e = two();
    e.find('x', false, 1);
    const at = { ...e.state.player };
    expect(e.find('z', false, 1)).toEqual({ kind: 'blocked' });
    expect(e.repeatFind(1)).toEqual({ kind: 'blocked' });
    expect(e.state.player).toEqual(at);

    const far = two();
    expect(far.find('x', false, 5)).toEqual({ kind: 'blocked' });
    expect(far.repeatFind(1)).toEqual({ kind: 'moved' });
    expect(far.state.player).toEqual(at);
  });

  it('after a t, 2; lands where ; does, as in Neovim', () => {
    const once = two();
    once.find('x', true, 1);
    once.repeatFind(1);
    const counted = two();
    counted.find('x', true, 1);
    expect(counted.repeatFind(2)).toEqual({ kind: 'moved' });
    expect(counted.state.player).toEqual(once.state.player);
  });

  // The x tiles are at columns 3 and 5; start from column 7, right of both.
  const fromRight = () => {
    const e = two();
    e.state.player = { x: 7, y: 1 };
    return e;
  };
  const col = (e: Engine) => e.state.player.x;

  it('F and T look left, and a count takes the Nth', () => {
    for (const [before, count, x] of [[false, 1, 5], [false, 2, 3], [true, 1, 6], [true, 2, 4]] as const) {
      const e = fromRight();
      expect(e.find('x', before, count, -1)).toEqual({ kind: 'moved' });
      expect(col(e)).toBe(x);
    }
  });

  it('; repeats a T to the left, and skips the mark it stopped beside', () => {
    const e = fromRight();
    e.find('x', true, 1, -1);
    e.repeatFind(1);
    expect(col(e)).toBe(4);
  });

  it(', goes the other way and leaves ; going the original way', () => {
    const e = fromRight();
    e.find('x', false, 2, -1);
    expect(col(e)).toBe(3);
    e.repeatFind(1, true);
    expect(col(e)).toBe(5);
    e.repeatFind(1);
    expect(col(e)).toBe(3);
  });

  it(', after a t looks left as T does', () => {
    const e = two();
    e.find('x', true, 2); // column 4, between the marks
    expect(col(e)).toBe(4);
    expect(e.repeatFind(1, true)).toEqual({ kind: 'blocked' }); // the only x that way is right beside us
    e.step(1, 0);
    e.repeatFind(1, true);
    expect(col(e)).toBe(4);
  });

  it(', with no previous find is a no-op', () => {
    expect(two().repeatFind(1, true)).toEqual({ kind: 'noop' });
  });

  it('; with no previous find is a no-op', () => {
    expect(two().repeatFind(1)).toEqual({ kind: 'noop' });
  });

  // `;` after a t skips the tile beside the cursor as a match, but a barrier
  // there still ends the search. The `xG` past it must stay out of reach.
  it.each([
    ['a wall', '#'],
    ['a closed door', 'D'],
  ])('; after a t is stopped by %s right beside the cursor', (_name, barrier) => {
    const e = new Engine(level(['##########', `#@.x.${barrier}.xG#`, '##########']), none);
    expect(e.find('x', true, 1)).toEqual({ kind: 'moved' });
    e.step(1, 0);
    e.step(1, 0); // column 4, with the barrier at column 5
    expect(e.state.player).toEqual({ x: 4, y: 1 });
    expect(e.repeatFind(1)).toEqual({ kind: 'blocked' });
    expect(e.state.player).toEqual({ x: 4, y: 1 });
  });

  it('; after a t never lands inside a wall right beside the cursor', () => {
    const e = new Engine(level(['#########', '#@.x.#xG#', '#########']), none);
    e.find('x', true, 1);
    e.step(1, 0);
    e.step(1, 0);
    expect(e.repeatFind(1)).toEqual({ kind: 'blocked' });
    expect(e.state.player).toEqual({ x: 4, y: 1 });
  });

  it('; searches from the cursor, so walking back over a mark finds it again', () => {
    const e = two();
    e.find('x', false, 1); // onto the x at column 3
    expect(e.state.player).toEqual({ x: 3, y: 1 });
    e.step(-1, 0); // h, back to column 2
    expect(e.repeatFind(1)).toEqual({ kind: 'moved' });
    expect(e.state.player).toEqual({ x: 3, y: 1 }); // the mark just behind us, not the one at 5
  });

  it('; searches the row the cursor is on now, from where the cursor is', () => {
    const e = new Engine(level([
      '#######',
      '#@.x..#',
      '#.....#',
      '#..x.x#',
      '#######',
    ]), none);
    e.find('x', false, 1); // onto the x at (3, 1)
    expect(e.state.player).toEqual({ x: 3, y: 1 });
    e.step(0, 1);
    e.step(0, 1); // down to row 3 ...
    e.step(-1, 0);
    e.step(-1, 0); // ... and back to column 1
    expect(e.state.player).toEqual({ x: 1, y: 3 });
    expect(e.repeatFind(1)).toEqual({ kind: 'moved' });
    expect(e.state.player).toEqual({ x: 3, y: 3 }); // the mark just ahead, not the one at 5
  });
});
