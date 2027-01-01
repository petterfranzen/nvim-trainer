import { has, type LastFind, type Spot } from './rules.ts';
import type { Maze, MazeEvent } from './maze.ts';
import { type Move, type Step, wayOn } from './way.ts';
import { type Find, FIRST_HINT, FIRST_KEYS, KEY_HINTS, KEYS, pointKey, SECRETS, spokenOf } from './world.ts';

/** Moves that led nowhere, and moves without finding anything, before the hint grows. */
const MISSES = [3, 6];
const WANDERED = [40, 80];
/** Seconds of standing still before it grows. */
export const PAUSES = [20, 45];

const grown = (value: number, steps: number[]) => steps.filter((step) => value >= step).length;

/**
 * The line of text for someone who does not know what to do. It says more the
 * longer you look for the way on, from the key you just found, to what this
 * place asks for, to the very command to press. It is never stored: what it
 * says comes from the same search that proves the maze.
 */
export class Guide {
  private maze: Maze;
  private misses = 0;
  private wandered = 0;
  private paused = 0;
  /** How far the way on was when last looked at, while a pause has made the hint grow. */
  private left = Infinity;
  /** The last way on that was looked up; the search is the slowest thing here. */
  private known?: { from: Spot; lastFind: LastFind; way: Step[] };
  /** The hint greets you in a new place; you have not been looking for long. */
  private greets = false;
  /** What lies right beside you and has not been explained yet. */
  private sign = '';
  private explained = new Set<string>();

  constructor(maze: Maze) {
    this.maze = maze;
    this.startOver();
  }

  /** 0: nothing but the newest key; 1: what the place asks for; 2: the command. */
  get level(): number {
    return Math.max(grown(this.misses, MISSES), grown(this.wandered, WANDERED), this.paused);
  }

  /** Whether the hint has grown because you were looking for the way on. */
  get isHelping(): boolean {
    return this.level > 0 && !this.greets;
  }

  pause(level: number) {
    this.greets = false;
    this.paused = Math.max(this.paused, level);
    this.left = this.way.length;
  }

  after(event: MazeEvent) {
    if (event.found || event.area !== undefined || event.end) this.startOver();
    else if (event.kind === 'moved') {
      this.wandered++;
      // A hint you follow stays until you are there; otherwise you have ideas of your own again.
      const left = this.paused ? this.way.length : Infinity;
      if (left >= this.left) this.paused = 0;
      this.left = left;
    } else {
      this.misses++;
      this.greets = false;
    }
    this.sign = this.signBeside();
  }

  startOver() {
    this.misses = this.wandered = this.paused = 0;
    this.left = Infinity;
    this.sign = '';
    this.greets = this.maze.save.unused.length === 0;
    if (!this.greets) return;
    // No new key to talk about, so say where to go from here.
    this.paused = 1;
    this.left = this.way.length;
  }

  /** The command to press now, once the hint has grown that far. */
  get next(): Move | undefined {
    return this.level > 1 ? this.way[0]?.move : undefined;
  }

  get text(): string {
    if (this.level > 0) {
      const way = this.way;
      if (way.length) return this.level > 1 ? pressLine(way) : placeLine(this.maze.here, way);
    }
    const about = this.maze.save.unused.at(-1);
    if (!about) return this.sign;
    if (FIRST_KEYS.some((id) => id === about)) return FIRST_HINT;
    if (about === 'p' && !this.maze.holdsKey) return 'p opens a door. First press yy on a K, in the Gatehouse below the Well.';
    const isWhereItLay = KEYS.get(pointKey(this.maze.player)) === about;
    return KEY_HINTS[about]! + ((about === '0' || about === '$') && isWhereItLay ? ' Try it one row down.' : '');
  }

  /** Whether the line is about a key that some keyboards do not have. */
  get asksForSymbol(): boolean {
    const about: Find | undefined = this.level > 1 ? this.next?.[0] : this.level ? newMotion(this.way) : this.maze.save.unused.at(-1);
    return about !== undefined && '$;,'.includes(about);
  }

  /** Each thing beside you is explained once, when there is nothing else to say. */
  private signBeside(): string {
    if (this.maze.save.unused.length) return '';
    const { grid, player: { x, y } } = this.maze;
    for (const tile of [grid[y][x], grid[y][x + 1], grid[y][x - 1], grid[y + 1][x], grid[y - 1][x]]) {
      const line = signLine(tile, this.maze);
      if (!line || this.explained.has(line)) continue;
      this.explained.add(line);
      return line;
    }
    return '';
  }

  private get way(): Step[] {
    const { here, lastFind } = this.maze;
    // A find that hits nothing leaves you where you are, but ; now repeats it.
    if (this.known?.from !== here || !isSameFind(this.known.lastFind, lastFind)) {
      this.known = { from: here, lastFind, way: this.followed() ?? wayOn(here, lastFind) ?? [] };
    }
    return this.known.way;
  }

  /** The rest of the way, if the last command was the next one of it. */
  private followed(): Step[] | undefined {
    const { here, lastFind } = this.maze;
    const [step, ...rest] = this.known?.way ?? [];
    if (!step || !rest.length || (['x', 'y', 'held'] as const).some((key) => step.spot[key] !== here[key])) return undefined;
    return step.lastFind && !isSameFind(step.lastFind, lastFind) ? undefined : rest;
  }
}

const isSameFind = (a: LastFind, b: LastFind) => a?.char === b?.char && a?.before === b?.before && a?.dir === b?.dir;

/** What a tile is, in one line; '' for floor and walls. */
export function signLine(tile: string, maze: Maze): string {
  const can = (find: Find) => has(maze.here, find);
  switch (tile) {
    case 'X':
      return 'X throws you back. Jump over it.';
    case '~':
      return '~ is a pit. You cannot step into it, but a jump goes over.';
    case 'C':
      return can('farjump') ? 'C is a chasm. Your jumps go over it now.' : 'C is a chasm. No jump goes over it yet.';
    case 'K':
      return can('yy') ? 'K is a key. Stand on it and press yy.' : 'K is a key. You cannot take it yet.';
    case 'D':
      return 'D is a locked door. Hold a key, stand beside it and press p.';
    case 'O':
      return can('dd') ? 'O is rubble. Stand on it and press dd.' : 'O is rubble. You cannot clear it yet.';
    case 'P':
      return can('phase') ? '' : 'P is a dashed wall. You cannot pass it yet.';
    case '!':
      return `! is a secret, one of ${SECRETS.length}. You can do without them.`;
    default:
      return '';
  }
}

const newMotion = (way: Step[]) => way.map(({ move: [id] }) => id).find((id) => !FIRST_KEYS.includes(id));

/** What the way on asks for. */
function placeLine(from: Spot, way: Step[]): string {
  const motion = newMotion(way);
  if (motion) return `The way on: ${KEY_HINTS[motion]}`;
  const to = way.at(-1)!.spot;
  const where = [to.y < from.y ? 'up' : to.y > from.y ? 'down' : '', to.x < from.x ? 'to the left' : to.x > from.x ? 'to the right' : ''];
  return `Something new lies ${where.filter(Boolean).join(' and ')} from here. You can walk there.`;
}

function pressLine(way: Step[]): string {
  const [id, count, target] = way[0].move;
  const changes = way.findIndex(({ move }) => move[0] !== id || move[1] !== 1 || move[2] !== target);
  const times = changes < 0 ? way.length : changes;
  if (id === 'ff') return `Press space, f, f and choose ${target}.`;
  return `Press ${count > 1 ? count : ''}${count > 1 && spokenOf(id) !== id ? ' and then ' : ''}${spokenOf(id)}${target ? ` and then ${target}` : ''}${times > 1 ? `, ${times} times` : ''}.`;
}
