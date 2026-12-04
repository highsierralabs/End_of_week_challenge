// Oscillators: a band-limited analog-shape oscillator with hard sync, a pure sine with phase
// modulation for FM, and white and pink noise.
// Before changing anything here, know that PolyBlepOsc output is delayed by OSC_LATENCY (32)
// samples. Every step (saw, pulse, sync) and corner (triangle) is corrected with a band-limited
// step or ramp residual spread over 32 samples either side of it, so the oscillator must look 32
// samples ahead. `phase`, `wrapped` and `wrapFraction` describe the sample being computed, which
// is output 32 calls later; a sync master and its slave share the delay, so they stay aligned.

import { TAU } from './math';
import { type Rng } from './rng';

export type OscShape = 'saw' | 'pulse' | 'triangle' | 'sine';

/** Half the length of the band-limited residuals, in samples; also the oscillator's latency. */
export const OSC_LATENCY = 32;
const HALF = OSC_LATENCY;
const SPAN = 2 * HALF;
const RING_MASK = SPAN - 1;
/** Table points per sample of residual. Linear interpolation between them is good to about -100 dB. */
const PHASES = 64;
const ROW = PHASES + 1;

/**
 * Residual tables, built once per module load. The band-limited step is the running integral of a
 * Kaiser-windowed sinc (cutoff 0.45 of the sample rate, beta 8, so the response is down about
 * 80 dB from Nyquist up). BLEP holds step minus the ideal step; BLAMP holds its integral, the
 * residual of a unit change of slope per sample. Row j covers x = j - HALF .. j - HALF + 1 samples
 * from the discontinuity, each row with both of its end points, so the jump of the ideal step at
 * x = 0 never gets interpolated across.
 */
const BLEP = new Float64Array(SPAN * ROW);
const BLAMP = new Float64Array(SPAN * ROW);

function besselI0(x: number): number {
  let sum = 1;
  let term = 1;
  const q = (x * x) / 4;
  for (let k = 1; k < 50; k++) {
    term *= q / (k * k);
    sum += term;
    if (term < sum * 1e-17) break;
  }
  return sum;
}

function buildTables(): void {
  const fc = 0.45;
  const beta = 8;
  const i0b = besselI0(beta);
  const kernel = (x: number): number => {
    const r = x / HALF;
    if (r <= -1 || r >= 1) return 0;
    const w = besselI0(beta * Math.sqrt(1 - r * r)) / i0b;
    const a = Math.PI * 2 * fc * x;
    return 2 * fc * (a === 0 ? 1 : Math.sin(a) / a) * w;
  };
  // Integrate the kernel on a fine grid: 8 sub-steps per table point, trapezoidal.
  const sub = 8;
  const n = SPAN * PHASES;
  const h = 1 / (PHASES * sub);
  const step = new Float64Array(n + 1);
  let acc = 0;
  let prevK = kernel(-HALF);
  for (let i = 1; i <= n * sub; i++) {
    const k = kernel(-HALF + i * h);
    acc += 0.5 * (prevK + k) * h;
    prevK = k;
    if (i % sub === 0) step[i / sub] = acc;
  }
  const total = step[n]!;
  for (let i = 0; i <= n; i++) step[i] = step[i]! / total;
  // Residuals per row. The ramp residual is the integral of the step residual.
  let ramp = 0;
  for (let j = 0; j < SPAN; j++) {
    const ideal = j - HALF >= 0 ? 1 : 0;
    for (let f = 0; f <= PHASES; f++) {
      const idx = j * PHASES + f;
      BLEP[j * ROW + f] = step[idx]! - ideal;
    }
    BLAMP[j * ROW] = ramp;
    for (let f = 1; f <= PHASES; f++) {
      ramp += 0.5 * (BLEP[j * ROW + f - 1]! + BLEP[j * ROW + f]!) / PHASES;
      BLAMP[j * ROW + f] = ramp;
    }
  }
}
buildTables();

function wrap01(x: number): number {
  return x - Math.floor(x);
}

const SHAPE_SAW = 0;
const SHAPE_PULSE = 1;
const SHAPE_TRIANGLE = 2;
const SHAPE_SINE = 3;

/**
 * Band-limited saw, pulse, triangle and sine. The class keeps its plan name, but the residuals are
 * windowed-sinc BLEP and BLAMP tables rather than two-sample polynomials: the polynomial forms
 * left aliases only 25 dB down for high notes (see the plan's Decision log). Frequency is clamped
 * to 0..0.45 of the sample rate. Output is delayed by OSC_LATENCY samples.
 *
 * Hard sync: after `master.next()`, if `master.wrapped`, call `slave.syncTo(master.wrapFraction)`
 * before `slave.next()`. The slave restarts at phase 0 at the exact sub-sample instant; the jump
 * in value (and in slope, for triangle and sine) is band-limited like any other edge.
 */
export class PolyBlepOsc {
  private readonly sampleRate: number;
  /** Phase of the next sample to compute, unwrapped (may be >= 1 until that sample wraps it). */
  private p = 0;
  /** Phase of the last computed sample, in [0, 1). */
  private pPrev = 0;
  private dt = 0;
  private shapeId = SHAPE_SAW;
  private pw = 0.5;
  private readonly naiveRing = new Float64Array(SPAN);
  private readonly corrRing = new Float64Array(SPAN);
  private n = 0;
  private didWrap = false;
  private wrapFrac = 0;
  private syncPending = false;
  private syncFrac = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
  }

  setFreq(hz: number): void {
    const dt = hz / this.sampleRate;
    this.dt = dt > 0 ? (dt < 0.45 ? dt : 0.45) : 0;
  }

  setShape(shape: OscShape): void {
    this.shapeId = shape === 'saw' ? SHAPE_SAW : shape === 'pulse' ? SHAPE_PULSE : shape === 'triangle' ? SHAPE_TRIANGLE : SHAPE_SINE;
  }

  /** Pulse width, clamped to 0.05..0.95. 0.5 is a square wave. */
  setPulseWidth(w: number): void {
    this.pw = w > 0.05 ? (w < 0.95 ? w : 0.95) : 0.05;
  }

  /** Restart at `phase` (cycles) and clear the delay: the next OSC_LATENCY outputs are silent. */
  reset(phase = 0): void {
    this.p = wrap01(phase);
    this.pPrev = this.p;
    this.naiveRing.fill(0);
    this.corrRing.fill(0);
    this.didWrap = false;
    this.wrapFrac = 0;
    this.syncPending = false;
  }

  /** Phase, in cycles, of the sample most recently computed. */
  get phase(): number {
    return this.pPrev;
  }

  /** True when the phase wrapped (or was synced) just before the sample most recently computed. */
  get wrapped(): boolean {
    return this.didWrap;
  }

  /** When `wrapped`: how far past the wrap that sample lies, in samples (0..1). */
  get wrapFraction(): number {
    return this.wrapFrac;
  }

  /**
   * Restart the phase for hard sync. `fraction` (0..1) is how many samples before the coming
   * sample the master wrapped, normally the master's `wrapFraction`. Takes effect in the next
   * `next()`.
   */
  syncTo(fraction: number): void {
    this.syncPending = true;
    this.syncFrac = fraction > 0 ? (fraction < 1 ? fraction : 1) : 0;
  }

  /** The waveform without band-limiting, at phase t in [0, 1). */
  private naive(t: number): number {
    switch (this.shapeId) {
      case SHAPE_SAW:
        return 2 * t - 1;
      case SHAPE_PULSE:
        return t < this.pw ? 1 : -1;
      case SHAPE_TRIANGLE:
        return t < 0.25 ? 4 * t : t < 0.75 ? 2 - 4 * t : 4 * t - 4;
      default:
        return Math.sin(TAU * t);
    }
  }

  /** Slope of the naive waveform per cycle at phase t in [0, 1). */
  private slope(t: number): number {
    switch (this.shapeId) {
      case SHAPE_SAW:
        return 2;
      case SHAPE_PULSE:
        return 0;
      case SHAPE_TRIANGLE:
        return t < 0.25 || t >= 0.75 ? 4 : -4;
      default:
        return TAU * Math.cos(TAU * t);
    }
  }

  /** Add a band-limited step of height h that happened d samples (0..1) before sample n. */
  private addBlep(h: number, d: number): void {
    const pos = d * PHASES;
    let fi = Math.floor(pos);
    if (fi >= PHASES) fi = PHASES - 1;
    const fr = pos - fi;
    const base = this.n - HALF;
    const ring = this.corrRing;
    for (let j = 0; j < SPAN; j++) {
      const t = j * ROW + fi;
      const a = BLEP[t]!;
      const r = a + (BLEP[t + 1]! - a) * fr;
      const k = (base + j) & RING_MASK;
      ring[k] = ring[k]! + h * r;
    }
  }

  /** Add a band-limited change of slope (per sample) s that happened d samples before sample n. */
  private addBlamp(s: number, d: number): void {
    const pos = d * PHASES;
    let fi = Math.floor(pos);
    if (fi >= PHASES) fi = PHASES - 1;
    const fr = pos - fi;
    const base = this.n - HALF;
    const ring = this.corrRing;
    for (let j = 0; j < SPAN; j++) {
      const t = j * ROW + fi;
      const a = BLAMP[t]!;
      const r = a + (BLAMP[t + 1]! - a) * fr;
      const k = (base + j) & RING_MASK;
      ring[k] = ring[k]! + s * r;
    }
  }

  /**
   * Correct every edge the naive waveform has at unwrapped phases in (from, to]. `step` is the
   * phase increment per sample; `to` lies `endDist` samples before the current sample.
   */
  private edges(from: number, to: number, step: number, endDist: number): void {
    if (!(step > 0) || to <= from) return;
    switch (this.shapeId) {
      case SHAPE_SAW:
        if (from < 1 && 1 <= to) this.addBlep(-2, (to - 1) / step + endDist);
        break;
      case SHAPE_PULSE: {
        const w = this.pw;
        if (from < w && w <= to) this.addBlep(-2, (to - w) / step + endDist);
        if (from < 1 && 1 <= to) this.addBlep(2, (to - 1) / step + endDist);
        if (from < 1 + w && 1 + w <= to) this.addBlep(-2, (to - 1 - w) / step + endDist);
        break;
      }
      case SHAPE_TRIANGLE: {
        const s = 8 * step;
        if (from < 0.25 && 0.25 <= to) this.addBlamp(-s, (to - 0.25) / step + endDist);
        if (from < 0.75 && 0.75 <= to) this.addBlamp(s, (to - 0.75) / step + endDist);
        if (from < 1.25 && 1.25 <= to) this.addBlamp(-s, (to - 1.25) / step + endDist);
        break;
      }
      default:
        break;
    }
  }

  next(): number {
    const from = this.pPrev;
    let p = this.p;
    const step = p - from >= 0 ? p - from : p - from + 1;
    if (this.syncPending) {
      this.syncPending = false;
      const d = this.syncFrac;
      // Where the slave was at the reset instant; edges before it still count.
      const pb = p - d * step;
      this.edges(from, pb, step, d);
      const tb = wrap01(pb);
      const h = this.naive(0) - this.naive(tb);
      const newStep = this.dt;
      const ds = this.slope(0) * newStep - this.slope(tb) * step;
      if (h !== 0) this.addBlep(h, d);
      if (ds !== 0) this.addBlamp(ds, d);
      p = d * newStep;
      this.edges(0, p, newStep, 0);
      this.didWrap = true;
      this.wrapFrac = d;
    } else {
      this.edges(from, p, step, 0);
      if (p >= 1) {
        p -= 1;
        this.didWrap = true;
        this.wrapFrac = step > 0 ? Math.min(1, p / step) : 0;
      } else this.didWrap = false;
    }

    const n = this.n;
    this.naiveRing[n & RING_MASK] = this.naive(p);
    const o = (n - HALF) & RING_MASK;
    const out = this.naiveRing[o]! + this.corrRing[o]!;
    this.corrRing[o] = 0;
    this.n = (n + 1) & 0x3fffffff;
    this.pPrev = p;
    this.p = p + this.dt;
    return out;
  }
}

/**
 * A pure sine from a double-precision phase accumulator and Math.sin: no table, no distortion,
 * no latency. nextPm adds a phase offset in cycles for FM (phase modulation, as classic FM synths
 * do).
 */
export class SineOsc {
  private readonly sampleRate: number;
  private p = 0;
  private dt = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
  }

  /** Any finite frequency, negative included (for through-zero FM ratios). */
  setFreq(hz: number): void {
    this.dt = Number.isFinite(hz) ? hz / this.sampleRate : 0;
  }

  reset(phase = 0): void {
    this.p = wrap01(phase);
  }

  get phase(): number {
    return this.p;
  }

  next(): number {
    return this.nextPm(0);
  }

  /** One sample with the phase offset by `phaseOffset` cycles, then advance. */
  nextPm(phaseOffset: number): number {
    const y = Math.sin(TAU * (this.p + phaseOffset));
    const p = this.p + this.dt;
    this.p = p - Math.floor(p);
    return y;
  }
}

/**
 * White noise (uniform, -1..1) and pink noise (Paul Kellet's refined filter on white noise,
 * scaled to peak near -1..1). Each draws from the generator it is given.
 */
export class Noise {
  private readonly rng: Rng;
  private b0 = 0;
  private b1 = 0;
  private b2 = 0;
  private b3 = 0;
  private b4 = 0;
  private b5 = 0;
  private b6 = 0;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  white(): number {
    return this.rng.bipolar();
  }

  pink(): number {
    const w = this.rng.bipolar();
    this.b0 = 0.99886 * this.b0 + w * 0.0555179;
    this.b1 = 0.99332 * this.b1 + w * 0.0750759;
    this.b2 = 0.969 * this.b2 + w * 0.153852;
    this.b3 = 0.8665 * this.b3 + w * 0.3104856;
    this.b4 = 0.55 * this.b4 + w * 0.5329522;
    this.b5 = -0.7616 * this.b5 - w * 0.016898;
    const y = this.b0 + this.b1 + this.b2 + this.b3 + this.b4 + this.b5 + this.b6 + w * 0.5362;
    this.b6 = w * 0.115926;
    return y * 0.11;
  }

  reset(): void {
    this.b0 = this.b1 = this.b2 = this.b3 = this.b4 = this.b5 = this.b6 = 0;
  }
}
