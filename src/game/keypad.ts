import { commandInfo } from './commands.ts';
import { escapeHtml } from './escape.ts';
import type { CommandId } from './types.ts';

/**
 * The keys on the screen for a visitor without a keyboard. They are not a
 * second way to control the game: each one sends the keydown events a real
 * keyboard would, so counts, chords and finds go through the same parser.
 */

/** Which keys make sense right now. */
export type KeypadState =
  /**
   * `undo`: show u where Esc is, which has nothing to cancel then.
   * `digit`: point at the numbers, and at this one of them unless it is ''.
   */
  | { mode: 'commands'; unlocked: ReadonlySet<CommandId>; fresh: readonly CommandId[]; undo?: boolean; digit?: string }
  /** After f, t, F or T: the characters there are to aim at on this row. */
  | { mode: 'target'; characters: readonly string[] }
  /** The file finder is open: the letters its file names are made of. */
  | { mode: 'finder'; names: readonly string[] }
  /** A level-complete card is up. */
  | { mode: 'card' };

/** One row per kind of command; hjkl sits lowest, nearest the thumb. */
const ROWS: CommandId[][] = [
  ['f', 't', ';', 'F', 'T', ','],
  ['w', 'b', 'e', 'gg', 'G', '0', '$'],
  ['dd', 'yy', 'p', 'ff'],
  ['h', 'j', 'k', 'l'],
];
const WALK_KEYS = new Set(['h', 'j', 'k', 'l']);

/** What a key sends, as KeyboardEvent.key values. The finds send only their opener. */
function keysOf(id: CommandId): string[] {
  return id === 'ff' ? [' ', 'f', 'f'] : [...id];
}

/** `keys` travel in one attribute; a space key is written as Space to split on spaces. */
function keyHtml(label: string, keys: string[], name: string, cls = ''): string {
  const sent = keys.map((key) => (key === ' ' ? 'Space' : key)).join(' ');
  return `<button type="button" class="pad-key ${escapeHtml(cls)}" data-keys="${escapeHtml(sent)}" aria-label="${escapeHtml(name)}">${escapeHtml(label)}</button>`;
}
const rowHtml = (keys: string[], cls = '') => `<div class="key-row ${escapeHtml(cls)}">${keys.join('')}</div>`;
const ESCAPE = keyHtml('Esc', ['Escape'], 'Escape', 'quiet');
const UNDO = keyHtml('u', ['u'], 'u: take back a move', 'quiet');
/** Sits where the 123 key was, so the same spot opens and closes the numbers. */
const BACK = '<button type="button" class="pad-key quiet" aria-label="back to the commands">hjkl</button>';

function commandsHtml(unlocked: ReadonlySet<CommandId>, fresh: readonly CommandId[], undo = false, next?: string): string {
  const rows = ROWS.map((row) => {
    const keys = row
      .filter((id) => unlocked.has(id))
      .map((id) => {
        const info = commandInfo(id);
        const cls = fresh.includes(id) ? 'fresh' : '';
        return keyHtml(id === 'ff' ? info.keys : id, keysOf(id), `${info.keys}: ${info.description}`, cls);
      });
    if (row.includes('h')) {
      const cls = next === undefined ? 'quiet' : 'fresh';
      keys.push(undo ? UNDO : ESCAPE, `<button type="button" class="pad-key ${escapeHtml(cls)}" data-digits aria-label="numbers, to repeat a motion">123</button>`);
    }
    return keys.length ? rowHtml(keys, row.includes('h') ? 'walk' : '') : '';
  });
  const digit = (d: string) => keyHtml(d, [d], d, d === next ? 'fresh' : '');
  return `
    <div class="key-set commands">${rows.join('')}</div>
    <div class="key-set digits">
      ${rowHtml([...[...'12345'].map(digit), ESCAPE])}
      ${rowHtml([...[...'67890'].map(digit), BACK])}
    </div>`;
}

function finderHtml(names: readonly string[]): string {
  const letters = [...new Set(names.join('').toLowerCase().replace(/[^a-z0-9]/g, ''))].sort();
  const rows: string[] = [];
  for (let i = 0; i < letters.length; i += 7) rows.push(rowHtml(letters.slice(i, i + 7).map((c) => keyHtml(c, [c], c))));
  rows.push(
    rowHtml([
      ESCAPE,
      keyHtml('⌫', ['Backspace'], 'Backspace', 'quiet'),
      keyHtml('↑', ['ArrowUp'], 'previous file', 'quiet'),
      keyHtml('↓', ['ArrowDown'], 'next file', 'quiet'),
      keyHtml('Enter', ['Enter'], 'Enter', 'fresh'),
    ]),
  );
  return `<div class="key-set">${rows.join('')}</div>`;
}

export function keypadHtml(state: KeypadState): string {
  switch (state.mode) {
    case 'commands':
      return commandsHtml(state.unlocked, state.fresh, state.undo, state.digit);
    case 'target': {
      const keys = state.characters.map((c) => keyHtml(c, [c], c, 'fresh'));
      const note = keys.length ? 'Which character?' : 'Nothing to aim at on this row.';
      return `<div class="key-set"><p class="key-note">${escapeHtml(note)}</p>${rowHtml([...keys, ESCAPE])}</div>`;
    }
    case 'finder':
      return finderHtml(state.names);
    case 'card':
      return `<div class="key-set card-keys">${rowHtml([keyHtml('Enter', ['Enter'], 'Enter', 'fresh')])}</div>`;
  }
}

/** Keeps the keys on the screen up to date. */
export class Keypad {
  private shown = '';
  private pad: HTMLElement;
  private note: HTMLElement;

  /** `note` reads out what a new set of keys asks for. */
  constructor(pad: HTMLElement, note: HTMLElement) {
    this.pad = pad;
    this.note = note;
  }

  /** `pending`: a command is half typed. */
  show(state: KeypadState, pending: boolean) {
    this.pad.classList.toggle('pending', pending);
    const html = keypadHtml(state);
    if (html === this.shown) return; // a key being held down stays in place
    // A smaller set of keys keeps the height of the commands, so the board
    // above it does not jump.
    if (state.mode === 'commands') this.pad.style.setProperty('min-height', '0');
    else if (this.shown.includes('commands')) {
      this.pad.style.setProperty('min-height', `${this.pad.offsetHeight}px`);
    }
    this.shown = html;
    const hadFocus = this.pad.contains(document.activeElement);
    this.pad.innerHTML = html;
    this.note.textContent = this.pad.querySelector('.key-note')?.textContent ?? '';
    if (hadFocus) focusFirstKey(this.pad);
  }
}

const HOLD_DELAY = 350;
const HOLD_EVERY = 110;

/** Sends the keys of an on-screen key as keydown events, just as a keyboard would. */
function press(button: HTMLElement) {
  for (const key of button.dataset.keys!.split(' ')) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: key === 'Space' ? ' ' : key, bubbles: true, cancelable: true }));
  }
}

/** For a screen reader or a switch, whose place is lost when the keys change. */
function focusFirstKey(pad: HTMLElement) {
  const keys = [...pad.querySelectorAll<HTMLElement>('.pad-key')];
  keys.find((key) => getComputedStyle(key).visibility === 'visible')?.focus({ preventScroll: true });
}

/** Makes the keys inside `pad` work. Its contents may be redrawn at any time. */
export function listenToKeypad(pad: HTMLElement) {
  let hold: ReturnType<typeof setTimeout> | undefined;
  const release = () => clearTimeout(hold);

  const use = (target: EventTarget | null): HTMLElement | null => {
    const button = (target as HTMLElement).closest<HTMLElement>('.pad-key');
    if (!button) return null;
    pad.classList.toggle('show-digits', 'digits' in button.dataset);
    if (button.dataset.keys) press(button);
    return button;
  };

  pad.addEventListener('pointerdown', (e) => {
    release();
    if (e.button !== 0) return;
    const keys = use(e.target)?.dataset.keys;
    if (!keys || !WALK_KEYS.has(keys)) return;
    // Holding a walk key keeps walking, like a keyboard's own repeat, until
    // the finger lifts or other keys take this one's place.
    const button = (e.target as HTMLElement).closest<HTMLElement>('.pad-key')!;
    const again = () => {
      if (!button.isConnected) return;
      press(button);
      hold = setTimeout(again, HOLD_EVERY);
    };
    hold = setTimeout(again, HOLD_DELAY);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) pad.addEventListener(type, release);
  // Keep the focus where it was, and no long-press menu.
  pad.addEventListener('mousedown', (e) => e.preventDefault());
  pad.addEventListener('contextmenu', (e) => e.preventDefault());
  // A click without a pointer comes from a screen reader or a switch.
  pad.addEventListener('click', (e) => {
    if (e.detail !== 0) return;
    const digitsShown = pad.classList.contains('show-digits');
    (e.target as HTMLElement).closest<HTMLElement>('.pad-key')?.focus();
    use(e.target);
    if (pad.classList.contains('show-digits') !== digitsShown) focusFirstKey(pad);
  });
}

/** Chosen with the Keys button: typing does not put the keys away then. */
let chosen = false;
const show = (keys: boolean) => document.documentElement.classList.toggle('touch', keys);
export const keysAreShown = () => document.documentElement.classList.contains('touch');

/** The way out for a key that a keyboard does not have: the same keys on a computer's screen. */
export const KEYS_BUTTON = '<button type="button" class="levels-btn keys-btn" aria-label="Keys on the screen">Keys</button>';
export const KEYS_NOTE = 'A key your keyboard does not have? Choose Keys in the game.';

export function listenToKeysButton(button: HTMLElement) {
  // The focus stays out of it, or the next space would press it again.
  button.addEventListener('mousedown', (e) => e.preventDefault());
  button.addEventListener('click', (e) => {
    chosen = !keysAreShown();
    show(chosen);
    // A click without a pointer came from the keyboard, with the focus on the button.
    if (e.detail === 0) button.blur();
  });
}

/**
 * Shows the on-screen keys (the `touch` class on <html>) on a phone or as soon
 * as the screen is touched, and puts them away when a real keyboard is used.
 */
export function followInputDevice() {
  show(matchMedia('(hover: none) and (pointer: coarse)').matches);
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') show(true);
  });
  document.addEventListener('keydown', (e) => {
    if (!chosen && e.isTrusted && e.key.length === 1 && e.key !== ' ') show(false);
  });
}
