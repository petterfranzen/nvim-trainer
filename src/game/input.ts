import type { CommandId } from './types.ts';

export interface ParsedCommand {
  id: CommandId;
  count: number;
}

const SIMPLE_KEYS: Record<string, CommandId> = {
  h: 'h', j: 'j', k: 'k', l: 'l',
  w: 'w', b: 'b', e: 'e',
  $: '$',
  G: 'G',
  p: 'p',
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

/**
 * Turns a stream of raw keydown characters into Vim-style commands: digit
 * counts (e.g. "3j"), and multi-key sequences (doubled chords gg/dd/yy,
 * and the leader sequence <space>ff). A key that can't continue any
 * sequence prefix breaks the pending buffer, just like real Vim breaking
 * a chord on an unexpected key.
 */
export class InputBuffer {
  private pendingSequence = '';
  private pendingCount = '';

  /** Returns a completed command, or null while still buffering input. */
  handleKey(key: string): ParsedCommand | null {
    if (this.takeCountDigit(key)) return null;
    const sequenced = this.continueSequence(key);
    if (sequenced !== undefined) return sequenced;
    return this.startOrMatch(key);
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
   * start-of-line '0', and the simple motion keys. An unrecognised key
   * clears any stray count buffer and is ignored.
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
    return (this.pendingCount || '') + this.pendingSequence.replace(/ /g, '<space>');
  }
}
