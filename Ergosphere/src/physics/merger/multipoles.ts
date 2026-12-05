// The two moments after the quadrupole that make the "higher harmonics" of an unequal pair (plan
// T24 Rev 4, architecture.md section 5.6): the mass octupole I_ijk = sum m x_i x_j x_k, whose
// third time derivative radiates the (3,3) and (3,1) modes, and the current quadrupole
// J_ij = sum m STF[(x cross v)_i x_j], whose second derivative radiates the (2,1) mode. Also the
// strain an observer far away measures from them, and the spin-weighted spherical harmonics that
// split a wave into its modes.
//
// The one thing to know before changing anything: the wave history of the contract
// (src/contracts/gw.ts) carries only the mass quadrupole, so nothing in the worker records these
// moments yet. They are here, tested against Blanchet's mode amplitudes, so that the contract
// change asked for in plan T24 Rev 4 has its physics ready, and so that the merger model's own
// octupole and current quadrupole (waveform.ts) can be checked by the same projection.
//
// Sources: Blanchet, "Post-Newtonian theory for gravitational waves", Living Rev. Relativ.
// (arXiv:1310.1528v6, 2024): equation 178 (the waveform as a sum over radiative moments U_L and
// V_L; it is written for the gothic metric, and the sign is changed for the ordinary metric, as
// its text says, which makes the l = 2 term the contract's 2 Qdd / D), equation 140 (the current
// moments at Newtonian order, J_L = sum m epsilon_ab<i_l x_L-1>a v_b), equations 183 (the
// polarisations), 184 (the spin-weighted harmonics) and 185 (the mode decomposition). At the
// leading order used here U_L is the l-th time derivative of I_L and V_L that of J_L.
// Sim units, G = c = 1. Functions ending in `Into` allocate nothing.
import { type Vec3, ZERO3 } from '../../contracts/math';

/** Numbers per symmetric rank-3 tensor: xxx, xxy, xxz, xyy, xyz, xzz, yyy, yyz, yzz, zzz. */
export const SYM3_STRIDE = 10;

/** The index triples of the ten components, in that order. */
const TRIPLES: readonly (readonly [number, number, number])[] = [
  [0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 1, 1], [0, 1, 2], [0, 2, 2], [1, 1, 1], [1, 1, 2], [1, 2, 2], [2, 2, 2],
];

/** The index triples of the ten numbers of a symmetric rank-3 tensor, in their order. */
export const SYM3_TRIPLES = TRIPLES;

/** Where component (i, j, k) of a symmetric rank-3 tensor sits in the ten numbers. */
export function sym3Index(i: number, j: number, k: number): number {
  const s = [i, j, k].sort((a, b) => a - b);
  return TRIPLES.findIndex((t) => t[0] === s[0] && t[1] === s[1] && t[2] === s[2]);
}

/** Component (i, j) of a symmetric 3 by 3 tensor stored as xx, xy, xz, yy, yz, zz. */
const SYM2: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [1, 3, 4],
  [2, 4, 5],
];

/**
 * The third time derivative of the mass octupole sum m x_i x_j x_k of the first `count` bodies
 * about a point moving at constant velocity (`origin`, `originVel`), from positions, velocities,
 * accelerations and jerks: for each body
 * j_i x_j x_k + x_i j_j x_k + x_i x_j j_k + 3 (a_i v_j x_k + five more orderings) + 6 v_i v_j v_k.
 * The traces are kept: they are projected away with the rest of what is not transverse.
 */
export function octupole3Into(out: Float64Array | number[], count: number, mass: ArrayLike<number>, pos: ArrayLike<number>, vel: ArrayLike<number>, acc: ArrayLike<number>, jerk: ArrayLike<number>, origin: Vec3 = ZERO3, originVel: Vec3 = ZERO3): Float64Array | number[] {
  for (let c = 0; c < SYM3_STRIDE; c++) out[c] = 0;
  for (let b = 0; b < count; b++) {
    const m = mass[b]!;
    if (!(m !== 0)) continue;
    for (let c = 0; c < SYM3_STRIDE; c++) {
      const [i, j, k] = TRIPLES[c]!;
      const xi = pos[3 * b + i]! - origin[i]!;
      const xj = pos[3 * b + j]! - origin[j]!;
      const xk = pos[3 * b + k]! - origin[k]!;
      const vi = vel[3 * b + i]! - originVel[i]!;
      const vj = vel[3 * b + j]! - originVel[j]!;
      const vk = vel[3 * b + k]! - originVel[k]!;
      const ai = acc[3 * b + i]!;
      const aj = acc[3 * b + j]!;
      const ak = acc[3 * b + k]!;
      const ji = jerk[3 * b + i]!;
      const jj = jerk[3 * b + j]!;
      const jk = jerk[3 * b + k]!;
      const value = ji * xj * xk + xi * jj * xk + xi * xj * jk
        + 3 * (ai * vj * xk + ai * xj * vk + vi * aj * xk + xi * aj * vk + vi * xj * ak + xi * vj * ak)
        + 6 * vi * vj * vk;
      out[c]! += m * value;
    }
  }
  return out;
}

/**
 * The second time derivative of the current quadrupole J_ij = sum m STF[l_i x_j] with
 * l = x cross v (Blanchet's equation 140 for point masses), about a point moving at constant
 * velocity. With l' = x cross a and l'' = v cross a + x cross jerk, the derivative of l_i x_j is
 * l''_i x_j + 2 l'_i v_j + l_i a_j, symmetrised; its trace is zero identically, so the result is
 * already trace-free. Six numbers in the contract's order xx, xy, xz, yy, yz, zz.
 */
export function currentQuadrupole2Into(out: Float64Array | number[], count: number, mass: ArrayLike<number>, pos: ArrayLike<number>, vel: ArrayLike<number>, acc: ArrayLike<number>, jerk: ArrayLike<number>, origin: Vec3 = ZERO3, originVel: Vec3 = ZERO3): Float64Array | number[] {
  for (let c = 0; c < 6; c++) out[c] = 0;
  for (let b = 0; b < count; b++) {
    const m = mass[b]!;
    if (!(m !== 0)) continue;
    const x0 = pos[3 * b]! - origin[0];
    const x1 = pos[3 * b + 1]! - origin[1];
    const x2 = pos[3 * b + 2]! - origin[2];
    const v0 = vel[3 * b]! - originVel[0];
    const v1 = vel[3 * b + 1]! - originVel[1];
    const v2 = vel[3 * b + 2]! - originVel[2];
    const a0 = acc[3 * b]!;
    const a1 = acc[3 * b + 1]!;
    const a2 = acc[3 * b + 2]!;
    const j0 = jerk[3 * b]!;
    const j1 = jerk[3 * b + 1]!;
    const j2 = jerk[3 * b + 2]!;
    // l = x cross v, l1 = x cross a, l2 = v cross a + x cross jerk.
    const l0 = x1 * v2 - x2 * v1;
    const l1 = x2 * v0 - x0 * v2;
    const l2 = x0 * v1 - x1 * v0;
    const p0 = x1 * a2 - x2 * a1;
    const p1 = x2 * a0 - x0 * a2;
    const p2 = x0 * a1 - x1 * a0;
    const q0 = v1 * a2 - v2 * a1 + x1 * j2 - x2 * j1;
    const q1 = v2 * a0 - v0 * a2 + x2 * j0 - x0 * j2;
    const q2 = v0 * a1 - v1 * a0 + x0 * j1 - x1 * j0;
    const L: Vec3 = [l0, l1, l2];
    const P: Vec3 = [p0, p1, p2];
    const Q: Vec3 = [q0, q1, q2];
    const X: Vec3 = [x0, x1, x2];
    const V: Vec3 = [v0, v1, v2];
    const A: Vec3 = [a0, a1, a2];
    const s = (i: number, k: number): number => Q[i]! * X[k]! + 2 * P[i]! * V[k]! + L[i]! * A[k]!;
    out[0]! += m * s(0, 0);
    out[1]! += 0.5 * m * (s(0, 1) + s(1, 0));
    out[2]! += 0.5 * m * (s(0, 2) + s(2, 0));
    out[3]! += m * s(1, 1);
    out[4]! += 0.5 * m * (s(1, 2) + s(2, 1));
    out[5]! += m * s(2, 2);
  }
  return out;
}

/**
 * The two polarisations from the mass octupole's third derivative `i3` (ten numbers) and the
 * current quadrupole's second derivative `j2` (six numbers) for an observer at `distance` in the
 * direction of the given inclination and azimuth, with the same polarisation vectors as the
 * contract's `strainAt` (p along increasing inclination, q along increasing azimuth). Blanchet's
 * equation 178, l = 3 mass term and l = 2 current term, ordinary metric:
 * h_ab = (2 / 3D) n_c I3_abc - (8 / 3D) n_c epsilon_cd(a J2_b)d, then
 * plus = (p p - q q) : h / 2 and cross = p . h . q. Add the result to `strainAt`'s for the whole
 * wave to this order. This is the formula the contract change of Rev 4 asks for.
 */
export function higherStrain(i3: ArrayLike<number>, j2: ArrayLike<number>, inclination: number, azimuth: number, distance: number): { plus: number; cross: number } {
  if (!(distance > 0)) return { plus: 0, cross: 0 };
  const ci = Math.cos(inclination);
  const si = Math.sin(inclination);
  const ca = Math.cos(azimuth);
  const sa = Math.sin(azimuth);
  const n: Vec3 = [si * ca, si * sa, ci];
  const p: Vec3 = [ci * ca, ci * sa, -si];
  const q: Vec3 = [-sa, ca, 0];
  // M_ab = n_c I3_abc.
  const M = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let a = 0; a < 3; a++) {
    for (let b = 0; b < 3; b++) {
      let sum = 0;
      for (let c = 0; c < 3; c++) sum += n[c]! * i3[sym3Index(a, b, c)]!;
      M[a]![b] = sum;
    }
  }
  // N_ad = epsilon_acd n_c (so N v = n cross v); K = sym(N J2) = (N J2 - J2 N) / 2.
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

const factorial = (k: number): number => {
  let f = 1;
  for (let i = 2; i <= k; i++) f *= i;
  return f;
};

/**
 * The spin-weighted spherical harmonic of weight -2, Y^lm_-2(theta, phi), as [real, imaginary]
 * (Blanchet's equation 184, the sum over k with (-1)^k / k!; checked against the closed forms of
 * (2,2), (3,3) and (4,4) in the tests). Defined for l >= 2 and |m| <= l.
 */
export function spinWeightedHarmonic(l: number, m: number, theta: number, phi: number): [number, number] {
  const k1 = Math.max(0, m - 2);
  const k2 = Math.min(l + m, l - 2);
  const c = Math.cos(theta / 2);
  const s = Math.sin(theta / 2);
  let d = 0;
  for (let k = k1; k <= k2; k++) {
    const e = Math.sqrt(factorial(l + m) * factorial(l - m) * factorial(l + 2) * factorial(l - 2)) / (factorial(k - m + 2) * factorial(l + m - k) * factorial(l - k - 2));
    d += ((k % 2 === 0 ? 1 : -1) / factorial(k)) * e * Math.pow(c, 2 * l + m - 2 * k - 2) * Math.pow(s, 2 * k - m + 2);
  }
  const norm = Math.sqrt((2 * l + 1) / (4 * Math.PI)) * d;
  return [norm * Math.cos(m * phi), norm * Math.sin(m * phi)];
}
