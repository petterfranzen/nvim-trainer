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
  it('loads a save written when there were fewer levels as it stands', () => {
    // The shape a player's browser held before this level existed: 17 levels
    // unlocked (indices 0..16), nothing out of range for the level list now.
    const old = { highestUnlocked: 16, completed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] };
    store.set(KEY, JSON.stringify(old));
    expect(getProgress()).toEqual(old);
  });

  it('lets an old save reach the new last level by finishing the old last one', () => {
    store.set(KEY, JSON.stringify({ highestUnlocked: 16, completed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] }));
    markCompleted(16, LEVELS.length);
    expect(getProgress().highestUnlocked).toBe(LEVELS.length - 1);
    expect(getProgress().completed).toContain(16);
  });

  it('drops completed indices that are past the end of the level list', () => {
    store.set(KEY, JSON.stringify({ highestUnlocked: 10, completed: [0, 17, 18, 99] }));
    expect(getProgress().completed).toEqual([0, 17]);
  });
});
