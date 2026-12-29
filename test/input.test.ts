import { describe, it, expect } from 'vitest';
import { InputBuffer } from '../src/game/input.ts';

function feed(keys: string[]) {
  const buffer = new InputBuffer();
  return keys.map((k) => buffer.handleKey(k));
}

describe('InputBuffer', () => {
  it('turns a plain motion key into a count-1 command', () => {
    expect(feed(['h'])).toEqual([{ id: 'h', count: 1 }]);
    expect(feed(['G'])[0]).toEqual({ id: 'G', count: 1 });
    expect(feed(['$'])[0]).toEqual({ id: '$', count: 1 });
    expect(feed(['p'])[0]).toEqual({ id: 'p', count: 1 });
  });

  it('buffers a digit count and applies it to the next command', () => {
    expect(feed(['3', 'j'])).toEqual([null, { id: 'j', count: 3 }]);
    expect(feed(['9', 'l'])[1]).toEqual({ id: 'l', count: 9 });
  });

  it('treats a 0 after a digit as part of the count, not the start-of-line motion', () => {
    expect(feed(['1', '0', 'j'])).toEqual([null, null, { id: 'j', count: 10 }]);
  });

  it('treats a leading 0 on its own as the start-of-line motion', () => {
    expect(feed(['0'])).toEqual([{ id: '0', count: 1 }]);
  });

  it('recognises the doubled chords gg, dd and yy', () => {
    expect(feed(['g', 'g'])).toEqual([null, { id: 'gg', count: 1 }]);
    expect(feed(['d', 'd'])).toEqual([null, { id: 'dd', count: 1 }]);
    expect(feed(['y', 'y'])).toEqual([null, { id: 'yy', count: 1 }]);
  });

  it('applies a pending count to a doubled chord', () => {
    expect(feed(['2', 'd', 'd'])[2]).toEqual({ id: 'dd', count: 2 });
    expect(feed(['5', 'y', 'y'])[2]).toEqual({ id: 'yy', count: 5 });
  });

  it('recognises the <space>ff leader sequence', () => {
    expect(feed([' ', 'f', 'f'])).toEqual([null, null, { id: 'ff', count: 1 }]);
  });

  it('swallows the key that breaks a d, y or g, as Neovim does', () => {
    // dl deletes a character, yl copies one and gl is unmapped: in none of
    // them does l move the cursor.
    for (const opener of ['d', 'y', 'g']) {
      expect(feed([opener, 'l', 'l'])).toEqual([null, null, { id: 'l', count: 1 }]);
      expect(feed([opener, '$', 'j'])).toEqual([null, null, { id: 'j', count: 1 }]);
    }
    expect(feed(['g', 'x', 'g', 'g'])).toEqual([null, null, null, { id: 'gg', count: 1 }]);
  });

  it('swallows the whole motion after d or y, not only its first key', () => {
    for (const keys of [['d', '3', 'l'], ['3', 'd', 'l'], ['d', 'f', 'x'], ['d', 'f', '3'], ['y', 't', 'x'], ['d', 'i', 'w'], ['d', 'g', 'g'], ['d', 'g', 'j']]) {
      expect(feed([...keys, 'l'])).toEqual([...keys.map(() => null), { id: 'l', count: 1 }]);
    }
  });

  it('swallows the key after every other operator or waiting key', () => {
    const complete = ['cl', 'c$', 'cw', '>l', '<j', '=G', '!l', 'rl', 'rj', 'r3', 'ml', 'ql', '@l', '"l', "'l", '`l', '[l', ']l', 'zl', 'Zl', 'cfl', 'ciw', 'c3l', '>gg', 'g~l', 'gUiw', 'gcl', 'gql', "g'l", 'zfl', 'zyl', 'zug', 'z6l', 'dvl', "d'l", 'd]l'];
    for (const keys of complete.map((s) => s.split(''))) {
      expect(feed([...keys, 'l']), keys.join('')).toEqual([...keys.map(() => null), { id: 'l', count: 1 }]);
    }
  });

  it('reads F and T with their target, and , on its own', () => {
    expect(feed(['F', 'l', 'l'])).toEqual([null, { id: 'F', count: 1, target: 'l' }, { id: 'l', count: 1 }]);
    expect(feed(['2', 'T', 'Shift', 'G']).at(-1)).toEqual({ id: 'T', count: 2, target: 'G' });
    expect(feed(['F', 'Escape', 'l'])).toEqual([null, null, { id: 'l', count: 1 }]);
    expect(feed(['3', ',', 'l'])).toEqual([null, { id: ',', count: 3 }, { id: 'l', count: 1 }]);
    expect(feed(['d', 'F', 'l', 'd', ',', 'l'])).toEqual([null, null, null, null, null, { id: 'l', count: 1 }]);
  });

  it('does not wait after a key that is complete on its own', () => {
    for (const key of ['x', 'D', 'Y', 'u', 'J', '~']) {
      expect(feed([key, 'l']), key).toEqual([null, { id: 'l', count: 1 }]);
    }
  });

  it('takes Enter as the end of an operator or waiting key', () => {
    for (const key of ['d', 'r', 'z']) expect(feed([key, 'Enter', 'l'])[2]).toEqual({ id: 'l', count: 1 });
  });

  it('cancels a pending d, y or g on Escape, so the next key moves', () => {
    for (const keys of [['d'], ['y'], ['g'], ['3', 'd'], ['d', 'f']]) {
      expect(feed([...keys, 'Escape', 'l']).at(-1)).toEqual({ id: 'l', count: 1 });
    }
  });

  it('ignores the Shift keydown before a shifted key that follows d', () => {
    expect(feed(['d', 'Shift', '$'])).toEqual([null, null, null]);
    expect(feed(['d', 'Shift', 'G', 'l']).at(-1)).toEqual({ id: 'l', count: 1 });
  });

  it('clears a stray count when an unrecognised key interrupts it', () => {
    expect(feed(['3', 'x', 'j'])).toEqual([null, null, { id: 'j', count: 1 }]);
  });

  it('shows the pending buffer, rendering the leader space as <space>', () => {
    const buffer = new InputBuffer();
    buffer.handleKey('3');
    buffer.handleKey('g');
    expect(buffer.displayBuffer).toBe('3g');
    buffer.handleKey('x'); // clears both pending pieces
    buffer.handleKey(' ');
    buffer.handleKey('f');
    expect(buffer.displayBuffer).toBe('<space>f');
  });

  it('clears a pending count when a broken chord swallows it', () => {
    // '3' sets a count, 'g' starts the gg chord, 'x' breaks it. The count is
    // dropped along with the stale sequence (pinned against the pre-split code).
    const buffer = new InputBuffer();
    expect(buffer.handleKey('3')).toBeNull();
    expect(buffer.handleKey('g')).toBeNull();
    expect(buffer.handleKey('x')).toBeNull();
    expect(buffer.displayBuffer).toBe('');
  });
});

describe('InputBuffer - the character finds f{char}, t{char} and ;', () => {
  it('holds f or t until the next key, which becomes the character', () => {
    expect(feed(['f'])).toEqual([null]);
    expect(feed(['f', 'x'])).toEqual([null, { id: 'f', count: 1, target: 'x' }]);
    expect(feed(['t', 'x'])[1]).toEqual({ id: 't', count: 1, target: 'x' });
  });

  it('takes the very next key as the character, even a command key or a digit', () => {
    expect(feed(['f', 'h'])[1]).toEqual({ id: 'f', count: 1, target: 'h' });
    expect(feed(['f', '3'])[1]).toEqual({ id: 'f', count: 1, target: '3' });
    expect(feed(['t', 'G'])[1]).toEqual({ id: 't', count: 1, target: 'G' });
    expect(feed(['f', ' '])[1]).toEqual({ id: 'f', count: 1, target: ' ' });
  });

  it('applies a pending count to the find: 2fx', () => {
    expect(feed(['2', 'f', 'x'])).toEqual([null, null, { id: 'f', count: 2, target: 'x' }]);
  });

  it('cancels a pending find on Escape and leaves the buffer clean', () => {
    expect(feed(['f', 'Escape'])).toEqual([null, null]);
    const buffer = new InputBuffer();
    buffer.handleKey('f');
    expect(buffer.displayBuffer).toBe('f');
    expect(buffer.handleKey('Escape')).toBeNull();
    expect(buffer.displayBuffer).toBe('');
    expect(buffer.handleKey('l')).toEqual({ id: 'l', count: 1 });
  });

  it('reads ; as a plain motion key', () => {
    expect(feed([';'])).toEqual([{ id: ';', count: 1 }]);
  });

  it('reads the character after t, ignoring the Shift keydown a real keyboard sends first', () => {
    const buffer = new InputBuffer();
    expect(buffer.handleKey('t')).toBeNull();
    expect(buffer.handleKey('Shift')).toBeNull(); // a modifier, not a character
    expect(buffer.displayBuffer).toBe('t'); // ...so the find is still open
    expect(buffer.handleKey('G')).toEqual({ id: 't', count: 1, target: 'G' });
    expect(feed(['t', 'G'])).toEqual([null, { id: 't', count: 1, target: 'G' }]);
  });

  it('ignores any key that is not a single character while a find is pending', () => {
    for (const key of ['Shift', 'CapsLock', 'ArrowRight', 'F5', 'Control']) {
      const buffer = new InputBuffer();
      buffer.handleKey('f');
      expect(buffer.handleKey(key)).toBeNull();
      expect(buffer.handleKey('X')).toEqual({ id: 'f', count: 1, target: 'X' });
    }
  });

  it('still lets Escape cancel a pending find that has ignored a Shift', () => {
    const buffer = new InputBuffer();
    buffer.handleKey('f');
    expect(buffer.handleKey('Shift')).toBeNull();
    expect(buffer.handleKey('Escape')).toBeNull();
    expect(buffer.displayBuffer).toBe('');
    expect(buffer.handleKey('l')).toEqual({ id: 'l', count: 1 });
  });

  it('shows the pending find in the buffer alongside its count', () => {
    const buffer = new InputBuffer();
    buffer.handleKey('3');
    buffer.handleKey('t');
    expect(buffer.displayBuffer).toBe('3t');
  });
});
