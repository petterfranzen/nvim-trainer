/** Slower than this is a stutter. Not 33 ms: a phone saving power shows 30 frames a second. */
const SLOW_MS = 42;
const REMEMBERED = 20;

/**
 * Whether a device keeps up, judged by the frames right after its last moves.
 * One slow frame means nothing; most of them being slow does.
 */
export class Pace {
  private frames: number[] = [];

  /** Notes one frame, and says whether frames have become slow as a rule. */
  isSlow(ms: number): boolean {
    this.frames = [...this.frames, ms].slice(-REMEMBERED);
    return this.frames.length === REMEMBERED && this.frames.filter((frame) => frame > SLOW_MS).length > REMEMBERED / 2;
  }

  /** Call after a move: times the frame that follows it. */
  measure(onSlow: () => void) {
    requestAnimationFrame((start) => requestAnimationFrame((end) => this.isSlow(end - start) && onSlow()));
  }
}
