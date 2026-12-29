import { describe, it, expect, beforeEach } from 'vitest';
import { getProgress, markCompleted } from '../src/game/storage.ts';
import { LEVELS } from '../src/game/levels.ts';

const KEY = 'nvim-trainer:progress';
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
});

describe('storage - corrupt or out-of-range saved progress', () => {
  it('clamps highestUnlocked into [0, LEVELS.length - 1]', () => {
    store.set(KEY, JSON.stringify({ highestUnlocked: 99, completed: [] }));
    expect(getProgress().highestUnlocked).toBe(LEVELS.length - 1);
    store.set(KEY, JSON.stringify({ highestUnlocked: -4, completed: [] }));
    expect(getProgress().highestUnlocked).toBe(0);
    store.set(KEY, JSON.stringify({ highestUnlocked: 2.7, completed: [] }));
    expect(getProgress().highestUnlocked).toBe(2);
  });

  it('keeps only valid integer level indices in completed', () => {
    store.set(KEY, JSON.stringify({ highestUnlocked: 1, completed: [0, 1.5, -1, 999, 'x', null, 2] }));
    expect(getProgress().completed).toEqual([0, 2]);
  });

  it('falls back to a fresh start on garbage', () => {
    store.set(KEY, 'not json');
    expect(getProgress()).toEqual({ highestUnlocked: 0, completed: [] });
  });
});

describe('storage - a save from before the last level still loads', () => {
  it('unlocks the new last level for a save that had finished the old one', () => {
    // The shape a player's browser held before level 18 existed: 17 levels
    // unlocked (indices 0..16), all completed. Finishing level 17 is what
    // should have unlocked level 18, so it now does.
    const old = { highestUnlocked: 16, completed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] };
    store.set(KEY, JSON.stringify(old));
    expect(getProgress()).toEqual({ highestUnlocked: 17, completed: old.completed });
  });

  it('unlocks level 19 for a save that had finished all 18', () => {
    const completed = Array.from({ length: 18 }, (_, i) => i);
    store.set(KEY, JSON.stringify({ highestUnlocked: 17, completed }));
    expect(getProgress()).toEqual({ highestUnlocked: 18, completed });
  });

  it('leaves a save alone when its highest level was not completed', () => {
    // Same old save, but level 17 (index 16) was never finished - the player
    // stopped one short, so there is nothing to unlock.
    const old = { highestUnlocked: 16, completed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] };
    store.set(KEY, JSON.stringify(old));
    expect(getProgress()).toEqual(old);
  });

  it('lets an old save reach the new last level by finishing the old last one', () => {
    store.set(KEY, JSON.stringify({ highestUnlocked: LEVELS.length - 2, completed: [0] }));
    markCompleted(LEVELS.length - 2, LEVELS.length);
    expect(getProgress().highestUnlocked).toBe(LEVELS.length - 1);
    expect(getProgress().completed).toContain(LEVELS.length - 2);
  });

  it('drops completed indices that are past the end of the level list', () => {
    store.set(KEY, JSON.stringify({ highestUnlocked: 10, completed: [0, 17, LEVELS.length, 99] }));
    expect(getProgress().completed).toEqual([0, 17]);
  });
});
