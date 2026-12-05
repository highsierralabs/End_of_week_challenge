// The camera's front door: `createCameraController(canvas, services)` joins the browser's input
// (input.ts, gestures.ts) to the camera proper (controller.ts) and the registry's rigs.
//
// The one thing to know before changing anything: the controller this returns is the app's
// `CameraApi` *and* its only reader of pointer, wheel and key events on the canvas. The shell
// hands the active pointer tool to `setTool` and hears clicks through `onTap`; it must not add
// pointer listeners of its own to the canvas, or a drag would both move the camera and do
// whatever the second listener does.
import { type CameraRigDef } from '../contracts/camera';
import { type Vec3 } from '../contracts/math';
import { type CameraState } from '../contracts/render';
import { type SimSnapshot } from '../contracts/sim';
import { type Readable } from '../contracts/ui';
import { collect } from '../registry/collect';
import { createCameraCore, type CameraCore } from './controller';
import { createGestures, type PointerTaker, type Tap } from './gestures';
import { attachInput } from './input';

export { FOCUS_SECONDS, NOTICE_HOLD_S, createCameraCore, type CameraCore, type CameraCoreOptions } from './controller';
export { halfDiagonal, shadowAngle, viewNotice, type ViewNotice, type ViewNoticeKind } from './notice';
export { FLY_BOOST, FLY_CRUISE, FLY_ID } from './fly';
export { CAMERA_KEYS, type FreeRig, type RigOptions } from './freecam';
export { createGestures, idleInput, type Gestures, type PointerSample, type PointerTaker, type Tap, type WheelSample } from './gestures';
export { ORBIT_ID, ORBIT_RAD_PER_PX } from './orbit';
export { DIST_MAX, DIST_MIN, FOV_DEFAULT, FOV_MAX, FOV_MIN, fitDistance, placementOf, poseLookingAt, poseOf, type LookingAt, type Placement } from './pose';
export { HORIZON_KEEP, INSIDE_FLOOR_M, SURFACE_KEEP } from './solids';

// The registry's rigs, found by the same literal pattern as `src/registry/tools.ts` (Rev 4).
// Importing them from there would bring the pointer tools' code, eagerly globbed in the same
// module, into the first load; the shell loads the tools lazily. `collect` checks the files as
// the registry does, and tests/camera compares this list with the registry's.
export const registeredRigs: readonly CameraRigDef[] = collect<CameraRigDef>(import.meta.glob('../**/rig.ts', { eager: true }), 'rigs');

/** What the controller may be given. Every field is optional; the store itself fits (`snapshot`). */
export interface CameraServices {
  /** The newest snapshot, for calls that arrive before the first `update`. */
  readonly snapshot?: Readable<SimSnapshot | null>;
  /** Overrides the browser's `prefers-reduced-motion` (the settings panel's switch). */
  readonly reducedMotion?: () => boolean;
  /** Rigs to use in place of the registry's. */
  readonly rigs?: readonly CameraRigDef[];
  /** False leaves the V and I keys to the caller. */
  readonly shortcuts?: boolean;
}

export interface CameraController extends Omit<CameraCore, 'update'> {
  /** Read this frame's input, advance by `dt` wall seconds, and give the camera for the frame. */
  update(dt: number, snapshot: SimSnapshot): CameraState;
  /** The pointer tool that is offered every pointer event before the camera, or null. */
  setTool(tool: PointerTaker | null): void;
  /** Hear clicks and taps on the canvas (a press and release with no drag). Returns the function that stops listening. */
  onTap(fn: (tap: Tap) => void): () => void;
  /** The on-screen stick of the touch controls: right, up and forward, each -1 to 1. */
  setStick(stick: Vec3): void;
  /** Remove every listener. */
  dispose(): void;
}

export function createCameraController(canvas: HTMLElement, services: CameraServices = {}): CameraController {
  const gestures = createGestures();
  const detach = attachInput(canvas, gestures);
  const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const core = createCameraCore({
    rigs: services.rigs ?? registeredRigs,
    reducedMotion: services.reducedMotion ?? ((): boolean => query?.matches ?? false),
    snapshot: () => services.snapshot?.peek() ?? null,
    shortcuts: services.shortcuts,
  });
  return {
    ...core,
    update: (dt, snapshot) => core.update(dt, gestures.take(canvas.clientWidth, canvas.clientHeight), snapshot),
    setTool: (tool) => gestures.setTool(tool),
    onTap: (fn) => gestures.onTap(fn),
    setStick: (stick) => gestures.setStick(stick),
    dispose: detach,
  };
}
