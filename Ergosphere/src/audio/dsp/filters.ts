// The small DSP pieces of the sound (plan T28): a one-pole smoother, a state-variable filter, a
// seeded noise source, a DC blocker and a soft limiter. Run in the AudioWorklet and in Node tests.
//
// The one thing to know before changing anything: every `step`/`next` is called per audio sample
// inside `process`, so none of them allocates, and each guards against a non-finite input by
// resetting its state, so a NaN can never stick in a filter and silence the sound for good.
// State lives in typed arrays, not in plain fields: in V8 a field that starts as a small integer
// and later holds a fraction allocates a new number on every write (measured with
// tests/audio/engine.slow.test.ts: about 16 bytes a write).

/** Coefficient of a one-pole smoother with time constant `tau` seconds at `rate` samples a second. */
export function onePoleCoefficient(tau: number, rate: number): number {
  if (!(tau > 0) || !(rate > 0)) return 1;
  return 1 - Math.exp(-1 / (tau * rate));
}

/** y moves towards the target by a fixed fraction each step: an exponential approach. */
export class Smoother {
  /** [value, coefficient]. */
  private readonly st = new Float64Array(2);
  constructor(initial: number, tau: number, rate: number) {
    this.st[0] = initial;
    this.st[1] = onePoleCoefficient(tau, rate);
  }
  get value(): number {
    return this.st[0]!;
  }
  setTime(tau: number, rate: number): void {
    this.st[1] = onePoleCoefficient(tau, rate);
  }
  step(target: number): number {
    const s = this.st;
    if (Number.isFinite(target)) s[0] = s[0]! + (target - s[0]!) * s[1]!;
    return s[0]!;
  }
}

/**
 * The state-variable filter in its trapezoidal ("topology-preserving") form, low-, band- and
 * high-pass at once, stable under fast changes of its cutoff (Zavalishin 2012, The Art of VA
 * Filter Design, Native Instruments, section 4.4, fig. 4.11).
 */
export class Svf {
  /** Outputs and state: [lp, bp, hp, s1, s2, g, k]. */
  private readonly st = new Float64Array(7);
  private readonly rate: number;
  constructor(rate: number) {
    this.rate = rate;
    this.st[5] = 0.1;
    this.st[6] = 1.4;
  }
  get lp(): number {
    return this.st[0]!;
  }
  get bp(): number {
    return this.st[1]!;
  }
  get hp(): number {
    return this.st[2]!;
  }
  /** Cutoff in hertz (kept below 0.45 of the sample rate) and resonance Q (above 0.5). */
  set(cutoff: number, q: number): void {
    const f = Math.min(Math.max(cutoff, 1), 0.45 * this.rate);
    this.st[5] = Math.tan((Math.PI * f) / this.rate);
    this.st[6] = 1 / Math.max(q, 0.5);
  }
  step(x: number): void {
    const s = this.st;
    const g = s[5]!;
    const k = s[6]!;
    const hp = (x - (k + g) * s[3]! - s[4]!) / (1 + g * (k + g));
    const v1 = g * hp;
    const bp = v1 + s[3]!;
    const v2 = g * bp;
    const lp = v2 + s[4]!;
    if (!Number.isFinite(lp) || !Number.isFinite(bp)) {
      this.reset();
      return;
    }
    s[3] = bp + v1;
    s[4] = lp + v2;
    s[0] = lp;
    s[1] = bp;
    s[2] = hp;
  }
  reset(): void {
    this.st.fill(0, 0, 5);
  }
}

/**
 * White noise from a seeded xorshift32 generator (Marsaglia 2003, Journal of Statistical Software
 * 8(14), the 13/17/5 triple), uniform in [-1, 1). The same seed gives the same sound.
 */
export class Noise {
  private readonly s = new Uint32Array(1);
  constructor(seed: number) {
    this.s[0] = seed >>> 0 || 0x9e3779b9;
  }
  next(): number {
    let x = this.s[0]!;
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    this.s[0] = x;
    return x / 2147483648 - 1;
  }
}

/** A first-order high-pass that removes the DC a held or lopsided signal leaves: y = x - x1 + R y1. */
export class DcBlocker {
  /** [x1, y1, R]. */
  private readonly st = new Float64Array(3);
  constructor(cutoff: number, rate: number) {
    this.st[2] = 1 - (2 * Math.PI * cutoff) / rate;
  }
  step(x: number): number {
    const s = this.st;
    if (!Number.isFinite(x)) {
      s[0] = s[1] = 0;
      return 0;
    }
    const y = x - s[0]! + s[2]! * s[1]!;
    s[0] = x;
    s[1] = y;
    return y;
  }
}

/** Above the knee the signal bends smoothly towards the ceiling and never passes it; below, it is untouched. Non-finite input gives 0. */
export function softLimit(x: number, knee: number, ceiling: number): number {
  if (!Number.isFinite(x)) return 0;
  const a = Math.abs(x);
  if (a <= knee) return x;
  const room = ceiling - knee;
  const y = knee + room * Math.tanh((a - knee) / room);
  return x < 0 ? -y : y;
}

/** An angle brought into (-pi, pi]. */
export function wrapAngle(a: number): number {
  if (a > Math.PI || a <= -Math.PI) a -= 2 * Math.PI * Math.ceil((a - Math.PI) / (2 * Math.PI));
  return a;
}
