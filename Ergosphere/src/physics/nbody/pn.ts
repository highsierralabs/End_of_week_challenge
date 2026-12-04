// Law 3 of architecture.md section 5.5: the post-Newtonian corrections to the gravity of a pair,
// at first order (1PN: perihelion advance) and at order two and a half (2.5PN: the loss of
// orbital energy to gravitational waves). Coefficients are from Blanchet, "Post-Newtonian theory
// for gravitational waves", Living Rev. Relativ. (arXiv:1310.1528, the 2024 revision v6), the
// section on the equations of motion in the centre-of-mass frame: equation numbers below are
// that revision's.
//
// The one thing to know before changing anything: this force adds only the corrections. The
// Newtonian "1" of Blanchet's equation 357 is newton.ts. The formula is for the relative
// acceleration of a pair in its own centre-of-mass frame, in harmonic coordinates; here it is
// used pair by pair with plain differences of position and velocity, and shared between the two
// bodies in the ratio of their masses, so that the pair's Newtonian momentum does not change.
// That is exact for an isolated pair at rest and an approximation otherwise (notes.ts says so).
import { type World } from '../../contracts/sim';
import { type Force } from './ias15';
import { pnShare, type ShareRule } from './weights';

export interface PnOptions {
  /** The 1PN terms. Default on. */
  readonly conservative?: boolean;
  /** The 2.5PN radiation-reaction terms. Default on. */
  readonly radiation?: boolean;
  /**
   * Replaces the contract's `lawWeights` rule for the weight of a pair. Only tests use it, to
   * study one law at a separation where the rule would have chosen another.
   */
  readonly weight?: ShareRule;
}

/**
 * The 1PN part of the conserved energy of a pair per unit reduced mass, in its centre-of-mass
 * frame: what the Lagrangian of Blanchet's equation 366b gives (terms of fourth degree in the
 * velocity count three times, of second degree once, the potential term changes sign).
 * `m` is the total mass, `nu` the symmetric mass ratio, `r` the separation, `v2` the square of
 * the relative speed and `rdot` the radial part of the relative velocity.
 */
export function pairEnergy1pn(m: number, nu: number, r: number, v2: number, rdot: number): number {
  const mr = m / r;
  return 0.375 * (1 - 3 * nu) * v2 * v2 + 0.5 * mr * ((3 + nu) * v2 + nu * rdot * rdot) + 0.5 * mr * mr;
}

/** The post-Newtonian pair terms, each pair weighted by the `pn` share of `lawWeights`. */
export function pnPairs(opts: PnOptions = {}): Force {
  const conservative = opts.conservative ?? true;
  const radiation = opts.radiation ?? true;
  const weight = opts.weight ?? pnShare;
  return {
    accel(world: World, out: Float64Array): void {
      const n = world.count;
      const pos = world.pos;
      const vel = world.vel;
      const mass = world.mass;
      const meta = world.meta;
      for (let i = 0; i < n; i++) {
        const mi = mass[i]!;
        const ki = meta[i]!.kind;
        for (let j = i + 1; j < n; j++) {
          const mj = mass[j]!;
          const m = mi + mj;
          if (!(m > 0)) continue;
          // Blanchet's x = y1 - y2 and v = v1 - v2, with body 1 = i.
          const x = pos[3 * i]! - pos[3 * j]!;
          const y = pos[3 * i + 1]! - pos[3 * j + 1]!;
          const z = pos[3 * i + 2]! - pos[3 * j + 2]!;
          const r2 = x * x + y * y + z * z;
          if (!(r2 > 0)) continue;
          const r = Math.sqrt(r2);
          const w = weight(mi, ki, mj, meta[j]!.kind, r);
          if (!(w > 0)) continue;
          const vx = vel[3 * i]! - vel[3 * j]!;
          const vy = vel[3 * i + 1]! - vel[3 * j + 1]!;
          const vz = vel[3 * i + 2]! - vel[3 * j + 2]!;
          const v2 = vx * vx + vy * vy + vz * vz;
          const nx = x / r;
          const ny = y / r;
          const nz = z / r;
          const rdot = nx * vx + ny * vy + nz * vz;
          const nu = (mi * mj) / (m * m);
          const mr = m / r;
          let a = 0;
          let b = 0;
          if (conservative) {
            // Equation 358a: A_1PN = -3 rdot^2 nu / 2 + v^2 + 3 nu v^2 - (m / r)(4 + 2 nu).
            a += -1.5 * nu * rdot * rdot + (1 + 3 * nu) * v2 - mr * (4 + 2 * nu);
            // Equation 359a: B_1PN = -4 rdot + 2 rdot nu.
            b += -(4 - 2 * nu) * rdot;
          }
          if (radiation) {
            // Equation 358c: A_2.5PN = (8 m nu / 5 r) rdot (-(17/3) m / r - 3 v^2).
            a += 1.6 * nu * mr * rdot * (-(17 / 3) * mr - 3 * v2);
            // Equation 359c: B_2.5PN = (8 m nu / 5 r)(3 m / r + v^2).
            b += 1.6 * nu * mr * (3 * mr + v2);
          }
          // Equation 357 without its Newtonian term: a = -(m / r^2)(A n + B v).
          const s = -(w * m) / r2;
          const ax = s * (a * nx + b * vx);
          const ay = s * (a * ny + b * vy);
          const az = s * (a * nz + b * vz);
          // Two points almost on top of each other overflow the series; add nothing rather than a NaN.
          if (!Number.isFinite(ax + ay + az)) continue;
          const fi = mj / m;
          const fj = mi / m;
          out[3 * i]! += fi * ax;
          out[3 * i + 1]! += fi * ay;
          out[3 * i + 2]! += fi * az;
          out[3 * j]! -= fj * ax;
          out[3 * j + 1]! -= fj * ay;
          out[3 * j + 2]! -= fj * az;
        }
      }
    },
  };
}
