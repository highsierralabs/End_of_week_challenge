// PURPOSE: The little vector and quaternion arithmetic the smoke checks need to place the camera
//          and to work out, independently of the app, which side of a disk comes towards it.
// USAGE:   import { poseFacing, rotate, ... } from '../geometry.mjs';
// OUTPUT:  none of its own.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: this is written again here on purpose, not
// imported from src/, so that a check cannot pass because the app and its test share a mistake.
// The conventions are the app's published ones (src/contracts/math.ts, src/camera/pose.ts): a
// quaternion is [x, y, z, w]; a pose's orientation takes the camera's axes (x right, y up, z
// back, towards the camera from the point looked at) to the scene's.

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => Math.hypot(a[0], a[1], a[2]);
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const unit = (a) => { const n = norm(a); return n > 0 ? scale(a, 1 / n) : [0, 0, 1]; };

/** `v` rotated by the unit quaternion `q` = [x, y, z, w]. */
export function rotate(q, v) {
  const u = [q[0], q[1], q[2]];
  const t = scale(cross(u, v), 2);
  const ut = cross(u, t);
  return [v[0] + q[3] * t[0] + ut[0], v[1] + q[3] * t[1] + ut[1], v[2] + q[3] * t[2] + ut[2]];
}

/** The unit quaternion whose rotation takes the x, y and z axes to the orthonormal `x`, `y`, `z` (right-handed). */
export function quatFromAxes(x, y, z) {
  // Shepperd's method on the rotation matrix whose columns are x, y, z.
  const m00 = x[0], m01 = y[0], m02 = z[0];
  const m10 = x[1], m11 = y[1], m12 = z[1];
  const m20 = x[2], m21 = y[2], m22 = z[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = 2 * Math.sqrt(tr + 1);
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
  }
  const n = Math.hypot(...q);
  return q.map((c) => c / n);
}

/**
 * A camera pose (src/contracts/scene.ts CameraPose) looking at body `target` from `distance`
 * away, at `inclination` radians from the unit vector `axis`, with the picture's up along the
 * part of `axis` that is across the line of sight. Returns the pose and the camera's axes.
 */
export function poseFacing({ target, axis, inclination, distance, fovY }) {
  const k = unit(axis);
  // Any direction across the axis, to tilt away from it.
  const helper = Math.abs(k[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const across = unit(cross(helper, k));
  const back = unit([
    Math.cos(inclination) * k[0] + Math.sin(inclination) * across[0],
    Math.cos(inclination) * k[1] + Math.sin(inclination) * across[1],
    Math.cos(inclination) * k[2] + Math.sin(inclination) * across[2],
  ]);
  const up = unit(sub(k, scale(back, dot(k, back))));
  const right = cross(up, back);
  return {
    pose: { rig: 'orbit', target, offset: [0, 0, 0], distance, orientation: quatFromAxes(right, up, back), fovY },
    right,
    up,
    back,
  };
}
