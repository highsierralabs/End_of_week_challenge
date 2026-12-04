// The four facts about circular orbits in the equatorial plane of a Kerr hole that the disk
// needs: where the innermost stable one is, and the energy, angular velocity and clock rate of
// the gas on each. In units of the hole's mass (M = 1), with `aStar` the spin a/M along the
// disk's own axis.
//
// The one thing to know before changing anything: no formula lives here. The orbits belong to
// plan T02 (src/physics/kerr, from Bardeen, Press and Teukolsky 1972); this file only
// changes units and makes the results safe to divide by. A negative `aStar` is a disk turning
// against the hole, which T02 expresses as a negative `a` with the orbit's sense still +1.
import { circularOrbit, iscoRadius, kerrHole } from '../kerr/index';

/** T02 returns infinity at and inside the photon orbit, where nothing can circle; we return this. */
const HUGE = 1e12;

/** Radius of the innermost stable circular orbit in units of M: 6 without spin, 1 at spin 1, 9 at spin -1. */
export function orbitIscoRadius(aStar: number): number {
  return iscoRadius(kerrHole(1, aStar), 1);
}

/** Energy per unit rest mass of the gas on the circular orbit at this radius. */
export function orbitEnergy(rOverM: number, aStar: number): number {
  const e = circularOrbit(rOverM, kerrHole(1, aStar), 1).energy;
  return Number.isFinite(e) ? e : HUGE;
}

/** Angular velocity of the orbit seen from far away, in 1/M: `1 / (r^(3/2) + a*)`. */
export function orbitOmega(rOverM: number, aStar: number): number {
  const w = circularOrbit(rOverM, kerrHole(1, aStar), 1).omega;
  return Number.isFinite(w) ? w : 0;
}

/** The time component of the gas's four-velocity: far-away seconds per second of the gas's own clock. */
export function orbitUt(rOverM: number, aStar: number): number {
  const ut = circularOrbit(rOverM, kerrHole(1, aStar), 1).ut;
  return Number.isFinite(ut) ? ut : HUGE;
}
