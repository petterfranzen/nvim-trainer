import { Maze, newSave, START } from '../src/maze/maze.ts';
import { MAP, MARKS, pointKey } from '../src/maze/world.ts';
import type { CommandId, Point } from '../src/game/types.ts';

/** Where you are and what you have found: all that decides what you can do. */
export interface State {
  at: Point;
  owned: CommandId[];
}
export type Move = [command: CommandId, count: number, target?: string];

interface Node {
  state: State;
  moves: number;
  /** Every state one command away. */
  next: Set<string>;
  /** How you got here first, which is also the shortest way. */
  by?: { from: string; move: Move };
}

export const START_STATE: State = { at: START, owned: newSave().owned };
export const stateId = (s: State) => `${pointKey(s.at)} ${s.owned.join('')}`;

/** Every command worth trying on a row, finds with a count included. */
function moves(owned: CommandId[], y: number, onlyTaught: boolean): Move[] {
  const plain = owned.filter((c) => c !== 'f').map((c): Move => [c, 1]);
  if (!owned.includes('f')) return plain;
  if (onlyTaught) return [...plain, ...[...MARKS].map((mark): Move => ['f', 1, mark])];
  const finds = [...new Set(MAP[y])].flatMap((char) =>
    [...MAP[y]].filter((c) => c === char).map((_, i): Move => ['f', i + 1, char]),
  );
  return [...plain, ...finds];
}

/**
 * Every state you can get to, by the game's own rules. `onlyTaught` leaves out
 * what the maze has not shown: counted finds, and finds of anything but marks.
 */
export function explore(from: State, { without = [], onlyTaught = false }: { without?: CommandId[]; onlyTaught?: boolean } = {}): Map<string, Node> {
  const found = new Map<string, Node>([[stateId(from), { state: from, moves: 0, next: new Set() }]]);
  for (const [here, node] of found) {
    for (const move of moves(node.state.owned, node.state.at.y, onlyTaught)) {
      if (without.includes(move[0])) continue;
      const maze = new Maze({ ...newSave(), at: { ...node.state.at }, owned: [...node.state.owned] });
      if (maze.press(...move).kind !== 'moved') continue;
      const state = { at: maze.player, owned: maze.save.owned };
      const there = stateId(state);
      node.next.add(there);
      if (!found.has(there)) found.set(there, { state, moves: node.moves + 1, next: new Set(), by: { from: here, move } });
    }
  }
  return found;
}

/** The fewest taught commands from the first tile to the last. */
export function shortestWalk(): Move[] {
  const all = explore(START_STATE, { onlyTaught: true });
  const y = MAP.findIndex((row) => row.includes('>'));
  const end = pointKey({ x: MAP[y].indexOf('>'), y });
  const walk: Move[] = [];
  for (let node = [...all.values()].find((n) => pointKey(n.state.at) === end); node?.by; node = all.get(node.by.from)) walk.unshift(node.by.move);
  return walk;
}
