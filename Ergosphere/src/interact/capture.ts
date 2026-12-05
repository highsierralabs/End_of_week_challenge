// Will a throw fall into the hole? The capture ring of the throw tool (plan T20): the least
// angular momentum that keeps a body of a given energy out of a hole, and the miss distance of
// the aim line at which a throw has exactly that much.
//
// The one thing to know before changing anything: nothing here computes a Kerr orbit of its own.
// The critical impact parameter for a body arriving from far away is plan T02's
// `captureImpactParameter`; for a body that is bound to the hole (energy below its rest mass)
// the same criterion is continued with T02's `circularOrbit`: a body falls in when it has less
// angular momentum than the unstable circular orbit of its own energy, and those orbits run
// from the marginally bound orbit (energy 1) to the innermost stable one. A hole's spin enters
// only through its part along the axis of the throw's orbit, which is right for a throw in the
// hole's equator and an approximation for any other.
import { add, cross, dot, mat3MulVec, norm, normalize, scale, type Vec3 } from '../contracts/math';
import { type KerrHole, holeFrame, kerrHole } from '../physics/kerr/field';
import { momentumFromVelocity, properTimeRate } from '../physics/kerr/geodesic';
import { type Sense, captureImpactParameter, circularOrbit, iscoRadius, marginallyBoundRadius } from '../physics/kerr/radii';

/**
 * The angular momentum per unit rest mass below which a body of energy `energy` (per unit rest
 * mass, 1 being a body at rest far away) is captured by `hole`, going round it in the sense
 * `sense`. Infinity when no angular momentum saves it: below the energy of the innermost stable
 * orbit nothing can stay out.
 */
export function criticalAngMom(energy: number, hole: KerrHole, sense: Sense): number {
  if (!(hole.mass > 0) || !Number.isFinite(energy)) return 0;
  const excess = energy * energy - 1;
  if (excess > 1e-12) {
    // Unbound: T02's impact parameter b, and L = b p with p = sqrt(E^2 - 1) the momentum far away.
    const vInf = Math.sqrt(excess) / energy;
    return captureImpactParameter(vInf, hole, sense) * Math.sqrt(excess);
  }
  const rmb = marginallyBoundRadius(hole, sense);
  if (excess >= -1e-12) return Math.abs(circularOrbit(rmb, hole, sense).lz);
  // Bound: the unstable circular orbit with this energy lies between the marginally bound
  // orbit (energy 1) and the innermost stable one (the least energy any circular orbit has).
  const isco = iscoRadius(hole, sense);
  if (!(energy > circularOrbit(isco, hole, sense).energy)) return Infinity;
  let lo = rmb;
  let hi = isco;
  for (let i = 0; i < 100; i++) {
    const mid = 0.5 * (lo + hi);
    if (circularOrbit(mid, hole, sense).energy > energy) lo = mid;
    else hi = mid;
  }
  return Math.abs(circularOrbit(hi, hole, sense).lz);
}

export interface HoleLike {
  readonly mass: number;
  /** Dimensionless spin vector in the scene's axes. */
  readonly chi: Vec3;
}

export interface OrbitConstants {
  /** Energy per unit rest mass; 1 is a body at rest far away. */
  readonly energy: number;
  /** Size of the angular momentum per unit rest mass about the hole. */
  readonly angMom: number;
  /** Unit axis of the orbit (the direction of the angular momentum), scene axes; the spin axis or +z for a radial fall. */
  readonly axis: Vec3;
  /** The hole as the orbit sees it: its mass and the part of its spin along the orbit's axis. */
  readonly hole: KerrHole;
  readonly sense: Sense;
  /** Speed far away as a fraction of light speed; null for a bound throw. */
  readonly vInf: number | null;
}

/**
 * The conserved energy and angular momentum of a light body at `rel` moving at `vel`, both
 * relative to a hole, from plan T02's covariant momentum in the hole's own frame. Null where the
 * velocity is not slower than light there (inside the horizon, mostly).
 */
export function orbitConstants(rel: Vec3, vel: Vec3, hole: HoleLike, totalMass = hole.mass): OrbitConstants | null {
  const frame = holeFrame({ mass: totalMass, chi: hole.chi, pos: [0, 0, 0], vel: [0, 0, 0] });
  const x = mat3MulVec(frame.rot, rel);
  const v = mat3MulVec(frame.rot, vel);
  if (!(properTimeRate(x, v, frame.hole) > 0)) return null;
  const p = momentumFromVelocity(x, v, frame.hole);
  const energy = -p[0];
  const l = cross(x, [p[1], p[2], p[3]]);
  const angMom = norm(l);
  if (!Number.isFinite(energy) || !Number.isFinite(angMom)) return null;
  // Rows of `rot` are the frame's axes, so the third row is the spin axis in the scene.
  const spinAxis: Vec3 = [frame.rot[6], frame.rot[7], frame.rot[8]];
  const ex: Vec3 = [frame.rot[0], frame.rot[1], frame.rot[2]];
  const ey: Vec3 = [frame.rot[3], frame.rot[4], frame.rot[5]];
  const axis = angMom > 0 ? normalize(add(add(scale(ex, l[0]), scale(ey, l[1])), scale(spinAxis, l[2])), spinAxis) : spinAxis;
  const along = dot(axis, spinAxis) * Math.min(norm(hole.chi), 1);
  const sense: Sense = along < 0 ? -1 : 1;
  const excess = energy * energy - 1;
  return { energy, angMom, axis, hole: kerrHole(totalMass, Math.abs(along)), sense, vInf: excess > 0 ? Math.sqrt(excess) / energy : null };
}

export interface CaptureAim {
  readonly constants: OrbitConstants;
  /** The angular momentum below which this throw's energy is captured. */
  readonly critical: number;
  /** True when the throw as aimed falls into the hole. */
  readonly captured: boolean;
  /**
   * How far from the hole the aim line (the straight line along the velocity) must pass for the
   * throw to just miss: the radius of the ring drawn about the hole. Far from the hole it is the
   * critical impact parameter. Null when no aim at this speed misses.
   */
  readonly ring: number | null;
}

/**
 * The capture ring for a throw from `rel` at `vel` (relative to the hole). The ring's radius is
 * found by turning the aim, at the throw's own speed and in its own plane, until the angular
 * momentum equals the critical one for the energy that aim has.
 */
export function captureAim(rel: Vec3, vel: Vec3, hole: HoleLike, totalMass = hole.mass): CaptureAim | null {
  const constants = orbitConstants(rel, vel, hole, totalMass);
  const r = norm(rel);
  const speed = norm(vel);
  if (!constants || !(r > 0)) return null;
  const critical = criticalAngMom(constants.energy, constants.hole, constants.sense);
  // Rev 2: below the critical angular momentum there is no barrier between the body and the
  // hole, but whether it gets there depends on which way it is going. Inward (or at rest), it
  // falls in. Outward, it falls in only if it has a future turning point further out, that is
  // if it is bound (E < 1); unbound, the radial potential stays positive all the way out
  // (Bardeen, Press and Teukolsky 1972, ApJ 178, 347, eq 2.10: for E^2 > 1 the r^4 term wins)
  // and it leaves. Not handled: a body already inside its barrier (between the horizon and the
  // peak of the potential) with more than the critical angular momentum, which is trapped
  // there; such a throw starts within a few M of the horizon, where the predicted path decides.
  // The sign of dr/dt is that of rel . vel here (exact for a hole without spin, and for spin
  // the Kerr-Schild r differs from |rel| by a^2 / (2 r), negligible where a throw starts).
  const inward = dot(rel, vel) <= 0;
  const captured = constants.angMom < critical && (inward || constants.energy < 1);
  if (!(speed > 0)) return { constants, critical, captured: true, ring: null };

  const rHat = scale(rel, 1 / r);
  const sideways = cross(constants.axis, rHat);
  const side = norm(sideways) > 1e-12 ? normalize(sideways) : normalize(cross([0, 0, 1], rHat), [1, 0, 0]);
  // Spare angular momentum of the throw turned to the angle `phi` from the line into the hole.
  const spare = (phi: number): number => {
    const v = add(scale(rHat, -speed * Math.cos(phi)), scale(side, speed * Math.sin(phi)));
    const c = orbitConstants(rel, v, hole, totalMass);
    if (!c) return NaN;
    return c.angMom - criticalAngMom(c.energy, constants.hole, constants.sense);
  };
  let lo = 0;
  let hi = Math.PI / 2;
  const fHi = spare(hi);
  if (!(spare(lo) < 0) || !(fHi > 0)) return { constants, critical, captured, ring: null };
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    const f = spare(mid);
    if (!Number.isFinite(f)) return { constants, critical, captured, ring: null };
    if (f < 0) lo = mid;
    else hi = mid;
  }
  return { constants, critical, captured, ring: r * Math.sin(0.5 * (lo + hi)) };
}
