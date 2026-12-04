// The pump: one envelope for the whole engine, restarted by every kick (lane 0 of a drum track).
// It is not a compressor: it is an exact shape, so playback and export duck identically.
// Shape: from wherever it is, a straight fall to 0 over 5 ms, then a rise back to 1 over
// `duck.release` beats along a quadratic ease-out (fast at first, settling gently).
//
// Before changing: the engine multiplies each track by 1 - mix.duck * duck.depth * (1 - env), so
// env must stay within 0..1 and must be continuous: a jump here is a click on every ducked track.
// The rise is tracked as progress 0..1, not as samples elapsed: a knob drag that shortens
// duck.release mid-rise makes the rest of the rise faster, and never pushes progress past 1
// (review finding 2, where elapsed / new length took the envelope to -17).

/** Seconds the pump takes to fall to 0 after a kick. */
export const PUMP_FALL_SECONDS = 0.005;

export class Pump {
  /** Current envelope value, 1 = no ducking. */
  env = 1;
  /** Length of the rise in samples; set by the engine each block (a field, so it is not boxed). */
  riseSamples = 48000;
  private stage = 0; // 0 idle at 1, 1 falling, 2 rising
  private t = 0;
  private from = 1;
  /** Rise progress reached before the last change of rise length, and that length. */
  private base = 0;
  private riseAt = 0;
  private readonly fallSamples: number;

  constructor(sampleRate: number) {
    this.fallSamples = Math.max(1, Math.round(PUMP_FALL_SECONDS * sampleRate));
  }

  reset(): void {
    this.env = 1;
    this.stage = 0;
    this.t = 0;
    this.base = 0;
  }

  /**
   * Fill out[0, n) with the envelope. `kicks[0, kickCount)` are sorted frame offsets at which the
   * envelope restarts.
   */
  fill(out: Float32Array, n: number, kicks: Int32Array, kickCount: number): void {
    let k = 0;
    const fall = this.fallSamples;
    const rise = Math.max(1, this.riseSamples);
    // Progress is base + t / rise. With the length unchanged base stays 0 and this is the
    // first version's t / rise, bit for bit; a new length folds what was reached into base.
    if (rise !== this.riseAt) {
      if (this.stage === 2) {
        this.base += this.t / this.riseAt;
        this.t = 0;
      }
      this.riseAt = rise;
    }
    for (let i = 0; i < n; i++) {
      while (k < kickCount && kicks[k]! <= i) {
        this.from = this.env;
        this.stage = 1;
        this.t = 0;
        k++;
      }
      if (this.stage === 1) {
        this.env = this.from * (1 - this.t / fall);
        if (++this.t >= fall) {
          this.stage = 2;
          this.t = 0;
          this.base = 0;
        }
      } else if (this.stage === 2) {
        const x = this.base + this.t / rise;
        const y = x < 1 ? 1 - x : 0;
        this.env = 1 - y * y;
        if (++this.t >= rise || this.base + this.t / rise >= 1) {
          this.stage = 0;
          this.t = 0;
          this.base = 0;
        }
      } else {
        this.env = 1;
      }
      out[i] = this.env;
    }
  }
}
