// The strain trace of the wave panel (plan T27): h+ and hx at every sample of the wave history,
// for the visitor's observer. No DOM.
//
// The one thing to know before changing anything: the projection is the contract's `strainAt`
// and nothing else. `strainAt` is linear in the six components of the history, so its six
// coefficients for one observer are found by asking it about six one-sample histories, each with
// a single component set to one; the trace is then a dot product per sample. That reads the
// whole history (4,096 samples) without allocating, and it cannot drift from what the sound and
// the grid compute, because there is no second copy of the formula.
import { GW_STRIDE, type GwHistory, strainAt } from '../../contracts/gw';
import { type GwObserver } from '../../contracts/scene';

/** The six coefficients of h+ and of hx for one observer: `h = sum_c coef[c] * q2[c]`. */
export interface StrainCoefficients {
  readonly plus: Float64Array;
  readonly cross: Float64Array;
  /** The observer they were made for. */
  readonly observer: GwObserver;
}

const UNIT_Q2 = new Float32Array(GW_STRIDE);
const UNIT: GwHistory = { dt: 1, t0: 0, count: 1, q2: UNIT_Q2, origin: [0, 0, 0] };

/** The coefficients of `strainAt` for this observer. */
export function strainCoefficients(observer: GwObserver): StrainCoefficients {
  const plus = new Float64Array(GW_STRIDE);
  const cross = new Float64Array(GW_STRIDE);
  for (let c = 0; c < GW_STRIDE; c++) {
    UNIT_Q2.fill(0);
    UNIT_Q2[c] = 1;
    const h = strainAt(UNIT, observer, 0);
    plus[c] = Number.isFinite(h.plus) ? h.plus : 0;
    cross[c] = Number.isFinite(h.cross) ? h.cross : 0;
  }
  UNIT_Q2.fill(0);
  return { plus, cross, observer };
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
 * history becomes a zero rather than leaving the function.
 */
export function traceInto(history: GwHistory, k: StrainCoefficients, out: TraceBuffers): TraceBuffers {
  const cap = out.plus.length;
  const count = Math.max(0, Math.min(history.count, cap, Math.floor(history.q2.length / GW_STRIDE)));
  const first = Math.max(0, Math.min(history.count, Math.floor(history.q2.length / GW_STRIDE)) - count);
  const q = history.q2;
  const p = k.plus;
  const x = k.cross;
  let peakPlus = 0;
  let peakCross = 0;
  let peakIndex = -1;
  for (let i = 0; i < count; i++) {
    const b = (first + i) * GW_STRIDE;
    let hp = p[0]! * q[b]! + p[1]! * q[b + 1]! + p[2]! * q[b + 2]! + p[3]! * q[b + 3]! + p[4]! * q[b + 4]! + p[5]! * q[b + 5]!;
    let hx = x[0]! * q[b]! + x[1]! * q[b + 1]! + x[2]! * q[b + 2]! + x[3]! * q[b + 3]! + x[4]! * q[b + 4]! + x[5]! * q[b + 5]!;
    if (!Number.isFinite(hp)) hp = 0;
    if (!Number.isFinite(hx)) hx = 0;
    out.plus[i] = hp;
    out.cross[i] = hx;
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
