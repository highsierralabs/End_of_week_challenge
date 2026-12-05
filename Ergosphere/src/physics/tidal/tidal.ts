// When a star is pulled apart: the tidal radius, the penetration factor, the Hills mass with
// and without spin, how much of the star a pass removes, and the one-word fate of an encounter
// (architecture.md section 5.7).
//
// The one thing to know before changing anything: two different Hills masses are computed here
// and they do not agree at zero spin, on purpose. `hillsMass` is the plain definition the build
// uses to decide `swallowed-whole`: the Newtonian tidal radius equal to the horizon radius
// (1.1e8 solar masses for the Sun). `hillsMassRelativistic` is the published relativistic
// refinement, which uses a stricter criterion for "pulled apart" (twice the tide) on the last
// orbit that does not plunge; it gives 9.0e7 without spin and 7.2e8 at full spin. Both are
// labelled in the notes. All masses and lengths are sim units (G = c = 1, solar masses), so a
// hole's mass is its gravitational radius.
import { type KerrHole } from '../kerr/field';
import { horizonRadius, marginallyBoundRadius, type Sense } from '../kerr/radii';

/** What the tidal functions need to know about a star. Sim units. */
export interface TidalStar {
  readonly mass: number;
  readonly radius: number;
  /** 1.5: stirred by convection throughout, or a white dwarf. 3: a star like the Sun. */
  readonly polytrope: 1.5 | 3;
}

/**
 * The tidal radius r_t = R* (M / m*)^(1/3): where the hole's tide across the star equals the
 * star's own gravity at its surface (Hills 1975, Nature 254, 295, not opened for this build;
 * the expression as given by Guillochon and Ramirez-Ruiz 2013, arXiv:1206.2350, section 1, and
 * MacLeod, Guillochon and Ramirez-Ruiz 2012, arXiv:1206.2922, eq. 1). Zero for a star with no
 * mass or a hole with none.
 */
export function tidalRadius(holeMass: number, starMass: number, starRadius: number): number {
  if (!(holeMass > 0) || !(starMass > 0) || !(starRadius > 0)) return 0;
  return starRadius * Math.cbrt(holeMass / starMass);
}

/**
 * The penetration factor beta = r_t / r_p (Guillochon and Ramirez-Ruiz 2013, section 2.1):
 * above about 1 the pass is deep. Infinity for a periapsis of zero, zero when there is no tide.
 */
export function penetrationFactor(tidal: number, periapsis: number): number {
  if (!(tidal > 0)) return 0;
  return periapsis > 0 ? tidal / periapsis : Infinity;
}

/**
 * The Hills mass: the hole mass above which the star's tidal radius lies inside the horizon, so
 * that the star crosses the horizon whole and nothing is left outside to shine.
 *
 * Setting r_t = R* (M / m*)^(1/3) equal to the horizon radius r+ = M (1 + sqrt(1 - chi^2)) gives
 *   M = (R* / (1 + sqrt(1 - chi^2)))^(3/2) / sqrt(m*)
 * in sim units. Without spin that is Kesden's eq. 1 (Kesden 2012, arXiv:1109.6329): M =
 * (c^3 / sqrt(m*)) (R* / 2G)^(3/2), 1.1e8 solar masses for the Sun. With spin it is the same
 * Newtonian argument with the smaller horizon, a labelled approximation: see
 * `hillsMassRelativistic` for the published relativistic treatment.
 */
export function hillsMass(starMass: number, starRadius: number, chi = 0): number {
  if (!(starMass > 0) || !(starRadius > 0)) return 0;
  const c = Number.isFinite(chi) ? Math.min(1, Math.abs(chi)) : 0;
  return Math.pow(starRadius / (1 + Math.sqrt(1 - c * c)), 1.5) / Math.sqrt(starMass);
}

/**
 * The relativistic Hills mass for a star arriving in the hole's equatorial plane (Mummery 2024,
 * arXiv:2312.00557, eq. 64 with eta = 1):
 *   M = sqrt(5 R*^3 c^6 / (G^3 m*)) / (1 + sqrt(1 - chi))^3,
 * with chi positive for a star going round with the spin and negative against it.
 *
 * It is the mass at which the tidal stretch on the marginally bound orbit, the closest a star
 * falling from far away can pass without plunging, equals the star's surface gravity. The
 * stretch is the negative eigenvalue of the tidal tensor of Marck (1983) for an equatorial
 * orbit, -(2 M / r^3) (1 + 3 K / (2 r^2)) with K = (L_z - a E)^2 (Kesden 2012, eq. 9 and the
 * sentence after it; Mummery 2024, eq. 55). The denominator is the marginally bound radius
 * (1 + sqrt(1 - chi))^2 M to the power 3/2, taken from the Kerr module. The tests rebuild the
 * eigenvalue from the Kerr module's orbit and find the same mass.
 *
 * Mummery's eq. 70 is this at chi = 0: sqrt(5/64) of the scale, 9.0e7 solar masses for the Sun,
 * against 1.1e8 from `hillsMass`, because the criterion here carries the factor 2 of the radial
 * tide. At full spin it is 7.2e8 (Kesden's abstract: about 7e8). Approximations, as the paper
 * says: the star's structure, rotation and partial stripping are all folded into eta = 1, and
 * at spins above about 0.92 an inclined orbit can raise the limit by up to a factor 1.48.
 */
export function hillsMassRelativistic(starMass: number, starRadius: number, chi = 0, sense: Sense = 1): number {
  if (!(starMass > 0) || !(starRadius > 0)) return 0;
  const c = Number.isFinite(chi) ? Math.min(1, Math.max(-1, chi)) : 0;
  // A unit hole: its marginally bound radius is the published (1 + sqrt(1 - chi))^2.
  const rmb = marginallyBoundRadius({ mass: 1, a: c }, sense);
  return Math.sqrt((5 * starRadius * starRadius * starRadius) / starMass) / Math.pow(rmb, 1.5);
}

/**
 * The penetration factors that bound a partial disruption, from the hydrodynamical simulations
 * of Guillochon and Ramirez-Ruiz (2013, arXiv:1206.2350): `onset` is the weakest pass in which
 * they saw any mass leave the star (section 2.1: under 1e-6 solar masses was lost at 0.45 for
 * gamma = 5/3 and at 0.5 for gamma = 4/3, the next passes below their grids, which start at 0.5
 * and 0.6), `full` is their beta_d, from which no bound remnant is left (section 3.1: 0.9 for
 * gamma = 5/3, 1.85 for gamma = 4/3). Their gamma = 5/3 star is the n = 1.5 polytrope and
 * gamma = 4/3 the n = 3 one. Parabolic orbits, Newtonian gravity, a hole of 1e6 solar masses.
 */
export const BETA_THRESHOLDS: Readonly<Record<'1.5' | '3', { readonly onset: number; readonly full: number }>> = {
  '1.5': { onset: 0.5, full: 0.9 },
  '3': { onset: 0.6, full: 1.85 },
};

/** The thresholds for a polytropic index: n = 3 for 3, n = 1.5 for anything else. */
export function betaThresholds(polytrope: number): { readonly onset: number; readonly full: number } {
  return polytrope === 3 ? BETA_THRESHOLDS['3'] : BETA_THRESHOLDS['1.5'];
}

/**
 * The fraction of the star's mass that a pass of penetration factor `beta` removes: the fits
 * C_gamma of Guillochon and Ramirez-Ruiz (2013, arXiv:1206.2350 version 3, eqs. A3, A9 and A10):
 *   C_5/3 = exp[(3.1647 - 6.3777 b + 3.1797 b^2) / (1 - 3.4137 b + 2.4616 b^2)],  0.5 <= b <= 0.9
 *   C_4/3 = exp[(12.996 - 31.149 b + 12.865 b^2) / (1 - 5.3232 b + 6.4262 b^2)],  0.6 <= b <= 1.85
 * Zero below the range and one above it. About half of what is removed stays bound to the hole.
 * A fit to simulations of parabolic passes by a hole of 1e6 solar masses; about, not exactly.
 */
export function massLossFraction(beta: number, polytrope: number): number {
  const { onset, full } = betaThresholds(polytrope);
  if (!(beta >= onset)) return 0;
  if (beta >= full) return 1;
  const b = beta;
  const exponent = polytrope === 3
    ? (12.996 - 31.149 * b + 12.865 * b * b) / (1 - 5.3232 * b + 6.4262 * b * b)
    : (3.1647 - 6.3777 * b + 3.1797 * b * b) / (1 - 3.4137 * b + 2.4616 * b * b);
  return Math.min(1, Math.max(0, Math.exp(exponent)));
}

/**
 * Rev 4 (visitor QA, 2026-12-05): the hole must outweigh the star at least this many times for the
 * encounter to be a tidal disruption at all. Everything in this file treats the hole as fixed and
 * the star as a small body in its field: r_t = R* (M / m*)^(1/3) compares the hole's tide across
 * the star with the star's own gravity in the star's frame, and the debris energies are measured
 * about a hole that does not move. Neither holds for comparable masses. The two bodies orbit
 * their common centre, which lies a fraction m* / (M + m*) of the way from the hole to the star (a
 * tenth at m* = M / 10, over 9 percent of their separation); at M / m* = 10 the tidal radius is only
 * 2.15 R*, so the star's own size is no longer small against the distance at which it comes apart,
 * and for m* > M a hole a few kilometres across meets a star a million kilometres across: the hole
 * falls into the star, it does not tear it into a stream. The ratio 10 is the same one this build
 * already uses for a star pulled apart by a heavier star (T22's `HEAVY_RATIO`), so one rule
 * decides both. It is a choice where the approximation is fair, not a published sharp limit: no
 * paper giving one was opened for this build (simulations of stars torn apart by holes of a few to
 * a few tens of solar masses exist; their mass ratios and findings are not checked here).
 */
export const TIDAL_MASS_RATIO_MIN = 10;

/** True when a hole of `holeMass` is heavy enough against `starMass` for `fate` and the tidal radius to apply (TIDAL_MASS_RATIO_MIN). */
export function tidalApplies(holeMass: number, starMass: number): boolean {
  return holeMass > 0 && starMass > 0 && holeMass >= TIDAL_MASS_RATIO_MIN * starMass;
}

/** What becomes of a star on one pass. */
export const FATES = ['untouched', 'partial', 'disrupted', 'swallowed-whole'] as const;
export type Fate = (typeof FATES)[number];

/**
 * The fate of a star whose orbit about a hole has the given periapsis.
 *
 * - The orbit plunges when its periapsis is inside the marginally bound radius, the smallest
 *   periapsis an orbit from far away can have (Bardeen, Press and Teukolsky 1972, eq. 2.19; 4M
 *   without spin). A plunging star whose tidal radius is inside the horizon is
 *   `swallowed-whole` (Hills 1975; the criterion of `hillsMass`); one whose tidal radius is
 *   outside is torn on the way in: `disrupted`.
 * - Otherwise the penetration factor decides, with the thresholds of `betaThresholds`:
 *   `untouched` below the onset of mass loss, `partial` up to the full-disruption value,
 *   `disrupted` from there.
 *
 * `periapsis` is the closest approach of the real orbit as a radius in sim units (pass 0 for an
 * orbit known to plunge), not the periapsis of a Newtonian orbit with the same angular
 * momentum, which is about twice as large near the limit. `sense` is the direction of the orbit
 * about the hole's spin axis (+1 with the spin) and matters only for a spinning hole.
 *
 * Approximate throughout: the thresholds are for parabolic orbits and Newtonian tides, and a
 * giant, whose dense core no single polytrope describes, in truth always keeps its core
 * (MacLeod, Guillochon and Ramirez-Ruiz 2012).
 *
 * `plunges`, when given, is what an integration of the real orbit found: true when it reached
 * the horizon, false when it turned round at `periapsis`. It replaces the marginally-bound test,
 * which holds only for orbits that come from rest far away: an unbound orbit (energy above its
 * rest mass) can turn round inside that radius (Rev 2, 2026-12-05: a unit hole and a body at
 * x = 8, v = (-0.6547, 0.5770, 0) turns at 3.5 M and was called swallowed).
 */
export function fate(star: TidalStar, hole: KerrHole, periapsis: number, sense: Sense = 1, plunges?: boolean): Fate {
  const rt = tidalRadius(hole.mass, star.mass, star.radius);
  if (!(rt > 0)) return 'untouched';
  const rp = periapsis > 0 ? periapsis : 0;
  const plunge = plunges === undefined ? rp <= marginallyBoundRadius(hole, sense) : plunges || !(rp > 0);
  if (plunge) return rt > horizonRadius(hole) ? 'disrupted' : 'swallowed-whole';
  const beta = rt / rp;
  const { onset, full } = betaThresholds(star.polytrope);
  if (beta < onset) return 'untouched';
  return beta < full ? 'partial' : 'disrupted';
}
