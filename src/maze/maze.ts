import { Engine } from '../game/engine.ts';
import { clampCount, REPEATABLE, runCommand } from '../game/run.ts';
import type { CommandId, Point, Tile } from '../game/types.ts';
import { AREAS, areaAt, FIRST_KEYS, pointKey, readMap } from './world.ts';

/** Everything that is remembered between visits. */
export interface MazeSave {
  at: Point;
  /** The motions found so far, in the order they were found. */
  owned: CommandId[];
  /** Motions found but not used yet; the newest one's hint is on show. */
  unused: CommandId[];
  secrets: string[];
  /** One character per tile, row by row: 1 once it has been seen. */
  seen: string;
  /** Fewest moves through each area so far; null until it has been crossed. */
  best: (number | null)[];
  /** The crossing under way: moves since the area's entry. */
  run: { area: number; moves: number } | null;
}

export type MazeEvent = {
  /** moved, blocked, or thrown back by a tile you cannot land on. */
  kind: 'moved' | 'blocked' | 'thrown' | 'locked';
  /** A motion picked up on the way. */
  found?: CommandId;
  secret?: boolean;
  /** The end of the maze as far as it is built. */
  end?: boolean;
  /** Set when this move led into another area. */
  area?: number;
};

const { grid, keys, secrets } = readMap();
const COLS = grid[0].length;
const ROWS = grid.length;
const startRow = grid.findIndex((row) => row.includes('@'));
export const START: Point = { x: grid[startRow].indexOf('@'), y: startRow };
/** Where every secret is, as "x,y". */
export const SECRETS: readonly string[] = secrets;

const isTile = (p: Point) => Number.isInteger(p?.x) && Number.isInteger(p?.y) && !'#X~'.includes(grid[p.y]?.[p.x] ?? '#');

export function newSave(): MazeSave {
  return {
    at: { ...START },
    owned: [...FIRST_KEYS],
    unused: [...FIRST_KEYS],
    secrets: [],
    seen: '0'.repeat(COLS * ROWS),
    best: AREAS.map(() => null),
    run: { area: 0, moves: 0 },
  };
}

/**
 * Walks the maze by the engine's own rules, with three things added: motions
 * and secrets are picked up by landing on them, a tile you cannot land on
 * throws you back to where the motion began, and what you have seen is kept.
 */
export class Maze {
  save: MazeSave;
  private engine = new Engine({ id: 0, title: '', unlocks: [], hint: '', grid });

  constructor(save: MazeSave = newSave()) {
    this.save = save;
    for (const at of save.secrets) {
      const [x, y] = at.split(',').map(Number);
      this.engine.state.grid[y][x] = '.';
    }
    this.look();
  }

  get player(): Point {
    return this.save.at;
  }
  get grid(): Tile[][] {
    return this.engine.state.grid;
  }
  get area(): number {
    return areaAt(this.player);
  }

  keyAt(p: Point): CommandId | undefined {
    const id = keys.get(pointKey(p));
    return id && !this.save.owned.includes(id) ? id : undefined;
  }
  isSeen({ x, y }: Point): boolean {
    return this.save.seen[y * COLS + x] === '1';
  }

  press(id: CommandId, count = 1, target?: string): MazeEvent {
    if (!this.save.owned.includes(id)) return { kind: 'locked' };
    const from = { ...this.player };
    const areaBefore = this.area;
    const event: MazeEvent = { kind: 'blocked' };
    // A repeated step takes its moves one by one, so nothing is walked past.
    const steps = REPEATABLE.has(id) ? clampCount(count) : 1;
    for (let i = 0; i < steps; i++) {
      const result = this.move(id, REPEATABLE.has(id) ? 1 : count, target);
      if (result.kind === 'blocked') break;
      event.kind = result.kind;
      event.found ??= result.found;
      event.secret ||= result.secret;
      event.end = result.end;
      if (result.kind === 'thrown') {
        this.save.at = from;
        break;
      }
    }
    if (event.kind === 'moved') this.save.unused = this.save.unused.filter((key) => key !== id);
    if (this.area !== areaBefore) event.area = this.area;
    return event;
  }

  /** The map takes you to the start of an area you have been to. */
  goTo(area: number) {
    this.save.at = { ...AREAS[area].entry };
    this.save.run = { area, moves: 0 };
    this.look();
  }

  /** One command with everything that happens where it lands. */
  private move(id: CommandId, count: number, target?: string): MazeEvent {
    const state = this.engine.state;
    state.player = { ...this.player };
    const result = runCommand(this.engine, id, count, target);
    if (result.kind === 'blocked' || result.kind === 'noop') return { kind: 'blocked' };
    this.countMove();
    const at = this.engine.state.player;
    if (result.kind === 'zapped' || state.grid[at.y][at.x] === '~') {
      this.engine.state = state; // a zap starts a level over; the maze goes on
      return { kind: 'thrown' };
    }
    this.save.at = { ...at };
    const event: MazeEvent = { kind: 'moved', end: result.kind === 'won' };
    const key = this.keyAt(at);
    if (key) {
      this.save.owned.push(key);
      this.save.unused.push(key);
      event.found = key;
    }
    if (result.kind === 'secret-found') {
      this.save.secrets.push(pointKey(at));
      event.secret = true;
    }
    this.look();
    this.noteCrossing(event.end ?? false);
    return event;
  }

  private countMove() {
    if (this.save.run) this.save.run.moves++;
  }

  /** An area is crossed from its entry to the next one's, or to the end. */
  private noteCrossing(end: boolean) {
    const entry = AREAS.findIndex((area) => pointKey(area.entry) === pointKey(this.player));
    const { run, best } = this.save;
    if (run && (end ? AREAS.length : entry) === run.area + 1) {
      best[run.area] = Math.min(best[run.area] ?? Infinity, run.moves);
      this.save.run = null;
    }
    if (entry >= 0) this.save.run = { area: entry, moves: 0 };
  }

  /** You see along your row and column up to the walls, and the tiles close by. */
  private look() {
    const seen = [...this.save.seen];
    const see = (x: number, y: number) => {
      if (x >= 0 && x < COLS && y >= 0 && y < ROWS) seen[y * COLS + x] = '1';
    };
    const { x, y } = this.player;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) see(x + dx, y + dy);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let i = 1; ; i++) {
        const [cx, cy] = [x + dx * i, y + dy * i];
        for (const side of [-1, 0, 1]) see(cx + dy * side, cy + dx * side);
        if ((grid[cy]?.[cx] ?? '#') === '#') break;
      }
    }
    this.save.seen = seen.join('');
  }
}

/** A saved game is untrusted: anything that does not fit starts the maze over. */
export function readSave(raw: string | null): MazeSave | null {
  try {
    const save = JSON.parse(raw ?? 'null') as MazeSave | null;
    if (!save || !isTile(save.at) || save.seen.length !== COLS * ROWS) return null;
    const known = [...FIRST_KEYS, ...keys.values()];
    const strings = (list: string[], allowed: readonly string[]) => [...new Set(list)].filter((item) => allowed.includes(item));
    const owned = strings([...FIRST_KEYS, ...save.owned], known) as CommandId[];
    const run = save.run && AREAS[save.run.area] && Number.isInteger(save.run.moves) ? { area: save.run.area, moves: save.run.moves } : null;
    return {
      at: { x: save.at.x, y: save.at.y },
      owned,
      unused: strings(save.unused, owned) as CommandId[],
      secrets: strings(save.secrets, SECRETS),
      seen: save.seen.replace(/[^1]/g, '0'),
      best: AREAS.map((_, i) => (Number.isInteger(save.best[i]) ? save.best[i] : null)),
      run,
    };
  } catch {
    return null;
  }
}
