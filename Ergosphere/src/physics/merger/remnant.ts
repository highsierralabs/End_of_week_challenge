// What two black holes become: the mass, spin and kick of the remnant from fits to
// numerical-relativity simulations (architecture.md section 5.6). Final spin: Hofmann, Barausse
// and Rezzolla (2016, ApJ 825, L19; arXiv:1605.01938). Radiated energy: Barausse, Morozova and
// Rezzolla (2012, ApJ 758, 63; arXiv:1206.3803). Kick: recoil.ts.
//
// The one thing to know before changing anything: both papers number the holes so that hole 1
// is the heavier (q = M2/M1 <= 1), and every angle is taken from the orbital angular momentum.
// `remnant` accepts the holes in either order and swaps them inside. The fits are for pairs
// that spiral together on nearly circular orbits; a head-on or unbound meeting is outside them
// and is flagged, not refused.
import { cross, dot, norm, normalize, scale, type Vec3 } from '../../contracts/math';
import { SPIN_MAX, type RemnantInfo } from '../../contracts/physics';
import { kerrHole } from '../kerr/field';
import { iscoRadius } from '../kerr/radii';
import { recoil, type Recoil } from './recoil';

/** Position and velocity of hole 1 relative to hole 2, sim units. */
export interface PairOrbit {
  readonly pos: Vec3;
  readonly vel: Vec3;
}

/**
 * Hofmann, Barausse and Rezzolla 2016, table 1, top block (n_M = 1, n_J = 2), the set the paper
 * calls the best choice "to avoid overfitting": k01, k02, k10, k11, k12 and xi.
 */
const K01 = -1.2019;
const K02 = -1.20764;
const K10 = 3.79245;
const K11 = 1.18385;
const K12 = 4.90494;
const XI = 0.41616;
/**
 * The spin of the remnant of two equal holes without spin, 0.68646 +- 0.00004, which the paper
 * imposes on its fit (its equation 11, from Scheel et al. 2009).
 */
export const EQUAL_MASS_FINAL_SPIN = 0.68646;
/** k00 is not in the table: equation 11 fixes it, sqrt(3)/2 + k00/16 + k10/64 = 0.68646. The paper quotes the result as "about -3.82". */
const K00 = 16 * (EQUAL_MASS_FINAL_SPIN - Math.sqrt(3) / 2 - K10 / 64);
/** The paper's correction to the two angles from the orbit's axis for spins that are not parallel to it (after its equation 18): Theta -> Theta + 0.024 sin Theta. */
const EPSILON_BETA = 0.024;

/** Barausse, Morozova and Rezzolla 2012, equation 12: p0 = 0.04827 +- 0.00039, p1 = 0.01707 +- 0.00032. */
const P0 = 0.04827;
const P1 = 0.01707;

/**
 * Where this build flags a result as outside what the fits were made on (our choice of
 * thresholds, from what the papers say):
 * - mass ratio below 1/4: the simulations behind the kick's mass term cover "q = 1.0 to
 *   q = 0.253" (Gonzalez et al. 2007, arXiv:gr-qc/0610154). The spin and mass fits state no
 *   range; they are built to be exact for a vanishing mass ratio and are extrapolated between.
 * - spin above 0.95: Barausse, Morozova and Rezzolla note their formula gives 9.95 percent
 *   radiated for two aligned maximal spins where a simulation at spin 0.97 found 10.95.
 */
export const CALIBRATED_MASS_RATIO_MIN = 0.25;
export const CALIBRATED_SPIN_MAX = 0.95;

const clamp1 = (x: number): number => Math.min(1, Math.max(-1, x));

/** Radius of the innermost stable circular orbit of a unit-mass hole of spin `a`, negative for an orbit against the spin: plan T02's formula. */
function rIsco(a: number): number {
  return iscoRadius(kerrHole(1, clamp1(a)), 1);
}

/** Energy per unit mass of a particle on that orbit: sqrt(1 - 2 / (3 r_ISCO)) (Hofmann et al. equation 2; Barausse et al. equation 2). */
export function iscoEnergy(a: number): number {
  return Math.sqrt(Math.max(0, 1 - 2 / (3 * rIsco(a))));
}

/** Its angular momentum per unit mass: (2 / (3 sqrt 3)) (1 + 2 sqrt(3 r_ISCO - 2)) (Hofmann et al. equation 3). */
export function iscoAngularMomentum(a: number): number {
  return (2 / (3 * Math.sqrt(3))) * (1 + 2 * Math.sqrt(Math.max(0, 3 * rIsco(a) - 2)));
}

interface Ordered {
  /** m2/m1 with hole 1 the heavier. */
  readonly q: number;
  readonly nu: number;
  /** Spin magnitudes and the cosines of their angles from the orbit's axis. */
  readonly a1: number;
  readonly a2: number;
  readonly cosBeta: number;
  readonly cosGamma: number;
  /** Cosine of the angle between the two spins. */
  readonly cosAlpha: number;
}

function ordered(m1: number, m2: number, chi1: Vec3, chi2: Vec3, lHat: Vec3): Ordered {
  const swap = m2 > m1;
  const q = swap ? m1 / m2 : m2 / m1;
  const big = swap ? chi2 : chi1;
  const small = swap ? chi1 : chi2;
  const a1 = Math.min(norm(big), 1);
  const a2 = Math.min(norm(small), 1);
  const l = normalize(lHat);
  return {
    q,
    nu: q / ((1 + q) * (1 + q)),
    a1,
    a2,
    cosBeta: a1 > 0 ? clamp1(dot(big, l) / norm(big)) : 1,
    cosGamma: a2 > 0 ? clamp1(dot(small, l) / norm(small)) : 1,
    cosAlpha: a1 > 0 && a2 > 0 ? clamp1(dot(big, small) / (norm(big) * norm(small))) : 1,
  };
}

/** cos(Theta + epsilon sin Theta) from cos Theta: the paper's adjusted angle (equation 18, second form). */
function adjustedCos(cosTheta: number): number {
  const theta = Math.acos(clamp1(cosTheta));
  return Math.cos(theta + EPSILON_BETA * Math.sin(theta));
}

/**
 * Magnitude of the dimensionless spin of the remnant (Hofmann, Barausse and Rezzolla 2016,
 * equations 13 to 16):
 *   a_tot = (a1 cos beta + a2 q^2 cos gamma) / (1+q)^2,
 *   a_eff = a_tot + xi nu (a1 cos beta + a2 cos gamma),
 *   |l| = | L_ISCO(a_eff) - 2 a_tot (E_ISCO(a_eff) - 1) + sum k_ij nu^(1+i) a_eff^j |,
 *   a_fin = sqrt(a1^2 + a2^2 q^4 + 2 a1 a2 q^2 cos alpha
 *                + 2 (a1 cos beta + a2 q^2 cos gamma) |l| q + l^2 q^2) / (1+q)^2,
 * with beta and gamma the angles of the two spins from the orbital angular momentum (adjusted
 * as the paper recommends) and alpha the angle between the spins. `lHat` is the direction of
 * the orbital angular momentum. Not clamped: the caller holds it to the build's spin limit.
 *
 * `orbit` (Rev 3, our choice), when given, is the orbital angular momentum the pair really has,
 * `l` = L / (m1 m2) = |r x v| / M, the same normalisation as the fit's |l| (its equation 13
 * reads a_fin M^2 = |S1 + S2 + l m1 m2| at the paper's order), and `circular` = sqrt(r / M), the
 * value of that quantity for a Newtonian circular orbit at the same separation. The fit's |l| is
 * the angular momentum a quasi-circular inspiral still has when it plunges, and a pair that meets
 * with less cannot give the remnant more: |l| is replaced by
 *   min(|l|, l k),   k = max(1, |l| / circular).
 * In the head-on limit (l = 0) that leaves S1 + S2, and with no spins a remnant without spin, as
 * the symmetry of a head-on collision requires (axisymmetric about the line of approach, so no
 * angular momentum can be radiated or kept). Between the limits the spin rises continuously and
 * monotonically with l, as J / M^2 = nu |r x v| / M for small L when k = 1: angular momentum
 * conserved and none radiated, which overestimates the spin of grazing fast encounters that
 * radiate much of theirs (the notes say so). The factor k keeps a quasi-circular pair at the fit
 * (l about equal to `circular` gives l k >= |l|) even where the fit's |l| exceeds the Newtonian
 * circular value, as for a light hole falling against a fast spin, where the Newtonian
 * |r x v| understates the relativistic angular momentum; it can make the small-L spin too large
 * by at most that same ratio, below 1.25 at a hand-over at 12 M.
 */
export function finalSpin(m1: number, m2: number, chi1: Vec3, chi2: Vec3, lHat: Vec3, orbit?: { readonly l: number; readonly circular: number }): number {
  if (!(m1 > 0) || !(m2 > 0)) return m1 > 0 ? Math.min(norm(chi1), 1) : m2 > 0 ? Math.min(norm(chi2), 1) : 0;
  const o = ordered(m1, m2, chi1, chi2, lHat);
  const { q, nu, a1, a2 } = o;
  const cb = adjustedCos(o.cosBeta);
  const cg = adjustedCos(o.cosGamma);
  const onePlusQ2 = (1 + q) * (1 + q);
  const aTot = (a1 * cb + a2 * q * q * cg) / onePlusQ2;
  const aEff = clamp1(aTot + XI * nu * (a1 * cb + a2 * cg));
  const series = nu * (K00 + K01 * aEff + K02 * aEff * aEff) + nu * nu * (K10 + K11 * aEff + K12 * aEff * aEff);
  const lFit = Math.abs(iscoAngularMomentum(aEff) - 2 * aTot * (iscoEnergy(aEff) - 1) + series);
  let l = lFit;
  if (orbit && orbit.l >= 0 && Number.isFinite(orbit.l)) {
    const k = orbit.circular > 0 && lFit > orbit.circular ? lFit / orbit.circular : 1;
    l = Math.min(lFit, orbit.l * k);
  }
  const sum = a1 * a1 + a2 * a2 * q * q * q * q + 2 * a1 * a2 * q * q * o.cosAlpha + 2 * (a1 * cb + a2 * q * q * cg) * l * q + l * l * q * q;
  return Math.sqrt(Math.max(0, sum)) / onePlusQ2;
}

/**
 * The share of the pair's total mass radiated away over the whole inspiral, merger and ringdown
 * (Barausse, Morozova and Rezzolla 2012, equations 16 to 18):
 *   a~ = (a1 cos beta + q^2 a2 cos gamma) / (1+q)^2,
 *   E_rad / M = [1 - E_ISCO(a~)] nu + 4 nu^2 [4 p0 + 16 p1 a~ (a~ + 1) + E_ISCO(a~) - 1].
 * M is the sum of the two masses when they are far apart.
 */
export function radiatedFraction(m1: number, m2: number, chi1: Vec3, chi2: Vec3, lHat: Vec3): number {
  if (!(m1 > 0) || !(m2 > 0)) return 0;
  const o = ordered(m1, m2, chi1, chi2, lHat);
  const aTilde = clamp1((o.a1 * o.cosBeta + o.q * o.q * o.a2 * o.cosGamma) / ((1 + o.q) * (1 + o.q)));
  const e = iscoEnergy(aTilde);
  const fraction = (1 - e) * o.nu + 4 * o.nu * o.nu * (4 * P0 + 16 * P1 * aTilde * (aTilde + 1) + e - 1);
  return Math.min(0.5, Math.max(0, fraction));
}

/** The contract's remnant with what the displays and the waveform also need. */
export interface Remnant extends RemnantInfo {
  /** Magnitude of `chi`. */
  readonly spin: number;
  /** Size of `kick`, units of c. */
  readonly kickSpeed: number;
  /** The share of the total mass that was radiated. */
  readonly radiatedFraction: number;
  /** Lighter mass over heavier mass, and the symmetric mass ratio m1 m2 / (m1 + m2)^2. */
  readonly massRatio: number;
  readonly symmetricMassRatio: number;
  /** Unit vector along the orbital angular momentum that was used. */
  readonly orbitAxis: Vec3;
  /** The kick's terms and its value at the most favourable phase (recoil.ts). */
  readonly recoil: Recoil;
}

/**
 * The remnant of holes of mass `m1` and `m2` and dimensionless spin vectors `chi1` and `chi2`,
 * from the pair's relative position and velocity when the merger model takes over.
 *
 * The spin points along the total angular momentum J = L + S1 + S2 of that moment, which the
 * merger keeps to within a few degrees (Hofmann et al. equation 19); L is the Newtonian
 * mu r x v. `mass` is the total less the radiated energy, and `kick` is relative to the pair's
 * centre of mass.
 */
export function remnant(m1: number, m2: number, chi1: Vec3, chi2: Vec3, orbit: PairOrbit): Remnant {
  const ma = m1 > 0 && Number.isFinite(m1) ? m1 : 0;
  const mb = m2 > 0 && Number.isFinite(m2) ? m2 : 0;
  const total = ma + mb;
  const angular = cross(orbit.pos, orbit.vel);
  const hasAxis = norm(angular) > 1e-14 * (norm(orbit.pos) * norm(orbit.vel) + 1e-300) && Number.isFinite(norm(angular));
  // Without an orbit to speak of, the heavier hole's spin stands in for the axis.
  const axisFallback = normalize(ma >= mb ? chi1 : chi2);
  const lHat = hasAxis ? normalize(angular) : axisFallback;
  if (!(ma > 0) || !(mb > 0)) {
    // One of them is not there: nothing merges, nothing is radiated.
    const chi = ma > 0 ? chi1 : mb > 0 ? chi2 : ([0, 0, 0] as Vec3);
    const none = recoil(0, 0, chi1, chi2, lHat, orbit.pos);
    return { mass: total, chi, kick: [0, 0, 0], radiated: 0, outsideCalibration: true, modelled: false, spin: norm(chi), kickSpeed: 0, radiatedFraction: 0, massRatio: 0, symmetricMassRatio: 0, orbitAxis: lHat, recoil: none };
  }
  const q = Math.min(ma, mb) / Math.max(ma, mb);
  const nu = (ma * mb) / (total * total);
  const fraction = radiatedFraction(ma, mb, chi1, chi2, lHat);
  // The angular momentum the orbit really has, per m1 m2 (Rev 3): zero for a head-on meeting.
  const sep = norm(orbit.pos);
  const orbitL = { l: hasAxis ? norm(angular) / total : 0, circular: Number.isFinite(sep) ? Math.sqrt(sep / total) : Infinity };
  const spin = Math.min(finalSpin(ma, mb, chi1, chi2, lHat, orbitL), SPIN_MAX);
  // Direction: the total angular momentum at this separation.
  const mu = (ma * mb) / total;
  const jx = mu * angular[0] + ma * ma * chi1[0] + mb * mb * chi2[0];
  const jy = mu * angular[1] + ma * ma * chi1[1] + mb * mb * chi2[1];
  const jz = mu * angular[2] + ma * ma * chi1[2] + mb * mb * chi2[2];
  const jHat = normalize([jx, jy, jz], lHat);
  const kick = recoil(ma, mb, chi1, chi2, lHat, orbit.pos);
  // Bound and turning: the fits are for quasi-circular inspirals.
  const r = norm(orbit.pos);
  const v2 = dot(orbit.vel, orbit.vel);
  const bound = r > 0 && v2 < (2 * total) / r;
  const outside = !hasAxis || !bound || q < CALIBRATED_MASS_RATIO_MIN || norm(chi1) > CALIBRATED_SPIN_MAX || norm(chi2) > CALIBRATED_SPIN_MAX;
  return {
    mass: total * (1 - fraction),
    // A remnant without spin has no direction: exactly zero, not a signed zero.
    chi: spin > 0 ? scale(jHat, spin) : [0, 0, 0],
    kick: kick.kick,
    radiated: total * fraction,
    outsideCalibration: outside,
    modelled: true,
    spin,
    kickSpeed: kick.speed,
    radiatedFraction: fraction,
    massRatio: q,
    symmetricMassRatio: nu,
    orbitAxis: lHat,
    recoil: kick,
  };
}
