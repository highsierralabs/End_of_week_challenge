// How the gas layer and the disruption panel reach the fluid (plan T23). The fluid (plan T22) is
// made by the app shell (src/app/boot.ts), which hands it here once with `linkGas`; the layer
// and the panel read it back with `gasSource`. Also the short history of each pool that both
// need and neither can get from a snapshot: when it was resolved and when it passed closest to
// its hole.
//
// The one thing to know before changing anything: nothing here may require the link. Until the
// app shell calls `linkGas`, `gasSource()` is null: the layer then draws from the particle
// textures alone (FrameContext.fluid) and the panel from the worker's read-out alone. The
// history is written by the layer, once per frame, because the layer sees every snapshot and
// the panel may be closed.
import { type Vec3 } from '../../contracts/math';
// Types only, from their files (Rev 5): `import type` is erased whole, where `import { type X }`
// keeps the module as a side-effect import under verbatimModuleSyntax and brought the sph barrel,
// and with it the fluid, into the first load.
import type { AccretionHistory, PoolView } from '../../sph/fluid';
import type { FluidScale } from '../../sph/layout';
import type { FallbackCurve, FallbackOptions } from '../../physics/tidal/fallback';

/** The part of T22's `Fluid` the gas needs: it is that object, narrowed. */
export interface GasSource {
  readonly scale: FluidScale | null;
  readonly time: number;
  pools(): PoolView[];
  energies(poolId: string): { energy: Float64Array; mass: Float64Array; holeMass: number } | null;
  fallback(poolId: string, options?: FallbackOptions): FallbackCurve | null;
  /** What the holes have swallowed of a pool over time (T22 Rev 2), for the light curve. */
  accretion(poolId: string): AccretionHistory | null;
}

let source: GasSource | null = null;

/** The app shell hands over the fluid it made (`createFluid`). Null takes it back. */
export function linkGas(fluid: GasSource | null): void {
  source = fluid;
}

/** The fluid, once the app shell has linked it. */
export function gasSource(): GasSource | null {
  return source;
}

/** What happened to one resolved body, as seen from the snapshots. Sim units and sim times. */
export interface GasHistory {
  readonly bodyId: string;
  /** Simulation time the body was first seen turned into gas. */
  readonly resolvedAt: number;
  /** Closest distance of the gas's centre to its hole so far, and when. */
  closest: number;
  closestAt: number;
  /** Id of the hole the distance is about. */
  holeId: string | null;
  /** Simulation time last seen as gas. */
  lastSeen: number;
}

const histories = new Map<string, GasHistory>();

/** The history of a body that is or was gas, or null. */
export function gasHistory(bodyId: string): GasHistory | null {
  return histories.get(bodyId) ?? null;
}

/** Every history, newest first. */
export function gasHistories(): GasHistory[] {
  return [...histories.values()].sort((a, b) => b.resolvedAt - a.resolvedAt);
}

/** Forget everything: a new scene. */
export function clearGasHistory(): void {
  histories.clear();
}

let historyScene: number | null = null;

/**
 * The worker's scene number (T22's `TdeExtra.scene`) of the frame being drawn: when it changes,
 * every history goes. Pool ids are body ids, the same from one load to the next, and a reload
 * need not run time backwards (Rev 2, review finding 6). Null (no tde system) changes nothing.
 */
export function noteScene(scene: number | null): void {
  if (scene === null || scene === historyScene) return;
  if (historyScene !== null) histories.clear();
  historyScene = scene;
}

/**
 * Record that `bodyId` is gas at time `t`, with its centre at `com` and its hole at `hole`
 * (null when there is none). The first call is the moment it was resolved. Time running
 * backwards is a new scene and clears every history.
 */
export function noteGas(bodyId: string, t: number, com: Vec3, hole: { readonly id: string; readonly pos: Vec3 } | null): GasHistory {
  let h = histories.get(bodyId);
  if (h && t < h.resolvedAt) {
    histories.clear();
    h = undefined;
  }
  if (!h) {
    h = { bodyId, resolvedAt: t, closest: Infinity, closestAt: t, holeId: null, lastSeen: t };
    histories.set(bodyId, h);
  }
  h.lastSeen = t;
  if (hole) {
    const d = Math.hypot(com[0] - hole.pos[0], com[1] - hole.pos[1], com[2] - hole.pos[2]);
    if (h.holeId !== hole.id) {
      h.holeId = hole.id;
      h.closest = Infinity;
    }
    if (d < h.closest) {
      h.closest = d;
      h.closestAt = t;
    }
  }
  return h;
}
