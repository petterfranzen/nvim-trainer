import { MAX_REPEATS, REPEATABLE } from '../game/run.ts';
import type { CommandId } from '../game/types.ts';
import { act, bitOf, FIRST_SPOT, goTo, has, type LastFind, type Spot, tilesAt } from './rules.ts';
import { AREAS, COLS, END, FILES, FINDS, FIRST_KEYS, KEYS, MARKS, pointKey, ROWS, THINGS, type Find } from './world.ts';

/**
 * Every way through the maze. The tests use this to prove that you can always
 * go on, and the game itself uses it for its last hint.
 */
export type Move = [command: CommandId, count: number, target?: string, lastFind?: LastFind];

interface Options {
  /** What to pretend you never found, though you can still come to where it lies. */
  without?: readonly Find[];
  /**
   * Only what the maze has shown: finds of marks, t and T up to an X, and
   * counts once you have found them. This search also keeps track of the last
   * find, which is what ; and , repeat.
   */
  onlyTaught?: boolean;
  /** Places not to stop at, as "x,y". */
  around?: readonly string[];
  /** The jumps of the map as well. */
  map?: boolean;
}

/** Rubble, as its bit in `things`, and the bit of what it hides. */
const RUBBLE = THINGS.flatMap((thing, i) => {
  const hidden = thing.tile === 'O' ? KEYS.get(pointKey(thing)) : undefined;
  return thing.tile === 'O' ? [{ bit: 1 << i, hides: hidden ? bitOf(hidden) : 0 }] : [];
});
/** Rubble with nothing under it that you still need is as good as cleared. */
function tidy(spot: Spot): Spot {
  let { things } = spot;
  for (const { bit, hides } of RUBBLE) if ((spot.owned & hides) === hides) things |= bit;
  return things === spot.things ? spot : { ...spot, things };
}

/** A number for each state of the maze. Where you have been is not part of it: see `explore`. */
export const spotId = (s: Spot) => ((s.owned * 2 ** THINGS.length + tidy(s).things) * (THINGS.length + 1) + s.held + 1) * COLS * ROWS + s.y * COLS + s.x;
const KNOWN = [...FIRST_KEYS, ...FINDS].filter((find): find is CommandId => find !== 'farjump' && find !== 'phase' && find !== 'count');
type FindMotion = 'f' | 't' | 'F' | 'T';
const FIND_MOTIONS: readonly string[] = ['f', 't', 'F', 'T'] satisfies FindMotion[];
const REVERSE: Record<FindMotion, FindMotion> = { f: 'F', F: 'f', t: 'T', T: 't' };
const TO_MARKS = [...MARKS];
const UP_TO = [...MARKS, 'X'];
const isBefore = (id: string) => id === 't' || id === 'T';
const taughtMarks = (id: string) => (isBefore(id) ? UP_TO : TO_MARKS);

/** Whether a player can know this command from the maze alone. */
function isTaught([id, count, target, last]: Move): boolean {
  if (count > 1) return false;
  if (last) return taughtMarks(last.before ? 't' : 'f').includes(last.char);
  return !FIND_MOTIONS.includes(id) || taughtMarks(id).includes(target!);
}

/**
 * Every command worth trying here. What ; and , do hangs on the last find.
 * Without one given, they are tried with every find you could have made: one
 * that finds nothing, or that throws you back, is remembered like any other,
 * so you can always have made it right here.
 */
export function movesFrom(spot: Spot, { without = [], onlyTaught = false }: Options = {}, lastFind?: LastFind): Move[] {
  const moves: Move[] = [];
  const can = (id: CommandId) => !without.includes(id) && has(spot, id);
  const row = tilesAt(spot)[spot.y];
  const marks = [...new Set<string>(row)];
  for (const id of KNOWN) {
    if (!can(id)) continue;
    if (id === 'ff') FILES.forEach(({ name }) => moves.push([id, 1, name]));
    else if (FIND_MOTIONS.includes(id)) {
      for (const mark of onlyTaught ? taughtMarks(id) : marks) {
        const times = onlyTaught ? 1 : row.filter((tile) => tile === mark).length;
        for (let n = 1; n <= times; n++) moves.push([id, n, mark]);
      }
    } else if (id !== ';' && id !== ',') moves.push([id, 1]);
    else if (lastFind !== undefined) {
      if (lastFind) moves.push([id, 1, undefined, lastFind]);
    } else {
      for (const find of FIND_MOTIONS as readonly FindMotion[]) {
        if (!can(find)) continue;
        const last = { before: isBefore(find), dir: find === 'f' || find === 't' ? 1 : -1 } as const;
        const beside = row[spot.x + (id === ';' ? last.dir : -last.dir)];
        // The same as a find you can already make, but for the t and T that look past the tile beside you.
        const isKnown = id === ';' || can(REVERSE[find]);
        for (const char of marks) {
          if (isKnown && !(last.before && char === beside)) continue;
          const times = isKnown ? 1 : row.filter((tile) => tile === char).length;
          for (let n = 1; n <= times; n++) moves.push([id, n, undefined, { char, ...last }]);
        }
      }
    }
  }
  return moves;
}

export interface Node {
  spot: Spot;
  /** The find that ; and , repeat; only kept when searching with onlyTaught. */
  lastFind: LastFind;
  id: number;
  moves: number;
  /** Every node one command away. */
  next: number[];
  /** Those of them that the maze has shown how to reach. */
  taught: number[];
  /** Every node one jump of the map away. */
  jumps: number[];
  /** How you got here first, which is also the shortest way. */
  by?: { from: number; move: Move };
}

const findCode = (last: LastFind) => (last ? 1 + UP_TO.indexOf(last.char) * 4 + (last.before ? 2 : 0) + (last.dir === 1 ? 1 : 0) : 0);
const FIND_CODES = UP_TO.length * 4 + 1;

/**
 * Every spot you can get to from here, nearest first, until `stop` is found.
 *
 * With the map, one spot stands for every history that leads to it, and its
 * `been` holds the areas of all of them together. That can only add jumps that
 * one player alone would not have, so a maze without dead ends here has none.
 */
export function explore(from: Spot, options: Options = {}, stop?: (spot: Spot) => boolean, lastFind: LastFind = null): Node[] {
  const { onlyTaught = false, map = false, without = [], around = [] } = options;
  const gone = without.reduce((mask, find) => mask | bitOf(find), 0);
  const forget = (spot: Spot) => (spot.owned & gone ? { ...spot, owned: spot.owned & ~gone } : spot);
  const counts = onlyTaught && FINDS.includes('count') && !without.includes('count');
  // Remembered only where it makes a difference: nothing repeats a find before
  // you have ; or , and repeating an f or F is the same as making it once more.
  const remembered = (spot: Spot, last: LastFind) =>
    onlyTaught && last && UP_TO.includes(last.char) && (has(spot, ';') || has(spot, ',')) && (last.before || !has(spot, 'f') || !has(spot, 'F')) ? last : null;
  const keyOf = (spot: Spot, last: LastFind) => spotId(spot) * (onlyTaught ? FIND_CODES : 1) + findCode(last);
  const start = remembered(from, lastFind);
  const nodes: Node[] = [{ spot: from, lastFind: start, id: 0, moves: 0, next: [], taught: [], jumps: [] }];
  const ids = new Map([[keyOf(from, start), 0]]);
  const queue = [0];
  const numberOf = (spot: Spot, moves: number, last: LastFind, by?: Node['by']) => {
    spot = tidy(forget(spot));
    last = remembered(spot, last);
    const key = keyOf(spot, last);
    let id = ids.get(key);
    if (id === undefined) {
      id = nodes.length;
      ids.set(key, id);
      nodes.push({ spot, lastFind: last, id, moves, next: [], taught: [], jumps: [], by });
      queue.push(id);
    } else if (spot.been & ~nodes[id].spot.been && (map || onlyTaught)) {
      nodes[id].spot = { ...nodes[id].spot, been: nodes[id].spot.been | spot.been };
      if (map) queue.push(id);
    }
    return id;
  };
  for (const id of queue) {
    const node = nodes[id];
    if (stop?.(node.spot)) return nodes.slice(0, id + 1);
    node.next = [];
    node.taught = [];
    /** Motions that took you somewhere, which a count can repeat. */
    const again: [CommandId, Spot][] = [];
    for (const move of movesFrom(node.spot, options, onlyTaught ? node.lastFind : undefined)) {
      const result = act(node.spot, ...move);
      if (around.includes(pointKey(result.spot))) continue;
      // A find that finds nothing is still the one that ; repeats.
      if (result.kind !== 'moved' && !(result.kind === 'blocked' && onlyTaught && FIND_MOTIONS.includes(move[0]))) continue;
      const to = numberOf(result.spot, node.moves + 1, result.lastFind ?? node.lastFind, { from: id, move });
      node.next.push(to);
      if (isTaught(move)) node.taught.push(to);
      if (counts && REPEATABLE.has(move[0]) && has(node.spot, 'count')) again.push([move[0], result.spot]);
    }
    for (const [command, first] of again) {
      let result = act(forget(first), command);
      for (let n = 2; result.kind === 'moved' && n <= MAX_REPEATS; n++) {
        node.next.push(numberOf(result.spot, node.moves + 1, node.lastFind, { from: id, move: [command, n] }));
        result = act(forget(result.spot), command);
      }
    }
    if (map) {
      node.jumps = AREAS.map((_, area) => area)
        .filter((area) => node.spot.been & (1 << area))
        .map((area) => numberOf(goTo(node.spot, area), node.moves + 1, node.lastFind));
    }
  }
  return nodes;
}

/** The commands that lead to a node, from where the search began. */
export function wayTo(nodes: Node[], node: Node): Move[] {
  const way: Move[] = [];
  for (let at = node; at.by; at = nodes[at.by.from]) way.unshift(at.by.move);
  return way;
}

export const atEnd = ({ x, y }: Spot) => x === END.x && y === END.y;

export interface Step {
  move: Move;
  /** Where it leads, and the find that ; then has to repeat, if that matters. */
  spot: Spot;
  lastFind: LastFind;
}

/** What makes the search for the way on slow. The way is looked for without these first. */
const SLOW: Find[][] = [[';', ',', 'dd', 'yy', 'p'], ['dd', 'yy', 'p'], []];

/**
 * A short way to something new, or to the end once you have everything, with
 * where each move leads. Null if there is none.
 */
export function wayOn(from: Spot, lastFind: LastFind = null): Step[] | null {
  const all = (1 << FINDS.length) - 1;
  for (const slow of SLOW) {
    const without = slow.filter((find) => has(from, find));
    const owned = without.reduce((mask, find) => mask & ~bitOf(find), from.owned);
    const isNew = (spot: Spot) => (from.owned === all ? atEnd(spot) : spot.owned !== owned);
    const nodes = explore({ ...from, owned }, { onlyTaught: true, without }, isNew, lastFind);
    const last = nodes.at(-1)!;
    if (isNew(last.spot)) {
      const steps: Step[] = [];
      for (let at = last; at.by; at = nodes[at.by.from]) steps.unshift({ move: at.by.move, spot: at.spot, lastFind: at.lastFind });
      return steps;
    }
  }
  return null;
}

/** The fewest taught commands from the first tile to the last. */
export function shortestWalk(): Move[] {
  const nodes = explore(FIRST_SPOT, { onlyTaught: true }, atEnd);
  return wayTo(nodes, nodes.at(-1)!);
}

/** The nodes from which no command leads on to one that `goal` wants; the map does not count. */
export function deadEnds(nodes: Node[], goal: (node: Node) => boolean, edges: 'next' | 'taught' = 'next'): Node[] {
  const from: number[][] = nodes.map(() => []);
  for (const node of nodes) for (const to of node[edges]) from[to].push(node.id);
  const good = new Uint8Array(nodes.length);
  const queue = nodes.filter(goal).map((node) => node.id);
  for (const id of queue) {
    if (good[id]) continue;
    good[id] = 1;
    queue.push(...from[id]);
  }
  return nodes.filter((node) => !good[node.id]);
}
