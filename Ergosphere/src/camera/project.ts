// Between scene positions and canvas pixels, as a plain pinhole camera in flat space.
//
// The one thing to know before changing anything: both directions ignore the bending of light,
// on purpose. They serve labels, selection and the throw tool, which place things at their
// coordinate positions as the overlays do (architecture.md section 7), not where their lensed
// images appear. Near a hole a label therefore sits beside the image of its body, not on it.
import { type Vec3, add, cross, dot, normalize, scale, sub } from '../contracts/math';
import { type CameraState } from '../contracts/render';
import { type CameraAxes } from '../physics/kerr/observers';

/** A camera reduced to what flat-space projection needs. */
export interface Pinhole {
  readonly pos: Vec3;
  readonly axes: CameraAxes;
  /** Vertical field of view, radians. */
  readonly fovY: number;
  /** Canvas size, CSS pixels. */
  readonly width: number;
  readonly height: number;
}

/**
 * Flat-space axes from a camera state alone, for a rig that does not report its own (the
 * ship): the spatial parts of the tetrad's forward and up legs, made orthonormal as plain
 * vectors. Close to a hole these lean away from the legs themselves; far away they are the same.
 */
export function axesFromState(state: CameraState): CameraAxes {
  const leg = (i: 1 | 2 | 3): Vec3 => [state.tetrad[i][1], state.tetrad[i][2], state.tetrad[i][3]];
  const forward = normalize(leg(3), [0, 0, -1]);
  let up = leg(2);
  up = normalize(sub(up, scale(forward, dot(up, forward))), [0, 1, 0]);
  return { right: cross(forward, up), up, forward };
}

/** Where a scene position falls on the canvas, CSS pixels from the top left; null when it is not in front of the camera. */
export function projectPoint(cam: Pinhole, pos: Vec3): { readonly x: number; readonly y: number } | null {
  const v = sub(pos, cam.pos);
  const depth = dot(v, cam.axes.forward);
  if (!(depth > 0)) return null;
  const halfY = Math.tan(cam.fovY / 2);
  const halfX = (halfY * cam.width) / Math.max(1, cam.height);
  const nx = dot(v, cam.axes.right) / (depth * halfX);
  const ny = dot(v, cam.axes.up) / (depth * halfY);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
  return { x: (nx * 0.5 + 0.5) * cam.width, y: (0.5 - ny * 0.5) * cam.height };
}

/** The straight ray from the camera through a canvas point: the inverse of `projectPoint`. */
export function rayThroughPoint(cam: Pinhole, x: number, y: number): { readonly origin: Vec3; readonly dir: Vec3 } {
  const halfY = Math.tan(cam.fovY / 2);
  const halfX = (halfY * cam.width) / Math.max(1, cam.height);
  const nx = (x / Math.max(1, cam.width)) * 2 - 1;
  const ny = 1 - (y / Math.max(1, cam.height)) * 2;
  const dir = add(add(cam.axes.forward, scale(cam.axes.right, nx * halfX)), scale(cam.axes.up, ny * halfY));
  return { origin: cam.pos, dir: normalize(dir, cam.axes.forward) };
}
