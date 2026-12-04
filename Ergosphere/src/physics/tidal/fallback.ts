// What should happen to the debris of a disrupted star: the spread of orbital energy the tide
// gives it, when the most tightly bound gas comes back, the t^(-5/3) law of the rate at which
// the rest follows, and the same rate measured from a set of particle energies so that the
// panel can lay simulation against law (architecture.md section 5.7).
//
// The one thing to know before changing anything: every formula here is the simplest published
// estimate, the "frozen-in" picture of Rees (1988) and Phinney (1989) in which the star arrives
// undisturbed, is taken apart in an instant, and each piece then follows its own Kepler orbit
// with a flat spread of energies. Real disruptions depart from it near the peak and for partial
// disruptions (Lodato, King and Pringle 2009; Guillochon and Ramirez-Ruiz 2013). Rees (1988,
// Nature 333, 523) and Phinney (1989, IAU Symp. 136, 543) could not be opened for this build;
// the equations are taken from Lodato, King and Pringle (2009, arXiv:0810.1288), who restate
// them with numbers. Energies are specific (per unit mass) in units of c^2; times are sim times.
import { eddingtonAccretionRate } from '../disk/flux';
import { tidalRadius } from './tidal';

/**
 * The spread of specific orbital energy across the star when it comes apart: the difference in
 * the hole's potential across one stellar radius at the tidal radius,
 *   Delta E = G M R* / r_t^2
 * (Stone, Sari and Loeb 2013, arXiv:1210.3374, eq. 3 with k = 1). The debris has energies from
 * about -Delta E (bound) to +Delta E (leaving). It is evaluated at the tidal radius whatever the
 * periapsis: the energies are fixed as the star crosses r_t, not at closest approach (their
 * section 2; Guillochon and Ramirez-Ruiz 2013, arXiv:1206.2350, section 3.2, find the same in
 * simulations). An order-of-magnitude estimate: k is "of order unity" in the source.
 */
export function energySpread(holeMass: number, starMass: number, starRadius: number): number {
  const rt = tidalRadius(holeMass, starMass, starRadius);
  return rt > 0 ? (holeMass * starRadius) / (rt * rt) : 0;
}

/**
 * The period of a Kepler orbit about a mass `holeMass` whose specific orbital energy is
 * `-binding` (binding > 0): T = 2 pi G M / (2 |E|)^(3/2), which is eq. 1 of Lodato, King and
 * Pringle (2009), E = -(1/2) (2 pi G M / T)^(2/3), solved for T. Infinity for gas that is not
 * bound.
 */
export function returnTime(holeMass: number, binding: number): number {
  if (!(holeMass > 0) || !(binding > 0)) return Infinity;
  return (2 * Math.PI * holeMass) / Math.pow(2 * binding, 1.5);
}

/**
 * When the most tightly bound debris first returns to the hole: the Kepler period at the
 * binding energy `energySpread`. With r_t = R* (M / m*)^(1/3) it is
 * (pi / sqrt 2) sqrt(R*^3 / (G m*)) sqrt(M / m*): about 41 days for the Sun and a hole of 1e6
 * solar masses, and it grows as the square root of the hole's mass.
 */
export function mostBoundReturnTime(holeMass: number, starMass: number, starRadius: number): number {
  return returnTime(holeMass, energySpread(holeMass, starMass, starRadius));
}

/**
 * The rate at which debris returns, a time `t` after the disruption, when the star's mass is
 * spread evenly in energy between -Delta E and +Delta E (dM/dE = m* / (2 Delta E)). Eq. 2 of
 * Lodato, King and Pringle (2009), dM/dT = ((2 pi G M)^(2/3) / 3) (dM/dE) T^(-5/3), then reads
 *   dM/dt = (m* / (3 t_min)) (t / t_min)^(-5/3)   for t >= t_min, and nothing before,
 * the law of Rees (1988) as corrected by Phinney (1989). Half the star comes back in all; the
 * other half leaves. Sim mass per sim time.
 */
export function fallbackRate(t: number, holeMass: number, starMass: number, starRadius: number): number {
  const tMin = mostBoundReturnTime(holeMass, starMass, starRadius);
  if (!(tMin > 0) || !Number.isFinite(tMin) || !(t >= tMin)) return 0;
  return (starMass / (3 * tMin)) * Math.pow(t / tMin, -5 / 3);
}

/** The largest return rate of that law, m* / (3 t_min), reached as the first debris arrives. */
export function peakFallbackRate(holeMass: number, starMass: number, starRadius: number): number {
  const tMin = mostBoundReturnTime(holeMass, starMass, starRadius);
  return tMin > 0 && Number.isFinite(tMin) ? starMass / (3 * tMin) : 0;
}

/**
 * The peak return rate in units of the hole's Eddington rate (the disk module's, which uses the
 * efficiency of a thin disk at spin `chi`). Above 1 the hole is offered gas faster than its own
 * light would let it take in. About 77 for the Sun and a hole of 1e6 solar masses without spin;
 * it falls as M^(-3/2).
 */
export function peakFallbackEddington(holeMass: number, starMass: number, starRadius: number, chi = 0): number {
  const eddington = eddingtonAccretionRate(holeMass, chi);
  return eddington > 0 ? peakFallbackRate(holeMass, starMass, starRadius) / eddington : 0;
}

/** A measured return rate: mass per time in bins of return time. */
export interface FallbackCurve {
  /** The middle of each bin (geometric mean of its edges), sim times. */
  readonly t: Float64Array;
  /** Mass returning per sim time in each bin. Zero for an empty bin. */
  readonly rate: Float64Array;
  /** The bin edges, one more than there are bins. */
  readonly edges: Float64Array;
  /** Mass with negative orbital energy, all of which returns sooner or later. */
  readonly boundMass: number;
  /** Mass with zero or positive orbital energy. */
  readonly unboundMass: number;
}

export interface FallbackOptions {
  /** Number of bins, evenly spaced in the logarithm of the return time. Default 32. */
  readonly bins?: number;
  /** The first bin starts here. Default: the shortest return time among the particles. */
  readonly tMin?: number;
  /** The last bin ends here. Default: 1,000 times `tMin`. */
  readonly tMax?: number;
}

/**
 * The return rate measured from particles: each bound particle (specific orbital energy below
 * zero, in units of c^2, about a hole of mass `holeMass`) is given the period of its Kepler
 * orbit by `returnTime`, and the masses are collected in bins of that period. This is the same
 * mapping from energy to time that gives the analytic law, applied to whatever distribution of
 * energies a simulation produced; it assumes the gas no longer pushes on itself.
 */
export function fallbackFromParticles(energies: ArrayLike<number>, masses: ArrayLike<number>, holeMass: number, options: FallbackOptions = {}): FallbackCurve {
  const bins = Math.max(1, Math.floor(options.bins ?? 32));
  const count = Math.min(energies.length, masses.length);
  let boundMass = 0;
  let unboundMass = 0;
  let shortest = Infinity;
  for (let i = 0; i < count; i++) {
    const m = masses[i]!;
    const e = energies[i]!;
    if (!(m > 0) || !Number.isFinite(e)) continue;
    if (e < 0) {
      boundMass += m;
      shortest = Math.min(shortest, returnTime(holeMass, -e));
    } else unboundMass += m;
  }
  const tMin = options.tMin !== undefined && options.tMin > 0 ? options.tMin : Number.isFinite(shortest) ? shortest : 1;
  const tMax = options.tMax !== undefined && options.tMax > tMin ? options.tMax : 1000 * tMin;
  const edges = new Float64Array(bins + 1);
  const t = new Float64Array(bins);
  const rate = new Float64Array(bins);
  const logSpan = Math.log(tMax / tMin);
  for (let k = 0; k <= bins; k++) edges[k] = tMin * Math.exp((logSpan * k) / bins);
  for (let k = 0; k < bins; k++) t[k] = Math.sqrt(edges[k]! * edges[k + 1]!);
  for (let i = 0; i < count; i++) {
    const m = masses[i]!;
    const e = energies[i]!;
    if (!(m > 0) || !(e < 0)) continue;
    const period = returnTime(holeMass, -e);
    if (!(period >= tMin) || !(period < tMax)) continue;
    const k = Math.min(bins - 1, Math.floor((Math.log(period / tMin) / logSpan) * bins));
    rate[k] = rate[k]! + m;
  }
  for (let k = 0; k < bins; k++) rate[k] = rate[k]! / (edges[k + 1]! - edges[k]!);
  return { t, rate, edges, boundMass, unboundMass };
}

/**
 * The slope of a measured curve, d log(rate) / d log(t), by least squares over the bins whose
 * middle lies between `tFrom` and `tTo` and that hold any mass. -5/3 for the analytic law. NaN
 * never: with fewer than two usable bins the answer is 0.
 */
export function fallbackSlope(curve: FallbackCurve, tFrom: number, tTo: number): number {
  let n = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (let k = 0; k < curve.t.length; k++) {
    const tk = curve.t[k]!;
    const rk = curve.rate[k]!;
    if (!(tk >= tFrom) || !(tk <= tTo) || !(rk > 0)) continue;
    const x = Math.log(tk);
    const y = Math.log(rk);
    n++;
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
  }
  const den = n * sxx - sx * sx;
  return n >= 2 && den > 0 ? (n * sxy - sx * sy) / den : 0;
}
