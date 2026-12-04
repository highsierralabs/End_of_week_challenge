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

/**
 * The same state of motion relative to a hole without spin, written in the hole's Kerr-Schild
 * coordinates (the ones the geodesic law of src/physics/nbody uses) from its harmonic ones (the
 * ones the post-Newtonian law uses, and what a Newtonian orbit's numbers mean far away).
 *
 * The two sets of numbers differ little but not by nothing: a harmonic radius is one
 * gravitational radius less than the Kerr-Schild (areal) radius, r_ks = r_h + M, and
 * Kerr-Schild time runs ahead of the far clock's by 2M ln(r / 2M - 1), so that
 * dt_ks = dt + 2M dr / (r - 2M). Giving a planet the same numbers under both laws therefore
 * gives two orbits whose periods differ by 6 M / a, and whose positions drift apart by
 * 12 pi (M / a) radians per orbit: 4e-5 for Mercury in ten years. Converted with this function
 * first, the two laws agree to 1e-10 over the same time (tests/physics/nbody/join.test.ts,
 * which is also the check of these two relations: they were written from memory of the standard
 * forms and not looked up). `mass` is the hole's, or the pair's total for a body with weight.
 * For a spinning hole it is right only far out, where the spin does nothing.
 */
export function harmonicToKerrSchild(pos: Vec3, vel: Vec3, mass: number): OrbitState {
  const r = Math.hypot(pos[0], pos[1], pos[2]);
  if (!(r > 0) || !(mass > 0)) return { pos, vel };
  const rdot = (pos[0] * vel[0] + pos[1] * vel[1] + pos[2] * vel[2]) / r;
  const stretch = 1 + mass / r;
  const slip = (mass / (r * r)) * rdot;
  // dt_ks / dt at the Kerr-Schild radius r + M; held away from zero just outside the horizon.
  const lapse = Math.max(1 + (2 * mass * rdot) / Math.max(r - mass, 1e-300), 1e-12);
  return {
    pos: [pos[0] * stretch, pos[1] * stretch, pos[2] * stretch],
    vel: [(vel[0] * stretch - pos[0] * slip) / lapse, (vel[1] * stretch - pos[1] * slip) / lapse, (vel[2] * stretch - pos[2] * slip) / lapse],
  };
}

/** The inverse of `harmonicToKerrSchild`, for a point outside the horizon. */
export function kerrSchildToHarmonic(pos: Vec3, vel: Vec3, mass: number): OrbitState {
  const rs = Math.hypot(pos[0], pos[1], pos[2]);
  if (!(rs > 2 * mass) || !(mass > 0)) return { pos, vel };
  const rdotKs = (pos[0] * vel[0] + pos[1] * vel[1] + pos[2] * vel[2]) / rs;
  // Back to the far clock's time: dt_ks / dt = 1 / (1 - 2M rdot_ks / (r - 2M)).
  const lapse = 1 / Math.max(1 - (2 * mass * rdotKs) / (rs - 2 * mass), 1e-12);
  const rdot = rdotKs * lapse;
  const r = rs - mass;
  const shrink = r / rs;
  const slip = (mass / (r * r)) * rdot;
  return {
    pos: [pos[0] * shrink, pos[1] * shrink, pos[2] * shrink],
    vel: [(vel[0] * lapse * shrink) + pos[0] * shrink * slip * shrink, (vel[1] * lapse * shrink) + pos[1] * shrink * slip * shrink, (vel[2] * lapse * shrink) + pos[2] * shrink * slip * shrink],
  };
}
