import { escapeHtml } from '../game/escape.ts';
import type { Maze } from './maze.ts';
import { AREAS, areaAt, nameOf, SECRETS } from './world.ts';

const COLOURS: Record<string, string> = { '#': '#1f6b3d', X: '#a8483d', '~': '#7a5527', '!': '#ff8ed0', '>': '#effff4', K: '#ffd75f', D: '#5aaee0', O: '#b98a3a', C: '#4a3f6b', P: '#5d7a66', F: '#c9a6ff' };
const FLOOR = '#0f3a20';
const MOTION = '#6cff9a';
const YOU = '#effff4';
/** Pixels per tile in the drawing; style.css scales it to fit. */
const TILE = 12;

/** What you have seen of the maze, and the way back to any part of it. */
export class MapScreen {
  private box: HTMLElement;
  private maze: Maze;
  private goTo: (area: number) => void;

  constructor(box: HTMLElement, maze: Maze, goTo: (area: number) => void) {
    this.box = box;
    this.maze = maze;
    this.goTo = goTo;
    box.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (!button) return;
      this.close();
      if (button.dataset.area) this.goTo(Number(button.dataset.area));
    });
  }

  get isOpen(): boolean {
    return !this.box.hidden;
  }

  /** `byKey`: show where the focus is, also when that is below the drawing. */
  open(byKey: boolean) {
    const { seen, areas } = { seen: this.maze.save.secrets, areas: AREAS.map((area, i) => ({ area, i })) };
    const rows = areas
      .filter(({ i }) => this.maze.save.been.includes(i))
      .map(({ area, i }) => {
        const here = SECRETS.filter((at) => inArea(at, i));
        const best = this.maze.save.best[i];
        const keys = area.teaches.map((id) => `<kbd class="${this.maze.save.owned.includes(id) ? 'have' : ''}">${escapeHtml(nameOf(id))}</kbd>`);
        const facts = [
          best === null ? `par ${area.par}` : `your best ${best}, par ${area.par}`,
          here.length ? `secrets ${here.filter((at) => seen.includes(at)).length} of ${here.length}` : '',
        ];
        return `<li><button type="button" class="map-area" data-area="${escapeHtml(String(i))}">
          <span class="map-name">${escapeHtml(area.name)}</span> <span>${keys.join(' ')}</span>
          <span class="map-facts">${escapeHtml(facts.filter(Boolean).join('; '))}</span>
        </button></li>`;
      });
    const notes = areas
      .filter(({ area, i }) => area.inRealVim && this.maze.save.been.includes(i))
      .map(({ area }) => `<p><b>${escapeHtml(area.name)}</b> ${escapeHtml(area.inRealVim!)}</p>`);
    this.box.innerHTML = `
      <div class="map-head"><h2 id="map-title">Map</h2><button type="button" class="btn secondary">Close</button></div>
      <canvas class="map-drawing" role="img" aria-label="The part of the maze you have seen"></canvas>
      <div class="map-side">
        <button type="button" class="btn map-again" data-area="${escapeHtml(String(this.maze.area))}">Start this room again</button>
        <p>You keep everything you have found, and <kbd>u</kbd> takes back a move. Choose an area to walk it again from its start. Par is the fewest moves with the motions it has.</p>
        <ul>${rows.join('')}</ul>
        ${notes.length ? `<div class="map-note"><h3>In real Vim</h3>${notes.join('')}</div>` : ''}
      </div>`;
    this.box.hidden = false;
    this.draw(this.box.querySelector('canvas')!);
    this.box.scrollTop = 0;
    this.box.querySelector<HTMLElement>(`.map-area[data-area="${this.maze.area}"]`)?.focus({ preventScroll: !byKey });
  }

  onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' || e.key === 'M') {
      this.close();
      return;
    }
    const buttons = [...this.box.querySelectorAll<HTMLElement>('button')];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    // j and k walk the list too, and Tab stays inside the map.
    const step = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : ({ j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[e.key] ?? 0);
    if (!step) return;
    e.preventDefault();
    buttons[(at + step + buttons.length) % buttons.length].focus();
  }

  private close() {
    this.box.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur();
  }

  private draw(canvas: HTMLCanvasElement) {
    const { grid, player } = this.maze;
    canvas.width = grid[0].length * TILE;
    canvas.height = grid.length * TILE;
    const pen = canvas.getContext('2d')!;
    const fill = (x: number, y: number, colour: string, inset = 0) => {
      pen.fillStyle = colour;
      pen.fillRect(x * TILE + inset, y * TILE + inset, TILE - 2 * inset, TILE - 2 * inset);
    };
    grid.forEach((row, y) =>
      row.forEach((tile, x) => {
        if (!this.maze.isSeen({ x, y })) return;
        const small = 'X~C'.includes(tile);
        if (tile !== '#') fill(x, y, FLOOR);
        if (tile in COLOURS) fill(x, y, COLOURS[tile], small ? 3 : 0);
        if (this.maze.keyAt({ x, y })) fill(x, y, MOTION, 1);
      }),
    );
    pen.shadowColor = MOTION;
    pen.shadowBlur = TILE * 2;
    fill(player.x, player.y, YOU, -2);
  }
}

function inArea(at: string, area: number): boolean {
  const [x, y] = at.split(',').map(Number);
  return areaAt({ x, y }) === area;
}
