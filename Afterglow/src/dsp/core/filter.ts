// Filters: a TPT one-pole, a TPT state-variable filter, a zero-delay-feedback 4-pole ladder with
// a saturating feedback path, RBJ cookbook biquads and a DC blocker.
// Before changing anything here, know that the SVF and the ladder are the topology-preserving
// (trapezoidal, zero-delay-feedback) forms from Zavalishin's "The Art of VA Filter Design": their
// coefficients may change every sample without blowing up, which instruments rely on for envelope
// and LFO sweeps. Do not swap them for direct-form filters.
// Each block method (lpBlock, hpBlock, processBlock) must give the same samples as its per-sample
// method (tests/dsp/core/block.test.ts) and call nothing in its loop that takes or returns a number:
// an un-inlined call boxes each such number, 16 bytes of garbage per sample.

import { flush, TAU } from './math';

/** A buffer a block method filters in place. */
type Buf = Float32Array | Float64Array;

/** Which output of the state-variable filter `Svf.processBlock` writes. */
export type SvfMode = 'lp' | 'bp' | 'hp' | 'notch' | 'bpNorm';
/** Which tap of the ladder `Ladder.processBlock` writes: the 24 dB/oct output or the 12 dB/oct one. */
export type LadderTap = 'lp4' | 'lp2';

/** tan(pi * fc / fs), with fc clamped to 1 Hz .. 0.49 fs so the result is finite and positive. */
function prewarp(cutoffHz: number, sampleRate: number): number {
  let fc = cutoffHz;
  if (!(fc > 1)) fc = 1;
  const top = sampleRate * 0.49;
  if (fc > top) fc = top;
  return Math.tan((Math.PI * fc) / sampleRate);
}

/** Trapezoidal one-pole. Use one instance either as a low-pass or as a high-pass, not both. */
export class OnePole {
  private readonly sampleRate: number;
  private G = 0;
  private s = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.setCutoff(1000);
  }

  setCutoff(hz: number): void {
    const g = prewarp(hz, this.sampleRate);
    this.G = g / (1 + g);
  }

  lp(x: number): number {
    const v = (x - this.s) * this.G;
    const y = v + this.s;
    this.s = flush(y + v);
    return y;
  }

  hp(x: number): number {
    return x - this.lp(x);
  }

  /** Low-pass buf[from, to) in place: lp(x) per sample. */
  lpBlock(buf: Buf, from: number, to: number): void {
    const G = this.G;
    let s = this.s;
    for (let i = from; i < to; i++) {
      const v = (buf[i]! - s) * G;
      const y = v + s;
      const ns = y + v;
      s = ns > 1e-20 || ns < -1e-20 ? ns : 0;
      buf[i] = y;
    }
    this.s = s;
  }

  /** High-pass buf[from, to) in place: hp(x) per sample. */
  hpBlock(buf: Buf, from: number, to: number): void {
    const G = this.G;
    let s = this.s;
    for (let i = from; i < to; i++) {
      const x = buf[i]!;
      const v = (x - s) * G;
      const y = v + s;
      const ns = y + v;
      s = ns > 1e-20 || ns < -1e-20 ? ns : 0;
      buf[i] = x - y;
    }
    this.s = s;
  }

  reset(): void {
    this.s = 0;
  }
}

/**
 * TPT state-variable filter (Simper / Zavalishin). One `process(x)` computes all four outputs;
 * read them from the fields. Low-pass and high-pass are 12 dB/oct. `bp` is the classic SVF
 * band-pass, whose peak gain is q; `bpNorm` is the same scaled to unity gain at the centre.
 */
export class Svf {
  private readonly sampleRate: number;
  private k = Math.SQRT2;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private ic1 = 0;
  private ic2 = 0;
  /** Outputs of the last `process`. */
  lp = 0;
  bp = 0;
  hp = 0;
  notch = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.set(1000, Math.SQRT1_2);
  }

  /** Cutoff in Hz (clamped to 1 Hz .. 0.49 fs) and q (clamped to 0.1..40; 0.707 is Butterworth). */
  set(cutoffHz: number, q: number): void {
    const g = prewarp(cutoffHz, this.sampleRate);
    const qq = q > 0.1 ? (q < 40 ? q : 40) : 0.1;
    const k = 1 / qq;
    this.k = k;
    this.a1 = 1 / (1 + g * (g + k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  process(x: number): void {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = flush(2 * v1 - this.ic1);
    this.ic2 = flush(2 * v2 - this.ic2);
    this.lp = v2;
    this.bp = v1;
    this.hp = x - this.k * v1 - v2;
    this.notch = x - this.k * v1;
  }

  /**
   * Filter buf[from, to) in place, writing the output `mode` names: process(x) per sample, then
   * that field (bpNorm is bp * k). Afterwards lp, bp, hp and notch hold the last sample's outputs,
   * as after process.
   */
  processBlock(buf: Buf, from: number, to: number, mode: SvfMode = 'lp'): void {
    if (!(to > from)) return;
    const m = mode === 'lp' ? 0 : mode === 'bp' ? 1 : mode === 'hp' ? 2 : mode === 'notch' ? 3 : 4;
    const k = this.k;
    const a1 = this.a1;
    const a2 = this.a2;
    const a3 = this.a3;
    let ic1 = this.ic1;
    let ic2 = this.ic2;
    let x = 0;
    let v1 = 0;
    let v2 = 0;
    for (let i = from; i < to; i++) {
      x = buf[i]!;
      const v3 = x - ic2;
      v1 = a1 * ic1 + a2 * v3;
      v2 = ic2 + a2 * ic1 + a3 * v3;
      const n1 = 2 * v1 - ic1;
      const n2 = 2 * v2 - ic2;
      ic1 = n1 > 1e-20 || n1 < -1e-20 ? n1 : 0;
      ic2 = n2 > 1e-20 || n2 < -1e-20 ? n2 : 0;
      buf[i] = m === 0 ? v2 : m === 1 ? v1 : m === 2 ? x - k * v1 - v2 : m === 3 ? x - k * v1 : v1 * k;
    }
    this.ic1 = ic1;
    this.ic2 = ic2;
    this.lp = v2;
    this.bp = v1;
    this.hp = x - k * v1 - v2;
    this.notch = x - k * v1;
  }

  /** Band-pass scaled to unity gain at the centre frequency (bp * k). */
  get bpNorm(): number {
    return this.bp * this.k;
  }

  reset(): void {
    this.ic1 = this.ic2 = 0;
    this.lp = this.bp = this.hp = this.notch = 0;
  }
}

/**
 * Zero-delay-feedback 4-pole transistor-style ladder: four TPT one-poles in series, the fourth
 * fed back through a tanh-like saturator. The implicit feedback equation is solved each sample by
 * linearising the saturator around the linear solution (tanh(y) = y * T, T taken from the linear
 * estimate), which keeps the loop delay-free and unconditionally stable: T is in (0, 1], so the
 * saturation can only lower the loop gain. resonance 0..1 maps to feedback k = 0..4.3, so the
 * filter starts to self-oscillate a little above 0.93, at the cutoff frequency (the prewarping
 * puts each stage at exactly -45 degrees there). The input is scaled by (1 + k) so the linear
 * passband gain stays 1 whatever the resonance. Drive crossfades the input into a saturator with up
 * to 20 dB of gain.
 *
 * With the saturator's Pade form, T = (27 + y^2) / (27 + 9 y^2) for |y| < 3 (1 / |y| beyond), the
 * feedback k T y4 of the linearised solve reduces to k (27 + y^2) num / ((27 + 9 y^2) + k G^4 (27 + y^2)),
 * num = G^4 x + S: one division per sample where the first version took four. The same equation;
 * results moved only at rounding level (plans/T01-dsp-core.md, Revision 2).
 */
export class Ladder {
  private readonly sampleRate: number;
  private G = 0;
  private k = 0;
  private drive = 0;
  private pre = 1;
  private s1 = 0;
  private s2 = 0;
  private s3 = 0;
  private s4 = 0;
  private y2 = 0;
  // A cutoff ramp (rampTo): the stage coefficient G moves by dG per sample for rampLeft samples
  // and then lands exactly on Gt.
  private rampLeft = 0;
  private dG = 0;
  private Gt = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.set(1000, 0, 0);
  }

  /**
   * Cutoff in Hz (clamped to 1 Hz .. 0.49 fs), resonance 0..1, drive 0..1. Cheap enough to call
   * every sample for modulation (one tan).
   */
  set(cutoffHz: number, resonance: number, drive: number): void {
    const g = prewarp(cutoffHz, this.sampleRate);
    this.G = g / (1 + g);
    this.rampLeft = 0;
    const r = resonance > 0 ? (resonance < 1 ? resonance : 1) : 0;
    this.k = 4.3 * r;
    const d = drive > 0 ? (drive < 1 ? drive : 1) : 0;
    this.drive = d;
    this.pre = 1 + 9 * d;
  }

  /** Resonance 0..1, as in set(), leaving the cutoff (and any ramp) alone. */
  setResonance(resonance: number): void {
    const r = resonance > 0 ? (resonance < 1 ? resonance : 1) : 0;
    this.k = 4.3 * r;
  }

  /** Drive 0..1, as in set(), leaving the cutoff (and any ramp) alone. */
  setDrive(drive: number): void {
    const d = drive > 0 ? (drive < 1 ? drive : 1) : 0;
    this.drive = d;
    this.pre = 1 + 9 * d;
  }

  /**
   * Move the cutoff to `cutoffHz` over the next `samples` samples (of process or processBlock,
   * in any mix), linearly in the stage coefficient G = g / (1 + g), and land on it exactly. It
   * costs one tan per call instead of one per sample. `samples` below 1 sets the cutoff at once.
   * set() cancels a ramp; setResonance and setDrive do not.
   */
  rampTo(cutoffHz: number, samples: number): void {
    const g = prewarp(cutoffHz, this.sampleRate);
    const Gt = g / (1 + g);
    const n = Math.floor(samples);
    if (!(n >= 1)) {
      this.G = Gt;
      this.rampLeft = 0;
      return;
    }
    this.Gt = Gt;
    this.dG = (Gt - this.G) / n;
    this.rampLeft = n;
  }

  /** One sample in, the 24 dB/oct low-pass out. */
  process(x: number): number {
    if (this.rampLeft > 0) {
      this.G = --this.rampLeft > 0 ? this.G + this.dG : this.Gt;
    }
    const G = this.G;
    const k = this.k;
    const d = this.drive;
    let xin = d > 0 ? x * (1 - d) + d * fastTanhInline(x * this.pre) : x;
    xin *= 1 + k;
    // Each TPT stage is y = G * in + (1 - G) * s; chain the four state terms.
    const b = 1 - G;
    const S = G * G * G * b * this.s1 + G * G * b * this.s2 + G * b * this.s3 + b * this.s4;
    const G4 = G * G * G * G;
    const kG4 = k * G4;
    // Linear zero-delay solution, then the saturator's secant gain T around it; the feedback
    // k T y4 is solved in one division (see the class comment).
    const num = G4 * xin + S;
    const yLin = num * (1 / (1 + kG4));
    let kTy = k * yLin;
    if (yLin > 1e-6 || yLin < -1e-6) {
      if (yLin < 3 && yLin > -3) {
        const y2 = yLin * yLin;
        const a = 27 + y2;
        kTy = (k * a * num) / (27 + 9 * y2 + kG4 * a);
      } else kTy = (k * num) / ((yLin < 0 ? -yLin : yLin) + kG4);
    }
    const u = xin - kTy;
    // Run the stages with the solved input.
    let v = (u - this.s1) * G;
    let y = v + this.s1;
    this.s1 = flush(y + v);
    v = (y - this.s2) * G;
    y = v + this.s2;
    this.s2 = flush(y + v);
    this.y2 = y;
    v = (y - this.s3) * G;
    y = v + this.s3;
    this.s3 = flush(y + v);
    v = (y - this.s4) * G;
    y = v + this.s4;
    this.s4 = flush(y + v);
    return y;
  }

  /**
   * Filter buf[from, to) in place: process(x) per sample, writing the 24 dB/oct output, or with
   * tap 'lp2' the 12 dB/oct one (lp2 after each process). A ramp from rampTo advances per sample.
   */
  processBlock(buf: Buf, from: number, to: number, tap: LadderTap = 'lp4'): void {
    if (!(to > from)) return;
    const two = tap === 'lp2';
    const k = this.k;
    const d = this.drive;
    const pre = this.pre;
    const kk = 1 + k;
    let G = this.G;
    let rampLeft = this.rampLeft;
    const dG = this.dG;
    const Gt = this.Gt;
    let s1 = this.s1;
    let s2 = this.s2;
    let s3 = this.s3;
    let s4 = this.s4;
    let y2 = this.y2;
    // The products of G used per sample; recomputed only while a ramp moves G.
    let b = 1 - G;
    let c1 = G * G * G * b;
    let c2 = G * G * b;
    let c3 = G * b;
    let G4 = G * G * G * G;
    let kG4 = k * G4;
    let invL = 1 / (1 + kG4);
    for (let i = from; i < to; i++) {
      if (rampLeft > 0) {
        G = --rampLeft > 0 ? G + dG : Gt;
        b = 1 - G;
        c1 = G * G * G * b;
        c2 = G * G * b;
        c3 = G * b;
        G4 = G * G * G * G;
        kG4 = k * G4;
        invL = 1 / (1 + kG4);
      }
      const x = buf[i]!;
      let xin = x;
      if (d > 0) {
        const u = x * pre;
        const u2 = u * u;
        const t = u >= 3 ? 1 : u <= -3 ? -1 : (u * (27 + u2)) / (27 + 9 * u2);
        xin = x * (1 - d) + d * t;
      }
      xin *= kk;
      const S = c1 * s1 + c2 * s2 + c3 * s3 + b * s4;
      const num = G4 * xin + S;
      const yLin = num * invL;
      let kTy = k * yLin;
      if (yLin > 1e-6 || yLin < -1e-6) {
        if (yLin < 3 && yLin > -3) {
          const y2l = yLin * yLin;
          const a = 27 + y2l;
          kTy = (k * a * num) / (27 + 9 * y2l + kG4 * a);
        } else kTy = (k * num) / ((yLin < 0 ? -yLin : yLin) + kG4);
      }
      const u = xin - kTy;
      let v = (u - s1) * G;
      let y = v + s1;
      let ns = y + v;
      s1 = ns > 1e-20 || ns < -1e-20 ? ns : 0;
      v = (y - s2) * G;
      y = v + s2;
      ns = y + v;
      s2 = ns > 1e-20 || ns < -1e-20 ? ns : 0;
      y2 = y;
      v = (y - s3) * G;
      y = v + s3;
      ns = y + v;
      s3 = ns > 1e-20 || ns < -1e-20 ? ns : 0;
      v = (y - s4) * G;
      y = v + s4;
      ns = y + v;
      s4 = ns > 1e-20 || ns < -1e-20 ? ns : 0;
      buf[i] = two ? y2 : y;
    }
    this.G = G;
    this.rampLeft = rampLeft;
    this.s1 = s1;
    this.s2 = s2;
    this.s3 = s3;
    this.s4 = s4;
    this.y2 = y2;
  }

  /** The 12 dB/oct tap (output of the second stage) from the last `process`. */
  get lp2(): number {
    return this.y2;
  }

  reset(): void {
    this.s1 = this.s2 = this.s3 = this.s4 = 0;
    this.y2 = 0;
  }
}

/** Same as math.fastTanh, repeated here so the ladder's hot loop has no cross-module call. */
function fastTanhInline(x: number): number {
  if (x >= 3) return 1;
  if (x <= -3) return -1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

/**
 * RBJ "Audio EQ Cookbook" biquads in transposed direct form II. Shelves use slope S = 1.
 * Coefficient setters compute trig functions: call them on parameter change, not every sample.
 */
export class Biquad {
  private readonly sampleRate: number;
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private z1 = 0;
  private z2 = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
  }

  private w0(hz: number): number {
    let f = hz;
    if (!(f > 1)) f = 1;
    const top = this.sampleRate * 0.49;
    if (f > top) f = top;
    return (TAU * f) / this.sampleRate;
  }

  private static q(q: number): number {
    return q > 0.05 ? (q < 50 ? q : 50) : 0.05;
  }

  private setNorm(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): void {
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
  }

  setLowpass(hz: number, q: number): void {
    const w = this.w0(hz);
    const c = Math.cos(w);
    const alpha = Math.sin(w) / (2 * Biquad.q(q));
    this.setNorm((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + alpha, -2 * c, 1 - alpha);
  }

  setHighpass(hz: number, q: number): void {
    const w = this.w0(hz);
    const c = Math.cos(w);
    const alpha = Math.sin(w) / (2 * Biquad.q(q));
    this.setNorm((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + alpha, -2 * c, 1 - alpha);
  }

  /** Band-pass with 0 dB gain at the centre. */
  setBandpass(hz: number, q: number): void {
    const w = this.w0(hz);
    const c = Math.cos(w);
    const alpha = Math.sin(w) / (2 * Biquad.q(q));
    this.setNorm(alpha, 0, -alpha, 1 + alpha, -2 * c, 1 - alpha);
  }

  setPeak(hz: number, q: number, gainDb: number): void {
    const A = Math.pow(10, gainDb / 40);
    const w = this.w0(hz);
    const c = Math.cos(w);
    const alpha = Math.sin(w) / (2 * Biquad.q(q));
    this.setNorm(1 + alpha * A, -2 * c, 1 - alpha * A, 1 + alpha / A, -2 * c, 1 - alpha / A);
  }

  setLowShelf(hz: number, gainDb: number): void {
    const A = Math.pow(10, gainDb / 40);
    const w = this.w0(hz);
    const c = Math.cos(w);
    const sa = 2 * Math.sqrt(A) * (Math.sin(w) / 2) * Math.SQRT2;
    this.setNorm(
      A * (A + 1 - (A - 1) * c + sa),
      2 * A * (A - 1 - (A + 1) * c),
      A * (A + 1 - (A - 1) * c - sa),
      A + 1 + (A - 1) * c + sa,
      -2 * (A - 1 + (A + 1) * c),
      A + 1 + (A - 1) * c - sa,
    );
  }

  setHighShelf(hz: number, gainDb: number): void {
    const A = Math.pow(10, gainDb / 40);
    const w = this.w0(hz);
    const c = Math.cos(w);
    const sa = 2 * Math.sqrt(A) * (Math.sin(w) / 2) * Math.SQRT2;
    this.setNorm(
      A * (A + 1 + (A - 1) * c + sa),
      -2 * A * (A - 1 + (A + 1) * c),
      A * (A + 1 + (A - 1) * c - sa),
      A + 1 - (A - 1) * c + sa,
      2 * (A - 1 - (A + 1) * c),
      A + 1 - (A - 1) * c - sa,
    );
  }

  /** Magnitude of the current response at `hz`, in dB (from the coefficients, for UI curves). */
  magnitudeDb(hz: number): number {
    const w = (TAU * hz) / this.sampleRate;
    const c1 = Math.cos(w);
    const s1 = Math.sin(w);
    const c2 = Math.cos(2 * w);
    const s2 = Math.sin(2 * w);
    const nr = this.b0 + this.b1 * c1 + this.b2 * c2;
    const ni = -(this.b1 * s1 + this.b2 * s2);
    const dr = 1 + this.a1 * c1 + this.a2 * c2;
    const di = -(this.a1 * s1 + this.a2 * s2);
    return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di) + 1e-30);
  }

  process(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = flush(this.b1 * x - this.a1 * y + this.z2);
    this.z2 = flush(this.b2 * x - this.a2 * y);
    return y;
  }

  reset(): void {
    this.z1 = this.z2 = 0;
  }
}

/** DC blocker: a one-zero, one-pole high-pass with its corner near 10 Hz. */
export class DcBlock {
  private readonly r: number;
  private x1 = 0;
  private y1 = 0;

  constructor(sampleRate: number) {
    this.r = Math.exp((-TAU * 10) / sampleRate);
  }

  process(x: number): number {
    const y = x - this.x1 + this.r * this.y1;
    this.x1 = x;
    this.y1 = flush(y);
    return y;
  }

  reset(): void {
    this.x1 = this.y1 = 0;
  }
}
