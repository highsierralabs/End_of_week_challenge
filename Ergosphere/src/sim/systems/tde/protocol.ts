// What the two halves of the tidal-disruption system say to each other (plan T22): the worker
// half (system.ts) watches stars against holes and keeps the ghost bodies; the main-thread half
// (src/sph) owns the gas particles on the GPU. This file has only types and constants, so that
// both halves can import it: src/sim may not import src/sph.
//
// The one thing to know before changing anything: the payloads cross a worker port by
// structured clone, so they are plain data (no typed-array views that would need transferring,
// no class instances), and every number in them is in sim units in the scene's frame.
import { type Vec3 } from '../../../contracts/math';
import { type SphReport } from '../../../contracts/sph';
import { type Fate } from '../../../physics/tidal/index';

/** The system's id: the `system` of its `report` commands and its key in a snapshot's `extras`. */
export const TDE_SYSTEM_ID = 'tde';

/** A self-bound remnant of a star that was not wholly pulled apart. */
export interface TdeCore {
  readonly mass: number;
  readonly pos: Vec3;
  readonly vel: Vec3;
}

/** A pool's report: the contract's numbers plus what the worker needs for the cases the contract does not name. */
export interface TdePoolReport extends SphReport {
  /**
   * What each hole swallowed: the contract's mass-energy (energy at infinity times rest mass, with
   * its sign: negative for gas from a spinning hole's ergosphere, Rev 5) and angular momentum, and
   * `rest`, the rest mass that crossed the horizon, for the gas's budget and the fed disk's rate.
   * `rest` is absent only in reports made before Rev 5; the worker then takes `mass`.
   */
  readonly accreted: readonly { readonly holeId: string; readonly mass: number; readonly angMom: Vec3; readonly rest?: number }[];
  /** Mass and momentum taken by bodies that are not holes (a star or planet the gas fell onto). */
  readonly absorbed: readonly { readonly bodyId: string; readonly mass: number; readonly momentum: Vec3 }[];
  /** Set in one report only: the core has been taken out of the gas and the body is that star again, from now on a point. */
  readonly condensed: TdeCore | null;
  /** The self-bound mass still inside the gas (zero once the star is destroyed). */
  readonly coreMass: number;
}

/** Main thread to worker, by `{ type: 'report', system: 'tde', payload }`. */
export type TdePayload =
  /** `scene` is `TdeExtra.scene` of the snapshots the gas was stepped with; a report about another scene is ignored. */
  | { readonly kind: 'pools'; readonly scene: number; readonly reports: readonly TdePoolReport[] }
  /** The body could not be made into gas (no float targets, no room): it goes back to being a point. */
  | { readonly kind: 'refused'; readonly scene: number; readonly bodyId: string; readonly reason: string }
  /**
   * A main-thread fluid exists and can (or cannot) take stars. Until the worker has heard this
   * since the scene was loaded it turns no star into gas: with nobody to simulate the gas, a
   * star made a ghost would vanish from the picture and never come back.
   */
  | { readonly kind: 'ready'; readonly available: boolean };

export const TDE_STATES = ['approaching', 'resolved', 'swallowed', 'passed'] as const;
export type TdeState = (typeof TDE_STATES)[number];

/** One star or cloud near something that can pull it apart, for the interface. */
export interface TdeEncounter {
  readonly bodyId: string;
  readonly heavyId: string;
  /** Tidal radius, sim lengths. */
  readonly tidalRadius: number;
  /** Closest approach of the present orbit, sim lengths: zero for an orbit that plunges. */
  readonly periapsis: number;
  /** Penetration factor: tidal radius over periapsis; Infinity for a plunge. */
  readonly beta: number;
  readonly fate: Fate;
  readonly state: TdeState;
  /** Simulation time the fate was decided at. */
  readonly t: number;
  /**
   * Rev 7: true when the hole is less than TIDAL_MASS_RATIO_MIN (T21) times as heavy as the star.
   * Then nothing is a tidal disruption: `fate` is 'untouched', `state` 'passed', no gas is made,
   * and the two bodies meet as points (the hole sinks into the star if they collide).
   */
  readonly comparable?: boolean;
}

/** Rev 7: what the visitor is told, once, when a star meets a hole too light to tear it apart (the driver's notice). */
export function comparableNotice(starName: string, holeName: string): string {
  return `${starName} weighs more than a tenth of ${holeName}, so this is not a tidal disruption: the hole is too light to tear it into a stream, and the formula for where a star comes apart assumes a far heavier hole. The two move as point bodies; if they meet, the hole sinks into the star.`;
}

/** A star's state at the moment it was turned into gas. Sim units, scene frame. */
export interface TdeResolving {
  readonly bodyId: string;
  readonly anchorId: string;
  readonly t: number;
  readonly pos: Vec3;
  readonly vel: Vec3;
}

/** Worker to main thread: `snapshot.extras[TDE_SYSTEM_ID]`. */
export interface TdeExtra {
  /**
   * Which scene this is: a new number every time the worker loads a scene. Pool ids are body ids,
   * the same from one load of a scenario to the next, so the main thread tells scenes apart by
   * this: it drops its gas when the number changes, and tags its reports with it.
   */
  readonly scene: number;
  readonly encounters: readonly TdeEncounter[];
  /**
   * Stars turned into gas whose gas has not reported yet, with their state at the moment they
   * were: where the gas must start. In one advance the worker may run well past that moment (at a
   * high warp, through the closest approach), and the star as a point in the snapshot is then
   * already somewhere it should not be.
   */
  readonly resolving: readonly TdeResolving[];
  /** True once a fluid has said `ready` with `available` since the scene was loaded. The driver sends `ready` while this is false. */
  readonly fluid: boolean;
  /** True once any `ready` has been heard since the scene was loaded, available or not. */
  readonly heard: boolean;
}
