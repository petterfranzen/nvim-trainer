import { escapeHtml } from './escape.ts';
import type { Point } from './types.ts';

/**
 * The afterglow on the board, as on an old phosphor screen: the tiles a motion
 * crossed stay lit for a moment, so w, $ and G look as different as they are.
 *
 * It is drawn on its own layer over the grid and knows nothing about the
 * rules. Each lit tile remembers when it was born, and a redraw starts its CSS
 * animation that far in, so quick typing never cuts an older trail short.
 */
type GlowKind = 'trail' | 'ghost' | 'bump' | 'ring' | 'zap' | 'flood';

/** How long each kind lasts; the matching animations are in style.css. */
const LIFE: Record<GlowKind, number> = { trail: 700, ghost: 2400, bump: 160, ring: 500, zap: 600, flood: 700 };

interface Lit extends Point {
  kind: GlowKind;
  born: number;
}

/** The tiles on a straight line from `from` up to, but not including, `to`. */
export function tilesBetween(from: Point, to: Point): Point[] {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  return Array.from({ length: steps }, (_, i) => ({
    x: Math.round(from.x + ((to.x - from.x) * i) / steps),
    y: Math.round(from.y + ((to.y - from.y) * i) / steps),
  }));
}

export class Glow {
  private lit: Lit[] = [];
  private cols = 1;
  private rows = 1;
  private layer: HTMLElement;

  constructor(layer: HTMLElement) {
    this.layer = layer;
  }

  reset(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    this.lit = [];
    this.render();
  }

  /** The tail of the trail is the oldest, so it fades first. */
  trail(from: Point, to: Point) {
    const tiles = tilesBetween(from, to);
    const now = performance.now();
    // Never a ghost under the player.
    this.lit = this.lit.filter(({ kind, x, y }) => kind !== 'ghost' || x !== to.x || y !== to.y);
    this.lit.push(...tiles.map((tile, i) => ({ ...tile, kind: 'trail' as const, born: now - Math.min((tiles.length - i) * 18, 350) })));
    this.render();
  }

  /** A faint @ where a motion began, so the way here can be read for a while. */
  ghost(at: Point) {
    this.lit.push({ ...at, kind: 'ghost', born: performance.now() });
    this.render();
  }

  mark(kind: 'bump' | 'ring' | 'zap', at: Point) {
    this.lit.push({ ...at, kind, born: performance.now() });
    this.render();
  }

  /** A finished level lights up from the goal outwards. */
  flood(from: Point) {
    const now = performance.now();
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        this.lit.push({ x, y, kind: 'flood', born: now + Math.hypot(x - from.x, y - from.y) * 32 });
      }
    }
    this.render();
  }

  private render() {
    const now = performance.now();
    this.lit = this.lit.filter(({ kind, born }) => now - born < LIFE[kind]);
    this.layer.innerHTML = this.lit
      .map(({ x, y, kind, born }) => {
        const place = `left:${(x / this.cols) * 100}%;top:${(y / this.rows) * 100}%;width:${100 / this.cols}%;height:${100 / this.rows}%`;
        return `<i class="${escapeHtml(kind)}" data-style="${place};animation-delay:${Math.round(born - now)}ms"></i>`;
      })
      .join('');
    // The site's security policy refuses style attributes in HTML, but not styles set here.
    for (const tile of this.layer.children as HTMLCollectionOf<HTMLElement>) tile.style.cssText = tile.dataset.style!;
  }
}
