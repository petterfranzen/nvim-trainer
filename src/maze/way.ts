import type { CommandId } from '../game/types.ts';
import { act, FIRST_SPOT, goTo, has, type Spot, tilesAt } from './rules.ts';
import { AREAS, COLS, END, FILES, FINDS, FIRST_KEYS, MARKS, ROWS, THINGS } from './world.ts';

/**
 * Every way through the maze. The tests use this to prove that you can always
 * go on, and the game itself uses it for its last hint.
 */
export type Move = [command: CommandId, count: number, target?: string];

interface Options {
  without?: readonly CommandId[];
  /** Only what the maze has shown: no counts, and finds of marks only. */
  onlyTaught?: boolean;
  /** The jumps of the map as well. */
  map?: boolean;
}

/** A number for each state of the maze. Where you have been is not part of it: see `explore`. */
export const spotId = (s: Spot) => ((s.owned * 2 ** THINGS.length + s.things) * (THINGS.length + 1) + s.held + 1) * COLS * ROWS + s.y * COLS + s.x;
const KNOWN = [...FIRST_KEYS, ...FINDS].filter((find): find is CommandId => find !== 'farjump' && find !== 'phase');
const FIND_MOTIONS: readonly CommandId[] = ['f', 't', 'F', 'T'];

/** Whether a player can know this command from the maze alone. */
const isTaught = ([id, count, target]: Move) => count === 1 && (!FIND_MOTIONS.includes(id) || MARKS.includes(target!));

/** Every command worth trying here. */
export function movesFrom(spot: Spot, { without = [], onlyTaught = false }: Options = {}): Move[] {
  const moves: Move[] = [];
  const row = tilesAt(spot)[spot.y];
  const marks = onlyTaught ? [...MARKS] : [...new Set(row)];
  for (const id of KNOWN) {
    if (without.includes(id) || !has(spot, id)) continue;
    if (id === 'ff') FILES.forEach(({ name }) => moves.push([id, 1, name]));
    else if (FIND_MOTIONS.includes(id)) {
      for (const mark of marks) {
        const times = onlyTaught ? 1 : row.filter((tile) => tile === mark).length;
        for (let n = 1; n <= times; n++) moves.push([id, n, mark]);
      }
    } else if (id !== ';' && id !== ',') moves.push([id, 1]);
  }
  return moves;
}

export interface Node {
  spot: Spot;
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

/**
 * Every spot you can get to from here, nearest first, until `stop` is found.
 *
 * With the map, one spot stands for every history that leads to it, and its
 * `been` holds the areas of all of them together. That can only add jumps that
 * one player alone would not have, so a maze without dead ends here has none.
 */
export function explore(from: Spot, options: Options = {}, stop?: (spot: Spot) => boolean): Node[] {
  const nodes: Node[] = [{ spot: from, id: 0, moves: 0, next: [], taught: [], jumps: [] }];
  const ids = new Map([[spotId(from), 0]]);
  const queue = [0];
  const numberOf = (spot: Spot, moves: number, by?: Node['by']) => {
    const key = spotId(spot);
    let id = ids.get(key);
    if (id === undefined) {
      id = nodes.length;
      ids.set(key, id);
      nodes.push({ spot, id, moves, next: [], taught: [], jumps: [], by });
      queue.push(id);
    } else if (options.map && spot.been & ~nodes[id].spot.been) {
      nodes[id].spot = { ...nodes[id].spot, been: nodes[id].spot.been | spot.been };
      queue.push(id);
    }
    return id;
  };
  for (const id of queue) {
    const node = nodes[id];
    if (stop?.(node.spot)) return nodes.slice(0, id + 1);
    node.next = [];
    node.taught = [];
    for (const move of movesFrom(node.spot, options)) {
      const result = act(node.spot, ...move);
      if (result.kind !== 'moved') continue;
      const to = numberOf(result.spot, node.moves + 1, { from: id, move });
      node.next.push(to);
      if (isTaught(move)) node.taught.push(to);
    }
    if (options.map) {
      node.jumps = AREAS.map((_, area) => area)
        .filter((area) => node.spot.been & (1 << area))
        .map((area) => numberOf(goTo(node.spot, area), node.moves + 1));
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

/** The shortest way to something new, or to the end once you have everything. Null if there is none. */
export function wayOn(from: Spot): Move[] | null {
  const all = (1 << FINDS.length) - 1;
  const isNew = (spot: Spot) => (from.owned === all ? atEnd(spot) : spot.owned !== from.owned);
  const nodes = explore(from, { onlyTaught: true }, isNew);
  const last = nodes.at(-1)!;
  return isNew(last.spot) ? wayTo(nodes, last) : null;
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
