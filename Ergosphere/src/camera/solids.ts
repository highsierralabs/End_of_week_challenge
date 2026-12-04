// The bodies of a snapshot as the camera meets them: shapes it may not enter, and the length
// scale that sets how fast it moves near each.
//
// The one thing to know before changing anything: a black hole's keep-out surface is a surface
// of constant Kerr-Schild radius r, which in the scene's coordinates is the ellipsoid
// (x^2 + y^2)/(r^2 + a^2) + z^2/r^2 = 1 in the hole's spin frame, not a sphere. For a fast
// spinner the horizon is at r = 1.06 M but reaches 1.46 M from the centre at the equator, and
// the ring singularity is the whole disc r = 0, of radius a. So "distance from the hole" in this
// file is always that radius r (T02's `ksRadius`), and a camera kept at r >= floor is kept off
// the ring as well. These are coordinate shapes: nothing here is a proper distance.
import { type Mat3, type Vec3, add, mat3MulVec, mat3Transpose, norm, sub } from '../contracts/math';
import { type HoleParams } from '../contracts/physics';
import { type BodyKind } from '../contracts/scene';
import { OFF_MASS, OFF_POS, OFF_RADIUS, holesOf, numOf, vecOf, type SimSnapshot } from '../contracts/sim';
import { holeFrame, ksRadius } from '../physics/kerr/field';
import { horizonRadius } from '../physics/kerr/radii';

/** Outside a hole the camera stays at or beyond this many horizon radii (the lens pass is tested from 1.01). */
export const HORIZON_KEEP = 1.02;
/** With "go inside" on, the camera stays at or beyond this many gravitational radii from the ring's disc. */
export const INSIDE_FLOOR_M = 0.1;
/** A star's or a planet's surface is kept at this many radii. */
export const SURFACE_KEEP = 1.02;
/** Nearest a solid surface, the speed scale stops shrinking at this fraction of the body's size, so the camera can always back away. */
export const SCALE_FLOOR = 0.02;

export interface Solid {
  readonly id: string;
  readonly kind: BodyKind;
  readonly center: Vec3;
  readonly mass: number;
  /** Scene to spin-frame rotation; null for a sphere. */
  readonly rot: Mat3 | null;
  /** Spin length a = chi M; zero for a sphere. */
  readonly a: number;
  /** The horizon radius of a hole, the radius of anything else (zero for a probe). */
  readonly size: number;
  /** The radius the camera may not go below; zero when the body can be flown through. */
  readonly keep: number;
  /** True for what can be flown through: gas clouds, probes, a star resolved into gas. */
  readonly soft: boolean;
}

/** A black hole as a shape; null for one with no usable mass. */
export function holeSolid(id: string, hole: HoleParams, goInside: boolean): Solid | null {
  const frame = holeFrame(hole);
  const rp = horizonRadius(frame.hole);
  if (!(rp > 0) || !Number.isFinite(rp)) return null;
  const keep = goInside ? INSIDE_FLOOR_M * frame.hole.mass : HORIZON_KEEP * rp;
  return { id, kind: 'blackhole', center: hole.pos, mass: hole.mass, rot: frame.rot, a: frame.hole.a, size: rp, keep, soft: false };
}

/**
 * Every body of the snapshot as a shape. With `goInside`, a hole's keep-out shrinks from just
 * outside its horizon to a small floor around the ring's disc.
 */
export function solidsOf(snapshot: SimSnapshot, goInside: boolean): Solid[] {
  const out: Solid[] = [];
  for (const h of holesOf(snapshot)) {
    const s = holeSolid(h.id, h.hole, goInside);
    if (s) out.push(s);
  }
  for (let i = 0; i < snapshot.n; i++) {
    const m = snapshot.meta[i];
    if (!m || m.kind === 'blackhole') continue;
    const radius = numOf(snapshot, i, OFF_RADIUS);
    const size = radius > 0 && Number.isFinite(radius) ? radius : 0;
    const soft = m.ghost || size === 0 || m.kind === 'cloud' || m.kind === 'probe';
    out.push({ id: m.id, kind: m.kind, center: vecOf(snapshot, i, OFF_POS), mass: numOf(snapshot, i, OFF_MASS), rot: null, a: 0, size, keep: soft ? 0 : SURFACE_KEEP * size, soft });
  }
  return out;
}

/** The radius of a point about a body: Kerr-Schild r for a hole, plain distance otherwise. */
export function radiusAt(s: Solid, p: Vec3): number {
  const d = sub(p, s.center);
  if (s.rot === null || s.a === 0) return norm(d);
  return ksRadius(mat3MulVec(s.rot, d), s.a);
}

/** The point moved straight out to the surface of radius `radius` about the body, if it was inside; otherwise the point itself. */
export function pushOut(s: Solid, p: Vec3, radius: number): Vec3 {
  if (!(radius > 0)) return p;
  const d = sub(p, s.center);
  const loc = s.rot ? mat3MulVec(s.rot, d) : d;
  const eq = Math.hypot(radius, s.a);
  const rho = Math.hypot(loc[0] / eq, loc[1] / eq, loc[2] / radius);
  if (!(rho < 1)) return p;
  // A hair beyond the surface, so that rounding cannot leave the point inside.
  const k = (1 + 1e-12) / rho;
  const moved: Vec3 = rho > 1e-9 ? [loc[0] * k, loc[1] * k, loc[2] * k] : [eq * (1 + 1e-12), 0, 0];
  return add(s.center, s.rot ? mat3MulVec(mat3Transpose(s.rot), moved) : moved);
}

/**
 * How far along `dir` from `origin` the ray leaves the surface of radius `radius` about the
 * body: the larger root. Null when the ray's line misses the surface.
 */
export function exitAlong(s: Solid, origin: Vec3, dir: Vec3, radius: number): number | null {
  if (!(radius > 0)) return null;
  const rel = sub(origin, s.center);
  const o = s.rot ? mat3MulVec(s.rot, rel) : rel;
  const v = s.rot ? mat3MulVec(s.rot, dir) : dir;
  const eq = Math.hypot(radius, s.a);
  const ox = o[0] / eq, oy = o[1] / eq, oz = o[2] / radius;
  const vx = v[0] / eq, vy = v[1] / eq, vz = v[2] / radius;
  const qa = vx * vx + vy * vy + vz * vz;
  const qb = ox * vx + oy * vy + oz * vz;
  const qc = ox * ox + oy * oy + oz * oz - 1;
  const disc = qb * qb - qa * qc;
  if (!(qa > 0) || !(disc >= 0)) return null;
  return (-qb + Math.sqrt(disc)) / qa;
}

/** The point with every solid's keep-out pushed off it. Two passes, for bodies that touch. */
export function clear(solids: readonly Solid[], p: Vec3): Vec3 {
  let out = p;
  for (let pass = 0; pass < 2; pass++) {
    for (const s of solids) if (!s.soft) out = pushOut(s, out, s.keep);
  }
  return out;
}

/**
 * The length that sets the camera's speed at `p`: the distance to the nearest surface it cannot
 * cross, or to the centre of the nearest thing it can. Moving a fixed fraction of this per
 * second is what makes an approach take the same few seconds from a parsec and from ten
 * gravitational radii. Infinity when the scene is empty.
 */
export function scaleAt(solids: readonly Solid[], p: Vec3): number {
  let best = Infinity;
  for (const s of solids) {
    const r = radiusAt(s, p);
    const l = s.soft ? Math.max(r, 0.2 * s.size, 0.01) : Math.max(r - s.keep, SCALE_FLOOR * s.size);
    if (l < best) best = l;
  }
  return best;
}

/**
 * Half the height a body should be given when it is framed: a hole with its disk (or the
 * neighbourhood of its shadow, about 5 M across, when it has none), a star or planet with some
 * sky around it.
 */
export function extentOf(snapshot: SimSnapshot, index: number): number {
  const m = snapshot.meta[index];
  if (!m) return 1;
  const mass = numOf(snapshot, index, OFF_MASS);
  if (m.kind === 'blackhole') return m.disk ? Math.min(60, Math.max(12, 0.8 * m.disk.outer)) * mass : 8 * mass;
  const radius = numOf(snapshot, index, OFF_RADIUS);
  return radius > 0 && Number.isFinite(radius) ? 1.6 * radius : 20;
}
