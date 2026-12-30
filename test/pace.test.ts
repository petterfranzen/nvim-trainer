import { describe, it, expect } from 'vitest';
import { Pace } from '../src/game/pace.ts';

const verdicts = (frames: number[]) => {
  const pace = new Pace();
  return frames.map((ms) => pace.isSlow(ms));
};

describe('Pace', () => {
  it('stays content at 60 and at 30 frames a second', () => {
    expect(verdicts(Array(60).fill(16.7))).not.toContain(true);
    expect(verdicts(Array(60).fill(33.4))).not.toContain(true);
  });

  it('forgives a stutter now and then', () => {
    expect(verdicts(Array.from({ length: 60 }, (_, i) => (i % 3 ? 16.7 : 120)))).not.toContain(true);
  });

  it('notices a device that cannot keep up, but not before it is sure', () => {
    const slow = verdicts(Array(20).fill(60));
    expect(slow.indexOf(true)).toBe(19);
  });
});
