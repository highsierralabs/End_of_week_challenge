// Law 3 of architecture.md section 5.5: the post-Newtonian corrections to the gravity of a pair.
// The orders that conserve energy, first (1PN: perihelion advance) and second (2PN), and the
// orders that take energy out of the orbit as gravitational waves, two and a half (2.5PN) and
// three and a half (3.5PN). Coefficients are from Blanchet, "Post-Newtonian theory for
// gravitational waves", Living Rev. Relativ. (arXiv:1310.1528, the 2024 revision v6), the
// section on the equations of motion in the centre-of-mass frame: equation numbers below are
// that revision's. Rev 6 adds the terms that depend on the bodies' spins, spin-orbit and
// spin-spin, from Kidder 1995 (his equations 2.2c and 2.2e; spin.ts has the matching spin
// precession and conserved quantities).
//
// The one thing to know before changing anything: this force adds only the corrections. The
// Newtonian "1" of Blanchet's equation 357 is newton.ts. The formula is for the relative
// acceleration of a pair in its own centre-of-mass frame, in harmonic coordinates; here it is
// used pair by pair with plain differences of position and velocity, and shared between the two
// bodies in the ratio of their masses, so that the pair's Newtonian momentum does not change.
// That is exact for an isolated pair at rest and an approximation otherwise (notes.ts says so).
import { smoothstep } from '../../contracts/math';
import { type World } from '../../contracts/sim';
import { type Force } from './ias15';
import { activeMass, pnShare, type ShareRule } from './weights';

/**
 * The 3.5PN terms have full weight while both m / r and v^2 are below the first number (a
 * separation above 12 total masses) and none once either is above the second (8 total masses).
 */
const FADE_FROM = 1 / 12;
const FADE_TO = 1 / 8;

export interface PnOptions {
  /** The terms that conserve energy: 1PN, and 2PN unless `higher` is off. Default on. */
  readonly conservative?: boolean;
  /** The radiation-reaction terms: 2.5PN, and 3.5PN unless `higher` is off. Default on. */
  readonly radiation?: boolean;
  /**
   * The next order of each kind (2PN and 3.5PN), added in Rev 2. Default on; off gives the
   * first version's 1PN and 2.5PN alone, which tests of the lowest-order formulas use.
   */
  readonly higher?: boolean;
  /**
   * The spin-orbit (effectively 1.5PN) and spin-spin (2PN) terms of Kidder 1995, added in Rev 6.
   * Default on. They act only where a body of the pair has a spin (`world.chi`), and they are
   * conservative: they turn the orbit's plane but take no energy out. The spins themselves turn
   * only when `spinRates` (spin.ts) is integrated along, as the worker's spin system does.
   */
  readonly spins?: boolean;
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

/**
 * The angular velocity of the circular orbit of radius `r` (harmonic coordinates) of a pair of
 * total mass `m` and symmetric mass ratio `nu`, to second post-Newtonian order: Blanchet's
 * equation 373, Omega^2 = (m / r^3)(1 + (-3 + nu) gamma + (6 + 41 nu / 4 + nu^2) gamma^2) with
 * gamma = m / r. A pair started with the Newtonian speed instead is on an eccentric orbit.
 */
export function pnCircularOmega(m: number, nu: number, r: number): number {
  const gamma = m / r;
  return Math.sqrt(Math.max(0, (m / (r * r * r)) * (1 + (-3 + nu) * gamma + (6 + 10.25 * nu + nu * nu) * gamma * gamma)));
}

/** The post-Newtonian pair terms, each pair weighted by the `pn` share of `lawWeights`. */
export function pnPairs(opts: PnOptions = {}): Force {
  const conservative = opts.conservative ?? true;
  const radiation = opts.radiation ?? true;
  const higher = opts.higher ?? true;
  // The spin terms are conservative: they go with the other conservative terms.
  const spins = (opts.spins ?? true) && conservative;
  const weight = opts.weight ?? pnShare;
  return {
    accel(world: World, out: Float64Array): void {
      const n = world.count;
      const pos = world.pos;
      const vel = world.vel;
      const chi = world.chi;
      const meta = world.meta;
      for (let i = 0; i < n; i++) {
        // Active masses (Rev 5 of plan T07): with a probe in the pair nu = 0 and the probe takes
        // the whole correction, the test-body limit; the other body takes none.
        const mi = activeMass(world, i);
        const ki = meta[i]!.kind;
        for (let j = i + 1; j < n; j++) {
          const mj = activeMass(world, j);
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
          const nu2 = nu * nu;
          const rdot2 = rdot * rdot;
          const mr = m / r;
          let a = 0;
          let b = 0;
          if (conservative) {
            // Equation 358a: A_1PN = -3 rdot^2 nu / 2 + v^2 + 3 nu v^2 - (m / r)(4 + 2 nu).
            a += -1.5 * nu * rdot * rdot + (1 + 3 * nu) * v2 - mr * (4 + 2 * nu);
            // Equation 359a: B_1PN = -4 rdot + 2 rdot nu.
            b += -(4 - 2 * nu) * rdot;
            if (higher) {
              // Equation 358b: A_2PN = 15 rdot^4 nu / 8 - 45 rdot^4 nu^2 / 8 - 9 rdot^2 nu v^2 / 2
              //   + 6 rdot^2 nu^2 v^2 + 3 nu v^4 - 4 nu^2 v^4
              //   + (m / r)(-2 rdot^2 - 25 rdot^2 nu - 2 rdot^2 nu^2 - 13 nu v^2 / 2 + 2 nu^2 v^2)
              //   + (m / r)^2 (9 + 87 nu / 4).
              a += rdot2 * rdot2 * (1.875 * nu - 5.625 * nu2) + rdot2 * v2 * (-4.5 * nu + 6 * nu2) + v2 * v2 * (3 * nu - 4 * nu2)
                + mr * (rdot2 * (-2 - 25 * nu - 2 * nu2) + v2 * (-6.5 * nu + 2 * nu2))
                + mr * mr * (9 + 21.75 * nu);
              // Equation 359b: B_2PN = 9 rdot^3 nu / 2 + 3 rdot^3 nu^2 - 15 rdot nu v^2 / 2
              //   - 2 rdot nu^2 v^2 + (m / r)(2 rdot + 41 rdot nu / 2 + 4 rdot nu^2).
              b += rdot * (rdot2 * (4.5 * nu + 3 * nu2) + v2 * (-7.5 * nu - 2 * nu2) + mr * (2 + 20.5 * nu + 4 * nu2));
            }
          }
          if (radiation) {
            // Equation 358c: A_2.5PN = (8 m nu / 5 r) rdot (-(17/3) m / r - 3 v^2).
            a += 1.6 * nu * mr * rdot * (-(17 / 3) * mr - 3 * v2);
            // Equation 359c: B_2.5PN = (8 m nu / 5 r)(3 m / r + v^2).
            b += 1.6 * nu * mr * (3 * mr + v2);
            // The 3.5PN terms are a correction of relative size about -6 m / r to the 2.5PN ones
            // (Blanchet's equation 372a), so close in, or at high speed, they overturn them: the
            // radiation reaction changes sign and pumps the orbit instead of draining it
            // (measured: a circular pair of equal masses stops spiralling in at 6.1 M and flies
            // apart). Our choice: they are faded out as the larger of m / r and v^2 goes from
            // FADE_FROM to FADE_TO, so that inside about 8 M the drag is the 2.5PN one, which
            // never changes sign.
            const size = mr > v2 ? mr : v2;
            const keep = higher ? 1 - smoothstep(FADE_FROM, FADE_TO, size) : 0;
            if (keep > 0) {
              // Equation 358e: A_3.5PN = (m nu / r) rdot [(m / r)^2 (3956/35 + 184 nu / 5)
              //   + (m / r) v^2 (692/35 - 724 nu / 15) + v^4 (366/35 + 12 nu)
              //   + (m / r) rdot^2 (294/5 + 376 nu / 5) - v^2 rdot^2 (114 + 12 nu) + 112 rdot^4].
              a += keep * nu * mr * rdot * (mr * mr * (3956 / 35 + 36.8 * nu) + mr * v2 * (692 / 35 - (724 / 15) * nu) + v2 * v2 * (366 / 35 + 12 * nu)
                + mr * rdot2 * (58.8 + 75.2 * nu) - v2 * rdot2 * (114 + 12 * nu) + 112 * rdot2 * rdot2);
              // Equation 359e: B_3.5PN = (m nu / r) [(m / r)^2 (-1060/21 - 104 nu / 5)
              //   + (m / r) v^2 (164/21 + 148 nu / 5) + v^4 (-626/35 - 12 nu / 5)
              //   + (m / r) rdot^2 (-82/3 - 848 nu / 15) + v^2 rdot^2 (678/5 + 12 nu / 5) - 120 rdot^4].
              b += keep * nu * mr * (mr * mr * (-1060 / 21 - 20.8 * nu) + mr * v2 * (164 / 21 + 29.6 * nu) + v2 * v2 * (-626 / 35 - 2.4 * nu)
                + mr * rdot2 * (-82 / 3 - (848 / 15) * nu) + v2 * rdot2 * (135.6 + 2.4 * nu) - 120 * rdot2 * rdot2);
              // The "tail" of the waves (a 4PN effect: waves scattered by the pair's own field
              // return and add to the drag). In general it is an integral over the orbit's
              // past; for a circular orbit it reduces to a factor 4 pi (m / r)^(3/2) on the
              // 2.5PN drag (Blanchet's equation 371). Our choice: that circular form is used for
              // every orbit, with the same fading. It is 3.6 percent at 50 M and nothing far out.
              b += keep * 1.6 * nu * mr * (3 * mr + v2) * 4 * Math.PI * mr * Math.sqrt(mr);
            }
          }
          // Equation 357 without its Newtonian term: a = -(m / r^2)(A n + B v).
          const s = -(w * m) / r2;
          let ax = s * (a * nx + b * vx);
          let ay = s * (a * ny + b * vy);
          let az = s * (a * nz + b * vz);
          if (spins) {
            const c1x = chi[3 * i]!;
            const c1y = chi[3 * i + 1]!;
            const c1z = chi[3 * i + 2]!;
            const c2x = chi[3 * j]!;
            const c2y = chi[3 * j + 1]!;
            const c2z = chi[3 * j + 2]!;
            if (c1x !== 0 || c1y !== 0 || c1z !== 0 || c2x !== 0 || c2y !== 0 || c2z !== 0) {
              // Rev 6. Kidder 1995 (Phys. Rev. D 52, 821; arXiv:gr-qc/9506022), equation 2.2c, the
              // spin-orbit acceleration for the covariant spin supplementary condition, harmonic
              // coordinates:
              //   a_SO = (1 / r^3) { 6 n [(n x v) . (2 S + D)] - v x (7 S + 3 D) + 3 rdot n x (3 S + D) }
              // with S = S1 + S2, S_A = chi_A m_A^2, and D = (dm / m) Delta = (m1 - m2)(m2 chi2 - m1 chi1)
              // (Delta = m (S2 / m2 - S1 / m1), dm = m1 - m2, after his 2.2f).
              const mi2 = mi * mi;
              const mj2 = mj * mj;
              const dm = mi - mj;
              const sx = mi2 * c1x + mj2 * c2x;
              const sy = mi2 * c1y + mj2 * c2y;
              const sz = mi2 * c1z + mj2 * c2z;
              const dx = dm * (mj * c2x - mi * c1x);
              const dy = dm * (mj * c2y - mi * c1y);
              const dz = dm * (mj * c2z - mi * c1z);
              // n x v.
              const hx = ny * vz - nz * vy;
              const hy = nz * vx - nx * vz;
              const hz = nx * vy - ny * vx;
              const first = 6 * (hx * (2 * sx + dx) + hy * (2 * sy + dy) + hz * (2 * sz + dz));
              const px = 7 * sx + 3 * dx;
              const py = 7 * sy + 3 * dy;
              const pz = 7 * sz + 3 * dz;
              const qx = 3 * sx + dx;
              const qy = 3 * sy + dy;
              const qz = 3 * sz + dz;
              const inv3 = w / (r2 * r);
              ax += inv3 * (first * nx - (vy * pz - vz * py) + 3 * rdot * (ny * qz - nz * qy));
              ay += inv3 * (first * ny - (vz * px - vx * pz) + 3 * rdot * (nz * qx - nx * qz));
              az += inv3 * (first * nz - (vx * py - vy * px) + 3 * rdot * (nx * qy - ny * qx));
              // Equation 2.2e, the spin-spin acceleration:
              //   a_SS = -(3 / (mu r^4)) { n (S1 . S2) + S1 (n . S2) + S2 (n . S1) - 5 n (n . S1)(n . S2) },
              // which with S_A = chi_A m_A^2 and mu = m1 m2 / m is -(3 m m1 m2 / r^4) times the same in chi.
              const n1 = nx * c1x + ny * c1y + nz * c1z;
              const n2 = nx * c2x + ny * c2y + nz * c2z;
              const c12 = c1x * c2x + c1y * c2y + c1z * c2z;
              const kss = -(3 * w * m * mi * mj) / (r2 * r2);
              const radial = c12 - 5 * n1 * n2;
              ax += kss * (radial * nx + c1x * n2 + c2x * n1);
              ay += kss * (radial * ny + c1y * n2 + c2y * n1);
              az += kss * (radial * nz + c1z * n2 + c2z * n1);
            }
          }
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
