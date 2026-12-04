// Rotation helpers the camera needs beyond the contract's: conjugate, basis to quaternion,
// logarithm and exponential, and interpolation of rotations and of directions.
//
// The one thing to know before changing anything: a camera's orientation takes the camera's own
// axes to the scene's. The camera's x is right, y is up and z is *back*: it looks along -z, the
// right-handed convention. `CameraPose.orientation` is stored in this convention, so changing it
// would turn every saved scene and share link.
import { type Quat, type Vec3, cross, dot, norm, normalize, quatNormalize, quatRotate, scale, sub } from '../contracts/math';

export const AXIS_X: Vec3 = [1, 0, 0];
export const AXIS_Y: Vec3 = [0, 1, 0];
export const AXIS_Z: Vec3 = [0, 0, 1];

export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

/** The inverse of a unit quaternion. */
export const quatConj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

/** The camera's axes as scene vectors. */
export interface Axes {
  readonly right: Vec3;
  readonly up: Vec3;
  readonly back: Vec3;
  readonly forward: Vec3;
}

export function axesOf(q: Quat): Axes {
  const back = quatRotate(q, AXIS_Z);
  return { right: quatRotate(q, AXIS_X), up: quatRotate(q, AXIS_Y), back, forward: [-back[0], -back[1], -back[2]] };
}

/** The rotation whose matrix has these three orthonormal vectors as columns (Shepperd's method: the largest pivot is used, so no branch divides by a small number). */
export function quatFromBasis(x: Vec3, y: Vec3, z: Vec3): Quat {
  const m00 = x[0], m10 = x[1], m20 = x[2];
  const m01 = y[0], m11 = y[1], m21 = y[2];
  const m02 = z[0], m12 = z[1], m22 = z[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return quatNormalize([(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]);
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return quatNormalize([s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]);
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return quatNormalize([(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]);
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return quatNormalize([(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]);
}

/**
 * The orientation of a camera that sits in the direction `back` from what it looks at, with the
 * scene's `upHint` as near to its up as that allows. A `back` along the hint gets the x axis as
 * its right, so the result is always a rotation.
 */
export function quatLooking(back: Vec3, upHint: Vec3 = AXIS_Z): Quat {
  const b = normalize(back);
  let right = cross(upHint, b);
  if (norm(right) < 1e-9) right = cross(AXIS_Y, b);
  if (norm(right) < 1e-9) right = AXIS_X;
  right = normalize(right, AXIS_X);
  return quatFromBasis(right, cross(b, right), b);
}

/** The rotation vector (axis times angle, at most pi) of a unit quaternion. */
export function quatLog(q: Quat): Vec3 {
  const sign = q[3] < 0 ? -1 : 1;
  const s = Math.hypot(q[0], q[1], q[2]);
  if (s < 1e-12) return [2 * sign * q[0], 2 * sign * q[1], 2 * sign * q[2]];
  const k = (2 * Math.atan2(s, sign * q[3])) / s;
  return [sign * q[0] * k, sign * q[1] * k, sign * q[2] * k];
}

/** The unit quaternion of a rotation vector. */
export function quatExp(v: Vec3): Quat {
  const angle = norm(v);
  if (angle < 1e-12) return quatNormalize([v[0] / 2, v[1] / 2, v[2] / 2, 1]);
  const s = Math.sin(angle / 2) / angle;
  return [v[0] * s, v[1] * s, v[2] * s, Math.cos(angle / 2)];
}

/** From `a` to `b` along the shorter arc; `t` 0 gives `a` and 1 gives `b`, each exactly. */
export function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  if (t <= 0) return a;
  if (t >= 1) return b;
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = d < 0 ? -1 : 1;
  d *= sign;
  let wa = 1 - t;
  let wb = t;
  if (d < 0.9995) {
    const theta = Math.acos(clamp(d, -1, 1));
    const s = Math.sin(theta);
    wa = Math.sin((1 - t) * theta) / s;
    wb = Math.sin(t * theta) / s;
  }
  wb *= sign;
  return quatNormalize([a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb, a[3] * wa + b[3] * wb]);
}

/**
 * From the unit vector `a` to the unit vector `b` along the great circle between them. When
 * they are opposite there is no shortest way; the arc then goes through `via`, made
 * perpendicular to `a`.
 */
export function slerpDir(a: Vec3, b: Vec3, t: number, via: Vec3 = AXIS_Z): Vec3 {
  const d = clamp(dot(a, b), -1, 1);
  if (d > 0.999999) return normalize([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], a);
  let side: Vec3;
  if (d < -0.999999) {
    side = sub(via, scale(a, dot(via, a)));
    if (norm(side) < 1e-6) side = sub(AXIS_X, scale(a, a[0]));
    side = normalize(side, AXIS_Y);
  } else {
    side = normalize(sub(b, scale(a, d)), AXIS_Y);
  }
  const angle = Math.acos(d) * t;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [a[0] * c + side[0] * s, a[1] * c + side[1] * s, a[2] * c + side[2] * s];
}
