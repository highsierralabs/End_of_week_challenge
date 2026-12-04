// What a `CameraPose` means, for every rig of the free camera, and how to make one.
//
// The one thing to know before changing anything: a pose means the same thing whichever rig
// made it. The point looked at is the target body's position plus `offset` (or `offset` alone
// with no target); the camera sits `distance` behind that point along its own back axis; and
// `orientation` takes the camera's axes (x right, y up, z back) to the scene's. That shared
// meaning is why switching between orbiting and flying does not move the picture, and why a
// pose saved by one rig can be opened by the other. This file imports only the contracts, so a
// scenario may use it to place its camera.
import { type Quat, type Vec3, add, quatNormalize, quatRotate, scale, sub } from '../contracts/math';
import { type CameraPose } from '../contracts/scene';
import { AXIS_Z, clamp, quatLooking } from './quat';

const DEG = Math.PI / 180;
/** The telescope end: 0.01 degrees shows M87* from where we are. */
export const FOV_MIN = 0.01 * DEG;
export const FOV_MAX = 100 * DEG;
export const FOV_DEFAULT = 50 * DEG;
/** Sim lengths: about 15 metres, and about half a million parsecs. */
export const DIST_MIN = 0.01;
export const DIST_MAX = 1e19;

/** Where a camera is and how it is turned, in whatever frame the caller says. */
export interface Placement {
  readonly pos: Vec3;
  readonly q: Quat;
  /** Distance to the point looked at. */
  readonly dist: number;
  readonly fovY: number;
}

/** A unit quaternion from anything: one that is already unit to rounding is returned untouched, so applying a pose and reading it back gives the same numbers. */
export function unitQuat(q: Quat): Quat {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  return Math.abs(n - 1) < 1e-12 ? q : quatNormalize(q);
}

/** The pose with its numbers brought inside the camera's limits; a usable pose comes back with the same values. */
export function cleanPose(pose: CameraPose): CameraPose {
  const fin = (v: Vec3): Vec3 => (Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]) ? v : [0, 0, 0]);
  return {
    rig: pose.rig,
    target: pose.target,
    offset: fin(pose.offset),
    distance: Number.isFinite(pose.distance) ? clamp(pose.distance, DIST_MIN, DIST_MAX) : 60,
    orientation: unitQuat(pose.orientation),
    fovY: Number.isFinite(pose.fovY) ? clamp(pose.fovY, FOV_MIN, FOV_MAX) : FOV_DEFAULT,
  };
}

/** Where a pose puts the camera, given where its target is (the zero vector for no target). */
export function placementOf(pose: CameraPose, targetPos: Vec3): Placement {
  const back = quatRotate(pose.orientation, AXIS_Z);
  return { pos: add(add(targetPos, pose.offset), scale(back, pose.distance)), q: pose.orientation, dist: pose.distance, fovY: pose.fovY };
}

/** The pose of a camera placed at `place`, looking at the point `place.dist` ahead of it. */
export function poseOf(place: Placement, rig: string, target: string | null, targetPos: Vec3): CameraPose {
  const back = quatRotate(place.q, AXIS_Z);
  return { rig, target, offset: sub(sub(place.pos, scale(back, place.dist)), targetPos), distance: place.dist, orientation: place.q, fovY: place.fovY };
}

export interface LookingAt {
  /** Body to follow, or null to look at a fixed point of the scene. */
  readonly target: string | null;
  /** The point looked at, relative to the target. Default: the target itself. */
  readonly offset?: Vec3;
  readonly distance: number;
  /** Where the camera stands, as an angle about the scene's +z from +x, radians. */
  readonly azimuth: number;
  /** Its height above the scene's xy plane, radians: 0 is edge-on to a disk in that plane, pi/2 looks straight down the +z axis. */
  readonly elevation: number;
  readonly fovY?: number;
  readonly rig?: string;
}

/** A pose that looks at a body or a point from a given direction, with the scene's +z up. */
export function poseLookingAt(o: LookingAt): CameraPose {
  const ce = Math.cos(o.elevation);
  const back: Vec3 = [ce * Math.cos(o.azimuth), ce * Math.sin(o.azimuth), Math.sin(o.elevation)];
  return cleanPose({ rig: o.rig ?? 'orbit', target: o.target, offset: o.offset ?? [0, 0, 0], distance: o.distance, orientation: quatLooking(back), fovY: o.fovY ?? FOV_DEFAULT });
}

/** The distance at which something `extent` in half-height just fits the view with a margin, for a canvas `aspect` wide per unit of height. */
export function fitDistance(extent: number, fovY: number, aspect: number): number {
  const half = Math.tan(clamp(fovY, FOV_MIN, FOV_MAX) / 2);
  const narrow = Math.min(half, half * Math.max(aspect, 0.1));
  return clamp((1.15 * extent) / narrow, DIST_MIN, DIST_MAX);
}
