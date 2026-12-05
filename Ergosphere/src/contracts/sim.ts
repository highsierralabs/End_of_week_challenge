// The simulation's interface: commands in, snapshots and events out, and what a plug-in system
// of the worker sees (architecture.md section 4). FROZEN: a change here is a contract change
// request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: the worker owns the live world and the main
// thread never integrates a massive body. Everything the interface, the renderer and the fluid
// know about the world they read from a `SimSnapshot`, by the offsets below. The snapshot's
// numbers are Float64 in sim units and absolute scene coordinates: subtract the frame origin on
// the CPU before anything goes to a shader (render.ts, `toRender`).
import { type Rng, type Vec3 } from './math';
import { type DiskSpec, type HoleParams, type RemnantInfo } from './physics';
import { type Body, type BodyKind, type Scene } from './scene';

/** Numbers per body in `SimSnapshot.state`, and where each quantity starts. */
export const BODY_STRIDE = 12;
export const OFF_POS = 0;
export const OFF_VEL = 3;
export const OFF_MASS = 6;
export const OFF_CHI = 7;
export const OFF_RADIUS = 10;
export const OFF_TAU = 11;

/** What does not change from step to step about a body. Index-aligned with the state array. */
export interface BodyMeta {
  readonly id: string;
  readonly kind: BodyKind;
  readonly name: string;
  readonly color: string | null;
  /** Black holes only. */
  readonly disk: DiskSpec | null;
  /** Stars: effective temperature; clouds: gas temperature; else null. Kelvin. */
  readonly temperature: number | null;
  /** Stars only. */
  readonly polytrope: 1.5 | 3 | null;
  /** Stars only: the star type key it was made from. */
  readonly type: string | null;
  /** The probe the visitor flies. */
  readonly piloted: boolean;
  /** True while a body is resolved into fluid: it still pulls on others but is not drawn as a body. */
  readonly ghost: boolean;
}

/** The fields of a body an edit may change. Sim units. */
export interface BodyPatch {
  readonly name?: string;
  readonly mass?: number;
  readonly pos?: Vec3;
  readonly vel?: Vec3;
  readonly chi?: Vec3;
  readonly disk?: DiskSpec | null;
  readonly radius?: number;
  readonly temperature?: number;
  readonly color?: string | null;
  /** Stars only: the polytropic index and the star-type key (CCR-2, from T15, 2026-12-04). */
  readonly polytrope?: 1.5 | 3;
  readonly type?: string;
}

/** Commands that change the scene and are therefore undoable (the store wraps them). */
export type EditCommand =
  | { readonly type: 'addBody'; readonly body: Body }
  | { readonly type: 'removeBody'; readonly id: string }
  | { readonly type: 'editBody'; readonly id: string; readonly patch: BodyPatch }
  /** Several edits applied in order as one step: one undo entry, one snapshot revision (CCR-7, from T20). */
  | { readonly type: 'batch'; readonly edits: readonly EditCommand[] };

export type SimCommand =
  | EditCommand
  | { readonly type: 'load'; readonly scene: Scene }
  /** Integrate until simulation time `until`, or until `budgetMs` of wall time is spent. Always answered by a snapshot. */
  | { readonly type: 'advance'; readonly until: number; readonly budgetMs: number }
  /** Proper acceleration of a probe in its own frame (forward, left, up), in sim units. */
  | { readonly type: 'thrust'; readonly id: string; readonly accel: Vec3 }
  /** Mass and angular momentum (about the hole, sim units) to add to a hole: what the fluid fed it. */
  | { readonly type: 'accrete'; readonly holeId: string; readonly mass: number; readonly angMom: Vec3 }
  /** A message from the main-thread half of a system to its worker half. */
  | { readonly type: 'report'; readonly system: string; readonly payload: unknown }
  /** Ask for the live world as a scene; answered by a `Scene`. */
  | { readonly type: 'exportScene' }
  | { readonly type: 'setOption'; readonly key: string; readonly value: unknown };

export type SimEvent =
  | { readonly type: 'capture'; readonly t: number; readonly bodyId: string; readonly holeId: string; readonly mass: number }
  | { readonly type: 'collision'; readonly t: number; readonly survivorId: string; readonly absorbedId: string }
  | { readonly type: 'merger-start'; readonly t: number; readonly ids: readonly [string, string]; readonly predicted: RemnantInfo }
  | { readonly type: 'merger-peak'; readonly t: number; readonly ids: readonly [string, string] }
  | { readonly type: 'remnant'; readonly t: number; readonly id: string; readonly from: readonly [string, string]; readonly info: RemnantInfo }
  | { readonly type: 'resolve-star'; readonly t: number; readonly bodyId: string; readonly anchorId: string }
  | { readonly type: 'swallowed-whole'; readonly t: number; readonly bodyId: string; readonly holeId: string }
  /** A planet or moon came inside its Roche limit and was torn into debris (CCR-13, from T34). `byId` is the hole, star or planet whose tide did it. */
  | { readonly type: 'torn'; readonly t: number; readonly bodyId: string; readonly byId: string; readonly mass: number }
  | { readonly type: 'escape'; readonly t: number; readonly bodyId: string }
  | { readonly type: 'probe-lost'; readonly t: number; readonly bodyId: string }
  | { readonly type: 'system-disabled'; readonly t: number; readonly system: string; readonly reason: string }
  | { readonly type: 'refused'; readonly t: number; readonly reason: string }
  /** Something the visitor should know that is not a refusal: a fallback taken, a step stuck (CCR-5, from T08). */
  | { readonly type: 'notice'; readonly t: number; readonly reason: string };

/** What is holding the simulation below the time warp that was asked for. */
export type Limiter = 'none' | 'cpu' | 'fluid' | 'paused';

export interface SimDiagnostics {
  /** Total energy of the massive bodies (Newtonian, with the 1PN correction where it is active). */
  readonly energy: number;
  readonly momentum: Vec3;
  readonly angMom: Vec3;
  /** Integrator steps taken in the last advance, and the size of the last one. */
  readonly steps: number;
  readonly dt: number;
}

/** The world at one instant, as the main thread receives it each frame. */
export interface SimSnapshot {
  /** Simulation time reached. */
  readonly t: number;
  /** Bumped whenever a body is added, removed or its meta changes. */
  readonly rev: number;
  /** Number of bodies. */
  readonly n: number;
  /** `n * BODY_STRIDE` numbers, by the offsets above. */
  readonly state: Float64Array;
  /** One entry per body, in the same order. Always present on the main thread (the client keeps it between revisions). */
  readonly meta: readonly BodyMeta[];
  /** What happened since the previous snapshot, oldest first. */
  readonly events: readonly SimEvent[];
  /** Simulation seconds per wall second actually reached in the last advance. */
  readonly warpAchieved: number;
  readonly limiter: Limiter;
  readonly diag: SimDiagnostics;
  /** Payloads from systems, keyed by system id ('probe', 'gw', 'merger', 'trails', ...). */
  readonly extras: Readonly<Record<string, unknown>>;
}

/** Index of the body with this id in a snapshot, or -1. */
export function indexOfBody(snapshot: SimSnapshot, id: string): number {
  return snapshot.meta.findIndex((m) => m.id === id);
}

/** Three numbers of body `i` starting at `offset` (OFF_POS, OFF_VEL or OFF_CHI). */
export function vecOf(snapshot: SimSnapshot, i: number, offset: number): Vec3 {
  const k = i * BODY_STRIDE + offset;
  const s = snapshot.state;
  return [s[k] ?? 0, s[k + 1] ?? 0, s[k + 2] ?? 0];
}

/** One number of body `i` at `offset` (OFF_MASS, OFF_RADIUS or OFF_TAU). */
export function numOf(snapshot: SimSnapshot, i: number, offset: number): number {
  return snapshot.state[i * BODY_STRIDE + offset] ?? 0;
}

/** The black holes of a snapshot with their indices, heaviest first. */
export function holesOf(snapshot: SimSnapshot): { readonly index: number; readonly id: string; readonly hole: HoleParams; readonly disk: DiskSpec | null }[] {
  const out: { index: number; id: string; hole: HoleParams; disk: DiskSpec | null }[] = [];
  snapshot.meta.forEach((m, index) => {
    if (m.kind !== 'blackhole') return;
    out.push({ index, id: m.id, disk: m.disk, hole: { mass: numOf(snapshot, index, OFF_MASS), chi: vecOf(snapshot, index, OFF_CHI), pos: vecOf(snapshot, index, OFF_POS), vel: vecOf(snapshot, index, OFF_VEL) } });
  });
  return out.sort((a, b) => b.hole.mass - a.hole.mass || a.index - b.index);
}

/**
 * The live world as the integrator, the forces and the systems see it: a structure of arrays.
 * Body `i` has position `pos[3i .. 3i+2]` and so on. Only the first `count` bodies are live.
 * Nothing here allocates per step; systems must not either.
 */
export interface World {
  /** Simulation time. */
  t: number;
  /** Live bodies. */
  count: number;
  readonly capacity: number;
  readonly pos: Float64Array;
  readonly vel: Float64Array;
  readonly mass: Float64Array;
  /** Dimensionless spin vectors, 3 per body; zero for anything that is not a hole. */
  readonly chi: Float64Array;
  readonly radius: Float64Array;
  /** Proper time of each body's clock; only probes' are kept up. */
  readonly tau: Float64Array;
  /** Index-aligned with the arrays. Replace an entry to change it; never mutate one. */
  readonly meta: BodyMeta[];
  /** The only source of randomness in the worker. */
  readonly rng: Rng;
  indexOf(id: string): number;
  /** Add a body; returns its index, or -1 when the limit for its kind is reached. */
  addBody(body: Body): number;
  /** Remove a body. The last body moves into its place, so indices held across this call are stale. */
  removeBody(index: number): void;
  /** Queue an event for the next snapshot. */
  emit(event: SimEvent): void;
}

/** A plug-in of the worker. Every hook is optional; a hook that throws disables the system. */
export interface SimSystem {
  /** Add this system's accelerations into `out` (3 per body). Called inside every force evaluation. */
  accel?(world: World, out: Float64Array): void;
  /** Called between integrator steps with the step just taken. */
  afterStep?(world: World, dt: number): void;
  onCommand?(cmd: SimCommand, world: World): void;
  /** A `report` command addressed to this system. */
  onReport?(payload: unknown, world: World): void;
  /** Put this system's payload for the main thread under its id in `extras`. */
  snapshot?(world: World, extras: Record<string, unknown>): void;
  /**
   * True takes body `i` out of the ordinary laws of motion and out of capture and collision
   * handling: the system moves it itself (the merger system does this for a merging pair, the
   * probe system for a piloted probe inside a horizon).
   */
  claims?(world: World, index: number): boolean;
  /**
   * Extra first-order state this system wants integrated with the bodies, on the same substeps:
   * d(state[k])/dt = what `rate` writes to out[k]. Only the first `size(world)` entries are live.
   * `rate` runs inside every force evaluation and must not allocate. (CCR-4, from T19, 2026-12-04;
   * the same shape as the integrator's `RateSet`, restated because contracts may not import
   * physics.)
   */
  rates?: {
    readonly state: Float64Array;
    size(world: World): number;
    rate(world: World, out: Float64Array): void;
  };
}

export interface SimSystemDef {
  readonly id: string;
  readonly order: number;
  create(world: World): SimSystem;
}
