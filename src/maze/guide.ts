import type { LastFind, Spot } from './rules.ts';
import type { Maze, MazeEvent } from './maze.ts';
import { type Move, type Step, wayOn } from './way.ts';
import { FIRST_HINT, FIRST_KEYS, KEY_HINTS, nameOf } from './world.ts';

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

  constructor(maze: Maze) {
    this.maze = maze;
  }

  /** 0: nothing but the newest key; 1: what the place asks for; 2: the command. */
  get level(): number {
    return Math.max(grown(this.misses, MISSES), grown(this.wandered, WANDERED), this.paused);
  }

  pause(level: number) {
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
    } else this.misses++;
  }

  startOver() {
    this.misses = this.wandered = this.paused = 0;
    this.left = Infinity;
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
    if (!about) return '';
    return FIRST_KEYS.some((id) => id === about) ? FIRST_HINT : KEY_HINTS[about]!;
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

/** What the way on asks for. */
function placeLine(from: Spot, way: Step[]): string {
  const motion = way.map(({ move: [id] }) => id).find((id) => !FIRST_KEYS.includes(id));
  if (motion) return `The way on needs ${nameOf(motion)}. ${KEY_HINTS[motion]}`;
  const to = way.at(-1)!.spot;
  const where = [to.y < from.y ? 'up' : to.y > from.y ? 'down' : '', to.x < from.x ? 'to the left' : to.x > from.x ? 'to the right' : ''];
  return `Something new lies ${where.filter(Boolean).join(' and ')} from here. You can walk there.`;
}

function pressLine(way: Step[]): string {
  const [id, count, target] = way[0].move;
  const changes = way.findIndex(({ move }) => move[0] !== id || move[1] !== 1 || move[2] !== target);
  const times = changes < 0 ? way.length : changes;
  if (id === 'ff') return `Press space, f, f and choose ${target}.`;
  return `Press ${count > 1 ? count : ''}${id}${target ? ` and then ${target}` : ''}${times > 1 ? `, ${times} times` : ''}.`;
}
