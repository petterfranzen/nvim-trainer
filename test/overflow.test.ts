import { describe, it, expect } from 'vitest';
import { noteOverflow } from '../src/game/overflow.ts';

const more = (scroller: Partial<HTMLElement>) => {
  const frame = { dataset: {} } as HTMLElement;
  const fits = { scrollLeft: 0, scrollTop: 0, scrollWidth: 100, scrollHeight: 100, clientWidth: 100, clientHeight: 100 };
  noteOverflow(frame, { ...fits, ...scroller } as HTMLElement);
  return frame.dataset.more;
};

describe('noteOverflow', () => {
  it('says nothing when everything is in sight', () => {
    expect(more({})).toBe('');
    expect(more({ scrollHeight: 101 })).toBe(''); // a rounding error
  });

  it('names each way that has more', () => {
    expect(more({ scrollHeight: 300 })).toBe('down');
    expect(more({ scrollHeight: 300, scrollTop: 100 })).toBe('up down');
    expect(more({ scrollHeight: 300, scrollTop: 200, scrollWidth: 200 })).toBe('up right');
    expect(more({ scrollWidth: 200, scrollLeft: 100 })).toBe('left');
  });
});
