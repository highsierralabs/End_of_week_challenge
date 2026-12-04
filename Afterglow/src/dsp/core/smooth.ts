// One-pole parameter smoother: turns stepped parameter changes into click-free ramps.
// Before changing anything here, know that `timeMs` means "settles to within 1% of a step in this
// time" (about 4.6 time constants), not one time constant; instruments are tuned to that meaning.
// `render` is the block form of `next`; the two must give the same numbers (tests/dsp/core/block).

export class Smoother {
  private readonly sampleRate: number;
  private coef = 0;
  // Initialised here, not only in the constructor: a field declared without a value starts as
  // undefined, and V8 then keeps every number stored in it boxed, 16 bytes per store
  // (measured: 7.3 B per sample while moving, before this change).
  private target = 0;
  private current = 0;

  constructor(sampleRate: number, timeMs = 10, initial = 0) {
    this.sampleRate = sampleRate;
    this.target = initial;
    this.current = initial;
    this.setTime(timeMs);
  }

  /** Change the smoothing time; 0 makes the smoother follow at once. */
  setTime(timeMs: number): void {
    const samples = (Math.max(0, timeMs) / 1000) * this.sampleRate;
    this.coef = samples > 0 ? Math.exp(-Math.log(100) / samples) : 0;
  }

  set(target: number): void {
    if (Number.isFinite(target)) this.target = target;
  }

  /** Jump to a value with no ramp. */
  snap(value: number): void {
    if (!Number.isFinite(value)) return;
    this.target = value;
    this.current = value;
  }

  next(): number {
    const d = this.current - this.target;
    if (d > -1e-9 && d < 1e-9) {
      this.current = this.target;
      return this.current;
    }
    this.current = this.target + d * this.coef;
    return this.current;
  }

  /** Write the next to - from values into out[from, to): the same numbers next() would return. */
  render(out: Float32Array | Float64Array, from: number, to: number): void {
    const target = this.target;
    const coef = this.coef;
    let c = this.current;
    for (let i = from; i < to; i++) {
      const d = c - target;
      c = d > -1e-9 && d < 1e-9 ? target : target + d * coef;
      out[i] = c;
    }
    this.current = c;
  }

  get value(): number {
    return this.current;
  }

  isSettled(): boolean {
    return this.current === this.target;
  }
}
