// The pump: one envelope for the whole engine, restarted by every kick (lane 0 of a drum track).
// It is not a compressor: it is an exact shape, so playback and export duck identically.
// Shape: from wherever it is, a straight fall to 0 over 5 ms, then a rise back to 1 over
// `duck.release` beats along a quadratic ease-out (fast at first, settling gently).
//
// Before changing: the engine multiplies each track by 1 - mix.duck * duck.depth * (1 - env), so
// env must stay within 0..1 and must be continuous: a jump here is a click on every ducked track.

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
  private readonly fallSamples: number;

  constructor(sampleRate: number) {
    this.fallSamples = Math.max(1, Math.round(PUMP_FALL_SECONDS * sampleRate));
  }

  reset(): void {
    this.env = 1;
    this.stage = 0;
    this.t = 0;
  }

  /**
   * Fill out[0, n) with the envelope. `kicks[0, kickCount)` are sorted frame offsets at which the
   * envelope restarts.
   */
  fill(out: Float32Array, n: number, kicks: Int32Array, kickCount: number): void {
    let k = 0;
    const fall = this.fallSamples;
    const rise = Math.max(1, this.riseSamples);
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
        }
      } else if (this.stage === 2) {
        const x = this.t / rise;
        const y = 1 - x;
        this.env = 1 - y * y;
        if (++this.t >= rise) {
          this.stage = 0;
          this.t = 0;
        }
      } else {
        this.env = 1;
      }
      out[i] = this.env;
    }
  }
}
