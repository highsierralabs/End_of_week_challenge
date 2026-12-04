// Small vectors, rotations, the seeded random generator and the one basis rule. FROZEN: a change
// here is a contract change request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: `basisFromAxis` is how every module turns a
// spin axis into a full frame. The lens shader, the dynamics, the fluid and the overlays each
// rotate into a hole's spin frame, and they only agree on where "x" is because they all call
// this function. These helpers allocate a new tuple per call: use them for set-up and per-body
// work, and plain typed arrays inside hot loops.

export type Vec3 = readonly [number, number, number];
export type Vec4 = readonly [number, number, number, number];
/** A rotation as a unit quaternion, components x, y, z, w. */
export type Quat = readonly [number, number, number, number];
/** A 3 by 3 matrix, row-major. */
export type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

export const ZERO3: Vec3 = [0, 0, 0];
export const IDENTITY_QUAT: Quat = [0, 0, 0, 1];
export const IDENTITY_MAT3: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The unit vector along `a`, or `fallback` (default +z) when `a` has no length. */
export function normalize(a: Vec3, fallback: Vec3 = [0, 0, 1]): Vec3 {
  const n = norm(a);
  return n > 0 && Number.isFinite(n) ? [a[0] / n, a[1] / n, a[2] / n] : fallback;
}

/** 0 below `lo`, 1 above `hi`, a smooth cubic in between (zero slope at both ends). */
export function smoothstep(lo: number, hi: number, x: number): number {
  if (x <= lo) return 0;
  if (x >= hi) return 1;
  const t = (x - lo) / (hi - lo);
  return t * t * (3 - 2 * t);
}

/**
 * A right-handed orthonormal basis `[ex, ey, ez]` whose third vector is along `axis`.
 *
 * `ex` is the x axis made perpendicular to `ez`, unless `ez` is within about 26 degrees of the
 * x axis, in which case the y axis is used. So an axis along +z gives the identity basis. The
 * result jumps where the reference switches; no continuous choice exists on a sphere.
 */
export function basisFromAxis(axis: Vec3): readonly [Vec3, Vec3, Vec3] {
  const ez = normalize(axis);
  const ref: Vec3 = Math.abs(ez[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const ex = normalize(sub(ref, scale(ez, dot(ref, ez))));
  const ey = cross(ez, ex);
  return [ex, ey, ez];
}

/** The matrix whose rows are the basis vectors: it takes scene components to basis components. */
export function mat3FromRows(ex: Vec3, ey: Vec3, ez: Vec3): Mat3 {
  return [ex[0], ex[1], ex[2], ey[0], ey[1], ey[2], ez[0], ez[1], ez[2]];
}

export function mat3MulVec(m: Mat3, v: Vec3): Vec3 {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}

/** The transpose, which for a rotation is the inverse. */
export function mat3Transpose(m: Mat3): Mat3 {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

/** The rotation by `angle` radians about `axis`, right-handed. */
export function quatFromAxisAngle(axis: Vec3, angle: number): Quat {
  const n = normalize(axis);
  const s = Math.sin(angle / 2);
  return [n[0] * s, n[1] * s, n[2] * s, Math.cos(angle / 2)];
}

/** The rotation `b` followed by the rotation `a`. */
export function quatMul(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/** The quaternion scaled to unit length; the identity when it has none. */
export function quatNormalize(q: Quat): Quat {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  return n > 0 && Number.isFinite(n) ? [q[0] / n, q[1] / n, q[2] / n, q[3] / n] : IDENTITY_QUAT;
}

/** `v` rotated by the unit quaternion `q`. */
export function quatRotate(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]];
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q[3])), cross(u, t));
}

/** A source of repeatable random numbers. Pure layers take one as an argument. */
export interface Rng {
  /** The next number, uniform in [0, 1). */
  next(): number;
}

/**
 * A seeded generator (mulberry32): the same seed gives the same sequence on every machine.
 * It has 32 bits of state, which is plenty for laying out particles and far too little for
 * anything cryptographic.
 */
export function createRng(seed: number): Rng {
  let s = seed >>> 0;
  return {
    next(): number {
      s = (s + 0x6d2b79f5) >>> 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 15), z | 1);
      z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
      return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    },
  };
}
