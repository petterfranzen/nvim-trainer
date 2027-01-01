import { escapeHtml } from './escape.ts';
import { type FileEntry, fuzzyMatch } from './fuzzy.ts';

/**
 * The file finder that <space>ff opens. While it is open every key goes to
 * handleKey. Plain data in `files`, so that it works for the levels and the maze.
 */
export class Finder {
  private box: HTMLElement;
  private files: readonly FileEntry[] = [];
  private choose: (file: FileEntry) => void = () => {};
  private query = '';
  private selected = 0;
  private opened = false;

  constructor(box: HTMLElement) {
    this.box = box;
  }

  get isOpen(): boolean {
    return this.opened;
  }

  /** The names on offer, for the keys on the screen. */
  get names(): string[] {
    return this.files.map(({ name }) => name);
  }

  open(files: readonly FileEntry[], choose: (file: FileEntry) => void) {
    this.files = files;
    this.choose = choose;
    this.opened = true;
    this.box.classList.remove('hidden');
    this.setQuery('');
  }

  close() {
    this.opened = false;
    this.box.classList.add('hidden');
    this.box.innerHTML = '';
  }

  private keys = new Map<string, () => void>([
    ['Escape', () => this.close()],
    ['Enter', () => this.accept()],
    ['Backspace', () => this.setQuery(this.query.slice(0, -1))],
    ['ArrowDown', () => this.moveSelection(1)],
    ['ArrowUp', () => this.moveSelection(-1)],
  ]);

  handleKey(key: string) {
    const handler = this.keys.get(key);
    if (handler) handler();
    // A single printable character (letters/digits/punctuation/space) -
    // e.key is the full name ("Shift", "Tab", ...) for anything else, so
    // length === 1 is a reliable enough filter without an allowlist.
    else if (key.length === 1) this.setQuery(this.query + key);
  }

  private get matches(): FileEntry[] {
    return fuzzyMatch(this.query, [...this.files]);
  }

  private accept() {
    const file = this.matches[this.selected];
    this.close();
    if (file) this.choose(file);
  }

  private setQuery(query: string) {
    this.query = query;
    this.selected = 0;
    this.render();
  }

  /** Moves the selection by `delta`, wrapping around the match list. */
  private moveSelection(delta: number) {
    const count = this.matches.length;
    if (count > 0) this.selected = (this.selected + delta + count) % count;
    this.render();
  }

  private render() {
    const rows = this.matches
      .map(
        (m, i) => `<div class="finder-item${i === this.selected ? ' selected' : ''}"><span class="finder-item-icon">${escapeHtml(m.icon)}</span>${escapeHtml(m.name)}</div>`,
      )
      .join('');
    this.box.innerHTML = `
      <div class="finder-box">
        <div class="finder-title">Find Files</div>
        <div class="finder-query">&gt; ${escapeHtml(this.query)}<span class="finder-cursor">_</span></div>
        <div class="finder-list">${rows || '<div class="finder-empty">no matches</div>'}</div>
        <div class="finder-hint">Enter to jump &middot; Esc to cancel &middot; &uarr;&darr; to change selection</div>
      </div>
    `;
  }
}
