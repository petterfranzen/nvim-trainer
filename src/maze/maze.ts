import { clampCount, REPEATABLE } from '../game/run.ts';
import type { CommandId, Point, Tile } from '../game/types.ts';
import { act, findAt, FIRST_SPOT, goTo, has, type LastFind, type Spot, tilesAt } from './rules.ts';
import { wayOn } from './way.ts';
import { AREAS, areaAt, COLS, type Find, FINDS, FIRST_KEYS, GRID, pointKey, ROWS, SECRETS, THINGS } from './world.ts';

/** Everything that is remembered between visits. Places are "x,y", so the maze can grow. */
export interface MazeSave {
  at: Point;
  /** What has been found so far, in the order it was found. */
  owned: Find[];
  /** Found but not used yet; the newest one's hint is on show. */
  unused: Find[];
  secrets: string[];
  /** One character per tile, row by row: 1 once it has been seen. */
  seen: string;
  /** How many tiles there were in a row of `seen`. */
  cols: number;
  /** The areas you have stood in. */
  been: number[];
  /** Keys taken, doors opened and rubble cleared. */
  gone: string[];
  /** Where the key in your hand lay. */
  held: string | null;
  /** Fewest moves through each area so far; null until it has been crossed. */
  best: (number | null)[];
  /** The crossing under way: moves since the area's entry. */
  run: { area: number; moves: number } | null;
}

export type MazeEvent = {
  /** moved, blocked, or thrown back by a tile you cannot land on. */
  kind: 'moved' | 'blocked' | 'thrown' | 'locked';
  /** Something picked up on the way. */
  found?: Find;
  secret?: boolean;
  /** The end of the maze as far as it is built. */
  end?: boolean;
  /** Set when this move led into another area. */
  area?: number;
};

/** The first trial was this wide, and did not write it down; the second was too, and did. */
const TRIAL_COLS = 45;
/** The areas that ended the two trials. They end elsewhere now, so a score from back then says nothing. */
const FIRST_LAST = 4;
const SECOND_LAST = 6;
const REMEMBERED_MOVES = 500;

export function newSave(): MazeSave {
  return {
    at: { x: FIRST_SPOT.x, y: FIRST_SPOT.y },
    owned: [...FIRST_KEYS],
    unused: [...FIRST_KEYS],
    secrets: [],
    seen: '0'.repeat(COLS * ROWS),
    cols: COLS,
    been: [areaAt(FIRST_SPOT)],
    gone: [],
    held: null,
    best: AREAS.map(() => null),
    run: { area: 0, moves: 0 },
  };
}

const maskOf = <T>(all: readonly T[], picked: (item: T, i: number) => boolean) => all.reduce((mask, item, i) => (picked(item, i) ? mask | (1 << i) : mask), 0);

function spotOf(save: MazeSave): Spot {
  return {
    ...save.at,
    owned: maskOf(FINDS, (find) => save.owned.includes(find)),
    been: maskOf(AREAS, (_, i) => save.been.includes(i)),
    things: maskOf(THINGS, (thing) => save.gone.includes(pointKey(thing))),
    held: THINGS.findIndex((thing) => pointKey(thing) === save.held),
  };
}

/** Writes a spot into a save. What has been found is only ever added. */
function keep(save: MazeSave, spot: Spot) {
  save.at = { x: spot.x, y: spot.y };
  for (const find of FINDS) if (has(spot, find) && !save.owned.includes(find)) save.owned.push(find);
  save.been = AREAS.map((_, i) => i).filter((i) => spot.been & (1 << i));
  save.gone = THINGS.filter((_, i) => spot.things & (1 << i)).map(pointKey);
  save.held = spot.held < 0 ? null : pointKey(THINGS[spot.held]);
}

/** The powers it takes to come from one spot to the other, which lie on one row or column. */
function powersUsed(from: Spot, to: Spot): Find[] {
  const crossed = new Set<string>();
  const [dx, dy] = [Math.sign(to.x - from.x), Math.sign(to.y - from.y)];
  for (let { x, y } = from; x !== to.x || y !== to.y; ) crossed.add(GRID[(y += dy)][(x += dx)]);
  return [...(crossed.has('C') ? ['farjump' as const] : []), ...(crossed.has('P') ? ['phase' as const] : [])];
}

/**
 * Walks the maze by rules.ts and adds what never changes where you can go:
 * secrets, what you have seen, the score of each area, and an undo.
 */
export class Maze {
  save: MazeSave;
  /** The tiles as they are now; a secret you have found is floor. */
  grid: Tile[][] = [];
  private spot: Spot;
  lastFind: LastFind = null;
  /**
   * Where you were before each move since you last found something or came
   * somewhere new. Undo stops there, so it never takes anything from you.
   */
  private before: { spot: Spot; run: MazeSave['run'] }[] = [];

  constructor(save: MazeSave = newSave()) {
    this.save = save;
    this.spot = spotOf(save);
    this.look();
  }

  get player(): Point {
    return this.save.at;
  }
  get area(): number {
    return areaAt(this.player);
  }
  get holdsKey(): boolean {
    return this.spot.held >= 0;
  }
  get isAtDoor(): boolean {
    const { x, y } = this.player;
    return [this.grid[y - 1][x], this.grid[y + 1][x], this.grid[y][x - 1], this.grid[y][x + 1]].includes('D');
  }
  get canUndo(): boolean {
    return this.before.length > 0;
  }
  /** Where you are, for the search in way.ts. */
  get here(): Spot {
    return this.spot;
  }

  keyAt(p: Point): Find | undefined {
    return findAt(this.spot, p);
  }
  isSeen({ x, y }: Point): boolean {
    return this.save.seen[y * COLS + x] === '1';
  }

  press(id: CommandId, count = 1, target?: string): MazeEvent {
    if (!FIRST_KEYS.includes(id) && !has(this.spot, id)) return { kind: 'locked' };
    const before = { spot: this.spot, run: this.save.run && { ...this.save.run } };
    const event: MazeEvent = { kind: 'blocked' };
    // A repeated step is taken one by one, so nothing is walked past.
    const steps = REPEATABLE.has(id) ? clampCount(count) : 1;
    for (let i = 0; i < steps; i++) {
      const result = act(this.spot, id, steps > 1 ? 1 : count, target, this.lastFind);
      this.lastFind = result.lastFind;
      if (result.kind === 'blocked') break;
      event.kind = result.kind;
      // With a number in front it is still one command.
      if (this.save.run && i === 0) this.save.run.moves++;
      if (result.kind === 'thrown') break;
      this.arrive(result.spot, event);
      event.found ??= result.found;
    }
    if (event.kind === 'moved') {
      const used: Find[] = [id];
      if (count > 1) used.push('count');
      if (id !== 'ff') used.push(...powersUsed(before.spot, this.spot));
      this.save.unused = this.save.unused.filter((find) => !used.includes(find));
    }
    if (areaAt(before.spot) !== this.area) event.area = this.area;
    this.remember(before);
    return event;
  }

  /** The map takes you to the start of an area you have been in, and puts that area back as it was. */
  goTo(area: number) {
    const before = { spot: this.spot, run: this.save.run && { ...this.save.run } };
    this.spot = goTo(this.spot, area);
    keep(this.save, this.spot);
    this.save.run = { area, moves: 0 };
    this.remember(before);
    this.look();
  }

  /** One move back: where you stood, and the doors and keys as they were. */
  undo(): boolean {
    const last = this.before.pop();
    if (!last) return false;
    this.spot = last.spot;
    this.save.run = last.run;
    keep(this.save, this.spot);
    this.look();
    return true;
  }

  private remember(before: { spot: Spot; run: MazeSave['run'] }) {
    if (before.spot === this.spot) return;
    if (before.spot.owned !== this.spot.owned || before.spot.been !== this.spot.been) this.before = [];
    else this.before = [...this.before, before].slice(-REMEMBERED_MOVES);
  }

  private arrive(spot: Spot, event: MazeEvent) {
    this.spot = spot;
    for (const find of FINDS) if (has(spot, find) && !this.save.owned.includes(find)) this.save.unused.push(find);
    keep(this.save, spot);
    const at = pointKey(spot);
    if (SECRETS.includes(at) && !this.save.secrets.includes(at)) {
      this.save.secrets.push(at);
      event.secret = true;
    }
    event.end = GRID[spot.y][spot.x] === '>';
    // The reward for getting out: the whole map, with every secret you walked past.
    if (event.end) this.save.seen = '1'.repeat(COLS * ROWS);
    this.look();
    this.noteCrossing(event.end);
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
    const tiles = tilesAt(this.spot);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let i = 1; ; i++) {
        const [cx, cy] = [x + dx * i, y + dy * i];
        for (const side of [-1, 0, 1]) see(cx + dy * side, cy + dx * side);
        if ('#D'.includes(tiles[cy]?.[cx] ?? '#')) break;
      }
    }
    this.save.seen = seen.join('');
    this.grid = tiles.map((row, y) => row.map((tile, x) => (tile === '!' && this.save.secrets.includes(`${x},${y}`) ? '.' : tile)));
  }
}

/** What was seen, on a maze that has grown since. */
function widen(seen: string, cols: number): string {
  return Array.from({ length: ROWS }, (_, y) => seen.slice(y * cols, (y + 1) * cols).replace(/[^1]/g, '0').padEnd(COLS, '0').slice(0, COLS)).join('');
}

/**
 * A saved game is untrusted: anything that does not fit starts the maze over.
 * One that fits but leads nowhere, as the first trial could leave you, goes
 * back to the start of its area with everything it had found.
 */
export function readSave(raw: string | null): MazeSave | null {
  try {
    const old = JSON.parse(raw ?? 'null') as MazeSave | null;
    if (!old || !Number.isInteger(old.at?.x) || !Number.isInteger(old.at?.y) || typeof old.seen !== 'string') return null;
    const tile = GRID[old.at.y]?.[old.at.x] ?? '#';
    if (tile === '#') return null;
    // The maze has been rebuilt where you stood: the start of that area is close by.
    const at = 'X~CPD'.includes(tile) ? AREAS[areaAt(old.at)].entry : old.at;
    const pick = <T>(list: T[] | undefined, allowed: readonly T[]) => [...new Set(list ?? [])].filter((item) => allowed.includes(item));
    const owned = pick([...FIRST_KEYS, ...old.owned], [...FIRST_KEYS, ...FINDS]);
    const numbers = AREAS.map((_, i) => i);
    const best = numbers.map((i) => (Number.isInteger(old.best[i]) ? old.best[i] : null));
    // The first trial did not note where you had been, but you have been where you learnt something.
    const been = old.been ?? numbers.filter((i) => best[i] !== null || AREAS[i].teaches.some((id) => owned.includes(id)));
    if (!old.cols) best[FIRST_LAST] = null;
    if ((old.cols ?? TRIAL_COLS) === TRIAL_COLS) best[SECOND_LAST] = null;
    const gone = pick(old.gone, THINGS.map(pointKey));
    const save: MazeSave = {
      at: { x: at.x, y: at.y },
      owned,
      unused: pick(old.unused, owned),
      secrets: pick(old.secrets, SECRETS),
      seen: widen(old.seen, old.cols ?? TRIAL_COLS),
      cols: COLS,
      been: pick([...been, areaAt(old.at)], numbers),
      gone,
      held: old.held && gone.includes(old.held) && GRID[Number(old.held.split(',')[1])][Number(old.held.split(',')[0])] === 'K' ? old.held : null,
      best,
      run: old.run && AREAS[old.run.area] && Number.isInteger(old.run.moves) ? { area: old.run.area, moves: old.run.moves } : null,
    };
    for (const area of [areaAt(save.at), 0]) {
      if (wayOn(spotOf(save))) return save;
      keep(save, goTo(spotOf(save), area));
      save.run = { area, moves: 0 };
    }
    return save;
  } catch {
    return null;
  }
}

/** Where the maze goes on from the levels: how many of them were done, and the area that comes next. */
const AFTER_LEVELS: [done: number, area: number][] = [[18, 11], [17, 10], [11, 9], [9, 8], [4, 4], [3, 3], [2, 2], [1, 1]];
const LEVELS_THERE_WERE = 19;
/** What the levels taught before the maze does. */
const LEVEL_TAUGHT: [done: number, finds: Find[]][] = [[5, ['dd']], [6, ['yy', 'p']]];
/** What they never taught by then comes along unused, so that its hint shows: the done level that did teach it. */
const TAUGHT_LATER: [done: number, find: Find][] = [[17, 'count'], [18, 'f'], [18, 't'], [18, ';']];

/**
 * For whoever played the 19 levels: the start of the area that comes after
 * them, with every motion from before it. Phase stays where it lies, for it is
 * the way out of the maze. The levels' own progress is only read.
 */
export function fromLevels(raw: string | null): MazeSave | null {
  try {
    const { completed = [], highestUnlocked = 0 } = JSON.parse(raw ?? '{}') as { completed?: unknown[]; highestUnlocked?: unknown };
    const isLevel = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < LEVELS_THERE_WERE;
    const done = Math.max(isLevel(highestUnlocked) ? highestUnlocked : 0, ...completed.filter(isLevel).map((level) => level + 1));
    const area = AFTER_LEVELS.find(([levels]) => done >= levels)?.[1];
    if (area === undefined) return null;
    const save = newSave();
    const before = AREAS.slice(0, area).flatMap(({ teaches }) => teaches);
    save.at = { ...AREAS[area].entry };
    save.owned = [...new Set([...before, ...LEVEL_TAUGHT.filter(([levels]) => done >= levels).flatMap(([, finds]) => finds)])];
    save.unused = TAUGHT_LATER.filter(([levels, find]) => done < levels && save.owned.includes(find)).map(([, find]) => find);
    save.been = AREAS.map((_, i) => i).slice(0, area + 1);
    save.best = AREAS.map(() => null);
    save.run = { area, moves: 0 };
    return save;
  } catch {
    return null;
  }
}
