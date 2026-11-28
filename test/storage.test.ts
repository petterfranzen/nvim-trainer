import { describe, it, expect, beforeEach } from 'vitest';
import { getProgress } from '../src/game/storage.ts';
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
