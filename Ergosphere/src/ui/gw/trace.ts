// The strain trace of the wave panel (plan T27): h+ and hx at every sample of the wave history,
// for the visitor's observer. No DOM.
//
// The one thing to know before changing anything: the projection is the contract's `strainAt`
// and nothing else. `strainAt` is linear in every component of the history (the six of `q2`, and
// since CCR-11 the ten of `i3` and the six of `j2`), so its coefficients for one observer are found
// by asking it about one-sample histories, each with a single component set to one; the trace is
// then a dot product per sample. That reads the whole history (4,096 samples) without allocating,
// and it cannot drift from what the sound and the grid compute, because there is no second copy of
// the formula. Rev 6: calling `strainAt` per sample instead was measured at about 11 times the cost
// with the harmonics (2.0 ms against 0.18 ms for 4,096 samples in Node 24), so the coefficients stay.
import { GW_STRIDE, GW_STRIDE3, type GwHistory, strainAt } from '../../contracts/gw';
import { type GwObserver } from '../../contracts/scene';

/**
 * The coefficients of h+ and of hx for one observer:
 * `h = sum_c coef[c] * q2[c] + sum_c coef3[c] * i3[c] + sum_c coefJ[c] * j2[c]`.
 */
export interface StrainCoefficients {
  readonly plus: Float64Array;
  readonly cross: Float64Array;
  /** Rev 6 (CCR-11): the ten coefficients of the mass octupole's third derivative `i3`. */
  readonly plus3: Float64Array;
  readonly cross3: Float64Array;
  /** Rev 6 (CCR-11): the six coefficients of the current quadrupole's second derivative `j2`. */
  readonly plusJ: Float64Array;
  readonly crossJ: Float64Array;
  /** The observer they were made for. */
  readonly observer: GwObserver;
}

const UNIT_Q2 = new Float32Array(GW_STRIDE);
const UNIT_I3 = new Float32Array(GW_STRIDE3);
const UNIT_J2 = new Float32Array(GW_STRIDE);
// `strainAt` adds the higher terms only when the history carries both series, so the unit history
// always carries both (zeros except the one component asked about).
const UNIT: GwHistory = { dt: 1, t0: 0, count: 1, q2: UNIT_Q2, origin: [0, 0, 0], i3: UNIT_I3, j2: UNIT_J2 };

/** Fill `plus` and `cross` with the response of `strainAt` to each component of `series` in turn. */
function coefficientsOf(series: Float32Array, observer: GwObserver, plus: Float64Array, cross: Float64Array): void {
  for (let c = 0; c < series.length; c++) {
    series.fill(0);
    series[c] = 1;
    const h = strainAt(UNIT, observer, 0);
    plus[c] = Number.isFinite(h.plus) ? h.plus : 0;
    cross[c] = Number.isFinite(h.cross) ? h.cross : 0;
  }
  series.fill(0);
}

/** The coefficients of `strainAt` for this observer. */
export function strainCoefficients(observer: GwObserver): StrainCoefficients {
  const k = {
    plus: new Float64Array(GW_STRIDE),
    cross: new Float64Array(GW_STRIDE),
    plus3: new Float64Array(GW_STRIDE3),
    cross3: new Float64Array(GW_STRIDE3),
    plusJ: new Float64Array(GW_STRIDE),
    crossJ: new Float64Array(GW_STRIDE),
    observer,
  };
  UNIT_Q2.fill(0);
  UNIT_I3.fill(0);
  UNIT_J2.fill(0);
  coefficientsOf(UNIT_Q2, observer, k.plus, k.cross);
  coefficientsOf(UNIT_I3, observer, k.plus3, k.cross3);
  coefficientsOf(UNIT_J2, observer, k.plusJ, k.crossJ);
  return k;
}

/** Arrays for a whole history's trace, made once. */
export interface TraceBuffers {
  readonly plus: Float64Array;
  readonly cross: Float64Array;
  /** Samples filled. */
  count: number;
  /** Largest |h+| and |hx| among them. */
  peakPlus: number;
  peakCross: number;
  /** Index of the sample where |h+| is largest. */
  peakIndex: number;
}

export function createTraceBuffers(capacity: number): TraceBuffers {
  return { plus: new Float64Array(capacity), cross: new Float64Array(capacity), count: 0, peakPlus: 0, peakCross: 0, peakIndex: -1 };
}

/**
 * h+ and hx at every sample of `history` into `out` (sample k at source time t0 + k dt). A
 * history longer than the buffers keeps its newest samples. Allocation-free; a NaN in the
 * history becomes a zero rather than leaving the function. Rev 6: a history that carries both
 * `i3` and `j2` (CCR-11) has their strain added, as `strainAt` adds it.
 */
export function traceInto(history: GwHistory, k: StrainCoefficients, out: TraceBuffers): TraceBuffers {
  const cap = out.plus.length;
  const total = Math.min(history.count, Math.floor(history.q2.length / GW_STRIDE));
  const count = Math.max(0, Math.min(total, cap));
  const first = Math.max(0, total - count);
  const q = history.q2;
  const p = k.plus;
  const x = k.cross;
  for (let i = 0; i < count; i++) {
    const b = (first + i) * GW_STRIDE;
    out.plus[i] = p[0]! * q[b]! + p[1]! * q[b + 1]! + p[2]! * q[b + 2]! + p[3]! * q[b + 3]! + p[4]! * q[b + 4]! + p[5]! * q[b + 5]!;
    out.cross[i] = x[0]! * q[b]! + x[1]! * q[b + 1]! + x[2]! * q[b + 2]! + x[3]! * q[b + 3]! + x[4]! * q[b + 4]! + x[5]! * q[b + 5]!;
  }
  // Rev 6: the harmonics, when both series are there (as in `strainAt`), in a second pass of
  // their own; a sample past the end of either series adds nothing.
  if (history.i3 && history.j2) addHigher(history.i3, history.j2, first, count, k, out);
  let peakPlus = 0;
  let peakCross = 0;
  let peakIndex = -1;
  for (let i = 0; i < count; i++) {
    let hp = out.plus[i]!;
    let hx = out.cross[i]!;
    if (!Number.isFinite(hp)) out.plus[i] = hp = 0;
    if (!Number.isFinite(hx)) out.cross[i] = hx = 0;
    const ap = Math.abs(hp);
    if (ap > peakPlus) { peakPlus = ap; peakIndex = i; }
    const ax = Math.abs(hx);
    if (ax > peakCross) peakCross = ax;
  }
  out.count = count;
  out.peakPlus = peakPlus;
  out.peakCross = peakCross;
  out.peakIndex = peakIndex;
  return out;
}

/**
 * Rev 6: add the octupole's and the current quadrupole's strain to the first `count` trace samples
 * (history samples from `first`), for as many samples as both series hold.
 */
function addHigher(i3: Float32Array, j2: Float32Array, first: number, count: number, k: StrainCoefficients, out: TraceBuffers): void {
  const n = Math.max(0, Math.min(count, Math.min(Math.floor(i3.length / GW_STRIDE3), Math.floor(j2.length / GW_STRIDE)) - first));
  addSeries(i3, GW_STRIDE3, first, n, k.plus3, k.cross3, out.plus, out.cross);
  addSeries(j2, GW_STRIDE, first, n, k.plusJ, k.crossJ, out.plus, out.cross);
}

/**
 * One series' share, a component at a time over all samples. Measured in Node 24 (4,096 samples):
 * this form costs about 0.06 ms for both series; the same loops written inline in one function
 * cost about 0.85 ms (V8 did not optimise it well), and calling `strainAt` per sample about 2.1 ms.
 */
function addSeries(series: Float32Array, stride: number, first: number, n: number, cp: Float64Array, cx: Float64Array, op: Float64Array, ox: Float64Array): void {
  for (let c = 0; c < stride; c++) {
    const a = cp[c]!;
    const b = cx[c]!;
    for (let i = 0, s = first * stride + c; i < n; i++, s += stride) {
      const v = series[s]!;
      op[i] = op[i]! + a * v;
      ox[i] = ox[i]! + b * v;
    }
  }
}

/** Source time of trace sample `i` (the history's first `first` samples having been dropped, if any). */
export function sampleTime(history: GwHistory, out: TraceBuffers, i: number): number {
  const total = Math.min(history.count, Math.floor(history.q2.length / GW_STRIDE));
  return history.t0 + (total - out.count + i) * history.dt;
}

/**
 * The trace as comma-separated values for the export: seconds at the detector relative to the
 * newest sample (negative into the past), h+ and hx. `secondsPerSim` converts the history's
 * time; the light-travel delay is a constant and is stated in the header line, not added.
 */
export function traceCsv(history: GwHistory, out: TraceBuffers, secondsPerSim: number, header: string): string {
  const lines = [`# ${header.replace(/[\r\n]+/g, ' ')}`, 'time_s,h_plus,h_cross'];
  const tEnd = sampleTime(history, out, out.count - 1);
  for (let i = 0; i < out.count; i++) {
    const t = (sampleTime(history, out, i) - tEnd) * secondsPerSim;
    lines.push(`${t.toPrecision(9)},${out.plus[i]!.toExponential(6)},${out.cross[i]!.toExponential(6)}`);
  }
  return `${lines.join('\n')}\n`;
}
