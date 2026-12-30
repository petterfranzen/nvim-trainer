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

/**
 * `fileIcons` maps "x,y" -> that position's file icon (see LevelDef.files)
 * - only 'F' tiles ever look it up, so every other tile ignores it
 * entirely. Optional: levels with no files array just render a plain 'F'.
 */
export function renderGrid(container: HTMLElement, state: LevelState, fileIcons?: Map<string, string>) {
  const { grid, player } = state;
  const cols = grid[0]?.length ?? 0;
  container.style.setProperty('--cols', String(cols));
  container.style.setProperty('--rows', String(grid.length));

  let html = '';
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      const isPlayer = x === player.x && y === player.y;
      const tile = grid[y][x];
      const icon = tile === 'F' ? fileIcons?.get(`${x},${y}`) : undefined;
      html += cellHtml(tile, isPlayer, icon);
    }
  }
  container.innerHTML = html;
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
