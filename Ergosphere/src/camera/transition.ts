// The path of a camera move the visitor did not steer: `goTo`, `focus`, `frame`, the tour.
//
// The one thing to know before changing anything: the path is a spiral about the point the
// destination looks at, in the frame of the destination's target. The camera's distance from
// that point is interpolated in its logarithm and its direction along a great circle, so a move
// from a light year out to ten gravitational radii spends its time evenly over the decades, and
// a move round a body goes round it, never through. Anything else in the way is stepped round
// by `avoid`. The two ends of the path are returned exactly as given.
import { type Vec3, add, dot, norm, normalize, scale, sub } from '../contracts/math';
import { type Placement } from './pose';
import { AXIS_X, AXIS_Z, clamp, quatSlerp, slerpDir } from './quat';
import { pushOut, radiusAt, type Solid } from './solids';

/** 0 to 1 with no speed and no acceleration at either end (Perlin's smootherstep). */
export function ease(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (6 * x - 15) + 10);
}

const lerpLog = (a: number, b: number, s: number): number => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * s);

/**
 * The camera a fraction `s` of the way from `from` to `to`. Both are in the destination
 * target's frame, as is `look`, the point the destination looks at.
 */
export function pathPoint(from: Placement, to: Placement, look: Vec3, s: number): Placement {
  if (s <= 0) return from;
  if (s >= 1) return to;
  const r0 = sub(from.pos, look);
  const r1 = sub(to.pos, look);
  const n0 = Math.max(norm(r0), 1e-9);
  const n1 = Math.max(norm(r1), 1e-9);
  const dir = slerpDir(normalize(r0, AXIS_X), normalize(r1, AXIS_X), s);
  return {
    pos: add(look, scale(dir, lerpLog(n0, n1, s))),
    q: quatSlerp(from.q, to.q, s),
    dist: lerpLog(from.dist, to.dist, s),
    fovY: lerpLog(from.fovY, to.fovY, s),
  };
}

/** A body a move must step round. */
export interface Obstacle {
  readonly id: string;
  /** The radius (of the body's own kind: solids.ts) the path may never come inside. */
  readonly radius: number;
  /** The distance from the body's centre at which the path is led round it when it was heading through. */
  readonly berth: number;
}

/** A move keeps at least this many body radii (horizon radii for a hole) clear where its ends allow. */
const CLEAR = 1.5;
/** A move whose end is closer than this to a body is going there on purpose: the body is not stepped round. */
const TOUCHING = 1.02;
/**
 * A body in the way is passed at this fraction of its distance from the nearer end of the move.
 * Passing a hole at a few horizon radii in the middle of a long move would flash its whole
 * lensed sky across the picture in a frame or two; passing it at a distance like the one the
 * move started from does not.
 */
const BERTH = 0.2;
/** The sideways bump round an obstacle is spread over this many berths before and after it. */
const BUMP_REACH = 4;

/**
 * The bodies a move from `start` to `end` (scene positions) steps round: every solid that
 * neither end is inside or touching, each with a clearance no larger than the ends themselves
 * keep, so that stepping round can never move an end. Pass the solids as they are with "go
 * inside" off: a horizon is in the way of a move whether or not the visitor may cross it.
 */
export function obstaclesFor(solids: readonly Solid[], start: Vec3, end: Vec3): Obstacle[] {
  const out: Obstacle[] = [];
  for (const s of solids) {
    if (s.soft || !(s.size > 0)) continue;
    const nearest = Math.min(radiusAt(s, start), radiusAt(s, end)) / s.size;
    if (nearest < TOUCHING) continue;
    const away = Math.min(norm(sub(start, s.center)), norm(sub(end, s.center)));
    out.push({ id: s.id, radius: Math.min(CLEAR, nearest) * s.size, berth: BERTH * away });
  }
  return out;
}

/**
 * A path point moved out of the way of the obstacles. First a smooth sideways bump: seen along
 * the straight line from `start` to `end`, a point that would pass within an obstacle's berth
 * of its centre is carried round the side it was already on (or a fixed side when it was aimed
 * dead centre). The bump fades out within half a berth of either end of the move, so the ends
 * stay where they are. Then, as the guarantee, anything still inside the obstacle's radius is
 * pushed straight out to it.
 */
export function avoid(p: Vec3, solids: readonly Solid[], obstacles: readonly Obstacle[], start: Vec3, end: Vec3): Vec3 {
  if (obstacles.length === 0) return p;
  const chord = sub(end, start);
  const length = norm(chord);
  const fromEnds = Math.min(norm(sub(p, start)), norm(sub(p, end)));
  let out = p;
  for (const o of obstacles) {
    const s = solids.find((x) => x.id === o.id);
    if (!s) continue;
    if (length > 1e-9) {
      const c = scale(chord, 1 / length);
      // The bump works on a sphere that holds the body (a hole's surface reaches furthest at
      // its equator), or on the wider berth when the ends of the move leave room for one.
      const big = Math.max(Math.hypot(o.radius, s.a) * 1.1, o.berth);
      const v = sub(out, s.center);
      const along = dot(v, c);
      const side = sub(v, scale(c, along));
      const h = norm(side);
      const x = along / (BUMP_REACH * big);
      const fade = clamp((2 * fromEnds) / big, 0, 1);
      if (Math.abs(x) < 1 && fade > 0) {
        // The lift is big (1 - x^2)^3 for a point aimed dead centre: no slope and no curvature
        // where it starts and stops. Since (1 - x^2)^6 >= 1 - 6 x^2 >= 1 - (along / big)^2, the
        // lifted point is at least `big` from the centre. A point that would have passed wide
        // anyway is lifted less and less the wider it was, with no edge where the lift stops.
        const g = (1 - x * x) ** 3;
        const lifted = Math.sqrt(h * h + big * big * g * g);
        let u = h > 1e-9 * big ? scale(side, 1 / h) : sub(AXIS_Z, scale(c, c[2]));
        if (norm(u) < 1e-6) u = sub(AXIS_X, scale(c, c[0]));
        u = normalize(u, AXIS_X);
        out = add(out, scale(u, (lifted - h) * fade * fade * (3 - 2 * fade)));
      }
    }
    out = pushOut(s, out, o.radius);
  }
  return out;
}
