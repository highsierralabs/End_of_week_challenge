// Oscillators: a band-limited analog-shape oscillator with hard sync, a pure sine with phase
// modulation for FM, and white and pink noise.
// Before changing anything here, know that PolyBlepOsc output is delayed by OSC_LATENCY (32)
// samples. Every step (saw, pulse, sync) and corner (triangle) is corrected with a band-limited
// step or ramp residual spread over 32 samples either side of it, so the oscillator must look 32
// samples ahead. `phase`, `wrapped` and `wrapFraction` describe the sample being computed, which
// is output 32 calls later; a sync master and its slave share the delay, so they stay aligned.
// Every block method (render, renderMod, renderPm, fill, fillPink) must give the same samples as
// its per-sample method; tests/dsp/core/block.test.ts holds them to it, and its hot loop must call
// nothing that takes or returns a number (plans/T01-dsp-core.md, Revision 2).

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

/** A buffer a block method reads or writes, indexed with the same from..to as its output. */
type Buf = Float32Array | Float64Array;

/** Most residuals one sample can need: three edges either side of a sync reset, plus the reset. */
const MAX_EVENTS = 8;

/**
 * Band-limited saw, pulse, triangle and sine. The class keeps its plan name, but the residuals are
 * windowed-sinc BLEP and BLAMP tables rather than two-sample polynomials: the polynomial forms
 * left aliases only 25 dB down for high notes (see the plan's Decision log). Frequency is clamped
 * to 0..0.45 of the sample rate. Output is delayed by OSC_LATENCY samples.
 *
 * Hard sync: after `master.next()`, if `master.wrapped`, call `slave.syncTo(master.wrapFraction)`
 * before `slave.next()`. The slave restarts at phase 0 at the exact sub-sample instant; the jump
 * in value (and in slope, for triangle and sine) is band-limited like any other edge.
 *
 * Block forms: `render` and `renderMod` compute the same samples as `next`, through the same
 * private loop (`run`), so the two paths cannot drift apart. That loop calls nothing that takes
 * or returns a number: a call the optimizer does not inline boxes each such number (16 bytes of
 * garbage), and the first version boxed three per sample here.
 *
 * Pulse width may move every sample. The falling edge then moves too, and it is corrected where the
 * phase meets the moving width (the width is taken to move linearly between two samples), in
 * either direction: a width that sweeps past the phase makes an edge just as the phase does.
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
  /** Pulse width of the last computed sample. */
  private pwPrev = 0.5;
  private readonly naiveRing = new Float64Array(SPAN);
  private readonly corrRing = new Float64Array(SPAN);
  private n = 0;
  private didWrap = false;
  private wrapFrac = 0;
  private syncPending = false;
  private syncFrac = 0;
  /** The residuals one sample needs: kind (0 step, 1 ramp), height, and distance in samples. */
  private readonly evK = new Uint8Array(MAX_EVENTS);
  private readonly evH = new Float64Array(MAX_EVENTS);
  private readonly evD = new Float64Array(MAX_EVENTS);
  /** `next` renders one sample into this. */
  private readonly one = new Float64Array(1);

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
  }

  setFreq(hz: number): void {
    const dt = hz / this.sampleRate;
    this.dt = dt > 0 ? (dt < 0.45 ? dt : 0.45) : 0;
  }

  /**
   * The phase increment in cycles per sample, clamped like setFreq: setPhaseIncrement(hz / sr)
   * is setFreq(hz). The per-sample form of renderMod's `inc` buffer.
   */
  setPhaseIncrement(inc: number): void {
    this.dt = inc > 0 ? (inc < 0.45 ? inc : 0.45) : 0;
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
    this.pwPrev = this.pw;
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

  next(): number {
    this.run(this.one, 0, 1, null, null, null, null);
    return this.one[0]!;
  }

  /** Write samples into out[from, to): the same samples as that many calls to next(). */
  render(out: Buf, from: number, to: number): void {
    this.run(out, from, to, null, null, null, null);
  }

  /**
   * Write samples into out[from, to) with per-sample modulation. Each buffer may be null, and is
   * read at the same index as the sample it applies to. Before sample i is computed:
   * `inc[i]` is applied as setPhaseIncrement(inc[i]) (pitch modulation, in cycles per sample),
   * `pw[i]` as setPulseWidth(pw[i]), and `sync[i]`, when it is 0 or more, as syncTo(sync[i]).
   * After it, `wraps[i]` receives wrapFraction if the phase wrapped (or was synced) on that sample
   * and -1 if not. A master's `wraps` is a slave's `sync`:
   *   master.renderMod(a, from, to, null, null, null, wraps);
   *   slave.renderMod(b, from, to, null, null, wraps, null);
   * gives the same samples as the per-sample hard sync protocol in the class comment.
   */
  renderMod(out: Buf, from: number, to: number, inc: Buf | null, pw: Buf | null, sync: Buf | null, wraps: Buf | null): void {
    this.run(out, from, to, inc, pw, sync, wraps);
  }

  /**
   * The oscillator, a block at a time. Per sample: find every edge (step) and corner (slope
   * change) of the naive waveform since the last sample, add their band-limited residuals to the
   * correction ring, write the naive sample to the delay ring, and output the sample OSC_LATENCY
   * back. Everything is written out inline; see the class comment for why.
   */
  private run(out: Buf, from: number, to: number, incBuf: Buf | null, pwBuf: Buf | null, syncBuf: Buf | null, wrapsOut: Buf | null): void {
    const naiveRing = this.naiveRing;
    const corr = this.corrRing;
    const evK = this.evK;
    const evH = this.evH;
    const evD = this.evD;
    const shape = this.shapeId;
    let p = this.p;
    let pPrev = this.pPrev;
    let dt = this.dt;
    let pw = this.pw;
    let pwPrev = this.pwPrev;
    let n = this.n;
    let didWrap = this.didWrap;
    let wrapFrac = this.wrapFrac;
    let syncPending = this.syncPending;
    let syncFrac = this.syncFrac;

    for (let i = from; i < to; i++) {
      if (pwBuf !== null) {
        const w = pwBuf[i]!;
        pw = w > 0.05 ? (w < 0.95 ? w : 0.95) : 0.05;
      }
      if (incBuf !== null) {
        const v = incBuf[i]!;
        dt = v > 0 ? (v < 0.45 ? v : 0.45) : 0;
      }
      if (syncBuf !== null) {
        const f = syncBuf[i]!;
        if (f >= 0) {
          syncPending = true;
          syncFrac = f > 0 ? (f < 1 ? f : 1) : 0;
        }
      }

      const step = p - pPrev >= 0 ? p - pPrev : p - pPrev + 1;
      let ne = 0;
      // Segment 0 runs from the last sample to this one, or to the sync reset if there is one;
      // segment 1 from the reset to this sample. Each has a start and end phase (sf, st), a phase
      // step per sample (ss), the distance from its end to this sample (sd), its length in samples
      // (dur) and the pulse width at its start and end (wa, wb).
      let sf = pPrev;
      let st = p;
      let ss = step;
      let sd = 0;
      let dur = 1;
      let wa = pwPrev;
      let wb = pw;
      let syncing = false;
      let d = 0;
      let wMid = pw;
      if (syncPending) {
        syncPending = false;
        syncing = true;
        d = syncFrac;
        // Where the slave was at the reset instant; edges before it still count.
        st = p - d * step;
        sd = d;
        dur = 1 - d;
        wMid = pwPrev + (pw - pwPrev) * (1 - d);
        wb = wMid;
      }
      for (let seg = 0; seg < 2; seg++) {
        if (seg === 1) {
          if (!syncing) break;
          // The reset: the jump in value and in slope from phase tb to phase 0, d samples ago.
          const tb = st - Math.floor(st);
          let h: number;
          let ds: number;
          if (shape === SHAPE_SAW) {
            h = -1 - (2 * tb - 1);
            ds = 2 * dt - 2 * step;
          } else if (shape === SHAPE_PULSE) {
            h = 1 - (tb < wMid ? 1 : -1);
            ds = 0;
          } else if (shape === SHAPE_TRIANGLE) {
            h = 0 - (tb < 0.25 ? 4 * tb : tb < 0.75 ? 2 - 4 * tb : 4 * tb - 4);
            ds = 4 * dt - (tb < 0.25 || tb >= 0.75 ? 4 : -4) * step;
          } else {
            h = Math.sin(TAU * 0) - Math.sin(TAU * tb);
            ds = TAU * Math.cos(TAU * 0) * dt - TAU * Math.cos(TAU * tb) * step;
          }
          if (h !== 0) {
            evK[ne] = 0;
            evH[ne] = h;
            evD[ne] = d;
            ne++;
          }
          if (ds !== 0) {
            evK[ne] = 1;
            evH[ne] = ds;
            evD[ne] = d;
            ne++;
          }
          sf = 0;
          st = d * dt;
          ss = dt;
          sd = 0;
          dur = d;
          wa = wMid;
          wb = pw;
        }
        const moves = ss > 0 && st > sf;
        if (shape === SHAPE_SAW) {
          if (moves && sf < 1 && 1 <= st) {
            evK[ne] = 0;
            evH[ne] = -2;
            evD[ne] = (st - 1) / ss + sd;
            ne++;
          }
        } else if (shape === SHAPE_PULSE) {
          if (wa === wb) {
            if (moves) {
              const w = wb;
              if (sf < w && w <= st) {
                evK[ne] = 0;
                evH[ne] = -2;
                evD[ne] = (st - w) / ss + sd;
                ne++;
              }
              if (sf < 1 && 1 <= st) {
                evK[ne] = 0;
                evH[ne] = 2;
                evD[ne] = (st - 1) / ss + sd;
                ne++;
              }
              if (sf < 1 + w && 1 + w <= st) {
                evK[ne] = 0;
                evH[ne] = -2;
                evD[ne] = (st - 1 - w) / ss + sd;
                ne++;
              }
            }
          } else {
            // The width moves from wa to wb while the phase moves from sf to st. r, the phase's
            // distance past the falling edge, is linear across the segment and changes sign at
            // most once: upward when the phase passes the edge (falling, -2), downward when the
            // edge sweeps past the phase (rising, +2). It is placed where r crosses zero.
            let r0 = sf - wa;
            let r1 = st - wb;
            if (r0 < 0 && r1 >= 0) {
              evK[ne] = 0;
              evH[ne] = -2;
              evD[ne] = (r1 / (r1 - r0)) * dur + sd;
              ne++;
            } else if (r0 >= 0 && r1 < 0) {
              evK[ne] = 0;
              evH[ne] = 2;
              evD[ne] = (r1 / (r1 - r0)) * dur + sd;
              ne++;
            }
            if (moves && sf < 1 && 1 <= st) {
              evK[ne] = 0;
              evH[ne] = 2;
              evD[ne] = (st - 1) / ss + sd;
              ne++;
            }
            // The next cycle's falling edge, at 1 + width, for a phase that wraps in this segment.
            r0 = sf - 1 - wa;
            r1 = st - 1 - wb;
            if (r0 < 0 && r1 >= 0) {
              evK[ne] = 0;
              evH[ne] = -2;
              evD[ne] = (r1 / (r1 - r0)) * dur + sd;
              ne++;
            } else if (r0 >= 0 && r1 < 0) {
              evK[ne] = 0;
              evH[ne] = 2;
              evD[ne] = (r1 / (r1 - r0)) * dur + sd;
              ne++;
            }
          }
        } else if (shape === SHAPE_TRIANGLE && moves) {
          const s = 8 * ss;
          if (sf < 0.25 && 0.25 <= st) {
            evK[ne] = 1;
            evH[ne] = -s;
            evD[ne] = (st - 0.25) / ss + sd;
            ne++;
          }
          if (sf < 0.75 && 0.75 <= st) {
            evK[ne] = 1;
            evH[ne] = s;
            evD[ne] = (st - 0.75) / ss + sd;
            ne++;
          }
          if (sf < 1.25 && 1.25 <= st) {
            evK[ne] = 1;
            evH[ne] = -s;
            evD[ne] = (st - 1.25) / ss + sd;
            ne++;
          }
        }
      }

      if (syncing) {
        p = d * dt;
        didWrap = true;
        wrapFrac = d;
      } else if (p >= 1) {
        p -= 1;
        didWrap = true;
        wrapFrac = step > 0 ? Math.min(1, p / step) : 0;
      } else didWrap = false;

      // Add each residual over the 64 samples around its instant, in the order found.
      if (ne > 0) {
        const base = n - HALF;
        for (let e = 0; e < ne; e++) {
          const tab = evK[e] === 0 ? BLEP : BLAMP;
          const pos = evD[e]! * PHASES;
          let fi = Math.floor(pos);
          if (fi >= PHASES) fi = PHASES - 1;
          const fr = pos - fi;
          const h = evH[e]!;
          for (let j = 0; j < SPAN; j++) {
            const t = j * ROW + fi;
            const a = tab[t]!;
            const r = a + (tab[t + 1]! - a) * fr;
            const k = (base + j) & RING_MASK;
            corr[k] = corr[k]! + h * r;
          }
        }
      }

      let y: number;
      if (shape === SHAPE_SAW) y = 2 * p - 1;
      else if (shape === SHAPE_PULSE) y = p < pw ? 1 : -1;
      else if (shape === SHAPE_TRIANGLE) y = p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
      else y = Math.sin(TAU * p);
      naiveRing[n & RING_MASK] = y;
      const o = (n - HALF) & RING_MASK;
      out[i] = naiveRing[o]! + corr[o]!;
      corr[o] = 0;
      n = (n + 1) & 0x3fffffff;
      pPrev = p;
      pwPrev = pw;
      p = p + dt;
      if (wrapsOut !== null) wrapsOut[i] = didWrap ? wrapFrac : -1;
    }

    this.p = p;
    this.pPrev = pPrev;
    this.dt = dt;
    this.pw = pw;
    this.pwPrev = pwPrev;
    this.n = n;
    this.didWrap = didWrap;
    this.wrapFrac = wrapFrac;
    this.syncPending = syncPending;
    this.syncFrac = syncFrac;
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

  /** Write samples into out[from, to): the same samples as that many calls to next(). */
  render(out: Buf, from: number, to: number): void {
    const dt = this.dt;
    let p = this.p;
    for (let i = from; i < to; i++) {
      out[i] = Math.sin(TAU * p);
      const q = p + dt;
      p = q - Math.floor(q);
    }
    this.p = p;
  }

  /** Write samples into out[from, to) with sample i offset by pm[i] cycles: nextPm(pm[i]) per sample. */
  renderPm(out: Buf, from: number, to: number, pm: Buf): void {
    const dt = this.dt;
    let p = this.p;
    for (let i = from; i < to; i++) {
      out[i] = Math.sin(TAU * (p + pm[i]!));
      const q = p + dt;
      p = q - Math.floor(q);
    }
    this.p = p;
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

  /** White noise for fillPink, drawn a chunk at a time. */
  private readonly chunk = new Float64Array(64);

  constructor(rng: Rng) {
    this.rng = rng;
  }

  white(): number {
    return this.rng.bipolar();
  }

  /** White noise into out[from, to): the same values as that many calls to white(). */
  fill(out: Buf, from: number, to: number): void {
    this.rng.fillBipolar(out, from, to);
  }

  /** Pink noise into out[from, to): the same values as that many calls to pink(). */
  fillPink(out: Buf, from: number, to: number): void {
    const chunk = this.chunk;
    let b0 = this.b0;
    let b1 = this.b1;
    let b2 = this.b2;
    let b3 = this.b3;
    let b4 = this.b4;
    let b5 = this.b5;
    let b6 = this.b6;
    let i = from;
    while (i < to) {
      const m = to - i < 64 ? to - i : 64;
      this.rng.fillBipolar(chunk, 0, m);
      for (let j = 0; j < m; j++, i++) {
        const w = chunk[j]!;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        const y = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
        b6 = w * 0.115926;
        out[i] = y * 0.11;
      }
    }
    this.b0 = b0;
    this.b1 = b1;
    this.b2 = b2;
    this.b3 = b3;
    this.b4 = b4;
    this.b5 = b5;
    this.b6 = b6;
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
