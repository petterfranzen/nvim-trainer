import { Glow } from '../game/glow.ts';
import { InputBuffer, type ParsedCommand } from '../game/input.ts';
import { Keypad, type KeypadState } from '../game/keypad.ts';
import { Pace } from '../game/pace.ts';
import { cellHtml, drawCells } from '../game/render.ts';
import { escapeHtml } from '../game/escape.ts';
import type { CommandId, Point } from '../game/types.ts';
import { Guide, PAUSES } from './guide.ts';
import { MapScreen } from './map-screen.ts';
import type { Maze, MazeEvent, MazeSave } from './maze.ts';
import { AREAS, areaAt, type Find, MARKS, SECRETS } from './world.ts';

/** The maze on the screen: the part around you, one line of text, and the keys. */
export class MazeView {
  private maze: Maze;
  private store: (save: MazeSave) => void;
  private input = new InputBuffer();
  private pace = new Pace();
  private guide: Guide;
  private pauses: ReturnType<typeof setTimeout>[] = [];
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
          <button type="button" class="levels-btn" id="map-btn" aria-label="Map (M)">Map</button>
        </div>
      </div>
      <div id="keypad" class="keypad" role="group" aria-label="Keys"></div>
      <p class="visually-hidden" id="keypad-note" role="status"></p>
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
    find('#map-btn').addEventListener('click', () => this.map.open());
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
        if (document.hidden || this.map.isOpen) return this.awaitMove();
        this.guide.pause(i + 1);
        this.said = '';
        this.renderStatus();
        this.renderKeypad();
      }, seconds * 1000),
    );
  }

  private onKeyDown(e: KeyboardEvent) {
    if (this.map.isOpen) {
      this.map.onKeyDown(e);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLButtonElement) return;
    if (e.key === ' ') e.preventDefault(); // it would scroll the board
    // M is free to open the map, but not in the middle of a command such as fM.
    if (e.key === 'M' && this.input.displayBuffer === '') {
      this.map.open();
      return;
    }
    this.awaitMove();
    if (e.key === 'u' && this.input.displayBuffer === '') {
      this.undo();
      return;
    }
    const command = this.input.handleKey(e.key);
    if (command) this.run(command);
    this.renderStatus();
    this.renderKeypad();
  }

  private run({ id, count, target }: ParsedCommand) {
    const from = { ...this.maze.player };
    const event = this.maze.press(id, count, target);
    this.guide.after(event);
    this.say(id, event);
    this.render();
    this.light(from, event);
    if (event.area !== undefined) this.announceArea();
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
    const first = this.guide.level === 0;
    if (first && event.kind === 'blocked' && this.maze.isAtDoor) this.said = this.maze.holdsKey ? 'A locked door, and you hold a key.' : 'A locked door. There must be a key.';
    if (first && event.kind === 'locked') this.said = `You have not found ${id} yet.`;
    if (first && event.kind === 'thrown') this.said = 'Thrown back: you can fly over that, but not land on it.';
    if (event.secret) this.said = `A secret! ${this.maze.save.secrets.length} of ${SECRETS.length}.`;
    if (event.end) this.said = 'This is as far as the maze goes for now. The map takes you back to any part of it.';
  }

  private light(from: Point, event: MazeEvent) {
    const to = this.maze.player;
    if (event.kind === 'thrown') this.glow.mark('zap', to);
    else if (event.kind !== 'moved') this.glow.mark('bump', to);
    else {
      this.glow.trail(from, to);
      if (this.maze.grid[from.y][from.x] === '.') this.glow.ghost(from);
      if (event.found || event.secret || event.end) this.glow.mark('ring', to);
    }
  }

  private announceArea() {
    this.areaName.textContent = AREAS[this.maze.area].name;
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
    this.pace.measure(() => this.root.classList.add('calm'));
  }

  private cell(at: Point): string {
    if (!this.maze.isSeen(at)) return '<div class="cell unseen"></div>';
    const { player, grid } = this.maze;
    const area = `<div class="area-${areaAt(at)} `;
    const key = this.maze.keyAt(at);
    if (key) return `${area}cell motion">${escapeHtml(key)}</div>`;
    const tile = grid[at.y][at.x];
    const html = cellHtml(tile, at.x === player.x && at.y === player.y, undefined).replace('<div class="', area);
    return MARKS.includes(tile) ? html.replace('floor', 'marker') : html;
  }

  private renderStatus() {
    this.message.textContent = this.said || this.guide.text;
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
    if (this.input.awaitsCharacter) return { mode: 'target', characters: this.charactersAhead() };
    const commands = (finds: Find[]) => finds.filter((find): find is CommandId => find !== 'farjump' && find !== 'phase');
    const next = this.guide.next;
    return {
      mode: 'commands',
      unlocked: new Set(commands(owned)),
      fresh: next ? [next[0]] : commands(unused),
      undo: this.input.displayBuffer === '',
    };
  }

  /** What a find could land on: everything to the right, up to the wall. */
  private charactersAhead(): string[] {
    const { player, grid } = this.maze;
    const ahead = grid[player.y].slice(player.x + 1);
    const wall = ahead.findIndex((tile) => tile === '#');
    return [...new Set(ahead.slice(0, wall))].filter((tile) => !'.X~'.includes(tile));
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
