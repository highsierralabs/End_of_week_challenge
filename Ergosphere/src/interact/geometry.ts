// Rays, planes and picking for the pointer tools (plan T20): where a pointer's ray meets the
// working plane, which plane that is, which body a ray points at, and how a new body is kept out
// of the bodies already there. No page and no physics of its own.
//
// The one thing to know before changing anything: everything here is flat-space geometry in the
// scene's coordinates, on purpose. The camera's `rayThrough` ignores the bending of light, as
// the overlays do (architecture.md section 7), so a body is placed where the diagram says the
// pointer is, not where the lensed picture shows that point of space. Every function is total:
// a ray parallel to the plane or a body on top of the camera gives null or a finite answer,
// never NaN, because the result becomes a body's position.
import { add, basisFromAxis, cross, dot, norm, normalize, scale, sub, type Vec3 } from '../contracts/math';
import { kerrHole } from '../physics/kerr/field';
import { horizonRadius } from '../physics/kerr/radii';
import { type BodyView, orbitAxisAbout, primaryOf } from '../ui/editor/model';

export interface Ray {
  readonly origin: Vec3;
  /** Unit length. */
  readonly dir: Vec3;
}

export interface Plane {
  readonly point: Vec3;
  /** Unit length. */
  readonly normal: Vec3;
}

const finite3 = (v: Vec3): boolean => Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);

/** A ray closer to the plane's own direction than this (the sine of about 0.06 degrees) is taken to miss it. */
export const GRAZING_MIN = 1e-3;

export interface PlaneHit {
  readonly point: Vec3;
  /** Distance along the ray. */
  readonly t: number;
  /** |cos| of the angle between the ray and the plane's normal: 1 looks straight down on the plane, 0 along it. */
  readonly facing: number;
}

/** Where a ray meets a plane in front of its origin; null when it runs along the plane or away from it. */
export function rayPlane(ray: Ray, plane: Plane): PlaneHit | null {
  const along = dot(ray.dir, plane.normal);
  const facing = Math.abs(along);
  if (!(facing > GRAZING_MIN)) return null;
  const t = dot(sub(plane.point, ray.origin), plane.normal) / along;
  if (!(t > 0) || !Number.isFinite(t)) return null;
  const point = add(ray.origin, scale(ray.dir, t));
  return finite3(point) ? { point, t, facing } : null;
}

/** Two unit vectors that span a plane with this normal, by the build's one basis rule. */
export function planeAxes(normal: Vec3): readonly [Vec3, Vec3] {
  const [ex, ey] = basisFromAxis(normal);
  return [ex, ey];
}

/** The part of `v` that lies in the plane with unit normal `normal`. */
export function inPlane(v: Vec3, normal: Vec3): Vec3 {
  return sub(v, scale(normal, dot(v, normal)));
}

/** Which plane bodies are placed on: the focused body's own (spin or orbit), or the one facing the camera. */
export type PlaneMode = 'orbit' | 'camera';

export interface WorkingPlane extends Plane {
  /** The body the plane passes through, or null when the scene is empty. */
  readonly centreId: string | null;
  /** What fixed the normal: the centre's spin, its orbit, the scene's z axis, or the camera. */
  readonly from: 'spin' | 'orbit' | 'scene' | 'camera';
  /** True when the visitor asked for the orbit plane but it is seen too nearly edge-on to aim on. */
  readonly fellBack: boolean;
}

/** Below this |cos| between the view and the plane's normal (about 6 degrees off edge-on) the orbit plane cannot be aimed on. */
export const EDGE_ON_MIN = 0.1;

/**
 * The working plane (plan T20): through `centre`, perpendicular to its spin axis when it is a
 * spinning hole, else to the axis of its orbit about whatever it goes round, else to the scene's
 * z axis. `mode` 'camera', or an orbit plane seen nearly edge-on, gives the plane through the
 * same point that faces the camera. `forward` is the camera's viewing direction.
 */
export function workingPlane(mode: PlaneMode, centre: BodyView | null, bodies: readonly BodyView[], forward: Vec3): WorkingPlane {
  const point: Vec3 = centre ? centre.pos : [0, 0, 0];
  const facing: Vec3 = normalize(scale(forward, -1), [0, 0, 1]);
  const centreId = centre?.id ?? null;
  if (mode === 'camera') return { point, normal: facing, centreId, from: 'camera', fellBack: false };
  let normal: Vec3 = [0, 0, 1];
  let from: WorkingPlane['from'] = 'scene';
  if (centre && centre.kind === 'blackhole' && norm(centre.chi) > 1e-9) {
    normal = normalize(centre.chi);
    from = 'spin';
  } else if (centre) {
    const primary = primaryOf(centre, bodies);
    const axis = primary ? orbitAxisAbout(primary, centre) : null;
    if (axis) {
      normal = axis;
      from = 'orbit';
    }
  }
  if (Math.abs(dot(normal, facing)) < EDGE_ON_MIN) return { point, normal: facing, centreId, from: 'camera', fellBack: true };
  return { point, normal, centreId, from, fellBack: false };
}

/**
 * The body the working plane is centred on: the one the camera follows, else the heaviest hole,
 * else the heaviest body. Null for an empty scene.
 */
export function planeCentre(bodies: readonly BodyView[], focusId: string | null): BodyView | null {
  const focused = bodies.find((b) => b.id === focusId);
  if (focused) return focused;
  const heaviest = (list: readonly BodyView[]): BodyView | null => list.reduce<BodyView | null>((best, b) => (!best || b.mass > best.mass ? b : best), null);
  return heaviest(bodies.filter((b) => b.kind === 'blackhole')) ?? heaviest(bodies.filter((b) => b.mass > 0)) ?? bodies[0] ?? null;
}

/**
 * How far from a body's centre nothing else may be put: the farthest reach of a hole's horizon
 * in the scene's coordinates, sqrt(r+^2 + a^2) at its equator (the horizon is the surface of
 * Kerr-Schild radius r+, an ellipsoid; architecture.md section 5.1), or a star's or planet's
 * radius. A probe has no size, and a gas cloud is not solid: something may be put inside one,
 * and one may be put over something (the camera flies through clouds for the same reason).
 */
export function keepOutRadius(b: Pick<BodyView, 'kind' | 'mass' | 'chi' | 'radius'>): number {
  if (b.kind === 'blackhole') {
    const hole = kerrHole(b.mass, Math.min(norm(b.chi), 1));
    return Math.hypot(horizonRadius(hole), hole.a);
  }
  return b.kind === 'probe' || b.kind === 'cloud' ? 0 : Math.max(b.radius, 0);
}

export interface Obstacle {
  readonly id: string;
  readonly name: string;
  readonly pos: Vec3;
  /** Nothing may be placed closer to `pos` than this. */
  readonly clearance: number;
}

/** A little outside the limit, so that rounding cannot leave a body exactly on a surface. */
export const CLEAR_MARGIN = 1.02;

/** The bodies as things to keep clear of, for a new body whose own reach is `ownReach`. */
export function obstaclesFor(bodies: readonly BodyView[], ownReach: number, exceptId: string | null = null): Obstacle[] {
  const own = Math.max(ownReach, 0);
  const out: Obstacle[] = [];
  for (const b of bodies) {
    if (b.id === exceptId) continue;
    const reach = keepOutRadius(b);
    // A probe beside a probe needs no room; anything with a size does.
    if (!(reach + own > 0)) continue;
    out.push({ id: b.id, name: b.name, pos: b.pos, clearance: (reach + own) * CLEAR_MARGIN });
  }
  return out;
}

export interface Cleared {
  readonly point: Vec3;
  /** Name of the body the point was moved out of, or null when it was clear where it was. */
  readonly pushedBy: string | null;
}

/**
 * Keep a placement out of every obstacle. A point inside one is moved back along the ray, towards
 * the camera, to where the ray enters that body's clearance; if that lands inside another, the
 * same again, so the point only ever moves towards the camera and the loop ends. A ray that
 * starts inside a clearance (the camera is inside it) moves the point straight out from that
 * body's centre instead.
 */
export function clearPlacement(point: Vec3, ray: Ray, obstacles: readonly Obstacle[]): Cleared {
  let p = point;
  let pushedBy: string | null = null;
  for (let guard = 0; guard <= obstacles.length; guard++) {
    const hit = obstacles.find((o) => norm(sub(p, o.pos)) < o.clearance);
    if (!hit) return { point: p, pushedBy };
    pushedBy = hit.name;
    const oc = sub(ray.origin, hit.pos);
    const b = dot(oc, ray.dir);
    const c = dot(oc, oc) - hit.clearance * hit.clearance;
    const disc = b * b - c;
    // The near crossing of the clearance sphere, when the ray starts outside it and meets it.
    const tNear = disc >= 0 ? -b - Math.sqrt(disc) : NaN;
    if (c > 0 && tNear > 0 && Number.isFinite(tNear)) {
      // Step a hair further back than the surface: the next test must find the point outside.
      p = add(ray.origin, scale(ray.dir, tNear * (1 - 1e-12) - 1e-9 * hit.clearance));
      if (norm(sub(p, hit.pos)) < hit.clearance) p = add(hit.pos, scale(normalize(sub(p, hit.pos), scale(ray.dir, -1)), hit.clearance * (1 + 1e-9)));
    } else {
      const out = normalize(sub(p, hit.pos), scale(ray.dir, -1));
      p = add(hit.pos, scale(out, hit.clearance * (1 + 1e-9)));
    }
  }
  // More pushes than there are bodies: two clearances overlap around the point with the camera
  // inside both. Go out past everything along the way back to the camera.
  let far = 0;
  for (const o of obstacles) far = Math.max(far, norm(sub(o.pos, p)) + o.clearance);
  return { point: add(p, scale(ray.dir, -far * (1 + 1e-9))), pushedBy };
}

/** The point of a ray nearest to `p`, as a distance along the ray (never behind its origin) and the miss distance. */
export function closestOnRay(ray: Ray, p: Vec3): { readonly t: number; readonly miss: number } {
  const to = sub(p, ray.origin);
  const t = Math.max(0, dot(to, ray.dir));
  return { t, miss: norm(sub(to, scale(ray.dir, t))) };
}

export interface Picked {
  readonly index: number;
  /** Angle between the ray and the direction to the body's centre, radians. */
  readonly angle: number;
}

/**
 * The body a ray points at: of those whose centre lies within `tolerance` radians of the ray
 * plus the angle the body's own size covers, the one the ray passes closest to in those terms
 * (so a planet in front of a far star is picked by pointing at the planet), nearer first on a
 * tie. `sizes[i]` is the radius to count for body `i`; bodies behind the ray's origin are not
 * picked. Null when the ray points at nothing.
 */
export function pickBody(ray: Ray, positions: readonly Vec3[], sizes: readonly number[], tolerance: number): Picked | null {
  let best: Picked | null = null;
  let bestScore = Infinity;
  let bestDepth = Infinity;
  for (let i = 0; i < positions.length; i++) {
    const to = sub(positions[i]!, ray.origin);
    const d = norm(to);
    if (!(d > 0) || !Number.isFinite(d)) continue;
    const cos = dot(to, ray.dir) / d;
    if (!(cos > 0)) continue;
    const angle = Math.acos(Math.min(1, cos));
    const size = Math.max(sizes[i] ?? 0, 0);
    const covers = size >= d ? Math.PI / 2 : Math.asin(size / d);
    const allowed = tolerance + covers;
    if (!(angle <= allowed)) continue;
    const score = angle / allowed;
    if (score < bestScore - 1e-12 || (Math.abs(score - bestScore) <= 1e-12 && d < bestDepth)) {
      best = { index: i, angle };
      bestScore = score;
      bestDepth = d;
    }
  }
  return best;
}

/** The angle, in radians, that `pixels` CSS pixels cover at the middle of a view `fovY` tall and `height` pixels high. */
export function pixelAngle(pixels: number, fovY: number, height: number): number {
  return Math.atan((2 * Math.tan(fovY / 2) * pixels) / Math.max(1, height));
}

/** The unit vector a quarter turn ahead of `rHat` about `normal`: the way a body circles that axis. */
export function tangentAbout(normal: Vec3, rHat: Vec3): Vec3 {
  const t = cross(normal, rHat);
  const n = norm(t);
  // A point on the axis itself has no way round it: any direction in the plane will do.
  return n > 1e-12 ? scale(t, 1 / n) : planeAxes(normal)[0];
}
