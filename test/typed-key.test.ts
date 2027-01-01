import { describe, expect, it } from 'vitest';
import { InputBuffer } from '../src/game/input.ts';
import { keyAdvice, KeyReader, type KeyPress } from '../src/game/typed-key.ts';
import { KEY_HINTS } from '../src/maze/world.ts';

type Held = 'shift' | 'ctrl' | 'alt' | 'meta' | 'altgr' | 'caps';
const press = (key: string, ...held: Held[]): KeyPress => ({
  key,
  ctrlKey: held.includes('ctrl'),
  altKey: held.includes('alt'),
  metaKey: held.includes('meta'),
  getModifierState: (name) => (name === 'AltGraph' && held.includes('altgr')) || (name === 'CapsLock' && held.includes('caps')),
});
/** What the game gets from these key presses. */
const typed = (...presses: KeyPress[]) => {
  const keys = new KeyReader();
  return presses.map((e) => keys.read(e)).filter((key) => key !== null);
};

const letters = [...'hjklwbegdypftu'].map((key): [string, KeyPress[]] => [key, [press(key)]]);
const capitals = [...'GFTMXDS'].map((key): [string, KeyPress[]] => [key, [press('Shift', 'shift'), press(key, 'shift')]]);
const digits = [...'0123456789'].map((key): [string, KeyPress[]] => [key, [press(key)]]);
const named = [' ', 'Escape', 'Enter', 'Backspace'].map((key): [string, KeyPress[]] => [key, [press(key)]]);
const same: [string, KeyPress[]][] = [
  ...letters,
  ...capitals,
  ...digits,
  ...named,
  [',', [press(',')]],
  [';', [press('Shift', 'shift'), press(';', 'shift')]],
];

// The Swedish layout, as browsers report it. Danish and Norwegian have the
// same characters behind the same kind of key.
const LAYOUTS: Record<string, [string, KeyPress[]][]> = {
  'Windows, AltGr': [...'$@{[]}\\~'].map((key) => [key, [press('Control', 'ctrl'), press('AltGraph', 'altgr'), press(key, 'altgr')]]),
  'Windows, AltGr as Ctrl and Alt': [...'$@{[]}\\~'].map((key) => [key, [press('Control', 'ctrl'), press('Alt', 'ctrl', 'alt'), press(key, 'ctrl', 'alt')]]),
  'Linux, AltGr': [...'$@{[]}\\~'].map((key) => [key, [press('AltGraph'), press(key, 'altgr')]]),
  'Mac, Option': [...'$@{[]}\\~'].map((key) => [key, [press('Alt', 'alt'), press(key, 'alt')]]),
};

describe.each(Object.entries(LAYOUTS))('a Swedish keyboard: %s', (_, symbols) => {
  it.each([...same, ...symbols])('types %s', (key, presses) => {
    expect(typed(...presses)).toEqual([key]);
  });

  it('keeps a command that is half typed', () => {
    const [, dollar] = symbols.find(([key]) => key === '$')!;
    const input = new InputBuffer();
    const keys = typed(press('3'), press('Shift', 'shift'), press('f'), ...dollar);
    const commands = keys.map((key) => input.handleKey(key)).filter(Boolean);
    expect(commands).toEqual([expect.objectContaining({ id: 'f', count: 3, target: '$' })]);
  });
});

describe('dead keys', () => {
  it('say nothing until they have typed something', () => {
    for (const held of [[], ['shift'], ['altgr'], ['alt'], ['ctrl', 'alt']] as Held[][]) expect(typed(press('Dead', ...held))).toEqual([]);
  });

  it('take a space to stand alone, and that space is not the one that starts a command', () => {
    expect(typed(press('Dead'), press(' '), press('l'), press(' '))).toEqual(['l', ' ']);
  });

  it('give ~ or ^ where the browser says so', () => {
    expect(typed(press('Dead', 'altgr'), press('~'))).toEqual(['~']);
    expect(typed(press('Dead', 'shift'), press('^'))).toEqual(['^']);
  });

  it('are not needed for anything the maze teaches', () => {
    expect(Object.keys(KEY_HINTS).filter((find) => /[~^`´¨]/.test(find))).toEqual([]);
  });
});

describe('browser shortcuts', () => {
  it.each([
    ['Ctrl+l', press('l', 'ctrl')],
    ['Ctrl+Shift+T', press('T', 'ctrl', 'shift')],
    ['Ctrl+0', press('0', 'ctrl')],
    ['Cmd+w', press('w', 'meta')],
    ['Cmd+Option+j', press('j', 'meta', 'alt')],
    ['Alt+f', press('f', 'alt')],
    ['Alt+1', press('1', 'alt')],
    ['Alt+Left', press('ArrowLeft', 'alt')],
    ['Ctrl+Alt+t', press('t', 'ctrl', 'alt')],
  ])('leaves %s alone', (_, e) => {
    expect(typed(e)).toEqual([]);
  });
});

describe('a line for a key that will not do what you expect', () => {
  it('has one for the arrow keys', () => {
    for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight']) expect(keyAdvice(press(key))).toMatch(/^Arrow keys rest here\. Move with h, j, k and l\./);
  });

  it('has one for Caps Lock, but only for letters', () => {
    expect(keyAdvice(press('L', 'caps'))).toMatch(/^Caps Lock is on/);
    expect(keyAdvice(press('5', 'caps'))).toBe('');
    expect(keyAdvice(press('L', 'shift'))).toBe('');
  });

  it('has one for an alphabet without h, j, k and l', () => {
    for (const key of ['р', 'η', 'ה']) expect(keyAdvice(press(key))).toMatch(/choose Keys below/);
    expect(keyAdvice(press('å'))).toBe('');
  });

  it('does not take a symbol behind Option or AltGr for another alphabet', () => {
    for (const key of ['π', 'µ', 'Ω']) {
      expect(keyAdvice(press(key, 'alt'))).toBe('');
      expect(keyAdvice(press(key, 'altgr'))).toBe('');
    }
  });
});
