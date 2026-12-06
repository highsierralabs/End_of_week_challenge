// Muon range in rock (plan T01, architecture 3.2). The PDG CSDA range table for standard rock
// (Groom, Mokhov and Striganov, Atomic Data and Nuclear Data Tables 78 (2001) 183) is used for
// every material: composition differences are ignored, and so is range straggling.
import { MIN_MOMENTUM_GEV } from '../contracts';
import { STANDARD_ROCK_RANGE } from '../data/range-table';

/** Muon rest mass, GeV/c^2 (PDG). */
export const MUON_MASS_GEV = 0.1056583755;

const LOG_T = STANDARD_ROCK_RANGE.map(([t]) => Math.log(t));
const LOG_R = STANDARD_ROCK_RANGE.map(([, r]) => Math.log(r));

/** Log-log interpolation in the table; the end segments are extended outside it. */
function logLog(x: number, from: readonly number[], to: readonly number[]): number {
  const lx = Math.log(x);
  let lo = 0;
  let hi = from.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (from[mid]! <= lx) lo = mid;
    else hi = mid;
  }
  const f = (lx - from[lo]!) / (from[hi]! - from[lo]!);
  return Math.exp(to[lo]! + f * (to[hi]! - to[lo]!));
}

/** Range in standard rock, g/cm^2, of a muon of this kinetic energy (GeV). */
export function rangeOf(kineticGeV: number): number {
  return kineticGeV > 0 ? logLog(kineticGeV, LOG_T, LOG_R) : 0;
}

/** The kinetic energy (GeV) whose range is this opacity (g/cm^2). */
export function kineticForRange(opacity: number): number {
  return opacity > 0 ? logLog(opacity, LOG_R, LOG_T) : 0;
}

export function momentumOf(kineticGeV: number): number {
  return Math.sqrt(kineticGeV * (kineticGeV + 2 * MUON_MASS_GEV));
}

export function kineticOf(momentumGeV: number): number {
  return Math.hypot(momentumGeV, MUON_MASS_GEV) - MUON_MASS_GEV;
}

/**
 * The opacity (g/cm^2, about 498) that the lowest counted momentum just gets through. Thinner than
 * this and the count does not depend on the thickness at all.
 */
export const MIN_DETECTABLE_OPACITY = rangeOf(kineticOf(MIN_MOMENTUM_GEV));

/** The least momentum (GeV/c) that is counted behind this opacity; never below the threshold. */
export function minMomentum(opacity: number): number {
  if (!(opacity > MIN_DETECTABLE_OPACITY)) return MIN_MOMENTUM_GEV;
  return Math.max(MIN_MOMENTUM_GEV, momentumOf(kineticForRange(opacity)));
}
