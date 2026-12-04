// Delay lines: a power-of-two ring buffer with linear and cubic fractional reads, and the Schroeder
// allpass and damped feedback comb that reverbs are built from.
// Before changing anything here, know the DelayLine convention: write first, then read, and
// read(0) / tap(0) return the sample just written. A delay of d samples is therefore read(d).

import { flush } from './math';

function pow2AtLeast(n: number): number {
  let size = 4;
  while (size < n) size *= 2;
  return size;
}

export class DelayLine {
  private readonly buf: Float64Array;
  private readonly mask: number;
  private readonly max: number;
  private w = 0;

  /** Holds up to `maxSamples` of delay (the buffer is the next power of two with room to spare). */
  constructor(maxSamples: number) {
    const n = Math.max(1, Math.ceil(maxSamples || 1));
    this.max = n;
    this.buf = new Float64Array(pow2AtLeast(n + 4));
    this.mask = this.buf.length - 1;
  }

  /** The longest delay that can be read. */
  get maxDelay(): number {
    return this.max;
  }

  write(x: number): void {
    this.buf[this.w] = x;
    this.w = (this.w + 1) & this.mask;
  }

  /** The sample written `wholeSamples` writes ago (0 = the last one), clamped to the line length. */
  tap(wholeSamples: number): number {
    let i = wholeSamples | 0;
    if (i < 0) i = 0;
    else if (i > this.max) i = this.max;
    return this.buf[(this.w - 1 - i) & this.mask]!;
  }

  /** Fractional delay by linear interpolation; clamped to 0..maxDelay. */
  read(delaySamples: number): number {
    let d = delaySamples;
    if (!(d > 0)) d = 0;
    else if (d > this.max) d = this.max;
    const i = Math.floor(d);
    const f = d - i;
    const a = this.buf[(this.w - 1 - i) & this.mask]!;
    const b = this.buf[(this.w - 2 - i) & this.mask]!;
    return a + (b - a) * f;
  }

  /**
   * Fractional delay by 4-point cubic Hermite (Catmull-Rom) interpolation: flatter in the treble
   * than linear, for modulated delays such as chorus. Clamped to 0..maxDelay.
   */
  readCubic(delaySamples: number): number {
    let d = delaySamples;
    if (!(d > 0)) d = 0;
    else if (d > this.max) d = this.max;
    const i = Math.floor(d);
    const f = d - i;
    const base = this.w - 1 - i;
    const m = this.mask;
    const x1 = this.buf[base & m]!;
    // The newest sample has no newer neighbour; repeat it rather than read unwritten slots.
    const x0 = i >= 1 ? this.buf[(base + 1) & m]! : x1;
    const x2 = this.buf[(base - 1) & m]!;
    const x3 = this.buf[(base - 2) & m]!;
    const c1 = 0.5 * (x2 - x0);
    const c2 = x0 - 2.5 * x1 + 2 * x2 - 0.5 * x3;
    const c3 = 0.5 * (x3 - x0) + 1.5 * (x1 - x2);
    return ((c3 * f + c2) * f + c1) * f + x1;
  }

  clear(): void {
    this.buf.fill(0);
  }
}

/**
 * Schroeder allpass: y = -g * u + u[n - D], u = x + g * u[n - D]. Flat magnitude at every
 * frequency, so it smears phase without colouring. Delay is a whole number of samples (rounded,
 * clamped to 1..maxSamples).
 */
export class Allpass {
  private readonly buf: Float64Array;
  private readonly mask: number;
  private readonly max: number;
  private w = 0;
  private d = 1;

  constructor(maxSamples: number) {
    this.max = Math.max(1, Math.ceil(maxSamples || 1));
    this.buf = new Float64Array(pow2AtLeast(this.max + 1));
    this.mask = this.buf.length - 1;
    this.d = this.max;
  }

  setDelay(samples: number): void {
    const d = Math.round(samples) || 1;
    this.d = d < 1 ? 1 : d > this.max ? this.max : d;
  }

  process(x: number, gain: number): number {
    const delayed = this.buf[(this.w - this.d) & this.mask]!;
    const u = x + gain * delayed;
    this.buf[this.w] = flush(u);
    this.w = (this.w + 1) & this.mask;
    return delayed - gain * u;
  }

  clear(): void {
    this.buf.fill(0);
  }
}

/**
 * Feedback comb with a one-pole low-pass in the loop (the Freeverb comb): the output is the line
 * read D samples back; what goes back in is x + feedback * lowpass(output). damp 0 is bright,
 * 1 is fully damped. Delay is a whole number of samples (rounded, clamped to 1..maxSamples).
 */
export class Comb {
  private readonly buf: Float64Array;
  private readonly mask: number;
  private readonly max: number;
  private w = 0;
  private d = 1;
  private filt = 0;

  constructor(maxSamples: number) {
    this.max = Math.max(1, Math.ceil(maxSamples || 1));
    this.buf = new Float64Array(pow2AtLeast(this.max + 1));
    this.mask = this.buf.length - 1;
    this.d = this.max;
  }

  setDelay(samples: number): void {
    const d = Math.round(samples) || 1;
    this.d = d < 1 ? 1 : d > this.max ? this.max : d;
  }

  process(x: number, feedback: number, damp: number): number {
    const out = this.buf[(this.w - this.d) & this.mask]!;
    const dd = damp > 0 ? (damp < 1 ? damp : 1) : 0;
    this.filt = flush(out * (1 - dd) + this.filt * dd);
    this.buf[this.w] = flush(x + this.filt * feedback);
    this.w = (this.w + 1) & this.mask;
    return out;
  }

  clear(): void {
    this.buf.fill(0);
    this.filt = 0;
  }
}
