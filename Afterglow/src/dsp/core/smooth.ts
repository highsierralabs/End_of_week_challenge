// One-pole parameter smoother: turns stepped parameter changes into click-free ramps.
// Before changing anything here, know that `timeMs` means "settles to within 1% of a step in this
// time" (about 4.6 time constants), not one time constant; instruments are tuned to that meaning.

export class Smoother {
  private readonly sampleRate: number;
  private coef = 0;
  private target: number;
  private current: number;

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

  get value(): number {
    return this.current;
  }

  isSettled(): boolean {
    return this.current === this.target;
  }
}
