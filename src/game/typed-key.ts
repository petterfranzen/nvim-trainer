/** What KeyReader looks at in a KeyboardEvent. */
export type KeyPress = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey'> & { getModifierState?: (name: string) => boolean };

/** Keys that only change the next one. They say nothing by themselves. */
const SILENT = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'OS', 'Fn', 'CapsLock', 'NumLock', 'Compose', 'Unidentified', 'Process']);

/**
 * Reads the character someone typed, wherever it is on their keyboard. Many
 * layouts have $, { or @ behind AltGr (Option on a Mac), so Alt alone does
 * not make a shortcut: what it types decides.
 */
export class KeyReader {
  private afterDead = false;

  /** The key as the game should take it, or null for a browser shortcut or a key that says nothing yet. */
  read(e: KeyPress): string | null {
    if (SILENT.has(e.key) || isShortcut(e)) return null;
    // ~ and ^ are often dead keys: they wait for a letter, or a space to stand
    // alone. That space is not a key of its own.
    const wasDead = this.afterDead;
    this.afterDead = e.key === 'Dead';
    return this.afterDead || (wasDead && e.key === ' ') ? null : e.key;
  }
}

function isShortcut(e: KeyPress): boolean {
  if (e.metaKey) return true;
  // Windows may report AltGr as Ctrl and Alt together.
  if (e.ctrlKey && !e.altKey) return true;
  if (!e.altKey || e.getModifierState?.('AltGraph')) return false;
  // Alt with a letter, a digit or a named key is a shortcut: a menu, a tab, or back.
  return e.key !== 'Dead' && (e.key.length !== 1 || /[a-z0-9 ]/i.test(e.key));
}

/** One line for a key that will not do what its owner expects, or '' for any other. */
export function keyAdvice(e: KeyPress): string {
  if (e.key.startsWith('Arrow')) return 'Arrow keys rest here. Move with h, j, k and l.';
  if (e.key.length !== 1 || !/\p{L}/u.test(e.key)) return '';
  // Option types π, µ and Ω on any Mac, and AltGr µ on many others: no other alphabet.
  const isSymbol = e.altKey || e.getModifierState?.('AltGraph');
  if (!/\p{Script=Latin}/u.test(e.key)) return isSymbol ? '' : 'Switch your keyboard to Latin letters, or choose Keys below.';
  return e.getModifierState?.('CapsLock') ? 'Caps Lock is on, and big letters are other keys. Turn it off.' : '';
}
