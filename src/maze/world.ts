import type { AbilityId, CommandId, Point, Tile } from '../game/types.ts';

/** What can lie on the floor to be found: a motion, or a power that changes the ones you have. */
export type Find = CommandId | AbilityId;

/**
 * The whole maze as one map. Tiles follow the rules in
 * game/types.ts, and on top of those:
 *
 *   $ 0 w e b G g f   a key on the floor (g is gg): land on it and the motion is yours
 *   d y p             more of them: dd, yy and p
 *   3 / t ; R T ,     and more: counts, <space>ff, t, ;, F, T and ,
 *   ^ %               the two powers, Far Jump and Phase
 *   a c s x           marks to aim f at; plain floor otherwise
 *
 * A motion's key lies right before the first place that needs it. Every jump
 * row and column ends at a wall, on floor or on an X, never on a tile that
 * strands you. test/maze.test.ts proves all of this for every position.
 */
export const MAP = [
  '####################################################################################',
  '#@..#.......#.######################################################################',
  '###.#.#####.#.#####XXXXXXXXXXXXXXXXXXXcXXXXXXXXXXXsXXXXXXXXXXXXXXXR...##############',
  '#...#.#...#...########################.###########!##################.##############',
  '#.###.###.###.###########X!....X....X....,X##########################.##############',
  '#.....#.....#.~~!XP>P%.#########.####################################.##############',
  '#####.#.###.#.#######X.~~~~~~~~...T##################################.##############',
  '#...#.#.#...#.#######################################################.##############',
  '#.#.#.#.#.###.################################t......;X......X........X..........!X#',
  '#.#...#.#.....##############!#################.#####################################',
  '#X###########$##############.#################....................................##',
  '#X###########.XXXX~~XXXX~XXXxXXX~~XXXXX~~XX.#####################################.##',
  '#X#########################################0CCCCCCCCCCCCCCCC!CCCCCCCCCCCCCCCCCCC..##',
  '#.XX~~XXXXX~XXXX~~~XXXXXXX~XXXXXX~~XXXX~XXX.####################################C###',
  '#w#########################################X####################################C###',
  '#.~~~.X###!################################X####################################C###',
  '#####e####X################################X####################################C###',
  '#####.~~XX.~~X#############################X####################################C###',
  '##########b################################X####################################C###',
  '#XX~~.X~~~.################################X####################################C###',
  '#####.#####################################X####################################C###',
  '#####.~~~X.~~.X~~.X~~X#.f.XXaXXsXXcX#######X####################################C###',
  '#####C###########G#####X#######.###########X####################################C###',
  '#####.###########.#####X#######.XXaXXcXaX##X####################################C###',
  '#.........#...p.#X##X##X##########.####.###X####################################C###',
  '#.####.##.#.#####X##X##X##########!####.###X####################################C###',
  '#.###..y#...#####X##X##X###############.###X####################################C###',
  '#.#####.#########X##X##X#.XXXXXsXXXXXXX.###X####################################C###',
  '#.###############X##X##X#######~###########X####################################C###',
  '#d.XX~~X~~~XX~~~~X~~X~~X~~~~~~~.###########X####################################C###',
  '#.###############X##X##X###################X####################################C###',
  '#......##########...........................####################################C###',
  '#####X.~~~~~~~~~..##..#..##..##..##..##..##.####################################C###',
  '#################...........................####################################C###',
  '#################.##..#..##..##..##..##..##.####################################C###',
  '#################g..........................####################################C###',
  '########################.#######################################################C###',
  '#######################K.XXXXaXXXX~~X..K########################################C###',
  '#############################D##################################################C###',
  '#############################.##################################################C###',
  '#############################D##################################################C###',
  '#############################.##################################################C###',
  '#############################.##################################################C###',
  '#######################X.....3.........X########################################C###',
  '#####################################.##########################################.###',
  '#######################X...............X##CCCCCCCC.F!CCCCCCCC#####.CCX.CCCX.CCCX.CX#',
  '#########################.################CCCCCCCCCCCCCC.F^CC#####.#################',
  '#######################X~.~.~~.~.~.~~.~X##CCCCCCCCCCCCCCCCCCC##XCC.CCC..XCC..CCCC..#',
  '#####################################.####CCCCCCCCCCCCCCCCCCC#####################.#',
  '#####################################......F/CCCC.F.CCCCCC.CCCCCCCCCCCCCCCCCCCCCCC.#',
  '####################################################################################',
] as const;

/** Every letter that is a key on the floor, with what it gives. */
export const KEY_TILES: Record<string, Find> = {
  $: '$',
  '0': '0',
  w: 'w',
  e: 'e',
  b: 'b',
  G: 'G',
  g: 'gg',
  f: 'f',
  d: 'dd',
  y: 'yy',
  p: 'p',
  '3': 'count',
  '/': 'ff',
  '^': 'farjump',
  t: 't',
  ';': ';',
  R: 'F',
  T: 'T',
  ',': ',',
  '%': 'phase',
};
/**
 * Rubble, which hides what lies under it until dd. It never blocks the way,
 * so nobody has to know what it is to get on.
 */
export const HEAPS: readonly Point[] = [{ x: 4, y: 24 }, { x: 7, y: 26 }, { x: 14, y: 24 }];
export const MARKS = 'acsx';

/** The motions you wake up with, and the line that shows them. */
export const FIRST_KEYS: CommandId[] = ['h', 'j', 'k', 'l'];
export const FIRST_HINT = 'h left, j down, k up, l right.';

/** What a key does, in one line. Shown from finding it until it has been used. */
export const KEY_HINTS: Partial<Record<Find, string>> = {
  $: '$ goes to the end of the row, over every X and ~ on the way.',
  '0': '0 goes back to the start of the row.',
  w: 'w hops to the next word: the start of the next stretch of floor.',
  e: 'e hops to the end of a word: the last tile of a stretch.',
  b: 'b hops back to the start of a word.',
  G: 'G drops to the bottom.',
  gg: 'gg climbs to the top.',
  f: 'f and a letter jumps to that letter on your row: fs goes to the s.',
  dd: 'Stand on rubble, an O: dd clears it. Something may lie under it.',
  yy: 'yy takes a key: stand on a K first.',
  p: 'p opens a door, a D, right beside you with the key you hold.',
  count: 'A number first repeats a motion: 5l is five steps, 3w is three hops.',
  ff: '<space>ff finds a file in any place you have been, and goes there.',
  farjump: 'Far Jump: every jump now crosses a chasm, the C, too.',
  t: 't and a letter stops right before that letter: tX stops before an X.',
  ';': 'Semicolon does your last f or t again.',
  F: 'F and a letter jumps back to it: Fs goes to the s on your left.',
  T: 'T and a letter goes back to right behind that letter.',
  ',': 'Comma does your last f, t, F or T again, the other way.',
  phase: 'Phase: you now pass through P, the dashed walls.',
};

/** How a key looks on the floor, where it is not simply its own letters. */
const SYMBOLS: Partial<Record<Find, string>> = { count: '3', ff: '/', farjump: '^', phase: '%' };
export const symbolOf = (find: Find): string => SYMBOLS[find] ?? find;
/** What to call it in a sentence. */
const NAMES: Partial<Record<Find, string>> = { count: 'a number', ff: '<space>ff', farjump: 'Far Jump', phase: 'Phase' };
export const nameOf = (find: Find): string => NAMES[find] ?? find;
/** The same where a lone , or ; would look like part of the sentence. */
export const spokenOf = (find: Find): string => ({ ',': 'the comma', ';': 'the semicolon' })[find as string] ?? nameOf(find);

export interface Area {
  name: string;
  /** Where the map puts you to practise it: the tile you first came in by. */
  entry: Point;
  /** Fewest commands from the entry to the next area, with the keys you first came with and no counts. */
  par: number;
  teaches: Find[];
  /** Where Vim itself is different. The map says so once you have been here. */
  inRealVim?: string;
}

export const AREAS: Area[] = [
  { name: 'The Cell', entry: { x: 1, y: 1 }, par: 34, teaches: ['h', 'j', 'k', 'l'] },
  { name: 'The Long Hall', entry: { x: 13, y: 11 }, par: 5, teaches: ['$', '0'], inRealVim: 'There are no walls to stop you: 0 and $ go to the ends of the line.' },
  { name: 'The Broken Bridge', entry: { x: 1, y: 14 }, par: 14, teaches: ['w', 'e', 'b'], inRealVim: 'A word is a run of letters, digits and underscores, or a run of punctuation. w, b and e also move across lines.' },
  { name: 'The Well', entry: { x: 17, y: 22 }, par: 8, teaches: ['G', 'gg'], inRealVim: 'gg goes to the first line of the file and G to the last. With a number, 5G goes to line 5.' },
  { name: 'The Hall of Marks', entry: { x: 23, y: 21 }, par: 10, teaches: ['f'], inRealVim: 'Nothing blocks f, but it stays on the current line.' },
  { name: 'The Cave-in', entry: { x: 1, y: 29 }, par: 13, teaches: ['dd', 'yy', 'p'], inRealVim: 'dd deletes the whole line the cursor is on. yy copies the whole line and leaves it in place, and p pastes the copy below the line you are on.' },
  { name: 'The Gatehouse', entry: { x: 24, y: 36 }, par: 12, teaches: [] },
  { name: 'The Counting Floor', entry: { x: 29, y: 43 }, par: 7, teaches: ['count'], inRealVim: 'A number does not always repeat: 5G goes to line 5.' },
  { name: 'The Archive', entry: { x: 44, y: 49 }, par: 4, teaches: ['ff', 'farjump'], inRealVim: '<space>ff is not built in. It is a common shortcut for a file-finder plugin such as Telescope, so you have to set it up first. And there is no Far Jump: a file has no walls, pits or chasms to jump over.' },
  { name: 'The Rift', entry: { x: 82, y: 49 }, par: 7, teaches: [] },
  { name: 'The Gallery', entry: { x: 81, y: 10 }, par: 6, teaches: ['t', ';'] },
  { name: 'The Look Back', entry: { x: 69, y: 2 }, par: 10, teaches: ['F', 'T', ',', 'phase'], inRealVim: 'All four finds combine with an operator: dt) deletes up to the next ). There is no Phase. Like Far Jump, it is part of this game.' },
];

/** The first of these boxes a tile lies in says which area it belongs to. */
const BOXES: [area: number, x1: number, y1: number, x2: number, y2: number][] = [
  [0, 0, 0, 17, 10],
  [11, 18, 0, 69, 3],
  [11, 18, 4, 44, 8],
  [1, 0, 0, 44, 13],
  [5, 23, 28, 42, 29],
  [4, 23, 14, 42, 27],
  [2, 0, 14, 22, 21],
  [5, 0, 22, 16, 35],
  [6, 22, 36, 40, 41],
  [7, 22, 42, 40, 50],
  [8, 41, 42, 61, 50],
  [10, 45, 0, 83, 11],
  [9, 45, 12, 83, 50],
  [3, 0, 0, 83, 50],
];

export function areaAt({ x, y }: Point): number {
  return BOXES.find(([, x1, y1, x2, y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2)![0];
}

export const pointKey = ({ x, y }: Point) => `${x},${y}`;

export interface Thing extends Point {
  /** A key K, a door D or rubble O. */
  tile: Tile;
}

/** The map as the engine wants it, with everything that lies on it noted on the side. */
export function readMap(rows: readonly string[] = MAP) {
  const keys = new Map<string, Find>();
  const secrets: string[] = [];
  const things: Thing[] = HEAPS.map((at) => ({ ...at, tile: 'O' }));
  let start: Point = { x: 1, y: 1 };
  const grid = rows.map((row, y) =>
    [...row]
      .map((tile, x) => {
        if (tile in KEY_TILES) {
          keys.set(pointKey({ x, y }), KEY_TILES[tile]);
          tile = '.';
        }
        if (tile === '@') start = { x, y };
        if (tile === '!') secrets.push(pointKey({ x, y }));
        if ('KDO'.includes(tile)) things.push({ x, y, tile: tile as Tile });
        if (HEAPS.some((heap) => heap.x === x && heap.y === y)) return 'O';
        return tile === '@' ? '.' : tile;
      })
      .join(''),
  );
  return { grid, keys, secrets, things, start };
}

const map = readMap();
export const GRID = map.grid;
export const COLS = GRID[0].length;
export const ROWS = GRID.length;
export const START = map.start;
/** What lies where, by "x,y". */
export const KEYS: ReadonlyMap<string, Find> = map.keys;
export const FINDS: readonly Find[] = [...KEYS.values()];
/** Where every secret is, as "x,y". */
export const SECRETS: readonly string[] = map.secrets;
export const THINGS: readonly Thing[] = map.things;
export const END: Point = (() => {
  const y = GRID.findIndex((row) => row.includes('>'));
  return { x: GRID[y].indexOf('>'), y };
})();

/** What <space>ff can jump to. */
export const FILES: readonly { name: string; icon: string; pos: Point; always?: boolean }[] = [
  { name: 'dock.ts', icon: '📦', pos: { x: 43, y: 49 } },
  { name: 'index.ts', icon: '⭐', pos: { x: 50, y: 49 } },
  { name: 'stacks.ts', icon: '📚', pos: { x: 51, y: 45 } },
  { name: 'vault.ts', icon: '🔒', pos: { x: 57, y: 46 } },
];
