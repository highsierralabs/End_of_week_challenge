// Smoothed-particle hydrodynamics with self-gravity, written out in Float64 with plain loops
// over all pairs: the reference the GPU fluid (plan T22) is compared with, term by term
// (architecture.md section 5.7). Nothing at run time calls this; a fluid that merely looks
// plausible is the likeliest way for the build to be quietly wrong, and this file is the check.
//
// The one thing to know before changing anything: the equations are the energy-conserving set
// derived from a Lagrangian (Price 2012, arXiv:1012.1885, section 3; Price and Monaghan 2007,
// arXiv:astro-ph/0610872, section 3), in which the smoothing length is a function of the
// density, h = eta (m / rho)^(1/3), and that dependence appears in the forces as the factors
// Omega and zeta. Total energy and momentum are then conserved by the pair sums themselves, to
// round-off, whatever the particle number. That only holds while h and rho satisfy the relation,
// so `sphDensity` iterates it to convergence; drop the iteration, or drop Omega or zeta from one
// term, and energy drifts. The kernel functions at the top are mirrored in sph.glsl.ts under the
// same names, line for line: change both or neither. Units are the fluid's (G = 1).
import { GAMMA } from './laneemden';

/** h = eta (m / rho)^(1/3): 1.2 is the value Price (2012, section 5.4) recommends for the cubic spline, about 58 neighbours. */
export const SPH_ETA = 1.2;
/** The Courant and force factors of the time step (Price et al. 2018, arXiv:1702.03930, eqs. 72 and 73). */
export const SPH_C_COURANT = 0.3;
export const SPH_C_FORCE = 0.25;
/** The artificial viscosity's linear and quadratic strengths, "typically alpha = 1 and beta = 2" (Price 2012, after eq. 98). */
export const SPH_ALPHA = 1;
export const SPH_BETA = 2;
/** The small number that keeps the viscosity finite for two particles at the same place (Price 2012, eq. 98: "about 0.01"). */
export const SPH_VISCOSITY_EPSILON = 0.01;

const INV_PI = 1 / Math.PI;

/**
 * The cubic-spline kernel W(r, h) in three dimensions (Price 2012, eq. 6, with sigma = 1/pi):
 *   W = (1 / (pi h^3)) [(2 - q)^3 / 4 - (1 - q)^3]   for 0 <= q < 1,
 *       (1 / (pi h^3)) (2 - q)^3 / 4                 for 1 <= q < 2,   q = r / h,
 * and zero beyond 2h. Its integral over space is 1.
 */
export function sphKernel(r: number, h: number): number {
  if (!(h > 0)) return 0;
  const q = Math.abs(r) / h;
  if (!(q < 2)) return 0;
  const a = 2 - q;
  const w = q < 1 ? 0.25 * a * a * a - (1 - q) * (1 - q) * (1 - q) : 0.25 * a * a * a;
  return (INV_PI * w) / (h * h * h);
}

/**
 * dW/dr, the derivative of the kernel along the line between two particles: the gradient of
 * W(|x_a - x_b|, h) with respect to x_a is this times the unit vector from b to a. Never
 * positive. From eq. 6: (1 / (pi h^4)) (-3 q + 9 q^2 / 4) for q < 1, -(3 / (4 pi h^4)) (2 - q)^2
 * for 1 <= q < 2.
 */
export function sphKernelDeriv(r: number, h: number): number {
  if (!(h > 0)) return 0;
  const q = Math.abs(r) / h;
  if (!(q < 2)) return 0;
  const dw = q < 1 ? q * (2.25 * q - 3) : -0.75 * (2 - q) * (2 - q);
  return (INV_PI * dw) / (h * h * h * h);
}

/**
 * dW/dh at fixed r: -(3 w + q dw/dq) / h^4 with W = w(q) / h^3. It enters Omega (Price 2012,
 * eq. 27). For q < 1 it is (1 / (pi h^4)) (-3 + 15 q^2 / 2 - 9 q^3 / 2); for 1 <= q < 2,
 * (1 / (pi h^4)) (-3/4) (2 - q)^2 (2 - 2q).
 */
export function sphKernelDh(r: number, h: number): number {
  if (!(h > 0)) return 0;
  const q = Math.abs(r) / h;
  if (!(q < 2)) return 0;
  const d = q < 1 ? -3 + q * q * (7.5 - 4.5 * q) : -1.5 * (2 - q) * (2 - q) * (1 - q);
  return (INV_PI * d) / (h * h * h * h);
}

/**
 * The force kernel phi'(r, h): the pull of a particle whose mass is spread by the cubic spline
 * is G m phi' towards it. Price and Monaghan (2007), eq. A1:
 *   phi' = (1 / h^2) [4q/3 - 6q^3/5 + q^4/2]                          0 <= q < 1,
 *          (1 / h^2) [8q/3 - 3q^2 + 6q^3/5 - q^4/6 - 1/(15 q^2)]      1 <= q < 2,
 *          1 / r^2                                                    q >= 2.
 * It is the mass of the kernel inside r over r^2 (their eq. 12), so it is exactly Newton's
 * law outside the kernel and falls to zero at the centre.
 */
export function sphGravForce(r: number, h: number): number {
  const d = Math.abs(r);
  if (!(h > 0)) return d > 0 ? 1 / (d * d) : 0;
  const q = d / h;
  if (q >= 2) return 1 / (d * d);
  const q2 = q * q;
  const f = q < 1 ? q * (4 / 3 + q2 * (-1.2 + 0.5 * q)) : q * (8 / 3 + q * (-3 + q * (1.2 - q / 6))) - 1 / (15 * q2);
  return f / (h * h);
}

/**
 * The potential kernel phi(r, h) (Price and Monaghan 2007, eq. A2):
 *   phi = (1 / h) [2q^2/3 - 3q^4/10 + q^5/10 - 7/5]                      0 <= q < 1,
 *         (1 / h) [4q^2/3 - q^3 + 3q^4/10 - q^5/30 - 8/5 + 1/(15 q)]     1 <= q < 2,
 *         -1 / r                                                         q >= 2.
 * -7 / (5h) at the centre.
 */
export function sphGravPotential(r: number, h: number): number {
  const d = Math.abs(r);
  if (!(h > 0)) return d > 0 ? -1 / d : 0;
  const q = d / h;
  if (q >= 2) return -1 / d;
  const q2 = q * q;
  const p = q < 1 ? q2 * (2 / 3 + q2 * (-0.3 + 0.1 * q)) - 1.4 : q2 * (4 / 3 + q * (-1 + q * (0.3 - q / 30))) - 1.6 + 1 / (15 * q);
  return p / h;
}

/**
 * d phi / dh at fixed r (Price and Monaghan 2007, eq. A3), which enters zeta (their eq. 26):
 *   (1 / h^2) [-2q^2 + 3q^4/2 - 3q^5/5 + 7/5]            0 <= q < 1,
 *   (1 / h^2) [-4q^2 + 4q^3 - 3q^4/2 + q^5/5 + 8/5]      1 <= q < 2,
 *   0                                                    q >= 2.
 */
export function sphGravDh(r: number, h: number): number {
  if (!(h > 0)) return 0;
  const q = Math.abs(r) / h;
  if (q >= 2) return 0;
  const q2 = q * q;
  const p = q < 1 ? q2 * (-2 + q2 * (1.5 - 0.6 * q)) + 1.4 : q2 * (-4 + q * (4 + q * (-1.5 + 0.2 * q))) + 1.6;
  return p / (h * h);
}

/** The particles and everything computed about them. Arrays of length `count`, or three times that for vectors (x, y, z per particle). */
export interface SphState {
  readonly count: number;
  readonly pos: Float64Array;
  readonly vel: Float64Array;
  readonly mass: Float64Array;
  /** Specific internal energy. */
  readonly u: Float64Array;
  /** Smoothing length. */
  readonly h: Float64Array;
  /** Density from the kernel sum (`sphDensity`). */
  readonly rho: Float64Array;
  /** The grad-h factor Omega (`sphDensity`). */
  readonly omega: Float64Array;
  /** The softening factor zeta (`sphDensity`). */
  readonly zeta: Float64Array;
  /** Pressure and sound speed (`sphEquationOfState`). */
  readonly pressure: Float64Array;
  readonly soundSpeed: Float64Array;
  /** Divergence and curl magnitude of the velocity, the Balsara factor and the signal speed (`sphVelocityGradients`). */
  readonly divv: Float64Array;
  readonly curlv: Float64Array;
  readonly balsara: Float64Array;
  readonly signalSpeed: Float64Array;
  /** Acceleration and rate of change of u, summed over the terms. */
  readonly acc: Float64Array;
  readonly dudt: Float64Array;
  /** Work space for the curl, three numbers per particle. */
  readonly work: Float64Array;
  /** Half-step values kept by `referenceStep`. */
  readonly velHalf: Float64Array;
  readonly uHalf: Float64Array;
  /** Gravitational potential energy from the last `sphGravity`, self terms included. */
  potentialEnergy: number;
  /** Elapsed time. */
  time: number;
  /** True when `acc` and `dudt` belong to the present positions. */
  forcesCurrent: boolean;
}

/** What `sphAccelerations` and `referenceStep` may be told. */
export interface SphOptions {
  /** Ratio of specific heats. Default 5/3. */
  readonly gamma?: number;
  /** Smoothing length in units of the particle spacing. Default `SPH_ETA`. */
  readonly eta?: number;
  /** Artificial viscosity strengths; `alpha = 0` and `beta = 0` switch it off. Defaults `SPH_ALPHA`, `SPH_BETA`. */
  readonly alpha?: number;
  readonly beta?: number;
  /** Multiply the viscosity by the Balsara factor. Default true. */
  readonly balsara?: boolean;
  /** Include self-gravity. Default true. */
  readonly selfGravity?: boolean;
  /**
   * The share of the artificial viscosity's heating the gas keeps, 0 to 1. Default 1: adiabatic,
   * energy conserved. 0 is the "efficient cooling" limit (Rev 2, 2026-12-05): the heat a shock makes
   * is radiated at once, so every particle keeps the entropy it started with, the role the locally
   * isothermal equation of state plays in Bonnerot, Rossi, Lodato and Price (2016,
   * arXiv:1501.04635, section 2: "every increase of thermal energy is instantaneously radiated
   * away"). The reversible p dV heating is kept in both cases.
   */
  readonly shockHeating?: number;
  /** Relaxation: a drag -damping * v on every particle. Default 0 (off); not physics. */
  readonly damping?: number;
  /** Newton iterations of the h-rho relation per particle; 0 keeps h as it is. Default 30. */
  readonly hIterations?: number;
  /** Relative change of h at which the iteration stops. Default 1e-9. */
  readonly hTolerance?: number;
}

/** A state from positions, velocities, masses, internal energies and starting smoothing lengths (copied). */
export function createSphState(set: { readonly count: number; readonly pos: ArrayLike<number>; readonly vel: ArrayLike<number>; readonly mass: ArrayLike<number>; readonly u: ArrayLike<number>; readonly h: ArrayLike<number> }): SphState {
  const n = Math.max(0, Math.floor(set.count));
  const state: SphState = {
    count: n,
    pos: Float64Array.from({ length: 3 * n }, (_, i) => set.pos[i] ?? 0),
    vel: Float64Array.from({ length: 3 * n }, (_, i) => set.vel[i] ?? 0),
    mass: Float64Array.from({ length: n }, (_, i) => set.mass[i] ?? 0),
    u: Float64Array.from({ length: n }, (_, i) => Math.max(0, set.u[i] ?? 0)),
    h: Float64Array.from({ length: n }, (_, i) => set.h[i] ?? 0),
    rho: new Float64Array(n),
    omega: new Float64Array(n).fill(1),
    zeta: new Float64Array(n),
    pressure: new Float64Array(n),
    soundSpeed: new Float64Array(n),
    divv: new Float64Array(n),
    curlv: new Float64Array(n),
    balsara: new Float64Array(n).fill(1),
    signalSpeed: new Float64Array(n),
    acc: new Float64Array(3 * n),
    dudt: new Float64Array(n),
    work: new Float64Array(3 * n),
    velHalf: new Float64Array(3 * n),
    uHalf: new Float64Array(n),
    potentialEnergy: 0,
    time: 0,
    forcesCurrent: false,
  };
  return state;
}

/**
 * One Newton step of the smoothing length towards h = eta (m / rho)^(1/3), given the kernel sums
 * taken at the present h (Price and Monaghan 2007, eqs. 38 to 40): with rho_h = m (eta / h)^3,
 *   f = rho_h - rhoSum,   f' = -(3 rho_h / h) Omega,   Omega = 1 + (h / (3 rho_h)) dWdhSum,
 *   h_new = h - f / f'.
 * `rhoSum` is the sum of m_b W(r_ab, h) and `dWdhSum` the sum of m_b dW/dh, both including the
 * particle itself. The result is held within a factor 2 of h, a safeguard that is not in the
 * paper: far from the answer Newton's step can overshoot to a negative length.
 */
export function smoothingLengthStep(h: number, mass: number, rhoSum: number, dWdhSum: number, eta = SPH_ETA): number {
  if (!(h > 0) || !(mass > 0)) return h;
  const rhoH = mass * (eta / h) * (eta / h) * (eta / h);
  const omega = 1 + (h / (3 * rhoH)) * dWdhSum;
  const slope = (-3 * rhoH * omega) / h;
  const next = slope < 0 ? h - (rhoH - rhoSum) / slope : rhoH > rhoSum ? 2 * h : 0.5 * h;
  return Number.isFinite(next) ? Math.min(2 * h, Math.max(0.5 * h, next)) : h;
}

/**
 * Density by summation, rho_a = sum_b m_b W(r_ab, h_a) over every particle including a itself
 * (Price 2012, eq. 10), with the smoothing length brought to h_a = eta (m_a / rho_a)^(1/3) by
 * Newton's method inside a bracket, falling back to bisection when a step leaves it (Price and
 * Monaghan 2007, section 4.2). Also fills, at the final h:
 *   Omega_a = 1 - (dh/drho) sum_b m_b dW_ab(h_a)/dh_a     (Price 2012, eq. 27),
 *   zeta_a  = (dh/drho) sum_b m_b d phi_ab(h_a)/dh_a      (Price and Monaghan 2007, eq. 26),
 * with dh/drho = -h / (3 rho) (Price 2012, eq. 28). Both sums include b = a.
 */
export function sphDensity(state: SphState, options: SphOptions = {}): void {
  const n = state.count;
  const eta = options.eta ?? SPH_ETA;
  const iterations = Math.max(0, Math.floor(options.hIterations ?? 30));
  const tolerance = options.hTolerance ?? 1e-9;
  const { pos, mass, h: hs, rho, omega, zeta } = state;
  for (let a = 0; a < n; a++) {
    const ax = pos[3 * a]!;
    const ay = pos[3 * a + 1]!;
    const az = pos[3 * a + 2]!;
    const ma = mass[a]!;
    let h = hs[a]! > 0 ? hs[a]! : 1;
    let lo = 0;
    let hi = Infinity;
    let rhoSum = 0;
    let dWdh = 0;
    let dPhidh = 0;
    let settled = iterations === 0 || !(ma > 0);
    for (let it = 0; ; it++) {
      rhoSum = 0;
      dWdh = 0;
      dPhidh = 0;
      const reach2 = 4 * h * h;
      for (let b = 0; b < n; b++) {
        const dx = ax - pos[3 * b]!;
        const dy = ay - pos[3 * b + 1]!;
        const dz = az - pos[3 * b + 2]!;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 >= reach2) continue;
        const r = Math.sqrt(r2);
        const mb = mass[b]!;
        rhoSum += mb * sphKernel(r, h);
        dWdh += mb * sphKernelDh(r, h);
        dPhidh += mb * sphGravDh(r, h);
      }
      // The sums above belong to the present h. Stop once h has settled (or the budget is
      // spent), so that rho, Omega and zeta are always those of the h that is kept.
      if (settled || it >= iterations) break;
      const rhoH = ma * (eta / h) * (eta / h) * (eta / h);
      // rho_h falls with h and the sum rises: too small an h gives rho_h above the sum.
      if (rhoH > rhoSum) lo = h;
      else hi = h;
      let next = smoothingLengthStep(h, ma, rhoSum, dWdh, eta);
      if (!(next > lo) || !(next < hi)) next = Number.isFinite(hi) ? 0.5 * (lo + hi) : 2 * h;
      settled = Math.abs(next - h) <= tolerance * next;
      h = next;
    }
    hs[a] = h;
    rho[a] = rhoSum;
    const dhdrho = rhoSum > 0 ? -h / (3 * rhoSum) : 0;
    const om = 1 - dhdrho * dWdh;
    // Omega is close to 1 for any sensible arrangement; a non-positive value would flip the sign of a force.
    omega[a] = om > 1e-3 ? om : 1e-3;
    zeta[a] = dhdrho * dPhidh;
  }
  state.forcesCurrent = false;
}

/** Pressure P = (gamma - 1) rho u and sound speed sqrt(gamma P / rho) of an ideal gas (Price et al. 2018, eq. 25). */
export function sphEquationOfState(state: SphState, options: SphOptions = {}): void {
  const gamma = options.gamma ?? GAMMA;
  for (let a = 0; a < state.count; a++) {
    const u = Math.max(0, state.u[a]!);
    state.pressure[a] = (gamma - 1) * state.rho[a]! * u;
    state.soundSpeed[a] = Math.sqrt(gamma * (gamma - 1) * u);
  }
}

/**
 * Divergence and curl of the velocity at each particle, the Balsara factor and the signal speed.
 *   (div v)_a  = -(1 / (Omega_a rho_a)) sum_b m_b v_ab . grad_a W_ab(h_a)    (Price 2012, eqs. 56 and 58)
 *   (curl v)_a =  (1 / (Omega_a rho_a)) sum_b m_b v_ab x grad_a W_ab(h_a)
 * with v_ab = v_a - v_b; the curl is the same difference form applied to Price's eq. 54. The
 * Balsara factor f_a = |div v| / (|div v| + |curl v|) (Springel 2005, arXiv:astro-ph/0505010,
 * eq. 17, after Balsara 1995) is near 1 in a compression and near 0 in a shear; it is set to 1
 * where both vanish. The signal speed is the largest alpha c_a + beta |v_ab . r_ab| / r over
 * approaching neighbours within either kernel, with alpha at least 1 (Price et al. 2018, eq. 41
 * and the sentence after eq. 72).
 */
export function sphVelocityGradients(state: SphState, options: SphOptions = {}): void {
  const n = state.count;
  const alpha = Math.max(1, options.alpha ?? SPH_ALPHA);
  const beta = options.beta ?? SPH_BETA;
  const { pos, vel, mass, h, rho, omega, divv, curlv, balsara, signalSpeed, soundSpeed } = state;
  const curl = state.work;
  curl.fill(0);
  divv.fill(0);
  for (let a = 0; a < n; a++) signalSpeed[a] = alpha * soundSpeed[a]!;
  for (let a = 0; a < n; a++) {
    const ha = h[a]!;
    for (let b = a + 1; b < n; b++) {
      const dx = pos[3 * a]! - pos[3 * b]!;
      const dy = pos[3 * a + 1]! - pos[3 * b + 1]!;
      const dz = pos[3 * a + 2]! - pos[3 * b + 2]!;
      const r2 = dx * dx + dy * dy + dz * dz;
      const hb = h[b]!;
      const reach = 2 * (ha > hb ? ha : hb);
      if (r2 >= reach * reach || !(r2 > 0)) continue;
      const r = Math.sqrt(r2);
      const vx = vel[3 * a]! - vel[3 * b]!;
      const vy = vel[3 * a + 1]! - vel[3 * b + 1]!;
      const vz = vel[3 * a + 2]! - vel[3 * b + 2]!;
      const vr = (vx * dx + vy * dy + vz * dz) / r;
      if (vr < 0) {
        const sa = alpha * soundSpeed[a]! - beta * vr;
        const sb = alpha * soundSpeed[b]! - beta * vr;
        if (sa > signalSpeed[a]!) signalSpeed[a] = sa;
        if (sb > signalSpeed[b]!) signalSpeed[b] = sb;
      }
      // v_ab x r_ab, shared by both particles: for b the two sign changes cancel.
      const cx = (vy * dz - vz * dy) / r;
      const cy = (vz * dx - vx * dz) / r;
      const cz = (vx * dy - vy * dx) / r;
      const fa = sphKernelDeriv(r, ha);
      if (fa !== 0) {
        const w = mass[b]! * fa;
        divv[a] = divv[a]! - w * vr;
        curl[3 * a] = curl[3 * a]! + w * cx;
        curl[3 * a + 1] = curl[3 * a + 1]! + w * cy;
        curl[3 * a + 2] = curl[3 * a + 2]! + w * cz;
      }
      const fb = sphKernelDeriv(r, hb);
      if (fb !== 0) {
        const w = mass[a]! * fb;
        divv[b] = divv[b]! - w * vr;
        curl[3 * b] = curl[3 * b]! + w * cx;
        curl[3 * b + 1] = curl[3 * b + 1]! + w * cy;
        curl[3 * b + 2] = curl[3 * b + 2]! + w * cz;
      }
    }
  }
  for (let a = 0; a < n; a++) {
    const scale = omega[a]! * rho[a]!;
    const d = scale > 0 ? divv[a]! / scale : 0;
    const c = scale > 0 ? Math.hypot(curl[3 * a]!, curl[3 * a + 1]!, curl[3 * a + 2]!) / scale : 0;
    divv[a] = d;
    curlv[a] = c;
    const sum = Math.abs(d) + c;
    balsara[a] = sum > 0 ? Math.abs(d) / sum : 1;
  }
}

/**
 * The pressure force in the symmetric form and the adiabatic energy equation, added to `acc`
 * and `dudt` (Price 2012, eqs. 44 and 45):
 *   dv_a/dt = -sum_b m_b [P_a / (Omega_a rho_a^2) grad_a W_ab(h_a) + P_b / (Omega_b rho_b^2) grad_a W_ab(h_b)],
 *   du_a/dt = (P_a / (Omega_a rho_a^2)) sum_b m_b v_ab . grad_a W_ab(h_a).
 * Each pair's force is applied to the two particles with opposite signs, so momentum is
 * conserved to round-off whatever the pressures.
 */
export function sphPressureForce(state: SphState): void {
  const n = state.count;
  const { pos, vel, mass, h, rho, omega, pressure, acc, dudt } = state;
  for (let a = 0; a < n; a++) {
    const ha = h[a]!;
    const ka = rho[a]! > 0 ? pressure[a]! / (omega[a]! * rho[a]! * rho[a]!) : 0;
    for (let b = a + 1; b < n; b++) {
      const dx = pos[3 * a]! - pos[3 * b]!;
      const dy = pos[3 * a + 1]! - pos[3 * b + 1]!;
      const dz = pos[3 * a + 2]! - pos[3 * b + 2]!;
      const r2 = dx * dx + dy * dy + dz * dz;
      const hb = h[b]!;
      const reach = 2 * (ha > hb ? ha : hb);
      if (r2 >= reach * reach || !(r2 > 0)) continue;
      const r = Math.sqrt(r2);
      const kb = rho[b]! > 0 ? pressure[b]! / (omega[b]! * rho[b]! * rho[b]!) : 0;
      const fa = ka * sphKernelDeriv(r, ha);
      const fb = kb * sphKernelDeriv(r, hb);
      const pair = -(fa + fb) / r;
      const ma = mass[a]!;
      const mb = mass[b]!;
      acc[3 * a] = acc[3 * a]! + mb * pair * dx;
      acc[3 * a + 1] = acc[3 * a + 1]! + mb * pair * dy;
      acc[3 * a + 2] = acc[3 * a + 2]! + mb * pair * dz;
      acc[3 * b] = acc[3 * b]! - ma * pair * dx;
      acc[3 * b + 1] = acc[3 * b + 1]! - ma * pair * dy;
      acc[3 * b + 2] = acc[3 * b + 2]! - ma * pair * dz;
      const vr = ((vel[3 * a]! - vel[3 * b]!) * dx + (vel[3 * a + 1]! - vel[3 * b + 1]!) * dy + (vel[3 * a + 2]! - vel[3 * b + 2]!) * dz) / r;
      dudt[a] = dudt[a]! + mb * fa * vr;
      dudt[b] = dudt[b]! + ma * fb * vr;
    }
  }
}

/**
 * The artificial viscosity of Monaghan (1992, Annu. Rev. Astron. Astrophys. 30, 543), added to
 * `acc` and `dudt`. That review could not be opened for this build; the form is as restated by
 * Price (2012, eq. 98) and Springel (2005, eqs. 9 to 12): for a pair that is approaching
 * (v_ab . r_ab < 0),
 *   Pi_ab = (-alpha c_ab mu_ab + beta mu_ab^2) / rho_ab,   mu_ab = h_ab v_ab . r_ab / (r_ab^2 + epsilon h_ab^2),
 *   dv_a/dt = -sum_b m_b Pi_ab grad_a W_ab,   du_a/dt = (1/2) sum_b m_b Pi_ab v_ab . grad_a W_ab,
 * where c_ab, rho_ab and h_ab are the means of the two particles' values and the kernel
 * gradient is the mean of the gradients taken with h_a and with h_b (Springel's eq. 10 gives
 * the heating in its entropy form). With the Balsara switch on, Pi_ab is multiplied by
 * (f_a + f_b) / 2 (Springel 2005, eq. 17 and the sentence before it). What the viscosity takes
 * from the motion it gives to the heat, pair by pair, so total energy is unchanged.
 */
export function sphViscosity(state: SphState, options: SphOptions = {}): void {
  const alpha = options.alpha ?? SPH_ALPHA;
  const beta = options.beta ?? SPH_BETA;
  if (!(alpha > 0) && !(beta > 0)) return;
  const useBalsara = options.balsara ?? true;
  const kept = Number.isFinite(options.shockHeating) ? Math.min(1, Math.max(0, options.shockHeating!)) : 1;
  const n = state.count;
  const { pos, vel, mass, h, rho, soundSpeed, balsara, acc, dudt } = state;
  for (let a = 0; a < n; a++) {
    const ha = h[a]!;
    for (let b = a + 1; b < n; b++) {
      const dx = pos[3 * a]! - pos[3 * b]!;
      const dy = pos[3 * a + 1]! - pos[3 * b + 1]!;
      const dz = pos[3 * a + 2]! - pos[3 * b + 2]!;
      const r2 = dx * dx + dy * dy + dz * dz;
      const hb = h[b]!;
      const reach = 2 * (ha > hb ? ha : hb);
      if (r2 >= reach * reach || !(r2 > 0)) continue;
      const vdotr = (vel[3 * a]! - vel[3 * b]!) * dx + (vel[3 * a + 1]! - vel[3 * b + 1]!) * dy + (vel[3 * a + 2]! - vel[3 * b + 2]!) * dz;
      if (!(vdotr < 0)) continue;
      const rhoMean = 0.5 * (rho[a]! + rho[b]!);
      if (!(rhoMean > 0)) continue;
      const r = Math.sqrt(r2);
      const hMean = 0.5 * (ha + hb);
      const mu = (hMean * vdotr) / (r2 + SPH_VISCOSITY_EPSILON * hMean * hMean);
      let pi = (-alpha * 0.5 * (soundSpeed[a]! + soundSpeed[b]!) * mu + beta * mu * mu) / rhoMean;
      if (useBalsara) pi *= 0.5 * (balsara[a]! + balsara[b]!);
      const grad = 0.5 * (sphKernelDeriv(r, ha) + sphKernelDeriv(r, hb));
      const pair = (-pi * grad) / r;
      const ma = mass[a]!;
      const mb = mass[b]!;
      acc[3 * a] = acc[3 * a]! + mb * pair * dx;
      acc[3 * a + 1] = acc[3 * a + 1]! + mb * pair * dy;
      acc[3 * a + 2] = acc[3 * a + 2]! + mb * pair * dz;
      acc[3 * b] = acc[3 * b]! - ma * pair * dx;
      acc[3 * b + 1] = acc[3 * b + 1]! - ma * pair * dy;
      acc[3 * b + 2] = acc[3 * b + 2]! - ma * pair * dz;
      const heat = (kept * 0.5 * pi * grad * vdotr) / r;
      dudt[a] = dudt[a]! + mb * heat;
      dudt[b] = dudt[b]! + ma * heat;
    }
  }
}

/**
 * Self-gravity softened with the same kernel as the density, added to `acc` (Price and Monaghan
 * 2007, eq. 27, first two terms, with G = 1):
 *   dv_a/dt = -sum_b m_b [(phi'_ab(h_a) + phi'_ab(h_b)) / 2] r_ab / |r_ab|
 *             - (1/2) sum_b m_b [(zeta_a / Omega_a) grad_a W_ab(h_a) + (zeta_b / Omega_b) grad_a W_ab(h_b)].
 * The first sum is the softened pull over every pair, Newton's law exactly beyond both kernels.
 * The second is what makes energy conserved while the softening lengths change. Returns, and
 * stores, the potential energy (1/2) sum_a sum_b m_a m_b (phi_ab(h_a) + phi_ab(h_b)) / 2 over
 * all a and b including a = b (their eqs. 17 and 18).
 */
export function sphGravity(state: SphState): number {
  const n = state.count;
  const { pos, mass, h, omega, zeta, acc } = state;
  let energy = 0;
  for (let a = 0; a < n; a++) {
    const ha = h[a]!;
    const ma = mass[a]!;
    const za = zeta[a]! / omega[a]!;
    energy += 0.5 * ma * ma * sphGravPotential(0, ha);
    for (let b = a + 1; b < n; b++) {
      const dx = pos[3 * a]! - pos[3 * b]!;
      const dy = pos[3 * a + 1]! - pos[3 * b + 1]!;
      const dz = pos[3 * a + 2]! - pos[3 * b + 2]!;
      const r2 = dx * dx + dy * dy + dz * dz;
      const hb = h[b]!;
      const mb = mass[b]!;
      const r = Math.sqrt(r2);
      const reach = 2 * (ha > hb ? ha : hb);
      let pair: number;
      if (r >= reach) {
        pair = -1 / (r2 * r);
        energy -= (ma * mb) / r;
      } else {
        energy += 0.5 * ma * mb * (sphGravPotential(r, ha) + sphGravPotential(r, hb));
        if (!(r > 0)) continue;
        const force = 0.5 * (sphGravForce(r, ha) + sphGravForce(r, hb));
        const soft = 0.5 * (za * sphKernelDeriv(r, ha) + (zeta[b]! / omega[b]!) * sphKernelDeriv(r, hb));
        pair = -(force + soft) / r;
      }
      acc[3 * a] = acc[3 * a]! + mb * pair * dx;
      acc[3 * a + 1] = acc[3 * a + 1]! + mb * pair * dy;
      acc[3 * a + 2] = acc[3 * a + 2]! + mb * pair * dz;
      acc[3 * b] = acc[3 * b]! - ma * pair * dx;
      acc[3 * b + 1] = acc[3 * b + 1]! - ma * pair * dy;
      acc[3 * b + 2] = acc[3 * b + 2]! - ma * pair * dz;
    }
  }
  state.potentialEnergy = energy;
  return energy;
}

/**
 * Everything the right-hand side needs, in order: density and smoothing lengths, equation of
 * state, velocity gradients, then the pressure force, the viscosity and gravity summed into
 * `acc` and `dudt`. The velocities and internal energies used are whatever `state.vel` and
 * `state.u` hold.
 */
export function sphAccelerations(state: SphState, options: SphOptions = {}): void {
  sphDensity(state, options);
  sphEquationOfState(state, options);
  sphVelocityGradients(state, options);
  state.acc.fill(0);
  state.dudt.fill(0);
  sphPressureForce(state);
  sphViscosity(state, options);
  if (options.selfGravity ?? true) sphGravity(state);
  else state.potentialEnergy = 0;
  const damping = options.damping ?? 0;
  if (damping > 0) for (let i = 0; i < state.acc.length; i++) state.acc[i] = state.acc[i]! - damping * state.vel[i]!;
  state.forcesCurrent = true;
}

/**
 * The largest stable time step for the present state (after `sphAccelerations`): the smaller of
 * the Courant condition, C_cour h_a / v_sig,a, and the force condition, C_force sqrt(h_a / |a_a|),
 * each taken over all particles (Price et al. 2018, eqs. 72, 73 and 78).
 */
export function sphTimeStep(state: SphState): { readonly courant: number; readonly force: number; readonly dt: number } {
  let courant = Infinity;
  let force = Infinity;
  for (let a = 0; a < state.count; a++) {
    const h = state.h[a]!;
    const s = state.signalSpeed[a]!;
    if (s > 0) courant = Math.min(courant, (SPH_C_COURANT * h) / s);
    const acc = Math.hypot(state.acc[3 * a]!, state.acc[3 * a + 1]!, state.acc[3 * a + 2]!);
    if (acc > 0) force = Math.min(force, SPH_C_FORCE * Math.sqrt(h / acc));
  }
  return { courant, force, dt: Math.min(courant, force) };
}

/**
 * Advance the particles by `dt` with the leapfrog in its kick-drift-kick form:
 *   v_half = v + (dt/2) a,  u_half = u + (dt/2) du/dt;   x = x + dt v_half;
 *   forces at the new x, taken with the predicted v* = v_half + (dt/2) a and u* likewise;
 *   v = v_half + (dt/2) a_new,  u = u_half + (dt/2) (du/dt)_new.
 * The prediction is needed because the viscosity and the energy equation depend on the velocity
 * (the scheme of Price et al. 2018, section 2.3.1; they repeat the last stage when v* and v
 * differ by more than a tolerance, which this reference does not). One global step for all
 * particles; choose it with `sphTimeStep`.
 */
export function referenceStep(state: SphState, dt: number, options: SphOptions = {}): void {
  if (!(dt > 0) || !Number.isFinite(dt)) return;
  if (!state.forcesCurrent) sphAccelerations(state, options);
  const n = state.count;
  const { pos, vel, u, acc, dudt, velHalf, uHalf } = state;
  const half = 0.5 * dt;
  for (let i = 0; i < 3 * n; i++) {
    const vh = vel[i]! + half * acc[i]!;
    velHalf[i] = vh;
    pos[i] = pos[i]! + dt * vh;
    vel[i] = vh + half * acc[i]!;
  }
  for (let a = 0; a < n; a++) {
    const uh = u[a]! + half * dudt[a]!;
    uHalf[a] = uh;
    u[a] = Math.max(0, uh + half * dudt[a]!);
  }
  sphAccelerations(state, options);
  for (let i = 0; i < 3 * n; i++) vel[i] = velHalf[i]! + half * acc[i]!;
  for (let a = 0; a < n; a++) u[a] = Math.max(0, uHalf[a]! + half * dudt[a]!);
  state.time += dt;
}

/** Kinetic, thermal and gravitational energy and their sum. The potential is that of the last `sphGravity`. */
export function sphEnergy(state: SphState): { readonly kinetic: number; readonly thermal: number; readonly potential: number; readonly total: number } {
  let kinetic = 0;
  let thermal = 0;
  for (let a = 0; a < state.count; a++) {
    const m = state.mass[a]!;
    const vx = state.vel[3 * a]!;
    const vy = state.vel[3 * a + 1]!;
    const vz = state.vel[3 * a + 2]!;
    kinetic += 0.5 * m * (vx * vx + vy * vy + vz * vz);
    thermal += m * state.u[a]!;
  }
  return { kinetic, thermal, potential: state.potentialEnergy, total: kinetic + thermal + state.potentialEnergy };
}

/** Total mass, centre of mass, linear momentum and angular momentum about the origin. */
export function sphMoments(state: SphState): { readonly mass: number; readonly com: [number, number, number]; readonly momentum: [number, number, number]; readonly angular: [number, number, number] } {
  let m = 0;
  const com: [number, number, number] = [0, 0, 0];
  const p: [number, number, number] = [0, 0, 0];
  const l: [number, number, number] = [0, 0, 0];
  for (let a = 0; a < state.count; a++) {
    const ma = state.mass[a]!;
    const x = state.pos[3 * a]!;
    const y = state.pos[3 * a + 1]!;
    const z = state.pos[3 * a + 2]!;
    const vx = state.vel[3 * a]!;
    const vy = state.vel[3 * a + 1]!;
    const vz = state.vel[3 * a + 2]!;
    m += ma;
    com[0] += ma * x;
    com[1] += ma * y;
    com[2] += ma * z;
    p[0] += ma * vx;
    p[1] += ma * vy;
    p[2] += ma * vz;
    l[0] += ma * (y * vz - z * vy);
    l[1] += ma * (z * vx - x * vz);
    l[2] += ma * (x * vy - y * vx);
  }
  if (m > 0) {
    com[0] /= m;
    com[1] /= m;
    com[2] /= m;
  }
  return { mass: m, com, momentum: p, angular: l };
}

/**
 * The radius of the sphere about the centre of mass that holds the fraction `fraction` of the
 * mass: the measure of a star's size that the tests follow. Sorting allocates; not for a loop.
 */
export function sphMassRadius(state: SphState, fraction: number): number {
  const { com, mass } = sphMoments(state);
  const n = state.count;
  if (!(n > 0) || !(mass > 0)) return 0;
  const order = Array.from({ length: n }, (_, a) => ({ r: Math.hypot(state.pos[3 * a]! - com[0], state.pos[3 * a + 1]! - com[1], state.pos[3 * a + 2]! - com[2]), m: state.mass[a]! }));
  order.sort((p, q) => p.r - q.r);
  const target = Math.min(1, Math.max(0, fraction)) * mass;
  let sum = 0;
  for (const p of order) {
    sum += p.m;
    if (sum >= target) return p.r;
  }
  return order[n - 1]!.r;
}
