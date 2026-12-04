// The filter's input drive: a soft saturator with first-order antiderivative anti-aliasing (ADAA).
// Before changing anything here, know why it exists: the core Ladder's own drive is a plain
// tanh on the full-band oscillator sum, and on bright, high notes its harmonics fold back below
// Nyquist (measured: a driven A5 lead had an alias floor only 26 dB under its harmonics). ADAA
// replaces f(x[n]) with (F(x[n]) - F(x[n-1])) / (x[n] - x[n-1]), F the antiderivative of f,
// which suppresses most of that folding for a few multiplies. The price is a half-sample delay
// and a gentle top-end droop (about -1.5 dB at 8 kHz) while drive is above 0; at exactly 0 the
// stage is bypassed by the caller.

/** Knee of the cubic saturator: S(u) = u - 4u^3/27 up to |u| = 1.5, where it reaches 1 flat. */
const KNEE = 1.5;
/** F at the knee: 1.5^2 / 2 - 1.5^4 / 27. */
const F_KNEE = 0.9375;

export class AdaaDrive {
  private x1 = 0;
  /** Weight of the clean signal, 1 - drive. */
  private a = 1;
  /** Weight of the saturated signal, drive. */
  private d = 0;
  /** Gain into the saturator, 1 .. 10. */
  private g = 1;

  /** Drive 0..1: crossfades the clean input into S(x (1 + 9 drive)), as the core ladder did. */
  set(drive: number): void {
    const d = drive > 0 ? (drive < 1 ? drive : 1) : 0;
    this.d = d;
    this.a = 1 - d;
    this.g = 1 + 9 * d;
  }

  /** Follow the input while bypassed, so switching on does not start from a stale sample. */
  track(x: number): void {
    this.x1 = x;
  }

  reset(): void {
    this.x1 = 0;
  }

  process(x: number): number {
    const x1 = this.x1;
    this.x1 = x;
    const dx = x - x1;
    if (dx > 1e-6 || dx < -1e-6) return (this.big(x) - this.big(x1)) / dx;
    const m = 0.5 * (x + x1);
    return this.a * m + this.d * sat(this.g * m);
  }

  /**
   * process(x) over buf[from, to), in place. The antiderivative and the saturator are written out
   * (a call that is not inlined boxes each number it takes or returns), and the antiderivative of
   * the previous sample is carried over instead of computed twice: it is the same number.
   */
  processBlock(buf: Float64Array, from: number, to: number): void {
    const a = this.a;
    const d = this.d;
    const g = this.g;
    let x1 = this.x1;
    // big(x1), as big() computes it.
    let u = g * x1;
    let au = u < 0 ? -u : u;
    let u2 = u * u;
    let F1 = 0.5 * a * x1 * x1 + (d * (au >= KNEE ? F_KNEE + (au - KNEE) : 0.5 * u2 - (u2 * u2) / 27)) / g;
    for (let i = from; i < to; i++) {
      const x = buf[i]!;
      u = g * x;
      au = u < 0 ? -u : u;
      u2 = u * u;
      const F = 0.5 * a * x * x + (d * (au >= KNEE ? F_KNEE + (au - KNEE) : 0.5 * u2 - (u2 * u2) / 27)) / g;
      const dx = x - x1;
      if (dx > 1e-6 || dx < -1e-6) buf[i] = (F - F1) / dx;
      else {
        const m = 0.5 * (x + x1);
        const v = g * m;
        buf[i] = a * m + d * (v >= KNEE ? 1 : v <= -KNEE ? -1 : v - (4 / 27) * v * v * v);
      }
      x1 = x;
      F1 = F;
    }
    this.x1 = x1;
  }

  /** track() over buf[from, to): the bypassed stage only remembers the last input. */
  trackBlock(buf: Float64Array, from: number, to: number): void {
    if (to > from) this.x1 = buf[to - 1]!;
  }

  /** Antiderivative of the whole stage, a x + d S(g x). */
  private big(x: number): number {
    const g = this.g;
    return 0.5 * this.a * x * x + (this.d * satInt(g * x)) / g;
  }
}

function sat(u: number): number {
  if (u >= KNEE) return 1;
  if (u <= -KNEE) return -1;
  return u - (4 / 27) * u * u * u;
}

function satInt(u: number): number {
  const au = u < 0 ? -u : u;
  if (au >= KNEE) return F_KNEE + (au - KNEE);
  const u2 = u * u;
  return 0.5 * u2 - (u2 * u2) / 27;
}
