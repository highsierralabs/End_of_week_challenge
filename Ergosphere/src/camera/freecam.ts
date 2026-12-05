// What the orbit rig and the fly rig share: their options, the keys they read, and the step
// from "a position and an orientation" to the observer the lens pass needs.
//
// The one thing to know before changing anything: the free camera is not a body. It moves
// through the scene's coordinates however the visitor likes, faster than light if they wish,
// and its own motion never enters the picture: whatever it does, the picture is the one seen by
// the observer who sits on the simulation's time slices at that point (architecture.md section
// 5.2, T02's `sliceObserver`). So a rig hands over a position and three axes, and this file
// turns them into a four-velocity and a tetrad. The notes say so to the visitor.
import { type CameraRig } from '../contracts/camera';
import { type Quat, type Vec3, type Vec4 } from '../contracts/math';
import { MAX_HOLES, type HoleParams } from '../contracts/physics';
import { type CameraState } from '../contracts/render';
import { holesOf, type SimSnapshot } from '../contracts/sim';
import { sliceObserver, type CameraAxes } from '../physics/kerr/observers';
import { axesOf } from './quat';

export interface RigOptions {
  /** The visitor chose to cross horizons: a hole's keep-out shrinks to a floor around its ring. */
  readonly goInside: boolean;
  /** False under reduced motion: nothing glides or coasts, the camera is where the input put it. */
  readonly smooth: boolean;
}

/** A rig of the free camera: the contract's rig plus what the controller needs for picking and options. */
export interface FreeRig extends CameraRig {
  setOptions(options: Partial<RigOptions>): void;
  /** The camera's axes as plain scene directions, as of the last update. */
  axes(): CameraAxes;
}

export function isFreeRig(rig: CameraRig): rig is FreeRig {
  const r = rig as Partial<FreeRig>;
  return typeof r.setOptions === 'function' && typeof r.axes === 'function';
}

/** The keys the free camera reads, as `KeyboardEvent.code` values, for the shell's shortcut list. */
export const CAMERA_KEYS: readonly { readonly keys: string; readonly orbit: string; readonly fly: string }[] = [
  { keys: 'W S', orbit: 'Move in and out', fly: 'Fly forward and back' },
  { keys: 'A D', orbit: 'Orbit left and right', fly: 'Slide left and right' },
  { keys: 'Q E', orbit: 'Orbit down and up', fly: 'Sink and rise' },
  { keys: 'Arrow keys', orbit: 'Orbit; with Shift, slide the view', fly: 'Look around' },
  { keys: 'Z C', orbit: 'Roll', fly: 'Roll' },
  { keys: '+ -', orbit: 'Move in and out', fly: 'Fly forward and back' },
  { keys: '[ ]', orbit: 'Widen and narrow the field of view', fly: 'Widen and narrow the field of view' },
  { keys: 'Shift', orbit: 'With the arrow keys or a drag: slide the view', fly: 'Fly four times faster' },
  { keys: 'Alt', orbit: 'With the wheel: change the field of view', fly: 'With the wheel: change the field of view' },
  { keys: 'V', orbit: 'Switch to flying', fly: 'Switch to orbiting' },
  { keys: 'I', orbit: 'Allow or forbid going inside a black hole', fly: 'Allow or forbid going inside a black hole' },
];

/** Codes that move the camera while held; holding one takes the camera back from a transition. */
export const MOTION_KEYS: readonly string[] = [
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyZ', 'KeyC', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'BracketLeft', 'BracketRight',
];

export function held(keys: ReadonlySet<string>, ...codes: string[]): boolean {
  for (const c of codes) if (keys.has(c)) return true;
  return false;
}

/** +1, -1 or 0 from two groups of keys. */
export function axis(keys: ReadonlySet<string>, plus: readonly string[], minus: readonly string[]): number {
  return (held(keys, ...plus) ? 1 : 0) - (held(keys, ...minus) ? 1 : 0);
}

/** A number from an input frame, or zero when it is not one: no NaN gets past the rigs' front door. */
export const num = (x: number): number => (Number.isFinite(x) ? x : 0);

/** A frame's time step as the rigs use it: never negative, never NaN, and at most a tenth of a second, so a stalled tab does not fling the camera. */
export function stepOf(dt: number): number {
  return Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
}

/** The holes the lens pass holds and the camera's frame is made for: the snapshot's heaviest `MAX_HOLES`. */
export function lensHoles(snapshot: SimSnapshot): HoleParams[] {
  return holesOf(snapshot).slice(0, MAX_HOLES).map((h) => h.hole);
}

const finite4 = (v: Vec4): boolean => Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]) && Number.isFinite(v[3]);

/**
 * The camera as an observer: the slice observer at `pos` for the snapshot's holes (the
 * heaviest `MAX_HOLES`, the ones the lens pass holds), its frame lined up with the rig's axes.
 * Should the frame ever fail to be finite, the flat-space frame is returned instead: no NaN
 * leaves here.
 */
export function observerState(pos: Vec3, q: Quat, fovY: number, rig: string, moving: boolean, snapshot: SimSnapshot): { readonly state: CameraState; readonly axes: CameraAxes } {
  const a = axesOf(q);
  const axes: CameraAxes = { right: a.right, up: a.up, forward: a.forward };
  const holes = lensHoles(snapshot);
  const frame = sliceObserver(pos, holes, axes);
  if (frame.tetrad.every(finite4)) return { state: { pos, u: frame.u, tetrad: frame.tetrad, fovY, rig, moving }, axes };
  const flat = (v: Vec3): Vec4 => [0, v[0], v[1], v[2]];
  const u: Vec4 = [1, 0, 0, 0];
  return { state: { pos, u, tetrad: [u, flat(a.right), flat(a.up), flat(a.forward)], fovY, rig, moving }, axes };
}
