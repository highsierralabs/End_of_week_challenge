// The speed scale of the throw tool (plan T20): how a drag's length in pixels becomes a speed,
// and the local speeds it is measured against.
//
// The one thing to know before changing anything: a drag is measured against the local circular
// speed about the body that pulls hardest where the new body is put, never in absolute units.
// `DRAG_CIRCULAR_PX` pixels is a circular orbit whether the visitor is 10 gravitational radii
// from a hole or 10 au from a star; a little more than 1.4 times that is escape. Change the
// mapping here and the select tool's velocity handle changes with it, because it draws a
// body's velocity on the same scale.
import { norm, sub, type Vec3 } from '../contracts/math';
import { escapeSpeed } from '../physics/orbits/kepler';
import { type BodyView, type Centre, circularSpeedAt } from '../ui/editor/model';

/** A drag this many CSS pixels long gives the local circular speed. */
export const DRAG_CIRCULAR_PX = 120;

/** The speed a drag of `pixels` gives where the local circular speed is `circular`. */
export function speedFromDrag(pixels: number, circular: number): number {
  if (!(pixels > 0) || !(circular > 0)) return 0;
  return circular * (pixels / DRAG_CIRCULAR_PX);
}

/** The drag length that gives `speed` where the local circular speed is `circular`: the inverse of `speedFromDrag`. */
export function dragFromSpeed(speed: number, circular: number): number {
  if (!(speed > 0) || !(circular > 0)) return 0;
  return DRAG_CIRCULAR_PX * (speed / circular);
}

/**
 * The body that pulls hardest at `pos`: the greatest mass over distance squared. It is what a
 * new body put there would go round, and what its speed is measured against. Unlike the editor's
 * `primaryOf` it does not ask the body to be the heavier of the two: a hole thrown past a star
 * is still aimed relative to the star. Null when nothing there has mass.
 */
export function dominantAt(pos: Vec3, bodies: readonly BodyView[], exceptId: string | null = null): BodyView | null {
  let best: BodyView | null = null;
  let bestPull = 0;
  for (const b of bodies) {
    if (b.id === exceptId || !(b.mass > 0)) continue;
    const d = norm(sub(b.pos, pos));
    const pull = d > 0 ? b.mass / (d * d) : b.mass * 1e300;
    if (pull > bestPull) {
      best = b;
      bestPull = pull;
    }
  }
  return best;
}

export interface LocalSpeeds {
  /** Speed of a circular orbit here, in the plane with the given normal. */
  readonly circular: number;
  /** The least speed that never comes back (Newton's sqrt(2 mu / r), with mu the sum of the masses). */
  readonly escape: number;
  /** Distance from the centre. */
  readonly distance: number;
}

/**
 * The circular and escape speeds for a body of mass `mass` at `pos` about `centre`. The circular
 * speed is the editor's (`circularSpeedAt`): Newton's, or the Kerr circular orbit of plan T02
 * for a light body in the equatorial plane of a spinning hole. The escape speed is Newton's
 * everywhere, which this close to a hole is only about right.
 */
export function localSpeeds(pos: Vec3, mass: number, centre: Centre, normal: Vec3): LocalSpeeds {
  const distance = norm(sub(pos, centre.pos));
  if (!(distance > 0)) return { circular: 0, escape: 0, distance: 0 };
  const circular = circularSpeedAt({ pos, vel: centre.vel, mass }, centre, normal);
  const mu = Math.max(centre.mass, 0) + Math.max(mass, 0);
  return { circular: Number.isFinite(circular) ? circular : 0, escape: escapeSpeed(distance, mu), distance };
}
