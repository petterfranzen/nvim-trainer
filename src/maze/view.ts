import { Finder } from '../game/finder.ts';
import { Glow } from '../game/glow.ts';
import { InputBuffer, type ParsedCommand } from '../game/input.ts';
import { Keypad, KEYS_BUTTON, keysAreShown, type KeypadState, listenToKeysButton } from '../game/keypad.ts';
import { Pace } from '../game/pace.ts';
import { cellHtml, drawCells } from '../game/render.ts';
import { escapeHtml } from '../game/escape.ts';
import { keyAdvice, KeyReader } from '../game/typed-key.ts';
import type { CommandId, Point } from '../game/types.ts';
import { Guide, PAUSES, signLine } from './guide.ts';
import { MapScreen } from './map-screen.ts';
import type { Maze, MazeEvent, MazeSave } from './maze.ts';
import { filesFor } from './rules.ts';
import { AREAS, areaAt, FILES, type Find, MARKS, pointKey, spokenOf, SECRETS, symbolOf } from './world.ts';

const ICONS = new Map(FILES.map(({ pos, icon }) => [pointKey(pos), icon]));

/** By now the longest glide of the camera is over. */
const GLIDE_MS = 1300;

/** The maze on the screen: the part around you, one line of text, and the keys. */
export class MazeView {
  private maze: Maze;
  private store: (save: MazeSave) => void;
  private input = new InputBuffer();
  private keys = new KeyReader();
  private pace = new Pace();
  private guide: Guide;
  private pauses: ReturnType<typeof setTimeout>[] = [];
  private arrival?: ReturnType<typeof setTimeout>;
  /** Said about the last command; gives way to the hint on the next move. */
  private said = '';

  private root: HTMLElement;
  private board: HTMLElement;
  private stage: HTMLElement;
  private gridBox: HTMLElement;
  private shade: HTMLElement;
  private areaName: HTMLElement;
  private message: HTMLElement;
  private status: HTMLElement;
  private glow: Glow;
  private keypad: Keypad;
  private map: MapScreen;
  private finder: Finder;

  constructor(root: HTMLElement, maze: Maze, store: (save: MazeSave) => void) {
    this.root = root;
    this.maze = maze;
    this.guide = new Guide(maze);
    this.store = store;
    root.innerHTML = `
      <div class="frame">
        <div class="board">
          <div class="stage"><div class="grid"></div><div class="shade"></div><div class="glow" aria-hidden="true"></div></div>
        </div>
        <p class="area-name" aria-hidden="true"></p>
      </div>
      <div class="bottom">
        <div class="message" role="status" aria-live="polite"></div>
        <div class="statusline">
          <div class="status"></div>
          ${KEYS_BUTTON}
          <button type="button" class="levels-btn" id="map-btn" aria-label="Map (M)">Map</button>
        </div>
      </div>
      <div id="keypad" class="keypad" role="group" aria-label="Keys"></div>
      <p class="visually-hidden" id="keypad-note" role="status"></p>
      <div class="finder hidden"></div>
      <div class="map" role="dialog" aria-modal="true" aria-labelledby="map-title" hidden></div>`;
    const find = (selector: string) => root.querySelector<HTMLElement>(selector)!;
    this.board = find('.board');
    this.stage = find('.stage');
    this.gridBox = find('.grid');
    this.shade = find('.shade');
    this.areaName = find('.area-name');
    this.message = find('.message');
    this.status = find('.status');
    this.glow = new Glow(find('.glow'));
    this.keypad = new Keypad(find('#keypad'), find('#keypad-note'));
    this.map = new MapScreen(find('.map'), maze, (area) => this.goTo(area));
    this.finder = new Finder(find('.finder'));
    listenToKeysButton(find('.keys-btn'));
    // A click without a pointer came from the keyboard.
    find('#map-btn').addEventListener('click', (e) => this.map.open(e.detail === 0));
    document.addEventListener('keydown', (e) => this.onKeyDown(e));
    new ResizeObserver(() => this.settle()).observe(this.board);
  }

  open() {
    this.glow.reset(this.maze.grid[0].length, this.maze.grid.length);
    this.render();
    this.settle();
    this.announceArea();
    this.awaitMove();
  }

  /** Standing still makes the hint grow, unless you are looking at something else. */
  private awaitMove() {
    this.pauses.forEach(clearTimeout);
    this.pauses = PAUSES.map((seconds, i) =>
      setTimeout(() => {
        if (document.hidden || this.map.isOpen || this.finder.isOpen) return this.awaitMove();
        this.guide.pause(i + 1);
        this.said = '';
        this.renderStatus();
        this.renderKeypad();
      }, seconds * 1000),
    );
  }

  private onKeyDown(e: KeyboardEvent) {
    const key = this.keys.read(e);
    if (key === null) return;
    if (this.map.isOpen) {
      this.map.onKeyDown(e);
      return;
    }
    if (this.finder.isOpen) {
      e.preventDefault();
      this.finder.handleKey(key);
      this.renderKeypad();
      return;
    }
    if ((key === 'Enter' || key === ' ') && e.target instanceof HTMLButtonElement) return;
    if (key === ' ') e.preventDefault(); // it would scroll the board
    // M is free to open the map, but not in the middle of a command such as fM.
    if (key === 'M' && this.input.displayBuffer === '') {
      this.map.open(true);
      return;
    }
    this.awaitMove();
    if (key === 'u' && this.input.displayBuffer === '') {
      this.undo();
      return;
    }
    const command = this.input.handleKey(key);
    if (command?.id === 'ff' && this.maze.save.owned.includes('ff')) {
      e.preventDefault();
      this.finder.open(filesFor(this.maze.here), ({ name }) => this.run({ id: 'ff', count: 1, target: name }));
    } else if (command) this.run(command);
    this.said = keyAdvice(e) || this.said;
    this.renderStatus();
    this.renderKeypad();
  }

  private run({ id, count, target }: ParsedCommand) {
    const from = { ...this.maze.player };
    const event = this.maze.press(id, count, target);
    this.guide.after(event);
    this.say(id, event);
    this.render();
    this.light(from, event, id === 'ff');
    if (event.end) this.announce('You are out');
    else if (event.area !== undefined) this.announceArea();
    this.store(this.maze.save);
  }

  private undo() {
    const from = { ...this.maze.player };
    const undone = this.maze.undo();
    this.said = undone ? '' : 'Nothing to take back: what you have found stays yours.';
    this.render();
    this.light(from, { kind: undone ? 'moved' : 'blocked' });
    this.store(this.maze.save);
  }

  private goTo(area: number) {
    this.maze.goTo(area);
    this.guide.startOver();
    this.said = '';
    this.open();
    this.store(this.maze.save);
  }

  private say(id: CommandId, event: MazeEvent) {
    this.said = '';
    // From here on the hint has something better to say.
    const first = !this.guide.isHelping;
    if (first && event.kind === 'blocked' && this.maze.isAtDoor) this.said = this.maze.holdsKey ? 'A locked door. You hold a key: press p.' : 'A locked door. It takes a key, a K.';
    else if (first && event.kind !== 'moved') this.said = this.signWalkedInto(id);
    if (first && event.kind === 'locked') this.said = `You have not found ${spokenOf(id)} yet.`;
    if (first && event.kind === 'thrown' && !this.said) this.said = 'Thrown back: you can jump over X and ~, but not land on them.';
    if (event.secret) this.said = `A secret! ${this.maze.save.secrets.length} of ${SECRETS.length}.`;
    if (event.end) this.said = `The stairs lead out. You found ${this.maze.save.secrets.length} of ${SECRETS.length} secrets; the map takes you back.`;
  }

  /** What stopped a step, if it is more than a wall. */
  private signWalkedInto(id: CommandId): string {
    const [dx, dy] = { h: [-1, 0], j: [0, 1], k: [0, -1], l: [1, 0] }[id as string] ?? [0, 0];
    const { x, y } = this.maze.player;
    return signLine(this.maze.grid[y + dy][x + dx], this.maze);
  }

  /** `warped`: you were simply there, and crossed nothing. */
  private light(from: Point, event: MazeEvent, warped = false) {
    const to = this.maze.player;
    if (event.kind === 'thrown') this.glow.mark('zap', to);
    else if (event.kind !== 'moved') this.glow.mark('bump', to);
    else {
      if (!warped) this.glow.trail(from, to);
      if (this.maze.grid[from.y][from.x] === '.') this.glow.ghost(from);
      if (warped || event.found || event.secret || event.end) this.glow.mark('ring', to);
    }
  }

  private announceArea() {
    this.announce(AREAS[this.maze.area].name);
  }

  private announce(text: string) {
    this.areaName.textContent = text;
    this.areaName.classList.remove('shown');
    void this.areaName.offsetWidth; // starts the animation over
    this.areaName.classList.add('shown');
  }

  private render() {
    const { grid, player } = this.maze;
    this.gridBox.style.setProperty('--cols', String(grid[0].length));
    drawCells(
      this.gridBox,
      grid.flatMap((row, y) => row.map((_, x) => this.cell({ x, y }))),
    );
    this.shade.style.setProperty('--player-x', `${((player.x + 0.5) / grid[0].length) * 100}%`);
    this.shade.style.setProperty('--player-y', `${((player.y + 0.5) / grid.length) * 100}%`);
    this.renderStatus();
    this.renderKeypad();
    this.follow('auto');
    // A glide turned around as it starts can stop a few pixels off, without the browser noticing.
    clearTimeout(this.arrival);
    this.arrival = setTimeout(() => this.follow('instant'), GLIDE_MS);
    this.pace.measure(() => this.root.classList.add('calm'));
  }

  private cell(at: Point): string {
    if (!this.maze.isSeen(at)) return '<div class="cell unseen"></div>';
    const { player, grid } = this.maze;
    const area = `<div class="area-${areaAt(at)} `;
    const key = this.maze.keyAt(at);
    if (key) return `${area}cell motion">${escapeHtml(symbolOf(key))}</div>`;
    const tile = grid[at.y][at.x];
    const html = cellHtml(tile, at.x === player.x && at.y === player.y, ICONS.get(pointKey(at))).replace('<div class="', area);
    return MARKS.includes(tile) ? html.replace('floor', 'marker') : html;
  }

  private renderStatus() {
    // Whoever has the keys on the screen has every key.
    const help = this.guide.asksForSymbol && !keysAreShown() ? ' A key you cannot type? Choose Keys below.' : '';
    this.message.textContent = this.said || this.guide.text + help;
    this.status.innerHTML = `
      <span class="mode">NORMAL</span>
      <span class="moves">${escapeHtml(AREAS[this.maze.area].name)}</span>
      ${this.maze.holdsKey ? '<span class="held">key</span>' : ''}
      <span class="buffer">${escapeHtml(this.input.displayBuffer)}</span>`;
  }

  private renderKeypad() {
    this.keypad.show(this.keypadState(), this.input.displayBuffer !== '');
  }

  private keypadState(): KeypadState {
    const { owned, unused } = this.maze.save;
    if (this.finder.isOpen) return { mode: 'finder', names: this.finder.names };
    if (this.input.awaitsCharacter) return { mode: 'target', characters: this.charactersAhead() };
    const commands = (finds: Find[]) => finds.filter((find): find is CommandId => find !== 'farjump' && find !== 'phase' && find !== 'count');
    const next = this.guide.next;
    const digit = next ? this.nextDigit(next[1]) : unused.includes('count') ? '' : undefined;
    return {
      mode: 'commands',
      unlocked: new Set(commands(owned)),
      fresh: !next ? commands(unused) : digit ? [] : [next[0]],
      digit,
      undo: this.input.displayBuffer === '',
    };
  }

  /** The digit to press next for the count in the hint. */
  private nextDigit(count: number): string | undefined {
    const typed = this.input.displayBuffer;
    const wanted = count > 1 ? String(count) : '';
    return wanted.startsWith(typed) ? wanted[typed.length] : undefined;
  }

  /** What the find being typed could aim at: everything that way, up to what stops it. */
  private charactersAhead(): string[] {
    const { player, grid } = this.maze;
    const { owned } = this.maze.save;
    const find = this.input.displayBuffer.at(-1)!;
    const isBack = find === 'F' || find === 'T';
    const row = grid[player.y];
    const ahead = isBack ? row.slice(0, player.x).reverse() : row.slice(player.x + 1);
    const stops = `#D${owned.includes('farjump') ? '' : 'C'}${owned.includes('phase') ? '' : 'P'}`;
    const end = ahead.findIndex((tile) => stops.includes(tile));
    // t and T stop beside their target, so for them an X will do.
    const useless = find === 'f' || find === 'F' ? '.~CX' : '.~C';
    const characters = ahead.slice(0, end).filter((tile) => !useless.includes(tile)) as string[];
    const [hinted, , target] = this.guide.next ?? [];
    return [...new Set(hinted === find && target ? [target, ...characters] : characters)];
  }

  /** The camera: keeps you in the middle. */
  private follow(behavior: ScrollBehavior) {
    const { player, grid } = this.maze;
    const tile = this.gridBox.offsetWidth / grid[0].length;
    this.board.scrollTo({
      // maze.css puts half a screen of darkness around the maze.
      left: (player.x + 0.5) * tile,
      top: (player.y + 0.5) * tile,
      behavior,
    });
  }

  /** After the room for the board has changed. */
  private settle() {
    this.stage.style.setProperty('--room-x', `${this.board.clientWidth}px`);
    this.stage.style.setProperty('--room-y', `${this.board.clientHeight}px`);
    this.follow('instant');
  }
}
