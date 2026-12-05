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
  /**
   * CCR-11 (from T24 Rev 4 and T25 Rev 5, 2026-12-05). Optional: the third time derivative of
   * the mass octupole `sum m x_i x_j x_k` about `origin`, `GW_STRIDE3` numbers per sample on the
   * same grid as `q2` (the (3,3) and (3,1) harmonics of an unequal pair). Traces may be kept.
   */
  readonly i3?: Float32Array;
  /**
   * CCR-11. Optional: the second time derivative of the current quadrupole
   * `sum m sym((x cross v)_i x_j)` about `origin`, `GW_STRIDE` numbers per sample on the same grid
   * (the (2,1) harmonic). `strainAt` uses the two only when both are present.
   */
  readonly j2?: Float32Array;
}

/** CCR-11: numbers per sample of `i3`: the xxx, xxy, xxz, xyy, xyz, xzz, yyy, yyz, yzz, zzz components. */
export const GW_STRIDE3 = 10;

/** One series of the history (`q2`, `i3` or `j2`) at source time `t`, `stride` numbers into `out`; false and zeros outside. */
function sampleSeries(history: GwHistory, series: Float32Array, stride: number, t: number, out: Float64Array | number[]): boolean {
  let x = (t - history.t0) / history.dt;
  // CCR-9 (from T28, 2026-12-05): a time a rounding step past either end still samples the end
  // value, so asking for exactly t0 + (count - 1) dt never returns zeros.
  const slack = 1e-9 * Math.max(1, history.count);
  if (x < 0 && x > -slack) x = 0;
  if (x > history.count - 1 && x < history.count - 1 + slack) x = history.count - 1;
  if (!(history.count >= 1) || !(x >= 0) || x > history.count - 1) {
    for (let c = 0; c < stride; c++) out[c] = 0;
    return false;
  }
  const k = Math.min(Math.floor(x), Math.max(history.count - 2, 0));
  const f = history.count > 1 ? x - k : 0;
  const a = k * stride;
  const b = (history.count > 1 ? k + 1 : k) * stride;
  for (let c = 0; c < stride; c++) out[c] = (series[a + c] ?? 0) * (1 - f) + (series[b + c] ?? 0) * f;
  return true;
}

/**
 * The six components at source time `t`, linearly interpolated, written into `out`. Returns
 * false (and zeros) when `t` is outside the history.
 */
export function sampleQ2(history: GwHistory, t: number, out: Float64Array | number[]): boolean {
  return sampleSeries(history, history.q2, GW_STRIDE, t, out);
}

/**
 * CCR-11: where component (i, j, k) of a symmetric rank-3 tensor sits among the `GW_STRIDE3`
 * numbers, for every ordered triple (index 9 i + 3 j + k). Built once, so `strainAt` allocates
 * nothing for it.
 */
const SYM3_INDEX: readonly number[] = (() => {
  const order = ['000', '001', '002', '011', '012', '022', '111', '112', '122', '222'];
  const table: number[] = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      for (let k = 0; k < 3; k++) table.push(order.indexOf([i, j, k].sort().join('')));
    }
  }
  return table;
})();
const sym3 = (i: number, j: number, k: number): number => SYM3_INDEX[9 * i + 3 * j + k]!;

/**
 * CCR-11: the strain of the octupole and current-quadrupole terms (Blanchet, arXiv:1310.1528v6,
 * equation 178, l = 3 mass and l = 2 current terms, ordinary metric), copied from plan T24's
 * `higherStrain` (src/physics/merger/multipoles.ts), whose tests check it against Blanchet's mode
 * amplitudes: h_ab = (2/3) n_c I3_abc - (8/3) n_c epsilon_cd(a J2_b)d, divided by D.
 */
function higherStrainOf(i3: ArrayLike<number>, j2: ArrayLike<number>, n: Vec3, p: Vec3, q: Vec3, distance: number): { plus: number; cross: number } {
  const SYM2 = [
    [0, 1, 2],
    [1, 3, 4],
    [2, 4, 5],
  ];
  const M = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let a = 0; a < 3; a++) {
    for (let b = 0; b < 3; b++) {
      let sum = 0;
      for (let c = 0; c < 3; c++) sum += n[c]! * i3[sym3(a, b, c)]!;
      M[a]![b] = sum;
    }
  }
  const N = [
    [0, -n[2], n[1]],
    [n[2], 0, -n[0]],
    [-n[1], n[0], 0],
  ];
  const J = (i: number, k: number): number => j2[SYM2[i]![k]!]!;
  const h = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let a = 0; a < 3; a++) {
    for (let b = 0; b < 3; b++) {
      let nj = 0;
      let jn = 0;
      for (let d = 0; d < 3; d++) {
        nj += N[a]![d]! * J(d, b);
        jn += J(a, d) * N[d]![b]!;
      }
      h[a]![b] = (2 / 3) * M[a]![b]! - (8 / 3) * 0.5 * (nj - jn);
    }
  }
  const form = (u: Vec3, w: Vec3): number => {
    let s = 0;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += u[a]! * h[a]![b]! * w[b]!;
    return s;
  };
  return { plus: (0.5 * (form(p, p) - form(q, q))) / distance, cross: form(p, q) / distance };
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
 *
 * CCR-11: when the history also carries `i3` and `j2`, their strain is added (the (3,3), (3,1) and
 * (2,1) harmonics); a history without them gives exactly what it gave before.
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
  const plus = (form(p, p) - form(q, q)) / observer.distance;
  const cross = (2 * form(p, q)) / observer.distance;
  // CCR-11: the octupole and current-quadrupole terms, only when the history carries both.
  if (!history.i3 || !history.j2) return { plus, cross };
  const i3: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const j2: number[] = [0, 0, 0, 0, 0, 0];
  if (!sampleSeries(history, history.i3, GW_STRIDE3, tSource, i3) || !sampleSeries(history, history.j2, GW_STRIDE, tSource, j2)) return { plus, cross };
  const n: Vec3 = [si * ca, si * sa, ci];
  const high = higherStrainOf(i3, j2, n, p, q, observer.distance);
  return { plus: plus + high.plus, cross: cross + high.cross };
}
