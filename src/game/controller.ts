import { Engine } from './engine.ts';
import { InputBuffer } from './input.ts';
import { LEVELS } from './levels.ts';
import { renderGrid } from './render.ts';
import { escapeHtml } from './escape.ts';
import { commandInfo, ALL_COMMANDS, ABILITY_NAMES, ABILITY_SHORT_NAMES } from './commands.ts';
import { getProgress, markCompleted } from './storage.ts';
import { fuzzyMatch } from './fuzzy.ts';
import { Glow } from './glow.ts';
import { noteOverflow } from './overflow.ts';
import { Pace } from './pace.ts';
import { focusFirstKey, keypadHtml, type KeypadState } from './keypad.ts';
import type { Point, AbilityId, CommandId } from './types.ts';

type StepResult = ReturnType<Engine['step']>;

/** The engine call each command key is wired to (`ff` opens the finder instead). */
const ENGINE_ACTIONS: Partial<Record<CommandId, (engine: Engine) => StepResult>> = {
  h: (e) => e.step(-1, 0),
  j: (e) => e.step(0, 1),
  k: (e) => e.step(0, -1),
  l: (e) => e.step(1, 0),
  w: (e) => e.wordForward(),
  b: (e) => e.wordBack(),
  e: (e) => e.wordEnd(),
  '0': (e) => e.lineStart(),
  $: (e) => e.lineEnd(),
  gg: (e) => e.top(),
  G: (e) => e.bottom(),
  dd: (e) => e.destroy(),
  yy: (e) => e.yank(),
  p: (e) => e.put(),
};

/** Commands a count prefix repeats; every other command runs once. */
const REPEATABLE = new Set<CommandId>(['h', 'j', 'k', 'l', 'w', 'b', 'e']);
const MAX_REPEATS = 50;
/** A count is always at least one and never more than the repeat ceiling. */
const clampCount = (n: number) => Math.max(1, Math.min(n, MAX_REPEATS));
/** Results that end a counted repeat early. */
const STOPS_REPEAT = new Set<StepResult['kind']>(['zapped', 'won', 'blocked']);

/** Message shown after a command, by result kind; anything else clears it. */
const RESULT_MESSAGES: Partial<Record<StepResult['kind'], string>> = {
  zapped: 'Zapped! Back to the start - a move can fly over a hazard, but not end on one.',
  cleared: 'Rubble cleared!',
  'picked-up': 'Picked up the key.',
  placed: 'Door opened!',
  'secret-found': 'Secret found!',
};

const OVERLAY_ADVANCE_KEYS = new Set(['Enter', ' ']);

function hasModifier(e: KeyboardEvent): boolean {
  return e.ctrlKey || e.metaKey || e.altKey;
}

export class GameController {
  private engine!: Engine;
  private input = new InputBuffer();
  private levelIndex = 0;
  private unlocked = new Set<CommandId>();
  private unlockedAbilities = new Set<AbilityId>();

  private root: HTMLElement;
  private grid: HTMLElement;
  private hud: HTMLElement;
  private message: HTMLElement;
  private status: HTMLElement;
  private board: HTMLElement;
  private frame: HTMLElement;
  private stage: HTMLElement;
  private shade: HTMLElement;
  private glow: Glow;
  private pace = new Pace();
  private overlay: HTMLElement;
  private finder: HTMLElement;
  private keypad: HTMLElement;
  private keypadShown = '';
  private keypadNote: HTMLElement;
  private resized = new ResizeObserver(() => {
    this.measureRoom();
    this.followPlayer('instant');
    this.noteOverflows();
  });
  private keyHandler = (e: KeyboardEvent) => this.onKeyDown(e);

  // <space>ff's live search state - see enterSearchMode/renderFinder.
  // While searchMode is true, onKeyDown routes raw keys here instead of
  // through InputBuffer, the same way the level-complete overlay already
  // takes over keydown handling below.
  private searchMode = false;
  private fuzzyQuery = '';
  private fuzzySelected = 0;
  // "x,y" -> icon, rebuilt once per level start (see start()) rather than
  // on every render - it only ever changes when the level itself does.
  private fileIcons = new Map<string, string>();

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.innerHTML = `
      <div id="hud"></div>
      <div class="frame">
        <div class="board">
          <div class="stage"><div id="grid" class="grid"></div><div class="shade"></div><div id="glow" class="glow" aria-hidden="true"></div></div>
        </div>
      </div>
      <div class="bottom">
        <div id="message" class="message" role="status" aria-live="polite"></div>
        <div class="statusline">
          <div id="status" class="status"></div>
          <button type="button" id="levels-btn" class="levels-btn">Levels</button>
        </div>
      </div>
      <div id="overlay" class="overlay hidden"></div>
      <div id="finder" class="finder hidden"></div>
      <div id="keypad" class="keypad" role="group" aria-label="Keys"></div>
      <p id="keypad-note" class="visually-hidden" role="status"></p>
    `;
    this.hud = this.root.querySelector('#hud')!;
    this.grid = this.root.querySelector('#grid')!;
    this.message = this.root.querySelector('#message')!;
    this.status = this.root.querySelector('#status')!;
    this.board = this.root.querySelector('.board')!;
    this.frame = this.root.querySelector('.frame')!;
    this.shade = this.root.querySelector('.shade')!;
    this.stage = this.root.querySelector('.stage')!;
    this.glow = new Glow(this.root.querySelector('#glow')!);
    this.overlay = this.root.querySelector('#overlay')!;
    this.finder = this.root.querySelector('#finder')!;
    this.keypad = this.root.querySelector('#keypad')!;
    this.keypadNote = this.root.querySelector('#keypad-note')!;
    this.resized.observe(this.board);
    this.resized.observe(this.hud);
    // Scrolling does not bubble, so listen on the way down.
    this.root.addEventListener('scroll', () => this.noteOverflows(), { capture: true, passive: true });
    // Tapping a hint that says it goes on shows the next lines.
    this.hud.addEventListener('click', (e) => {
      const hint = (e.target as HTMLElement).closest('.hint');
      hint?.scrollBy({ top: hint.clientHeight * 0.7, behavior: 'smooth' });
    });
    document.addEventListener('keydown', this.keyHandler);
  }

  destroy() {
    document.removeEventListener('keydown', this.keyHandler);
    this.resized.disconnect();
  }

  start(levelIndex: number) {
    this.levelIndex = levelIndex;
    // The level's own id (1-based) lets style.css scope a per-level tweak -
    // the phone-width fit for the two wide boards - without reaching into
    // the grid's markup.
    this.grid.dataset.level = String(LEVELS[levelIndex].id);
    this.recomputeUnlocked();
    this.engine = new Engine(LEVELS[levelIndex], this.unlockedAbilities);
    this.fileIcons = new Map((LEVELS[levelIndex].files ?? []).map((f) => [`${f.pos.x},${f.pos.y}`, f.icon]));
    this.glow.reset(this.engine.state.grid[0].length, this.engine.state.grid.length);
    this.overlay.classList.add('hidden');
    this.exitSearchMode(false);
    this.setMessage('');
    this.renderLevelInfo();
    this.renderAll();
    this.measureRoom();
    this.followPlayer('instant');
    this.noteOverflows();
  }

  /**
   * Commands and abilities both persist once unlocked, regardless of
   * which level is currently loaded - critical for backtracking (see the
   * level-select screen in main.ts): replaying an early level must not
   * "forget" a command or ability actually earned from a level reached
   * since. The ceiling is the higher of "the level currently open" and
   * "the furthest level this save has ever reached" (persisted
   * separately in storage.ts), not just this.levelIndex on its own.
   */
  private recomputeUnlocked() {
    const ceiling = Math.max(this.levelIndex, getProgress().highestUnlocked);
    this.unlocked = new Set();
    this.unlockedAbilities = new Set();
    for (let i = 0; i <= ceiling && i < LEVELS.length; i++) {
      for (const c of LEVELS[i].unlocks) this.unlocked.add(c);
      const ability = LEVELS[i].grantsAbility;
      // A command is taught by its own level; an ability is the reward for finishing one.
      if (ability && i < ceiling) this.unlockedAbilities.add(ability);
    }
  }

  private onKeyDown(e: KeyboardEvent) {
    // Enter and Space belong to a focused button, which clicks itself.
    if (OVERLAY_ADVANCE_KEYS.has(e.key) && e.target instanceof HTMLButtonElement) return;
    this.handleKey(e);
    this.renderKeypad();
  }

  private handleKey(e: KeyboardEvent) {
    if (!this.overlay.classList.contains('hidden')) {
      this.handleOverlayKey(e);
      return;
    }
    if (this.searchMode) {
      e.preventDefault();
      this.handleSearchKey(e.key);
      return;
    }
    if (hasModifier(e)) return;
    this.handleGameKey(e);
  }

  private handleOverlayKey(e: KeyboardEvent) {
    if (!OVERLAY_ADVANCE_KEYS.has(e.key)) return;
    e.preventDefault();
    this.advanceAfterOverlay();
  }

  private handleGameKey(e: KeyboardEvent) {
    // Space has no other role in this game (never a motion, never text) -
    // suppress the browser's default page-scroll for it unconditionally,
    // rather than only once a full <space>ff sequence completes. The
    // completed-command preventDefault() further down only fires once
    // InputBuffer returns a non-null result, which the leading space of
    // that sequence never does on its own (it just starts buffering).
    if (e.key === ' ') e.preventDefault();
    const parsed = this.input.handleKey(e.key);
    this.renderStatus(); // reflect any pending chord/count buffer
    if (!parsed) return;

    if (!this.isUsable(parsed.id)) {
      this.setMessage(`"${parsed.id}" isn't unlocked yet.`);
      return;
    }
    e.preventDefault();
    this.dispatch(parsed.id, parsed.count, parsed.target);
  }

  /** The count prefix is always accepted; everything else must be unlocked. */
  private isUsable(id: CommandId): boolean {
    return id === 'count' || this.unlocked.has(id);
  }

  private dispatch(id: CommandId, count: number, target?: string) {
    if (id === 'ff') {
      this.enterSearchMode();
      return;
    }
    const from = { ...this.engine.state.player };
    const last = this.runCommand(id, count, target);
    this.renderAll();
    this.showMotion(from, last.kind);
    if (last.kind === 'won') {
      this.onLevelComplete();
      return;
    }
    this.setMessage(RESULT_MESSAGES[last.kind] ?? '');
  }

  /** Lights up what a command just did; see glow.ts. */
  private showMotion(from: Point, kind: StepResult['kind']) {
    const to = this.engine.state.player;
    if (kind === 'zapped') {
      this.glow.mark('zap', to);
      return;
    }
    if (from.x !== to.x || from.y !== to.y) {
      this.glow.trail(from, to);
      // Only on bare floor: a ghost must not cover a tile that means something.
      if ('.@'.includes(this.engine.state.grid[from.y][from.x])) this.glow.ghost(from);
    } else if (kind === 'blocked' || kind === 'noop') this.glow.mark('bump', to);
    if (kind !== 'moved' && kind !== 'blocked' && kind !== 'noop' && kind !== 'won') this.glow.mark('ring', to);
  }

  /** Runs a command (repeated for a count where that applies) and returns the last result. */
  private runCommand(id: CommandId, count: number, target?: string): StepResult {
    // The finds and their repeats carry their count into the engine directly:
    // for a find it is "the Nth occurrence" (2fx is the second x), for ; and ,
    // "repeat N more times" - neither is a plain re-run of the last result like hjkl are.
    const n = clampCount(count);
    if (id === 'f' || id === 't') return this.engine.find(target ?? '', id === 't', n);
    if (id === 'F' || id === 'T') return this.engine.find(target ?? '', id === 'T', n, -1);
    if (id === ';' || id === ',') return this.engine.repeatFind(n, id === ',');
    let last: StepResult = { kind: 'noop' };
    const run = ENGINE_ACTIONS[id];
    if (!run) return last;
    const times = REPEATABLE.has(id) ? n : 1;
    for (let i = 0; i < times; i++) {
      last = run(this.engine);
      if (STOPS_REPEAT.has(last.kind)) break;
    }
    return last;
  }

  private enterSearchMode() {
    if ((LEVELS[this.levelIndex].files ?? []).length === 0) return;
    this.searchMode = true;
    this.fuzzyQuery = '';
    this.fuzzySelected = 0;
    this.finder.classList.remove('hidden');
    this.renderFinder();
  }

  private exitSearchMode(warp: boolean) {
    if (warp && this.searchMode) this.warpToSelection();
    this.searchMode = false;
    this.fuzzyQuery = '';
    this.fuzzySelected = 0;
    this.finder.classList.add('hidden');
    this.finder.innerHTML = '';
  }

  private warpToSelection() {
    const matches = fuzzyMatch(this.fuzzyQuery, LEVELS[this.levelIndex].files ?? []);
    const target = matches[this.fuzzySelected];
    if (!target) return;
    const result = this.engine.warp(target.pos);
    this.renderAll();
    this.glow.mark('ring', this.engine.state.player);
    if (result.kind === 'won') this.onLevelComplete();
    else if (result.kind === 'secret-found') this.setMessage('Secret found!');
  }

  private searchKeys = new Map<string, () => void>([
    ['Escape', () => this.exitSearchMode(false)],
    ['Enter', () => this.exitSearchMode(true)],
    ['Backspace', () => this.setQuery(this.fuzzyQuery.slice(0, -1))],
    ['ArrowDown', () => this.moveSelection(1)],
    ['ArrowUp', () => this.moveSelection(-1)],
  ]);

  private handleSearchKey(key: string) {
    const handler = this.searchKeys.get(key);
    if (handler) {
      handler();
      return;
    }
    // A single printable character (letters/digits/punctuation/space) -
    // e.key is the full name ("Shift", "Tab", ...) for anything else, so
    // length === 1 is a reliable enough filter without an allowlist.
    if (key.length === 1) this.setQuery(this.fuzzyQuery + key);
  }

  private setQuery(query: string) {
    this.fuzzyQuery = query;
    this.fuzzySelected = 0;
    this.renderFinder();
  }

  /** Moves the finder selection by `delta`, wrapping around the match list. */
  private moveSelection(delta: number) {
    const count = fuzzyMatch(this.fuzzyQuery, LEVELS[this.levelIndex].files ?? []).length;
    if (count > 0) this.fuzzySelected = (this.fuzzySelected + delta + count) % count;
    this.renderFinder();
  }

  private renderFinder() {
    const files = LEVELS[this.levelIndex].files ?? [];
    const matches = fuzzyMatch(this.fuzzyQuery, files);
    const rows = matches
      .map(
        (m, i) => `<div class="finder-item${i === this.fuzzySelected ? ' selected' : ''}"><span class="finder-item-icon">${escapeHtml(m.icon)}</span>${escapeHtml(m.name)}</div>`,
      )
      .join('');
    this.finder.innerHTML = `
      <div class="finder-box">
        <div class="finder-title">Find Files</div>
        <div class="finder-query">&gt; ${escapeHtml(this.fuzzyQuery)}<span class="finder-cursor">_</span></div>
        <div class="finder-list">${rows || '<div class="finder-empty">no matches</div>'}</div>
        <div class="finder-hint">Enter to jump &middot; Esc to cancel &middot; &uarr;&darr; to change selection</div>
      </div>
    `;
  }

  private onLevelComplete() {
    // Checked before markCompleted mutates storage - a level revisited
    // via the level-select screen (see main.ts) after already being
    // beaten shouldn't claim to freshly "unlock" a command/ability it's
    // had all along.
    const firstTime = !getProgress().completed.includes(this.levelIndex);
    markCompleted(this.levelIndex, LEVELS.length);
    const isLast = this.levelIndex === LEVELS.length - 1;
    const level = LEVELS[this.levelIndex];

    let unlockLine = 'Nice work.';
    if (firstTime) {
      const grants: string[] = level.unlocks.map((c) => commandInfo(c).keys);
      if (level.grantsAbility) grants.push(ABILITY_NAMES[level.grantsAbility]);
      if (grants.length) unlockLine = 'New: ' + grants.join(', ');
    } else if (isLast) {
      unlockLine = 'Already beaten - revisited.';
    }

    const realVim = level.inRealVim ? `<p class="overlay-note"><strong>In real Vim:</strong> ${escapeHtml(level.inRealVim)}</p>` : '';

    this.glow.flood(this.engine.state.player);
    this.overlay.classList.remove('hidden');
    this.overlay.innerHTML = isLast
      ? `<div class="overlay-box">
          <h2>You've completed Vim Quest!</h2>
          <p>Every level beaten with real Vim motions. Nice work.</p>
          ${realVim}
          <p class="overlay-hint">Press Enter to return to the title screen.</p>
        </div>`
      : `<div class="overlay-box">
          <h2>Level Complete: ${escapeHtml(level.title)}</h2>
          <p>${escapeHtml(unlockLine)}</p>
          ${realVim}
          <p class="overlay-hint">Press Enter to continue.</p>
        </div>`;
    this.pendingAdvance = isLast ? 'title' : 'next';
  }

  private pendingAdvance: 'next' | 'title' | null = null;
  private advanceAfterOverlay() {
    if (this.pendingAdvance === 'next') {
      this.start(this.levelIndex + 1);
    } else if (this.pendingAdvance === 'title') {
      this.onGameComplete?.();
    }
    this.pendingAdvance = null;
  }

  /** Set by the app shell to return to the title screen after finishing the game. */
  onGameComplete: (() => void) | null = null;

  private setMessage(text: string) {
    this.message.textContent = text;
  }

  private renderAll() {
    renderGrid(this.grid, this.engine.state, this.fileIcons);
    this.renderLight();
    this.renderStatus();
    this.renderKeypad();
    this.followPlayer('auto');
    this.pace.measure(() => this.root.classList.add('calm'));
  }

  /** On a board too big for the screen, keeps the player in the middle. */
  private followPlayer(behavior: ScrollBehavior) {
    if (!this.engine) return;
    const { grid, player } = this.engine.state;
    const cell = this.stage.offsetWidth / grid[0].length;
    this.board.scrollTo({
      left: (player.x + 0.5) * cell - this.board.clientWidth / 2,
      top: (player.y + 0.5) * cell - this.board.clientHeight / 2,
      behavior,
    });
  }

  /** Tells style.css how much room the board has, to size the tiles by. */
  private measureRoom() {
    const { clientWidth, clientHeight } = this.board;
    this.stage.style.setProperty('--room-x', `${clientWidth}px`);
    this.stage.style.setProperty('--room-y', `${clientHeight}px`);
  }

  /** Shows which way a hint or a board goes on outside what is in sight. */
  private noteOverflows() {
    noteOverflow(this.frame, this.board);
    const hint = this.hud.querySelector<HTMLElement>('.hint');
    if (hint) noteOverflow(this.hud, hint);
  }

  /** Tells style.css where the light falls: around the player and the goal. */
  private renderLight() {
    const { grid, player } = this.engine.state;
    const goalRow = grid.findIndex((row) => row.includes('>'));
    const goal = goalRow < 0 ? player : { x: grid[goalRow].indexOf('>'), y: goalRow };
    const place = (name: string, at: Point) => {
      this.shade.style.setProperty(`--${name}-x`, `${((at.x + 0.5) / grid[0].length) * 100}%`);
      this.shade.style.setProperty(`--${name}-y`, `${((at.y + 0.5) / grid.length) * 100}%`);
    };
    place('player', player);
    place('goal', goal);
  }

  /** The on-screen keys follow what the next key can be; see keypad.ts. */
  private keypadState(): KeypadState {
    const level = LEVELS[this.levelIndex];
    if (!this.overlay.classList.contains('hidden')) return { mode: 'card' };
    if (this.searchMode) return { mode: 'finder', names: (level.files ?? []).map((f) => f.name) };
    if (this.input.awaitsCharacter) {
      const { grid, player } = this.engine.state;
      const characters = [...new Set(grid[player.y])].filter((tile) => tile !== '#' && tile !== '.');
      return { mode: 'target', characters };
    }
    return { mode: 'commands', unlocked: this.unlocked, fresh: level.unlocks };
  }

  private renderKeypad() {
    this.keypad.classList.toggle('pending', this.input.displayBuffer !== '');
    const state = this.keypadState();
    const html = keypadHtml(state);
    if (html === this.keypadShown) return; // a key being held down stays in place
    // A smaller set of keys keeps the height of the commands, so the board
    // above it does not jump.
    if (state.mode === 'commands') this.keypad.style.setProperty('min-height', '0');
    else if (this.keypadShown.includes('commands')) {
      this.keypad.style.setProperty('min-height', `${this.keypad.offsetHeight}px`);
    }
    this.keypadShown = html;
    const hadFocus = this.keypad.contains(document.activeElement);
    this.keypad.innerHTML = html;
    this.keypadNote.textContent = this.keypad.querySelector('.key-note')?.textContent ?? '';
    if (hadFocus) focusFirstKey(this.keypad);
  }

  /** The parts of the HUD that stay the same through a level. */
  private renderLevelInfo() {
    const level = LEVELS[this.levelIndex];
    const legend = ALL_COMMANDS.filter((c) => this.unlocked.has(c.id))
      // What this level teaches comes first.
      .sort((a, b) => Number(level.unlocks.includes(b.id)) - Number(level.unlocks.includes(a.id)))
      .map((c) => `<span class="legend-item ${level.unlocks.includes(c.id) ? 'fresh' : ''}"><kbd>${escapeHtml(c.keys)}</kbd><span class="legend-desc">${escapeHtml(c.description)}</span></span>`)
      .join('');
    this.hud.innerHTML = `
      <h1 class="level-name"><span>Level ${this.levelIndex + 1}/${LEVELS.length}:</span> ${escapeHtml(level.title)}</h1>
      <div class="hint">${escapeHtml(level.hint)}</div>
      <div class="legend">${legend}</div>
      <p class="legend-note">Esc cancels a half-typed command, just like in Vim.</p>
    `;
  }

  /** The line under the board, laid out like Vim's: mode, then a half-typed command. */
  private renderStatus() {
    const buffer = this.input.displayBuffer;
    const abilityBadges = [...this.unlockedAbilities]
      .map((a) => `<span class="badge badge-ability">${escapeHtml(ABILITY_SHORT_NAMES[a])}</span>`)
      .join('');
    this.status.innerHTML = `
      <span class="mode">NORMAL</span>
      <span class="moves">moves: ${this.engine.state.moves}</span>
      ${abilityBadges}
      ${this.engine.state.hasItem ? '<span class="badge">holding key</span>' : ''}
      <span class="buffer">${escapeHtml(buffer)}</span>
    `;
  }
}

export function getInitialLevel(): number {
  return getProgress().highestUnlocked;
}

export const TOTAL_LEVELS = LEVELS.length;
