// The spins of black holes in a pair (plan T07 Rev 6, backlog B1): how two spinning bodies turn
// each other's spin axes and tilt their orbit, and the conserved quantities that go with the
// spin terms of law 3. Every formula is from Kidder, "Coalescing binary systems of compact
// objects to (post)^5/2-Newtonian order. V. Spin effects", Phys. Rev. D 52, 821 (1995),
// arXiv:gr-qc/9506022; equation numbers below are that paper's. The accelerations themselves
// (his equations 2.2c and 2.2e) are added in pn.ts, inside the pair loop of law 3.
//
// The one thing to know before changing anything: a body's spin angular momentum is
// S = chi m^2 (G = c = 1), and what is stored and integrated is chi, the dimensionless vector of
// the contract. Every formula below is written in chi, with the masses multiplied out, so that
// nothing divides by a mass: a probe (active mass 0, Rev 5) or a body without spin then gives
// exact zeros instead of 0/0. The spin rates use the same pair weight as the spin forces
// (`pnShare`), so that the orbital and spin angular momenta trade exactly what the forces say.
import { type World } from '../../contracts/sim';
import { type RateSet } from './ias15';
import { activeMass, pnShare, type ShareRule } from './weights';

export interface SpinRateOptions {
  /** Replaces the contract's rule for the weight of a pair, as in `PnOptions`. Tests only. */
  readonly weight?: ShareRule;
}

/**
 * d(chi)/dt of every body from every other, into `out` (3 per body; the first `3 * count` entries
 * are written). Kidder's equations 2.4a and 2.4b, divided by m_A^2:
 *
 *   dS1/dt = (1 / r^3) [ (L_N x S1)(2 + 3 m2 / (2 m1)) - S2 x S1 + 3 (n . S2) n x S1 ]
 *
 * with L_N = mu (x x v) the Newtonian orbital angular momentum (after his 2.4), x = x1 - x2,
 * v = v1 - v2, n = x / r. Body 2's equation is the same with the labels swapped; x x v and the
 * product (n . S) n do not change sign under the swap. The first term is the spin-orbit
 * precession (geodetic and frame-dragging), the other two the spin-spin precession. Each is of
 * the form Omega x chi, so the length of chi is constant. Does not allocate.
 */
export function spinRatesInto(world: World, out: Float64Array, weight: ShareRule = pnShare): void {
  const n = world.count;
  out.fill(0, 0, 3 * n);
  const pos = world.pos;
  const vel = world.vel;
  const chi = world.chi;
  const meta = world.meta;
  for (let i = 0; i < n; i++) {
    const mi = activeMass(world, i);
    const ax = chi[3 * i]!;
    const ay = chi[3 * i + 1]!;
    const az = chi[3 * i + 2]!;
    const spinI = ax !== 0 || ay !== 0 || az !== 0;
    for (let j = i + 1; j < n; j++) {
      const bx = chi[3 * j]!;
      const by = chi[3 * j + 1]!;
      const bz = chi[3 * j + 2]!;
      if (!spinI && bx === 0 && by === 0 && bz === 0) continue;
      const mj = activeMass(world, j);
      const m = mi + mj;
      if (!(m > 0)) continue;
      const x = pos[3 * i]! - pos[3 * j]!;
      const y = pos[3 * i + 1]! - pos[3 * j + 1]!;
      const z = pos[3 * i + 2]! - pos[3 * j + 2]!;
      const r2 = x * x + y * y + z * z;
      if (!(r2 > 0)) continue;
      const r = Math.sqrt(r2);
      const w = weight(mi, meta[i]!.kind, mj, meta[j]!.kind, r);
      if (!(w > 0)) continue;
      const vx = vel[3 * i]! - vel[3 * j]!;
      const vy = vel[3 * i + 1]! - vel[3 * j + 1]!;
      const vz = vel[3 * i + 2]! - vel[3 * j + 2]!;
      // h = x x v; L_N = mu h.
      const hx = y * vz - z * vy;
      const hy = z * vx - x * vz;
      const hz = x * vy - y * vx;
      const inv = w / (r2 * r);
      const nx = x / r;
      const ny = y / r;
      const nz = z / r;
      const na = nx * ax + ny * ay + nz * az;
      const nb = nx * bx + ny * by + nz * bz;
      // Body i (Kidder's body 1): Omega_1 = (1/r^3)[ (2 m1 + 3 m2 / 2)(m2 / m) h - m2^2 chi2
      // + 3 m2^2 (n . chi2) n ], from 2.4a with S = chi m^2 and mu = m1 m2 / m; then chi1' = Omega_1 x chi1.
      if (spinI) {
        const so = (2 * mi + 1.5 * mj) * (mj / m);
        const ss = mj * mj;
        const ox = inv * (so * hx - ss * bx + 3 * ss * nb * nx);
        const oy = inv * (so * hy - ss * by + 3 * ss * nb * ny);
        const oz = inv * (so * hz - ss * bz + 3 * ss * nb * nz);
        out[3 * i]! += oy * az - oz * ay;
        out[3 * i + 1]! += oz * ax - ox * az;
        out[3 * i + 2]! += ox * ay - oy * ax;
      }
      if (bx !== 0 || by !== 0 || bz !== 0) {
        // Body j (Kidder's body 2), equation 2.4b.
        const so = (2 * mj + 1.5 * mi) * (mi / m);
        const ss = mi * mi;
        const ox = inv * (so * hx - ss * ax + 3 * ss * na * nx);
        const oy = inv * (so * hy - ss * ay + 3 * ss * na * ny);
        const oz = inv * (so * hz - ss * az + 3 * ss * na * nz);
        out[3 * j]! += oy * bz - oz * by;
        out[3 * j + 1]! += oz * bx - ox * bz;
        out[3 * j + 2]! += ox * by - oy * bx;
      }
    }
  }
}

/**
 * The holes' spins as extra state of the integrator: its `state` is `world.chi` itself, so the
 * integrator writes each substep's trial spins where the forces read them, and the accepted
 * spins are simply the world's. The worker's spin system (src/sim/systems/spin) hands this to
 * the core as `SimSystem.rates`; a test hands it to `createIntegrator` as `extra`.
 */
export function spinRates(world: World, opts: SpinRateOptions = {}): RateSet {
  const weight = opts.weight ?? pnShare;
  return {
    state: world.chi,
    size: (w: World) => 3 * w.count,
    rate: (w: World, out: Float64Array) => spinRatesInto(w, out, weight),
  };
}

/**
 * The spin parts of the conserved energy of the pair i, j (without the pair weight): Kidder's
 * equations 2.7c and 2.7e,
 *   E_SO = (1 / r^3) L_N . (S + (dm / m) Delta),   E_SS = (1 / r^3)[3 (n . S1)(n . S2) - S1 . S2],
 * with S = S1 + S2, dm = m1 - m2, Delta = m (S2 / m2 - S1 / m1), so that
 * (dm / m) Delta = (m1 - m2)(m2 chi2 - m1 chi1).
 */
export function spinPairEnergy(world: World, i: number, j: number): number {
  const mi = activeMass(world, i);
  const mj = activeMass(world, j);
  const m = mi + mj;
  if (!(m > 0)) return 0;
  const chi = world.chi;
  const ax = chi[3 * i]!;
  const ay = chi[3 * i + 1]!;
  const az = chi[3 * i + 2]!;
  const bx = chi[3 * j]!;
  const by = chi[3 * j + 1]!;
  const bz = chi[3 * j + 2]!;
  if (ax === 0 && ay === 0 && az === 0 && bx === 0 && by === 0 && bz === 0) return 0;
  const pos = world.pos;
  const vel = world.vel;
  const x = pos[3 * i]! - pos[3 * j]!;
  const y = pos[3 * i + 1]! - pos[3 * j + 1]!;
  const z = pos[3 * i + 2]! - pos[3 * j + 2]!;
  const r2 = x * x + y * y + z * z;
  if (!(r2 > 0)) return 0;
  const r = Math.sqrt(r2);
  const vx = vel[3 * i]! - vel[3 * j]!;
  const vy = vel[3 * i + 1]! - vel[3 * j + 1]!;
  const vz = vel[3 * i + 2]! - vel[3 * j + 2]!;
  const mu = (mi * mj) / m;
  const lx = mu * (y * vz - z * vy);
  const ly = mu * (z * vx - x * vz);
  const lz = mu * (x * vy - y * vx);
  const mi2 = mi * mi;
  const mj2 = mj * mj;
  const dm = mi - mj;
  // S + (dm / m) Delta.
  const sx = mi2 * ax + mj2 * bx + dm * (mj * bx - mi * ax);
  const sy = mi2 * ay + mj2 * by + dm * (mj * by - mi * ay);
  const sz = mi2 * az + mj2 * bz + dm * (mj * bz - mi * az);
  const eso = (lx * sx + ly * sy + lz * sz) / (r2 * r);
  const na = (x * ax + y * ay + z * az) / r;
  const nb = (x * bx + y * by + z * bz) / r;
  const ess = (mi2 * mj2 * (3 * na * nb - (ax * bx + ay * by + az * bz))) / (r2 * r);
  return eso + ess;
}

/**
 * Adds `w` times the post-Newtonian corrections to the orbital angular momentum of the pair i, j
 * into out[k .. k + 2]: Kidder's equations 2.9b, 2.9c and 2.9d,
 *   L_PN  = L_N [ v^2 (1 - 3 eta) / 2 + (3 + eta) m / r ],
 *   L_SO  = (mu / m) [ (m / r) n x (n x (3 S + (dm / m) Delta)) - v x (v x (S + (dm / m) Delta)) / 2 ],
 *   L_2PN = L_N [ 3 (1 - 7 eta + 13 eta^2) v^4 / 8 - eta (2 + 5 eta)(m / r) rdot^2 / 2
 *               + (7 - 10 eta - 9 eta^2)(m / r) v^2 / 2 + (14 - 41 eta + 4 eta^2)(m / r)^2 / 4 ].
 * With L_N (which the caller has, as the sum of m x v) and the spins, J = L + S1 + S2 (2.8) is
 * conserved to second post-Newtonian order when radiation is left out. Does not allocate.
 */
export function addPairAngularMomentumPn(world: World, i: number, j: number, w: number, out: Float64Array, k: number): void {
  const mi = activeMass(world, i);
  const mj = activeMass(world, j);
  const m = mi + mj;
  if (!(m > 0) || !(w > 0)) return;
  const pos = world.pos;
  const vel = world.vel;
  const chi = world.chi;
  const x = pos[3 * i]! - pos[3 * j]!;
  const y = pos[3 * i + 1]! - pos[3 * j + 1]!;
  const z = pos[3 * i + 2]! - pos[3 * j + 2]!;
  const r2 = x * x + y * y + z * z;
  if (!(r2 > 0)) return;
  const r = Math.sqrt(r2);
  const vx = vel[3 * i]! - vel[3 * j]!;
  const vy = vel[3 * i + 1]! - vel[3 * j + 1]!;
  const vz = vel[3 * i + 2]! - vel[3 * j + 2]!;
  const nx = x / r;
  const ny = y / r;
  const nz = z / r;
  const v2 = vx * vx + vy * vy + vz * vz;
  const rdot = nx * vx + ny * vy + nz * vz;
  const mu = (mi * mj) / m;
  const eta = mu / m;
  const eta2 = eta * eta;
  const mr = m / r;
  const lx = mu * (y * vz - z * vy);
  const ly = mu * (z * vx - x * vz);
  const lz = mu * (x * vy - y * vx);
  const f = 0.5 * v2 * (1 - 3 * eta) + (3 + eta) * mr
    + 0.375 * (1 - 7 * eta + 13 * eta2) * v2 * v2 - 0.5 * eta * (2 + 5 * eta) * mr * rdot * rdot
    + 0.5 * (7 - 10 * eta - 9 * eta2) * mr * v2 + 0.25 * (14 - 41 * eta + 4 * eta2) * mr * mr;
  let cx = f * lx;
  let cy = f * ly;
  let cz = f * lz;
  const ax = chi[3 * i]!;
  const ay = chi[3 * i + 1]!;
  const az = chi[3 * i + 2]!;
  const bx = chi[3 * j]!;
  const by = chi[3 * j + 1]!;
  const bz = chi[3 * j + 2]!;
  if (ax !== 0 || ay !== 0 || az !== 0 || bx !== 0 || by !== 0 || bz !== 0) {
    const mi2 = mi * mi;
    const mj2 = mj * mj;
    const dm = mi - mj;
    // D = (dm / m) Delta; P = 3 S + D and Q = S + D.
    const dx = dm * (mj * bx - mi * ax);
    const dy = dm * (mj * by - mi * ay);
    const dz = dm * (mj * bz - mi * az);
    const sx = mi2 * ax + mj2 * bx;
    const sy = mi2 * ay + mj2 * by;
    const sz = mi2 * az + mj2 * bz;
    const px = 3 * sx + dx;
    const py = 3 * sy + dy;
    const pz = 3 * sz + dz;
    const qx = sx + dx;
    const qy = sy + dy;
    const qz = sz + dz;
    // a x (a x b) = a (a . b) - b (a . a).
    const np = nx * px + ny * py + nz * pz;
    const vq = vx * qx + vy * qy + vz * qz;
    const c = mu / m;
    cx += c * (mr * (nx * np - px) - 0.5 * (vx * vq - qx * v2));
    cy += c * (mr * (ny * np - py) - 0.5 * (vy * vq - qy * v2));
    cz += c * (mr * (nz * np - pz) - 0.5 * (vz * vq - qz * v2));
  }
  out[k]! += w * cx;
  out[k + 1]! += w * cy;
  out[k + 2]! += w * cz;
}

/**
 * The angular velocity of a circular orbit of separation `r` (harmonic coordinates) for spins
 * `chi1`, `chi2` and orbital axis `lhat`: Kidder's equation 4.5,
 *   r^2 omega^2 = (m / r) { 1 - (3 - eta)(m / r)
 *     - sum_i [ chi_i (L . s_i)(2 m_i^2 / m^2 + 3 eta) ] (m / r)^(3/2)
 *     + [ (6 + 41 eta / 4 + eta^2) - (3 / 2) eta chi1 chi2 ((s1 . s2) - 3 (L . s1)(L . s2)) ] (m / r)^2 }.
 * Exact for spins along the axis; with tilted spins the orbit is not quite circular, and this is
 * its average. Without spins it is `pnCircularOmega` (Blanchet's equation 373).
 */
export function spinCircularOmega(m1: number, m2: number, chi1: readonly [number, number, number], chi2: readonly [number, number, number], lhat: readonly [number, number, number], r: number): number {
  const m = m1 + m2;
  const eta = (m1 * m2) / (m * m);
  const g = m / r;
  const l1 = lhat[0] * chi1[0] + lhat[1] * chi1[1] + lhat[2] * chi1[2];
  const l2 = lhat[0] * chi2[0] + lhat[1] * chi2[1] + lhat[2] * chi2[2];
  const c12 = chi1[0] * chi2[0] + chi1[1] * chi2[1] + chi1[2] * chi2[2];
  const so = l1 * (2 * (m1 * m1) / (m * m) + 3 * eta) + l2 * (2 * (m2 * m2) / (m * m) + 3 * eta);
  const bracket = 1 - (3 - eta) * g - so * g * Math.sqrt(g) + (6 + 10.25 * eta + eta * eta - 1.5 * eta * (c12 - 3 * l1 * l2)) * g * g;
  return Math.sqrt(Math.max(0, (g * bracket) / (r * r)));
}

/**
 * Kidder's equation 2.14: with one body spinning, the orbital angular momentum and the spin both
 * turn about the total angular momentum J at omega_p = |J| (1 + 3 m / m_s) / (2 r^3), m_s the
 * spinning body's mass and m the total; derived from 2.11 to 2.13 with J = L_N + S to lowest order.
 */
export function simplePrecessionRate(m: number, spinningMass: number, jMagnitude: number, r: number): number {
  return (jMagnitude * (1 + (3 * m) / spinningMass)) / (2 * r * r * r);
}
