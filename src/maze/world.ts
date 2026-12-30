import type { CommandId, Point } from '../game/types.ts';

/**
 * The opening of the maze as one map. Tiles follow the rules in
 * game/types.ts, and on top of those:
 *
 *   $ 0 w e b G g f   a key on the floor (g is gg): land on it and the motion is yours
 *   a c s x           marks to aim f at; plain floor otherwise
 *
 * A motion's key lies right before the first place that needs it. Every jump
 * row and column ends at a wall, on floor or on an X, never on a tile that
 * strands you. test/maze.test.ts proves all of this for every position.
 */
export const MAP = [
  '#############################################',
  '#@..#.......#.###############################',
  '###.#.#####.#.###############################',
  '#...#.#...#...###############################',
  '#.###.###.###.###############################',
  '#.....#.....#.~~!X###########################',
  '#####.#.###.#.###############################',
  '#...#.#.#...#.###############################',
  '#.#.#.#.#.###.###############################',
  '#.#...#.#.....##############!################',
  '#X###########$##############.################',
  '#X###########.XXXX~~XXXX~XXXxXXX~~XXXXX~~XX.#',
  '#X#########################################0#',
  '#.XX~~XXXXX~XXXX~~~XXXXXXX~XXXXXX~~XXXX~XXX.#',
  '#w#########################################X#',
  '#.~~~.X###!################################X#',
  '#####e####X################################X#',
  '#####.~~XX.~~X#############################X#',
  '##########b################################X#',
  '#XX~~.X~~~.################################X#',
  '#####.#####################################X#',
  '#####.~~~X.~~.X~~.X~~X#.f.XXaXXsXXcX#######X#',
  '#################G#####X#######.###########X#',
  '#################.#####X#######.XXaXXcXaX##X#',
  '#################X##X##X##########.####.###X#',
  '#################X##X##X##########!####.###X#',
  '#################X##X##X###############.###X#',
  '#################X##X##X#.XXXXXsXXXXXXX.###X#',
  '#################X##X##X#######.###########X#',
  '#################X##X##X#######>###########X#',
  '#################X##X##X###################X#',
  '#################...........................#',
  '#################.##..#..##..##..##..##..##.#',
  '#################...........................#',
  '#################.##..#..##..##..##..##..##.#',
  '#################g..........................#',
  '#############################################',
] as const;

/** Every letter that is a key on the floor, with the motion it gives. */
export const KEY_TILES: Record<string, CommandId> = {
  $: '$',
  '0': '0',
  w: 'w',
  e: 'e',
  b: 'b',
  G: 'G',
  g: 'gg',
  f: 'f',
};
export const MARKS = 'acsx';

/** The motions you wake up with, and the line that shows them. */
export const FIRST_KEYS: CommandId[] = ['h', 'j', 'k', 'l'];
export const FIRST_HINT = 'h left, j down, k up, l right.';

/** What a key does, in one line. Shown from finding it until it has been used. */
export const KEY_HINTS: Partial<Record<CommandId, string>> = {
  $: '$ goes to the end of the row, over anything on the way.',
  '0': '0 goes back to the start of the row.',
  w: 'w hops to the next word: the start of the next stretch of floor.',
  e: 'e hops to the end of a word: the last tile of a stretch.',
  b: 'b hops back to the start of a word.',
  G: 'G drops to the bottom.',
  gg: 'gg climbs to the top.',
  f: 'f and a letter jumps to that letter on your row: fs goes to the s.',
};

export interface Area {
  name: string;
  /** Where the map puts you to practise it: the tile you first came in by. */
  entry: Point;
  /** Fewest commands from the entry to the next area, with the keys you first came with and no counts. */
  par: number;
  teaches: CommandId[];
}

export const AREAS: Area[] = [
  { name: 'The Cell', entry: { x: 1, y: 1 }, par: 34, teaches: ['h', 'j', 'k', 'l'] },
  { name: 'The Long Hall', entry: { x: 13, y: 11 }, par: 5, teaches: ['$', '0'] },
  { name: 'The Broken Bridge', entry: { x: 1, y: 14 }, par: 14, teaches: ['w', 'e', 'b'] },
  { name: 'The Well', entry: { x: 17, y: 22 }, par: 8, teaches: ['G', 'gg'] },
  { name: 'The Hall of Marks', entry: { x: 23, y: 21 }, par: 9, teaches: ['f'] },
];

/** The first of these boxes a tile lies in says which area it belongs to. */
const BOXES: [area: number, x1: number, y1: number, x2: number, y2: number][] = [
  [0, 0, 0, 17, 10],
  [1, 0, 0, 44, 13],
  [4, 23, 14, 42, 29],
  [2, 0, 14, 22, 21],
  [3, 0, 0, 44, 36],
];

export function areaAt({ x, y }: Point): number {
  return BOXES.find(([, x1, y1, x2, y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2)![0];
}

export const pointKey = ({ x, y }: Point) => `${x},${y}`;

/** The map as the engine wants it, with the keys and secrets noted on the side. */
export function readMap(rows: readonly string[] = MAP) {
  const keys = new Map<string, CommandId>();
  const secrets: string[] = [];
  const grid = rows.map((row, y) =>
    [...row]
      .map((tile, x) => {
        if (tile in KEY_TILES) {
          keys.set(pointKey({ x, y }), KEY_TILES[tile]);
          return '.';
        }
        if (tile === '!') secrets.push(pointKey({ x, y }));
        return tile;
      })
      .join(''),
  );
  return { grid, keys, secrets };
}
