import type { CommandId } from './types.ts';

export interface ParsedCommand {
  id: CommandId;
  count: number;
  /**
   * The character a completed f/t find is targeting. Only f/t commands
   * carry it; every other command leaves it undefined.
   */
  target?: string;
}

const SIMPLE_KEYS: Record<string, CommandId> = {
  h: 'h', j: 'j', k: 'k', l: 'l',
  w: 'w', b: 'b', e: 'e',
  $: '$',
  G: 'G',
  p: 'p',
  ';': ';',
};

// Multi-key sequences, keyed by their full key string in order. Doubled
// chords (gg/dd/yy) are just this table's 2-key case; <space>ff is a 3-key
// one - one mechanism covers both instead of a separate doubled-letter
// special case plus a separate leader-key special case.
const SEQUENCES: Record<string, CommandId> = {
  gg: 'gg',
  dd: 'dd',
  yy: 'yy',
  ' ff': 'ff',
};
const MAX_SEQUENCE_LEN = Math.max(...Object.keys(SEQUENCES).map((s) => s.length));

/** Keys that open a "{char}" find and swallow the very next key as its target. */
const FIND_KEYS: Record<string, CommandId> = { f: 'f', t: 't' };

/**
 * Turns a stream of raw keydown characters into Vim-style commands: digit
 * counts (e.g. "3j"), multi-key sequences (doubled chords gg/dd/yy, and the
 * leader sequence <space>ff), and the character finds f{char}/t{char} - the
 * key after an f or a t is always taken as the target character, whatever it
 * is, until Escape cancels it. A key that can't continue any sequence prefix
 * breaks the pending buffer, just like real Vim breaking a chord on an
 * unexpected key.
 */
export class InputBuffer {
  /** 'f' or 't' while the next key is being read as the find's target. */
  private pendingFind: CommandId | null = null;
  private pendingSequence = '';
  private pendingCount = '';

  /** Returns a completed command, or null while still buffering input. */
  handleKey(key: string): ParsedCommand | null {
    if (this.pendingFind) return this.takeFindTarget(key);
    if (this.takeCountDigit(key)) return null;
    const sequenced = this.continueSequence(key);
    if (sequenced !== undefined) return sequenced;
    return this.startOrMatch(key);
  }

  /**
   * Consumes the key that follows an f/t as the find's target character:
   * a command key, a digit or a space is still a valid target, exactly as
   * in Vim (there, f<Space> works). Escape is the one exception - it
   * cancels the pending find and does nothing else.
   *
   * A key that isn't a single character - Shift, CapsLock, an arrow, an
   * F-key - is not a target at all: on a real keyboard the Shift keydown
   * always arrives before the shifted character it produces, so taking it
   * would make t<Shift>G mean "find Shift" and run the G on its own. Those
   * keys are ignored and the find stays open.
   */
  private takeFindTarget(key: string): ParsedCommand | null {
    const id = this.pendingFind!;
    if (key === 'Escape') {
      this.pendingFind = null;
      this.pendingCount = '';
      return null;
    }
    if (key.length !== 1) return null;
    this.pendingFind = null;
    return { id, count: this.consumeCount(), target: key };
  }

  /**
   * Absorbs a digit into the pending count. Returns true when the key was
   * consumed as part of a count, false to keep processing it.
   */
  private takeCountDigit(key: string): boolean {
    // A leading '0' with no count yet is the "start of line" motion, not a digit.
    if (key >= '1' && key <= '9') {
      this.pendingCount += key;
      return true;
    }
    if (key === '0' && this.pendingCount !== '') {
      this.pendingCount += key;
      return true;
    }
    return false;
  }

  /**
   * Extends an in-progress key sequence. Returns a command when the key
   * completes one, null while it still prefixes one, and undefined to mean
   * "not part of this sequence - process the key fresh".
   */
  private continueSequence(key: string): ParsedCommand | null | undefined {
    if (!this.pendingSequence) return undefined;
    const attempt = this.pendingSequence + key;
    if (attempt in SEQUENCES) {
      this.pendingSequence = '';
      return { id: SEQUENCES[attempt], count: this.consumeCount() };
    }
    if (this.hasPrefixMatch(attempt)) {
      this.pendingSequence = attempt;
      return null;
    }
    // No sequence still matches; drop the stale buffer and process this
    // key fresh (it may itself start a new sequence, just like a fresh
    // key breaking a chord in real Vim doesn't get swallowed).
    this.pendingSequence = '';
    return undefined;
  }

  /**
   * Starts a new sequence or matches a single key against SEQUENCES, the
   * start-of-line '0', an f/t find opener, and the simple motion keys. An
   * unrecognised key clears any stray count buffer and is ignored.
   */
  private startOrMatch(key: string): ParsedCommand | null {
    if (key in SEQUENCES) {
      // Single-char keys that are also a complete sequence on their own
      // don't occur in SEQUENCES today (every entry is 2+ chars), so this
      // branch is unreachable in practice - kept for safety if that changes.
      this.pendingSequence = '';
      return { id: SEQUENCES[key], count: this.consumeCount() };
    }
    if (this.hasPrefixMatch(key)) {
      this.pendingSequence = key;
      return null;
    }

    if (key === '0') {
      return { id: '0', count: this.consumeCount() };
    }

    if (key in FIND_KEYS) {
      this.pendingFind = FIND_KEYS[key];
      return null;
    }

    if (key in SIMPLE_KEYS) {
      return { id: SIMPLE_KEYS[key], count: this.consumeCount() };
    }

    // Unrecognized key: clear any stray count buffer and ignore.
    this.pendingCount = '';
    return null;
  }

  private hasPrefixMatch(prefix: string): boolean {
    if (prefix.length >= MAX_SEQUENCE_LEN) return false;
    return Object.keys(SEQUENCES).some((s) => s.startsWith(prefix));
  }

  private consumeCount(): number {
    const n = this.pendingCount === '' ? 1 : parseInt(this.pendingCount, 10);
    this.pendingCount = '';
    return n;
  }

  get displayBuffer(): string {
    const seq = this.pendingFind ?? this.pendingSequence;
    return (this.pendingCount || '') + seq.replace(/ /g, '<space>');
  }
}
