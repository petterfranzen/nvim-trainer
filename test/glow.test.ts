import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Glow, tilesBetween } from '../src/game/glow.ts';

describe('tilesBetween', () => {
  it('lists every tile crossed, from the start up to the tile before the end', () => {
    expect(tilesBetween({ x: 1, y: 2 }, { x: 4, y: 2 })).toEqual([{ x: 1, y: 2 }, { x: 2, y: 2 }, { x: 3, y: 2 }]);
    expect(tilesBetween({ x: 0, y: 2 }, { x: 0, y: 0 })).toEqual([{ x: 0, y: 2 }, { x: 0, y: 1 }]);
  });

  it('is empty when nothing moved', () => {
    expect(tilesBetween({ x: 3, y: 3 }, { x: 3, y: 3 })).toEqual([]);
  });
});

describe('Glow', () => {
  const layer = { innerHTML: '', children: [] };
  const lit = (kind: string) => layer.innerHTML.split(`class="${kind}"`).length - 1;
  let glow: Glow;

  beforeEach(() => {
    vi.useFakeTimers();
    glow = new Glow(layer as HTMLElement);
    glow.reset(10, 5);
  });
  afterEach(() => vi.useRealTimers());

  it('places a tile by its share of the board', () => {
    glow.mark('zap', { x: 5, y: 1 });
    expect(layer.innerHTML).toContain('left:50%;top:20%;width:10%;height:20%');
  });

  it('keeps an earlier trail going where it was when the next key comes', () => {
    glow.mark('ring', { x: 0, y: 0 });
    vi.advanceTimersByTime(200);
    glow.mark('bump', { x: 1, y: 0 });
    expect(layer.innerHTML).toContain('class="ring" data-style="left:0%;top:0%;width:10%;height:20%;animation-delay:-200ms"');
  });

  it('lets go of tiles that have gone dark', () => {
    glow.trail({ x: 0, y: 0 }, { x: 4, y: 0 });
    expect(lit('trail')).toBe(4);
    vi.advanceTimersByTime(1000);
    glow.mark('bump', { x: 4, y: 0 });
    expect(lit('trail')).toBe(0);
  });

  it('leaves a ghost where a motion began, but never under the player', () => {
    glow.ghost({ x: 1, y: 0 });
    glow.trail({ x: 2, y: 0 }, { x: 3, y: 0 });
    expect(lit('ghost')).toBe(1);
    glow.trail({ x: 3, y: 0 }, { x: 1, y: 0 });
    expect(lit('ghost')).toBe(0);
  });

  it('floods the whole board, starting at the goal', () => {
    glow.flood({ x: 9, y: 4 });
    expect(lit('flood')).toBe(50);
    expect(layer.innerHTML).toContain('left:90%;top:80%;width:10%;height:20%;animation-delay:0ms');
  });
});
