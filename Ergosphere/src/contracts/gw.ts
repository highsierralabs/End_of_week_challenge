// The wave history: one record of how the scene's mass quadrupole is changing, read by the
// rippling grid, the wavefront slice, the strain panel and the sound (architecture.md section
// 5.6). FROZEN: a change here is a contract change request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: the four displays must agree, so they all
// read this one buffer and the strain panel and the audio both call `strainAt`. Units are sim
// units with G = c = 1, so the strain it returns is the real dimensionless strain at the
// observer's distance, however small.
import { type Vec3 } from './math';
import { type GwObserver } from './scene';

/** Numbers per sample: the xx, xy, xz, yy, yz, zz components. */
export const GW_STRIDE = 6;

/**
 * The second time derivative of the mass quadrupole `Q_ij = sum m x_i x_j` of all massive
 * bodies about `origin`, sampled at even steps of simulation time. Sample `k` is at
 * `t0 + k dt`; `count` samples are valid, oldest first. Whether the trace is removed does not
 * matter: every reader projects it away.
 */
export interface GwHistory {
  readonly dt: number;
  readonly t0: number;
  readonly count: number;
  readonly q2: Float32Array;
  /** The point the quadrupole is taken about (the scene's barycentre), sim units. */
  readonly origin: Vec3;
}

/**
 * The six components at source time `t`, linearly interpolated, written into `out`. Returns
 * false (and zeros) when `t` is outside the history.
 */
export function sampleQ2(history: GwHistory, t: number, out: Float64Array | number[]): boolean {
  let x = (t - history.t0) / history.dt;
  // CCR-9 (from T28, 2026-12-05): a time a rounding step past either end still samples the end
  // value, so asking for exactly t0 + (count - 1) dt never returns zeros.
  const slack = 1e-9 * Math.max(1, history.count);
  if (x < 0 && x > -slack) x = 0;
  if (x > history.count - 1 && x < history.count - 1 + slack) x = history.count - 1;
  if (!(history.count >= 1) || !(x >= 0) || x > history.count - 1) {
    for (let c = 0; c < GW_STRIDE; c++) out[c] = 0;
    return false;
  }
  const k = Math.min(Math.floor(x), Math.max(history.count - 2, 0));
  const f = history.count > 1 ? x - k : 0;
  const a = k * GW_STRIDE;
  const b = (history.count > 1 ? k + 1 : k) * GW_STRIDE;
  for (let c = 0; c < GW_STRIDE; c++) out[c] = (history.q2[a + c] ?? 0) * (1 - f) + (history.q2[b + c] ?? 0) * f;
  return true;
}

/**
 * The two polarisations an observer far away measures from what the source did at source time
 * `tSource`: the quadrupole formula `h_ij = (2 / D) Qdd_ij`, projected transverse to the line
 * of sight. The light-travel delay `D / c` is left out on purpose: the panel and the sound show
 * the signal against the simulation's own clock.
 *
 * With the observer's direction `n` at the given inclination and azimuth, `p` is the unit
 * vector of increasing inclination and `q` of increasing azimuth; `plus = (p p - q q) : Qdd / D`
 * and `cross = (p q + q p) : Qdd / D`. For a circular binary in the xy plane this gives the
 * textbook `(1 + cos^2 i) / 2` and `cos i` pattern.
 */
export function strainAt(history: GwHistory, observer: GwObserver, tSource: number): { plus: number; cross: number } {
  const s: number[] = [0, 0, 0, 0, 0, 0];
  if (!sampleQ2(history, tSource, s) || !(observer.distance > 0)) return { plus: 0, cross: 0 };
  const [xx, xy, xz, yy, yz, zz] = s as [number, number, number, number, number, number];
  const ci = Math.cos(observer.inclination);
  const si = Math.sin(observer.inclination);
  const ca = Math.cos(observer.azimuth);
  const sa = Math.sin(observer.azimuth);
  const p: Vec3 = [ci * ca, ci * sa, -si];
  const q: Vec3 = [-sa, ca, 0];
  const form = (a: Vec3, b: Vec3): number =>
    a[0] * (xx * b[0] + xy * b[1] + xz * b[2]) + a[1] * (xy * b[0] + yy * b[1] + yz * b[2]) + a[2] * (xz * b[0] + yz * b[1] + zz * b[2]);
  return { plus: (form(p, p) - form(q, q)) / observer.distance, cross: (2 * form(p, q)) / observer.distance };
}
