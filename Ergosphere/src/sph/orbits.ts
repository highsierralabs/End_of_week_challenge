// Starting states for a star thrown at a hole, for the fluid's checks and its dev page (plan
// T22): where to put a body, and with what velocity, so that it falls from rest far away and
// passes the hole at a chosen closest approach.
//
// The one thing to know before changing anything: nothing here is a formula for an orbit. The
// state is found by asking T02's own functions: the radial momentum that makes the momentum a
// unit timelike vector (its Hamiltonian is a quadratic in that one unknown), and then the
// angular momentum whose geodesic, integrated forward (`geodesicPeriapsis`), turns round at the
// wanted radius. So it is right for any spin and any tilt for which those functions are right,
// and it costs a few thousand geodesic steps: set-up, not something to call every frame.
import { cross, mat3MulVec, mat3Transpose, normalize, type Vec3 } from '../contracts/math';
import { type HoleParams } from '../contracts/physics';
import { hamiltonian, holeFrame, velocityFromMomentum } from '../physics/kerr/index';
import { geodesicPeriapsis } from '../sim/systems/tde/encounter';

export interface ApproachState {
  /** Scene position and velocity (units of c). */
  readonly pos: Vec3;
  readonly vel: Vec3;
  /** Specific angular momentum about the hole, sim lengths. */
  readonly angMom: number;
  /** The closest approach the integration found for this state: the wanted one, to the bisection's precision. */
  readonly periapsis: number;
}

/**
 * The state of a body at distance `r0` from `hole` along `radial`, moving in the plane of
 * `radial` and `tangent`, on the geodesic with energy at infinity 1 (it fell from rest far
 * away) whose closest approach is `periapsis` (a Kerr-Schild radius). A periapsis of zero, or
 * one below the smallest an orbit from far away can have, gives an orbit that falls straight
 * in. Null when the numbers are not usable.
 */
export function parabolicApproach(hole: HoleParams, r0: number, periapsis: number, radial: Vec3 = [1, 0, 0], tangent: Vec3 = [0, 1, 0]): ApproachState | null {
  if (!(hole.mass > 0) || !(r0 > 2.5 * hole.mass) || !Number.isFinite(periapsis)) return null;
  const frame = holeFrame(hole);
  const er = normalize(radial);
  // The part of `tangent` across `radial`.
  const et = normalize(cross(cross(er, tangent), er), [0, 1, 0]);
  const xHat = mat3MulVec(frame.rot, er);
  const tHat = mat3MulVec(frame.rot, et);
  const x: Vec3 = [r0 * xHat[0], r0 * xHat[1], r0 * xHat[2]];

  const velocityFor = (l: number): Vec3 | null => {
    const at = (pr: number): number => hamiltonian(x, [-1, pr * xHat[0] + (l / r0) * tHat[0], pr * xHat[1] + (l / r0) * tHat[1], pr * xHat[2] + (l / r0) * tHat[2]], frame.hole);
    // The Hamiltonian is a quadratic in the radial momentum: three values give its coefficients.
    const h0 = at(0);
    const h1 = at(1);
    const hm = at(-1);
    const a = 0.5 * (h1 + hm) - h0;
    const b = 0.5 * (h1 - hm);
    const c = h0 + 0.5;
    const disc = b * b - 4 * a * c;
    if (!(disc >= 0) || a === 0) return null;
    let best: Vec3 | null = null;
    for (const sign of [-1, 1]) {
      const pr = (-b + sign * Math.sqrt(disc)) / (2 * a);
      const v = velocityFromMomentum(x, [-1, pr * xHat[0] + (l / r0) * tHat[0], pr * xHat[1] + (l / r0) * tHat[1], pr * xHat[2] + (l / r0) * tHat[2]], frame.hole);
      const inward = v[0] * xHat[0] + v[1] * xHat[1] + v[2] * xHat[2];
      if (inward < 0 && (!best || inward < best[0] * xHat[0] + best[1] * xHat[1] + best[2] * xHat[2])) best = v;
    }
    return best;
  };
  const closest = (l: number): number => {
    const v = velocityFor(l);
    return v ? geodesicPeriapsis(x, v, frame.hole.mass, frame.hole.a) : Infinity;
  };

  // The closest approach grows with the angular momentum; a Newtonian orbit that only grazes r0 bounds it from above.
  let lo = 0;
  let hi = Math.sqrt(2 * hole.mass * r0);
  if (periapsis > 0) {
    for (let it = 0; it < 60; it++) {
      const mid = 0.5 * (lo + hi);
      if (closest(mid) < periapsis) lo = mid;
      else hi = mid;
    }
  }
  const l = periapsis > 0 ? hi : 0;
  const v = velocityFor(l);
  if (!v) return null;
  const back = mat3MulVec(mat3Transpose(frame.rot), v);
  return {
    pos: [hole.pos[0] + r0 * er[0], hole.pos[1] + r0 * er[1], hole.pos[2] + r0 * er[2]],
    vel: [hole.vel[0] + back[0], hole.vel[1] + back[1], hole.vel[2] + back[2]],
    angMom: l,
    periapsis: periapsis > 0 ? closest(l) : 0,
  };
}
