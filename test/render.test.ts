import { describe, it, expect } from 'vitest';

import { renderGrid } from '../src/game/render.ts';
import * as renderModule from '../src/game/render.ts';
import type { LevelState, Tile } from '../src/game/types.ts';

/**
 * The per-cell markup used to live inline in renderGrid; the refactor pulls it
 * out as a pure `cellHtml` helper. The helper only exists after the refactor,
 * so its direct assertions are skipped while this file is run against the
 * pre-refactor source (where only the renderGrid characterisation below can
 * run). Both halves pin the exact same strings.
 */
type CellHtml = (tile: Tile, isPlayer: boolean, icon: string | undefined) => string;
const cellHtml = (renderModule as Record<string, unknown>).cellHtml as CellHtml | undefined;

/** A LevelState with a single row; overridden per case. */
function stateWith(grid: Tile[][], player: { x: number; y: number }): LevelState {
  return {
    grid,
    player,
    start: { x: 0, y: 0 },
    hasItem: false,
    moves: 0,
    won: false,
  };
}

/** A container stub with just the surface renderGrid touches. */
function fakeContainer() {
  const calls: Array<[string, string]> = [];
  return {
    innerHTML: '',
    style: {
      setProperty: (name: string, value: string) => void calls.push([name, value]),
    },
    calls,
  };
}

// One row exercising every tile the ticket names: wall, floor, goal, an
// unknown tile (falls back to class 'floor'), an 'F' with a fileIcon and one
// without. Player positions below move over the same row.
const ROW: Tile[][] = [['#', '.', '>', 'Z' as unknown as Tile, 'F', 'F']];
const ICONS = new Map([['4,0', 'f1']]);

const CELLS_NO_PLAYER =
  '<div class="cell wall">#</div>' +
  '<div class="cell floor"></div>' +
  '<div class="cell goal">&gt;</div>' +
  '<div class="cell floor">Z</div>' +
  '<div class="cell file">f1</div>' +
  '<div class="cell file">F</div>';

describe('renderGrid characterisation', () => {
  it('renders every named tile, sets --cols/--rows', () => {
    const container = fakeContainer();
    renderGrid(container as unknown as HTMLElement, stateWith(ROW, { x: 9, y: 9 }), ICONS);
    expect(container.innerHTML).toBe(CELLS_NO_PLAYER);
    expect(container.calls).toEqual([
      ['--cols', '6'],
      ['--rows', '1'],
    ]);
  });

  it("the player's @ wins on an ordinary tile", () => {
    const container = fakeContainer();
    renderGrid(container as unknown as HTMLElement, stateWith(ROW, { x: 1, y: 0 }), ICONS);
    expect(container.innerHTML).toBe(
      '<div class="cell wall">#</div>' +
        '<div class="cell floor player">@</div>' +
        '<div class="cell goal">&gt;</div>' +
        '<div class="cell floor">Z</div>' +
        '<div class="cell file">f1</div>' +
        '<div class="cell file">F</div>',
    );
  });

  it("the player's @ wins on an 'F' that has a fileIcon", () => {
    const container = fakeContainer();
    renderGrid(container as unknown as HTMLElement, stateWith(ROW, { x: 4, y: 0 }), ICONS);
    expect(container.innerHTML).toBe(
      '<div class="cell wall">#</div>' +
        '<div class="cell floor"></div>' +
        '<div class="cell goal">&gt;</div>' +
        '<div class="cell floor">Z</div>' +
        '<div class="cell file player">@</div>' +
        '<div class="cell file">F</div>',
    );
  });

  it('derives --cols from the first row and --rows from the row count', () => {
    const container = fakeContainer();
    const grid: Tile[][] = [['#', '#', '.'], ['#', '.', '.']];
    renderGrid(container as unknown as HTMLElement, stateWith(grid, { x: 9, y: 9 }));
    expect(container.calls).toEqual([
      ['--cols', '3'],
      ['--rows', '2'],
    ]);
  });
});

describe.skipIf(!cellHtml)('cellHtml (pure per-cell markup)', () => {
  const cases: Array<[string, Tile, boolean, string | undefined, string]> = [
    ['wall', '#', false, undefined, '<div class="cell wall">#</div>'],
    ['floor . renders empty', '.', false, undefined, '<div class="cell floor"></div>'],
    ['goal', '>', false, undefined, '<div class="cell goal">&gt;</div>'],
    ['unknown tile falls back to class floor', 'Z' as unknown as Tile, false, undefined, '<div class="cell floor">Z</div>'],
    ['F with a fileIcon', 'F', false, 'f1', '<div class="cell file">f1</div>'],
    ['F without a fileIcon', 'F', false, undefined, '<div class="cell file">F</div>'],
    ['player on an ordinary tile', '.', true, undefined, '<div class="cell floor player">@</div>'],
    ["player's @ wins over an 'F' icon", 'F', true, 'f1', '<div class="cell file player">@</div>'],
  ];

  for (const [name, tile, isPlayer, icon, expected] of cases) {
    it(`renders ${name}`, () => {
      expect(cellHtml!(tile, isPlayer, icon)).toBe(expected);
    });
  }

  it('escapes the class and the char', () => {
    const icon = '<img src=x onerror=alert(1)>';
    const html = cellHtml!('F', false, icon);
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<img');
  });
});
