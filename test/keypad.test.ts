import { describe, expect, it } from 'vitest';
import { ALL_COMMANDS } from '../src/game/commands.ts';
import { InputBuffer } from '../src/game/input.ts';
import { keypadHtml, type KeypadState } from '../src/game/keypad.ts';
import type { CommandId } from '../src/game/types.ts';

const ALL = new Set(ALL_COMMANDS.map((c) => c.id));

/** The keys each button sends, in order, as KeyboardEvent.key values. */
function sent(state: KeypadState): string[][] {
  return [...keypadHtml(state).matchAll(/data-keys="([^"]*)"/g)].map((m) =>
    m[1].split(' ').map((key) => (key === 'Space' ? ' ' : key)),
  );
}

describe('the keys on the screen', () => {
  it('has one key for every command, and each one types that command', () => {
    const buttons = sent({ mode: 'commands', unlocked: ALL, fresh: [] });
    // A count is not a key of its own: it is any digit before a motion.
    for (const digit of '123456789') expect(buttons).toContainEqual([digit]);
    for (const id of ALL) {
      if (id === 'count') continue;
      const typed = buttons.some((keys) => {
        const input = new InputBuffer();
        // A find is finished by the character picked on the next set of keys.
        const all = ['f', 't', 'F', 'T'].includes(keys[0]) ? [...keys, 'x'] : keys;
        const results = all.map((key) => input.handleKey(key));
        const last = results.at(-1);
        return last?.id === id;
      });
      expect(typed, id).toBe(true);
    }
  });

  it('offers only what is unlocked, and marks what is new', () => {
    const unlocked = new Set<CommandId>(['h', 'j', 'k', 'l', 'dd']);
    const html = keypadHtml({ mode: 'commands', unlocked, fresh: ['dd'] });
    expect(html).toContain('data-keys="d d"');
    expect(html).not.toContain('data-keys="y y"');
    expect(html.match(/pad-key fresh/g)).toHaveLength(1);
  });

  it('offers the characters on the row after f, and a way out', () => {
    expect(sent({ mode: 'target', characters: ['x', 'G'] })).toEqual([['x'], ['G'], ['Escape']]);
    expect(sent({ mode: 'target', characters: [] })).toEqual([['Escape']]);
  });

  it('can type every file name in the finder', () => {
    const keys = sent({ mode: 'finder', names: ['utils.ts', 'index.ts'] }).map(([key]) => key);
    for (const letter of 'utilsndex') expect(keys).toContain(letter);
    for (const key of ['Escape', 'Backspace', 'ArrowUp', 'ArrowDown', 'Enter']) expect(keys).toContain(key);
  });

  it('has just Enter on a level card', () => {
    expect(sent({ mode: 'card' })).toEqual([['Enter']]);
  });
});
