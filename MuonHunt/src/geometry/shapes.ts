// The six solids of the contract: ray intervals, point tests, distances, centres, bounds (plan T01).
// Every solid is convex, so a ray crosses it in at most one interval.
import type { BoxShape, CylinderShape, DomeShape, FrustumShape, PyramidShape, Shape, Vec3 } from '../contracts';
import { add, cross, dot, length, scale, sub } from './vec';

/** Intervals shorter than this (m) are treated as a miss: grazing rays carry no material. */
const EPS = 1e-9;
/** A ray parallel to a face and closer to it than this (m) counts as lying in it. */
const PARALLEL_GAP = 1e-9;
/** Below this a quadratic's leading term is zero for practical purposes (rays are unit vectors). */
const FLAT = 1e-30;

export interface Bounds { min: Vec3; max: Vec3 }

/**
 * The world directions of a box's local x, y and z axes. Yaw turns the box about +y by the right
 * hand rule (a positive yaw turns local +x towards -z, that is north); pitch then tilts it about
 * its own x axis, positive pitch raising the local +z end. (In three.js terms this is
 * rotation order 'YXZ' with rotation.y = yaw and rotation.x = -pitch.)
 */
export function boxAxes(box: BoxShape): { x: Vec3; y: Vec3; z: Vec3 } {
  const a = box.yaw ?? 0;
  const p = box.pitch ?? 0;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  return {
    x: [ca, 0, -sa],
    y: [-sp * sa, cp, -sp * ca],
    z: [cp * sa, sp, cp * ca],
  };
}

// The line parameter range being clipped, shared to avoid allocating per ray.
let lo = 0;
let hi = 0;

/**
 * Keep the part of [lo, hi] where `value + t * slope <= 0`. False when nothing is left.
 * A ray parallel to the plane is in only if it is strictly on the inside: one lying in a face of
 * the solid touches it and crosses no material.
 */
function clip(value: number, slope: number): boolean {
  if (Math.abs(slope) < 1e-14) return value < -PARALLEL_GAP;
  const t = -value / slope;
  if (slope > 0) {
    if (t < hi) hi = t;
  } else if (t > lo) lo = t;
  return lo < hi;
}

/** Keep the part of [lo, hi] where `A t^2 + B t + C <= 0` with A > 0 (or A about 0). */
function clipQuadratic(A: number, B: number, C: number): boolean {
  if (A < FLAT) return clip(C, B);
  const disc = B * B - 4 * A * C;
  if (disc <= 0) return false;
  const q = -0.5 * (B + (B >= 0 ? 1 : -1) * Math.sqrt(disc));
  let r1 = q / A;
  let r2 = q !== 0 ? C / q : r1;
  if (r1 > r2) {
    const tmp = r1;
    r1 = r2;
    r2 = tmp;
  }
  if (r1 > lo) lo = r1;
  if (r2 < hi) hi = r2;
  return lo < hi;
}

function clipBox(o: Vec3, d: Vec3, box: BoxShape): boolean {
  const ox = o[0] - box.center[0];
  const oy = o[1] - box.center[1];
  const oz = o[2] - box.center[2];
  const hx = box.size[0] / 2;
  const hy = box.size[1] / 2;
  const hz = box.size[2] / 2;
  if (!box.yaw && !box.pitch) {
    return clip(ox - hx, d[0]) && clip(-ox - hx, -d[0])
      && clip(oy - hy, d[1]) && clip(-oy - hy, -d[1])
      && clip(oz - hz, d[2]) && clip(-oz - hz, -d[2]);
  }
  const axes = boxAxes(box);
  const rel: Vec3 = [ox, oy, oz];
  const list: [Vec3, number][] = [[axes.x, hx], [axes.y, hy], [axes.z, hz]];
  for (const [axis, half] of list) {
    const p = dot(rel, axis);
    const v = dot(d, axis);
    if (!clip(p - half, v) || !clip(-p - half, -v)) return false;
  }
  return true;
}

function clipPyramid(o: Vec3, d: Vec3, s: PyramidShape): boolean {
  if (s.height <= 0 || s.halfWidth <= 0) return false;
  const x = o[0] - s.base[0];
  const y = o[1] - s.base[1];
  const z = o[2] - s.base[2];
  const k = s.halfWidth / s.height;
  const w = s.halfWidth;
  // base plane, then the four faces |x| + k y <= w and |z| + k y <= w
  return clip(-y, -d[1])
    && clip(x + k * y - w, d[0] + k * d[1])
    && clip(-x + k * y - w, -d[0] + k * d[1])
    && clip(z + k * y - w, d[2] + k * d[1])
    && clip(-z + k * y - w, -d[2] + k * d[1]);
}

function clipFrustum(o: Vec3, d: Vec3, s: FrustumShape): boolean {
  if (s.height <= 0) return false;
  const x = o[0] - s.base[0];
  const y = o[1] - s.base[1];
  const z = o[2] - s.base[2];
  if (!clip(-y, -d[1]) || !clip(y - s.height, d[1])) return false;
  const k = (s.radiusTop - s.radiusBottom) / s.height;
  const r0 = s.radiusBottom + k * y;
  const A = d[0] * d[0] + d[2] * d[2] - k * k * d[1] * d[1];
  const B = 2 * (x * d[0] + z * d[2] - r0 * k * d[1]);
  const C = x * x + z * z - r0 * r0;
  if (A > FLAT) return clipQuadratic(A, B, C);
  if (A > -FLAT) return clip(C, B);
  // The ray is steeper than the side of the cone: it is inside outside the two roots. Only one
  // of the two pieces can lie between the end caps (the other belongs to the mirrored cone).
  const disc = B * B - 4 * A * C;
  if (disc <= 0) return true;
  const q = -0.5 * (B + (B >= 0 ? 1 : -1) * Math.sqrt(disc));
  let r1 = q / A;
  let r2 = q !== 0 ? C / q : r1;
  if (r1 > r2) {
    const tmp = r1;
    r1 = r2;
    r2 = tmp;
  }
  const lowerPiece = Math.min(hi, r1) - lo;
  const upperPiece = hi - Math.max(lo, r2);
  if (lowerPiece >= upperPiece) hi = Math.min(hi, r1);
  else lo = Math.max(lo, r2);
  return lo < hi;
}

function clipEllipsoid(o: Vec3, d: Vec3, centre: Vec3, radii: Vec3): boolean {
  if (radii[0] <= 0 || radii[1] <= 0 || radii[2] <= 0) return false;
  const x = (o[0] - centre[0]) / radii[0];
  const y = (o[1] - centre[1]) / radii[1];
  const z = (o[2] - centre[2]) / radii[2];
  const dx = d[0] / radii[0];
  const dy = d[1] / radii[1];
  const dz = d[2] / radii[2];
  return clipQuadratic(dx * dx + dy * dy + dz * dz, 2 * (x * dx + y * dy + z * dz), x * x + y * y + z * z - 1);
}

function clipDome(o: Vec3, d: Vec3, s: DomeShape): boolean {
  return clip(s.base[1] - o[1], -d[1]) && clipEllipsoid(o, d, s.base, s.radii);
}

function clipCylinder(o: Vec3, d: Vec3, s: CylinderShape): boolean {
  const axis = sub(s.b, s.a);
  const len = length(axis);
  if (len <= 0 || s.radius <= 0) return false;
  const u = scale(axis, 1 / len);
  const m = sub(o, s.a);
  const mu = dot(m, u);
  const du = dot(d, u);
  if (!clip(-mu, -du) || !clip(mu - len, du)) return false;
  const mp = sub(m, scale(u, mu));
  const dp = sub(d, scale(u, du));
  return clipQuadratic(dot(dp, dp), 2 * dot(mp, dp), dot(mp, mp) - s.radius * s.radius);
}

function clipShape(o: Vec3, d: Vec3, shape: Shape): boolean {
  switch (shape.kind) {
    case 'box': return clipBox(o, d, shape);
    case 'pyramid': return clipPyramid(o, d, shape);
    case 'frustum': return clipFrustum(o, d, shape);
    case 'dome': return clipDome(o, d, shape);
    case 'ellipsoid': return clipEllipsoid(o, d, shape.center, shape.radii);
    case 'cylinder': return clipCylinder(o, d, shape);
  }
}

/**
 * The stretch of the ray origin + t * dir (t >= 0, dir of unit length) inside the shape, written
 * into out[at] and out[at + 1]. Returns false, writing nothing, when the ray misses or only
 * grazes. The allocation-free form of rayIntervals.
 */
export function rayCrossing(origin: Vec3, dir: Vec3, shape: Shape, out: Float64Array | number[], at = 0): boolean {
  lo = 0;
  hi = Infinity;
  if (!clipShape(origin, dir, shape) || !(hi - lo > EPS) || hi === Infinity) return false;
  out[at] = lo;
  out[at + 1] = hi;
  return true;
}

/** Entry and exit distances (m) of a ray through a shape, with t >= 0. Empty for a miss. */
export function rayIntervals(origin: Vec3, dir: Vec3, shape: Shape): Array<[number, number]> {
  const out = [0, 0];
  return rayCrossing(origin, dir, shape, out) ? [[out[0]!, out[1]!]] : [];
}

export function containsPoint(shape: Shape, p: Vec3): boolean {
  switch (shape.kind) {
    case 'box': {
      const rel = sub(p, shape.center);
      const axes = boxAxes(shape);
      return Math.abs(dot(rel, axes.x)) <= shape.size[0] / 2
        && Math.abs(dot(rel, axes.y)) <= shape.size[1] / 2
        && Math.abs(dot(rel, axes.z)) <= shape.size[2] / 2;
    }
    case 'pyramid': {
      const y = p[1] - shape.base[1];
      if (y < 0 || y > shape.height) return false;
      const w = shape.halfWidth * (1 - y / shape.height);
      return Math.abs(p[0] - shape.base[0]) <= w && Math.abs(p[2] - shape.base[2]) <= w;
    }
    case 'frustum': {
      const y = p[1] - shape.base[1];
      if (y < 0 || y > shape.height) return false;
      const r = shape.radiusBottom + ((shape.radiusTop - shape.radiusBottom) * y) / shape.height;
      return Math.hypot(p[0] - shape.base[0], p[2] - shape.base[2]) <= r;
    }
    case 'dome':
      return p[1] >= shape.base[1] && inEllipsoid(p, shape.base, shape.radii);
    case 'ellipsoid':
      return inEllipsoid(p, shape.center, shape.radii);
    case 'cylinder': {
      const axis = sub(shape.b, shape.a);
      const len = length(axis);
      if (len <= 0) return false;
      const u = scale(axis, 1 / len);
      const m = sub(p, shape.a);
      const s = dot(m, u);
      return s >= 0 && s <= len && length(sub(m, scale(u, s))) <= shape.radius;
    }
  }
}

function inEllipsoid(p: Vec3, c: Vec3, r: Vec3): boolean {
  const x = (p[0] - c[0]) / r[0];
  const y = (p[1] - c[1]) / r[1];
  const z = (p[2] - c[2]) / r[2];
  return x * x + y * y + z * z <= 1;
}

/** Distance from an outside point to an ellipse or ellipsoid surface (components of any count). */
function outsideEllipsoidDistance(p: number[], r: number[]): number {
  // The closest point is x_i = r_i^2 p_i / (r_i^2 + s) for the s >= 0 that puts it on the surface.
  const f = (s: number): number => p.reduce((sum, pi, i) => sum + ((r[i]! * pi) / (r[i]! * r[i]! + s)) ** 2, -1);
  let a = 0;
  let b = 1;
  while (f(b) > 0 && b < 1e18) b *= 4;
  for (let i = 0; i < 100; i++) {
    const m = (a + b) / 2;
    if (f(m) > 0) a = m;
    else b = m;
  }
  const s = (a + b) / 2;
  return Math.hypot(...p.map((pi, i) => pi - (r[i]! * r[i]! * pi) / (r[i]! * r[i]! + s)));
}

/** Closest-point distance to a triangle (Ericson, Real-Time Collision Detection, 5.1.5). */
function triangleDistance(p: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const n = cross(ab, ac);
  const nn = dot(n, n);
  if (nn > 0) {
    // inside the prism over the face: distance to the plane
    const ap = sub(p, a);
    const v = dot(cross(ap, ac), n) / nn;
    const w = dot(cross(ab, ap), n) / nn;
    if (v >= 0 && w >= 0 && v + w <= 1) return Math.abs(dot(ap, n)) / Math.sqrt(nn);
  }
  return Math.min(segmentDistance(p, a, b), segmentDistance(p, b, c), segmentDistance(p, c, a));
}

function segmentDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  const t = len2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / len2)) : 0;
  return length(sub(p, add(a, scale(ab, t))));
}

/** Distance (m) from a point to a shape; 0 inside it. */
export function distanceToShape(p: Vec3, shape: Shape): number {
  if (containsPoint(shape, p)) return 0;
  switch (shape.kind) {
    case 'box': {
      const rel = sub(p, shape.center);
      const axes = boxAxes(shape);
      const q = (axis: Vec3, size: number): number => Math.max(0, Math.abs(dot(rel, axis)) - size / 2);
      return Math.hypot(q(axes.x, shape.size[0]), q(axes.y, shape.size[1]), q(axes.z, shape.size[2]));
    }
    case 'pyramid': {
      const [bx, by, bz] = shape.base;
      const w = shape.halfWidth;
      const apex: Vec3 = [bx, by + shape.height, bz];
      const c: Vec3[] = [[bx - w, by, bz - w], [bx + w, by, bz - w], [bx + w, by, bz + w], [bx - w, by, bz + w]];
      let best = Math.min(triangleDistance(p, c[0]!, c[1]!, c[2]!), triangleDistance(p, c[0]!, c[2]!, c[3]!));
      for (let i = 0; i < 4; i++) best = Math.min(best, triangleDistance(p, c[i]!, c[(i + 1) % 4]!, apex));
      return best;
    }
    case 'frustum': {
      // rotational symmetry: distance in the (radius, height) half plane
      const q: Vec3 = [Math.hypot(p[0] - shape.base[0], p[2] - shape.base[2]), p[1] - shape.base[1], 0];
      const bottom: Vec3 = [shape.radiusBottom, 0, 0];
      const top: Vec3 = [shape.radiusTop, shape.height, 0];
      return Math.min(
        segmentDistance(q, [0, 0, 0], bottom),
        segmentDistance(q, bottom, top),
        segmentDistance(q, top, [0, shape.height, 0]),
      );
    }
    case 'dome': {
      const x = Math.abs(p[0] - shape.base[0]);
      const y = p[1] - shape.base[1];
      const z = Math.abs(p[2] - shape.base[2]);
      const [rx, ry, rz] = shape.radii;
      if (y >= 0) return outsideEllipsoidDistance([x, y, z], [rx, ry, rz]);
      // below the base plane: the closest point is on the elliptical floor
      if ((x / rx) ** 2 + (z / rz) ** 2 <= 1) return -y;
      return Math.hypot(outsideEllipsoidDistance([x, z], [rx, rz]), y);
    }
    case 'ellipsoid': {
      const rel = sub(p, shape.center);
      return outsideEllipsoidDistance(rel.map(Math.abs), [...shape.radii]);
    }
    case 'cylinder': {
      const axis = sub(shape.b, shape.a);
      const len = length(axis);
      if (len <= 0) return length(sub(p, shape.a));
      const u = scale(axis, 1 / len);
      const m = sub(p, shape.a);
      const s = dot(m, u);
      const radial = length(sub(m, scale(u, s)));
      return Math.hypot(Math.max(0, -s, s - len), Math.max(0, radial - shape.radius));
    }
  }
}

/** The centre of volume of a shape (for a box, ellipsoid or cylinder: the middle). */
export function shapeCentre(shape: Shape): Vec3 {
  switch (shape.kind) {
    case 'box':
    case 'ellipsoid':
      return [shape.center[0], shape.center[1], shape.center[2]];
    case 'cylinder':
      return scale(add(shape.a, shape.b), 0.5);
    case 'pyramid':
      return [shape.base[0], shape.base[1] + shape.height / 4, shape.base[2]];
    case 'dome':
      return [shape.base[0], shape.base[1] + (3 * shape.radii[1]) / 8, shape.base[2]];
    case 'frustum': {
      const R = shape.radiusBottom;
      const r = shape.radiusTop;
      const d = R * R + R * r + r * r;
      const h = d > 0 ? (shape.height * (R * R + 2 * R * r + 3 * r * r)) / (4 * d) : shape.height / 2;
      return [shape.base[0], shape.base[1] + h, shape.base[2]];
    }
  }
}

/** The axis-aligned box around a shape. */
export function shapeBounds(shape: Shape): Bounds {
  switch (shape.kind) {
    case 'box': {
      const axes = boxAxes(shape);
      const half = [0, 1, 2].map((i) =>
        (Math.abs(axes.x[i]!) * shape.size[0] + Math.abs(axes.y[i]!) * shape.size[1] + Math.abs(axes.z[i]!) * shape.size[2]) / 2);
      return {
        min: [shape.center[0] - half[0]!, shape.center[1] - half[1]!, shape.center[2] - half[2]!],
        max: [shape.center[0] + half[0]!, shape.center[1] + half[1]!, shape.center[2] + half[2]!],
      };
    }
    case 'pyramid': {
      const [x, y, z] = shape.base;
      const w = shape.halfWidth;
      return { min: [x - w, y, z - w], max: [x + w, y + shape.height, z + w] };
    }
    case 'frustum': {
      const [x, y, z] = shape.base;
      const w = Math.max(shape.radiusBottom, shape.radiusTop);
      return { min: [x - w, y, z - w], max: [x + w, y + shape.height, z + w] };
    }
    case 'dome': {
      const [x, y, z] = shape.base;
      const [rx, ry, rz] = shape.radii;
      return { min: [x - rx, y, z - rz], max: [x + rx, y + ry, z + rz] };
    }
    case 'ellipsoid': {
      const [x, y, z] = shape.center;
      const [rx, ry, rz] = shape.radii;
      return { min: [x - rx, y - ry, z - rz], max: [x + rx, y + ry, z + rz] };
    }
    case 'cylinder': {
      const axis = sub(shape.b, shape.a);
      const len = length(axis) || 1;
      const reach = [0, 1, 2].map((i) => shape.radius * Math.sqrt(Math.max(0, 1 - (axis[i]! / len) ** 2)));
      return {
        min: [0, 1, 2].map((i) => Math.min(shape.a[i]!, shape.b[i]!) - reach[i]!) as Vec3,
        max: [0, 1, 2].map((i) => Math.max(shape.a[i]!, shape.b[i]!) + reach[i]!) as Vec3,
      };
    }
  }
}
