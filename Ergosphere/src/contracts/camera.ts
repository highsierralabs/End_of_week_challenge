// Camera rigs and the input they read (architecture.md section 8). FROZEN: a change here is a
// contract change request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: there is one input layer (T11). It turns
// pointer, wheel and key events into one `InputFrame` per animation frame, and every rig, the
// free camera's and the ship's alike, reads that and nothing else. A second path from DOM events
// to a rig would make touch and mouse behave differently.
import { type Vec3 } from './math';
import { type CameraState } from './render';
import { type CameraPose } from './scene';
import { type SimSnapshot } from './sim';

/** What the visitor did since the previous frame, already normalised across mouse, touch and pen. */
export interface InputFrame {
  /** Primary drag (one finger, or the main button), CSS pixels. */
  readonly dragX: number;
  readonly dragY: number;
  /** Pan drag (two fingers, or the secondary button), CSS pixels. */
  readonly panX: number;
  readonly panY: number;
  /** Multiplicative zoom from a pinch or the wheel: 1 is none, above 1 moves in. */
  readonly zoom: number;
  /** Two-finger twist, radians. */
  readonly twist: number;
  /** Keys held now, as `KeyboardEvent.code` values. */
  readonly keys: ReadonlySet<string>;
  /** Virtual stick of the touch controls, each axis -1 to 1; zero when absent. */
  readonly stick: Vec3;
  /** Canvas size, CSS pixels. */
  readonly width: number;
  readonly height: number;
}

export interface CameraRig {
  /** Advance by `dt` wall seconds and give the camera for this frame. */
  update(dt: number, input: InputFrame, snapshot: SimSnapshot): CameraState;
  pose(): CameraPose;
  applyPose(pose: CameraPose): void;
  /** Follow this body (null for none), keeping the current distance where that makes sense. */
  setTarget(bodyId: string | null): void;
}

export interface CameraRigDef {
  readonly id: string;
  /** What the rig switch shows. */
  readonly title: string;
  readonly order: number;
  create(): CameraRig;
}

/** The camera as panels, tools, the tour and missions may use it. */
export interface CameraApi {
  /** Ids of the rigs available. */
  rigs(): readonly string[];
  setRig(id: string): void;
  focus(bodyId: string): void;
  /** Fit these bodies in view. */
  frame(bodyIds: readonly string[]): void;
  /** Move to a pose over `seconds` of wall time (a cut under reduced motion). */
  goTo(pose: CameraPose, seconds: number): Promise<void>;
  pose(): CameraPose;
  state(): CameraState | null;
  /** Where a scene position falls on the canvas, CSS pixels, ignoring light bending; null behind the camera. */
  project(pos: Vec3): { readonly x: number; readonly y: number } | null;
  /** The straight ray through a canvas point, ignoring light bending. Scene coordinates. */
  rayThrough(x: number, y: number): { readonly origin: Vec3; readonly dir: Vec3 };
}
