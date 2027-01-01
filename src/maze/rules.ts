import { Engine } from '../game/engine.ts';
import { runCommand } from '../game/run.ts';
import type { AbilityId, CommandId, LevelState, Point, Tile } from '../game/types.ts';
import { AREAS, areaAt, FILES, type Find, FINDS, GRID, KEYS, pointKey, START, THINGS } from './world.ts';

/**
 * Everything that decides what you can do next. Sets are bit masks, so that
 * way.ts can search hundreds of thousands of these quickly.
 */
export interface Spot {
  x: number;
  y: number;
  /** What you have found: bit i is FINDS[i]. */
  owned: number;
  /** The areas you have stood in: bit i is AREAS[i]. */
  been: number;
  /** Keys taken, doors opened and rubble cleared: bit i is THINGS[i]. */
  things: number;
  /** The key in your hand, as its place in THINGS, or -1. */
  held: number;
}

export const FIRST_SPOT: Spot = { ...START, owned: 0, been: 1 << areaAt(START), things: 0, held: -1 };

export type LastFind = NonNullable<LevelState['lastFind']> | null;
export interface Act {
  /** Something happened, nothing happened, or you were thrown back. */
  kind: 'moved' | 'blocked' | 'thrown';
  spot: Spot;
  found?: Find;
  lastFind: LastFind;
}

/** The engine's rules without a goal, and with a hazard that leaves the maze as it is. */
class MazeEngine extends Engine {
  /** The things that are gone from this engine's grid. */
  private gone = 0;

  protected override checkWin() {
    return false;
  }
  protected override zap() {}

  place(spot: Spot, lastFind: LastFind) {
    for (let diff = this.gone ^ spot.things; diff; diff &= diff - 1) {
      const i = 31 - Math.clz32(diff & -diff);
      const { x, y, tile } = THINGS[i];
      this.state.grid[y][x] = spot.things & (1 << i) ? '.' : tile;
    }
    this.gone = spot.things;
    this.state.player = { x: spot.x, y: spot.y };
    this.state.hasItem = spot.held >= 0;
    this.state.lastFind = lastFind;
  }

  /** What is gone after a command. */
  note(): number {
    THINGS.forEach(({ x, y }, i) => {
      if (this.state.grid[y][x] === '.') this.gone |= 1 << i;
    });
    return this.gone;
  }
}

export const bitOf = (find: Find) => 1 << FINDS.indexOf(find);
export const has = (spot: Spot, find: Find) => !FINDS.includes(find) || (spot.owned & bitOf(find)) !== 0;

const ABILITIES = (['farjump', 'phase'] as AbilityId[]).filter((ability) => FINDS.includes(ability));
const ABILITY_BITS = ABILITIES.reduce((mask, ability) => mask | bitOf(ability), 0);
const engines = new Map<number, MazeEngine>();
function engineAt(spot: Spot, lastFind: LastFind = null): MazeEngine {
  const powers = spot.owned & ABILITY_BITS;
  let engine = engines.get(powers);
  if (!engine) {
    const abilities = new Set(ABILITIES.filter((ability) => powers & bitOf(ability)));
    engines.set(powers, (engine = new MazeEngine({ id: 0, title: '', unlocks: [], hint: '', grid: GRID }, abilities)));
  }
  engine.place(spot, lastFind);
  return engine;
}

/** The tiles as they are now. Only to read, and only until the next command. */
export const tilesAt = (spot: Spot): readonly (readonly Tile[])[] => engineAt(spot).state.grid;

/** What lies here to be found: not yet taken, and no rubble on it. */
export function findAt(spot: Spot, at: Point): Find | undefined {
  const find = KEYS.get(pointKey(at));
  const buried = THINGS.some(({ x, y, tile }, i) => tile === 'O' && x === at.x && y === at.y && !(spot.things & (1 << i)));
  return find && !buried && !has(spot, find) ? find : undefined;
}

/** The files the finder lists: those in the areas you have been in. */
export const filesFor = (spot: Spot) => FILES.filter((file) => file.always || spot.been & (1 << areaAt(file.pos)));

/** One command by the engine's own rules. `target` is a find's character, or for ff the file's name. */
export function act(spot: Spot, id: CommandId, count = 1, target?: string, lastFind: LastFind = null): Act {
  const engine = engineAt(spot, lastFind);
  const { state } = engine;
  const nothing: Act = { kind: 'blocked', spot, lastFind };
  const file = id === 'ff' ? filesFor(spot).find(({ name }) => name === target) : undefined;
  if (id === 'ff' && !file) return nothing;
  const result = file ? engine.warp(file.pos) : runCommand(engine, id, count, target);
  nothing.lastFind = state.lastFind ?? null;
  if (result.kind === 'blocked' || result.kind === 'noop') return nothing;
  const { x, y } = state.player;
  if (result.kind === 'zapped' || '~C'.includes(state.grid[y][x])) return { ...nothing, kind: 'thrown' };
  // Secrets are kept elsewhere: they never change where you can go.
  if (result.kind === 'secret-found') state.grid[y][x] = '!';

  const next: Spot = { ...spot, x, y, been: spot.been | (1 << areaAt(state.player)) };
  if (result.kind === 'picked-up') next.held = THINGS.findIndex((thing) => thing.x === x && thing.y === y);
  if (result.kind === 'placed') next.held = -1;
  if (result.kind === 'picked-up' || result.kind === 'placed' || result.kind === 'cleared') next.things = engine.note();
  const found = findAt(next, next);
  if (found) next.owned |= bitOf(found);
  return { kind: 'moved', spot: next, found, lastFind: nothing.lastFind };
}

const IN_AREA = AREAS.map((_, area) => THINGS.reduce((mask, thing, i) => (areaAt(thing) === area ? mask | (1 << i) : mask), 0));

/** To the start of an area, with its keys, doors and rubble back in place. */
export function goTo(spot: Spot, area: number): Spot {
  const again = IN_AREA[area];
  const held = spot.held >= 0 && again & (1 << spot.held) ? -1 : spot.held;
  return { ...spot, ...AREAS[area].entry, things: spot.things & ~again, held };
}
