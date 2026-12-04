// Orbits close to a black hole, where Kepler's formulas no longer hold: the circular orbit of a
// given radius from plan T02's Kerr functions, placed in the scene (architecture.md section 5.5).
//
// The one thing to know before changing anything: the radius here is the Kerr-Schild (and
// Boyer-Lindquist) radius of src/physics/kerr, not a distance measured in the scene. For a
// spinning hole the circle of radius r lies at the cylindrical distance sqrt(r^2 + a^2) from the
// spin axis. Nothing is computed here that T02 does not own; this file only rotates and shifts.
import { add, mat3MulVec, mat3Transpose, type Vec3 } from '../../contracts/math';
import { type HoleParams } from '../../contracts/physics';
import { holeFrame } from '../kerr/field';
import { circularOrbit, circularOrbitState, iscoRadius, type Sense } from '../kerr/radii';
import { type OrbitState } from './kepler';

/**
 * Position and velocity in the scene of a light body on the circular orbit of radius `r` in the
 * equatorial plane of `hole`. `sense` +1 turns the way the hole spins, -1 against it. Inside the
 * innermost stable orbit such an orbit still exists down to the photon orbit, but it is
 * unstable; `stable` says which side the radius is on.
 */
export function circularStateAboutHole(hole: HoleParams, r: number, sense: Sense = 1, phase = 0): OrbitState & { readonly stable: boolean } {
  const frame = holeFrame(hole);
  const own = circularOrbitState(r, frame.hole, sense, phase);
  const back = mat3Transpose(frame.rot);
  const pos: Vec3 = add(hole.pos, mat3MulVec(back, own.pos));
  const vel: Vec3 = add(hole.vel, mat3MulVec(back, own.vel));
  return { pos, vel, stable: r >= iscoRadius(frame.hole, sense) };
}

/** The coordinate speed, as a fraction of light speed, of the circular orbit of radius `r` about a hole: |Omega| sqrt(r^2 + a^2). */
export function circularSpeedAboutHole(hole: HoleParams, r: number, sense: Sense = 1): number {
  const frame = holeFrame(hole);
  return Math.abs(circularOrbit(r, frame.hole, sense).omega) * Math.hypot(r, frame.hole.a);
}
