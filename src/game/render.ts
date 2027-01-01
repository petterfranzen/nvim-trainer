import type { LevelState, Tile } from './types.ts';
import { escapeHtml } from './escape.ts';

const TILE_CLASS: Record<Tile, string> = {
  '#': 'wall',
  '.': 'floor',
  '>': 'goal',
  x: 'marker',
  X: 'hazard',
  '~': 'pit',
  O: 'rubble',
  K: 'key',
  D: 'door',
  F: 'file',
  C: 'chasm',
  P: 'phasewall',
  '!': 'secret',
  '@': 'floor',
};

/** The cells last drawn in each container. */
const drawn = new WeakMap<HTMLElement, string[]>();

/**
 * Draws the board. A level that is already on screen only gets the tiles that
 * changed, since a new tile costs far more than an old one left alone.
 *
 * `fileIcons` maps "x,y" -> that position's file icon (see LevelDef.files).
 * Only 'F' tiles look it up; without one they show a plain 'F'.
 */
export function renderGrid(container: HTMLElement, state: LevelState, fileIcons?: Map<string, string>) {
  const { grid, player } = state;
  const cols = grid[0]?.length ?? 0;
  container.style.setProperty('--cols', String(cols));
  container.style.setProperty('--rows', String(grid.length));

  const cells: string[] = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      const isPlayer = x === player.x && y === player.y;
      const tile = grid[y][x];
      const icon = tile === 'F' ? fileIcons?.get(`${x},${y}`) : undefined;
      cells.push(cellHtml(tile, isPlayer, icon));
    }
  }
  drawCells(container, cells);
}

/** Puts the cells on the page, leaving alone those that are already there. */
export function drawCells(container: HTMLElement, cells: string[]) {
  const before = drawn.get(container);
  drawn.set(container, cells);
  if (before?.length !== cells.length) {
    container.innerHTML = cells.join('');
    return;
  }
  cells.forEach((html, i) => {
    if (html !== before[i]) container.children[i].outerHTML = html;
  });
}

/**
 * The markup for a single grid cell, as a pure string. The class lookup, the
 * char choice (the player's '@' beats a file icon, which beats the tile char)
 * and both escapeHtml calls live here; renderGrid only works out *which* cell
 * is the player and whether it carries a file icon.
 */
export function cellHtml(tile: Tile, isPlayer: boolean, icon: string | undefined): string {
  const cls = TILE_CLASS[tile] ?? 'floor';
  const char = isPlayer ? '@' : icon ?? (tile === '.' ? '' : tile);
  return `<div class="cell ${escapeHtml(cls)}${isPlayer ? ' player' : ''}">${escapeHtml(char)}</div>`;
}
