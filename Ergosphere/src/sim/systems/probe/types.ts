// What the probe system says to the main thread and hears from it (plan T19): the read-out it
// puts in every snapshot under `extras.probe`, and the messages it takes as `report` commands.
//
// The one thing to know before changing anything: these shapes cross the worker boundary by
// structured clone, so they hold plain numbers, strings, booleans and null only: no Infinity
// that a display would have to guess the meaning of (a quantity that does not exist is null),
// no typed arrays, no functions. All quantities are in sim units (G = c = 1, solar masses).

import { type Vec3 } from '../../../contracts/math';

/** The id of the worker system, its key in `SimSnapshot.extras`, and the `system` of its reports. */
export const PROBE_SYSTEM_ID = 'probe';

/** What the present path does with the engines off (src/physics/probe/orbit.ts). */
export interface ProbeOrbit {
  readonly kind: 'bound' | 'unbound' | 'plunging' | 'inside';
  /** Inner and outer turning points, Boyer-Lindquist radius; null where the path has none. */
  readonly periapsis: number | null;
  readonly apoapsis: number | null;
  /** Energy per unit rest mass (below 1: bound) and angular momentum about the spin axis. */
  readonly energy: number;
  readonly lz: number;
}

/** The piloted probe at the snapshot's instant. */
export interface ProbeReadout {
  readonly id: string;
  /** Simulation time and the ship's own clock. */
  readonly t: number;
  readonly tau: number;
  /**
   * The distant clock: simulation time since the two clocks were set together, which is when the
   * worker first saw this ship (its clock then read `tau`, and the distant one the same).
   */
  readonly far: number;
  /** dtau/dt now: seconds on board per second far away. */
  readonly rate: number;
  /** Speed against the observer on the time slice, a fraction of light speed. */
  readonly speed: number;
  /** The black hole whose metric the clock and the tides are computed in, or null with none in the scene. */
  readonly holeId: string | null;
  /** Its mass, its horizon radius and the ship's radius about it (Boyer-Lindquist r); zero with no hole. */
  readonly holeMass: number;
  readonly horizon: number;
  readonly radius: number;
  readonly inside: boolean;
  /** The body whose pull is strongest here (the hole when there is one), its Newtonian pull m / d^2, and the distance d. */
  readonly primaryId: string | null;
  readonly localGravity: number;
  readonly distance: number;
  /** The proper acceleration needed to hover here; null where nothing can hover (inside the static limit) or with no hole. */
  readonly hoverGravity: number | null;
  /** What the engine is doing: off, pushing along the orbital frame (`thrust`), along a fixed direction (`push`), or holding still. */
  readonly engine: 'off' | 'thrust' | 'push' | 'hold';
  /** The proper acceleration of the engine now, and the sum of all burns so far as rapidity (times c: the "delta-v used"). */
  readonly thrust: number;
  readonly deltaV: number;
  /** True while the autopilot is holding the ship still. */
  readonly hold: boolean;
  /** The cap on the engine's proper acceleration, or null for none. */
  readonly limit: number | null;
  /** Greatest tidal stretch and squeeze, each an acceleration difference per unit length. */
  readonly stretch: number;
  readonly squeeze: number;
  readonly orbit: ProbeOrbit | null;
  /** On a plunging path: the ship's own time until it crosses the horizon. Null otherwise, or when it is too far off to say. */
  readonly toHorizon: number | null;
  /** Inside the horizon: the ship's own time left before the ride ends, on the present path. */
  readonly remaining: number | null;
}

/** How a ride ended. */
export interface ProbeLost {
  readonly id: string;
  readonly holeId: string | null;
  /** The distant clock and the ship's clock when the ride ended. */
  readonly t: number;
  readonly tau: number;
  /** The ship's clock when it crossed the horizon, if this system saw it cross. */
  readonly tauAtHorizon: number | null;
}

/** `SimSnapshot.extras.probe`. */
export interface ProbeExtra {
  /** The piloted probe, or null when the scene has none. */
  readonly ship: ProbeReadout | null;
  /** The last ride that ended inside a hole since the scene was loaded, or null. */
  readonly lost: ProbeLost | null;
}

/** The payload of `{ type: 'report', system: 'probe', payload }`. */
export type ProbeReport =
  /** Hold the piloted probe still relative to the body it orbits, or stop holding. */
  | { readonly type: 'hold'; readonly on: boolean }
  /** Cap the engine's proper acceleration (sim units), or lift the cap with null. */
  | { readonly type: 'limit'; readonly accel: number | null }
  /**
   * Run the piloted probe's engine with this proper acceleration along a fixed direction of the
   * scene's axes (all zeros: off). The contract's `thrust` command is along the probe's orbital
   * frame, which turns with the orbit; this is for "push where I am looking".
   */
  | { readonly type: 'push'; readonly accel: Vec3 }
  /** An instant burn of the piloted probe: onto a circular orbit here, or to a standstill. */
  | { readonly type: 'burn'; readonly burn: 'circularize' | 'stop' }
  /** An instant burn along the present motion that puts the closest approach at this radius. */
  | { readonly type: 'burn'; readonly burn: 'periapsis'; readonly periapsis: number };

/** The read-out in a snapshot's extras, or null when the system is not running or sent something else. */
export function probeExtraOf(extras: Readonly<Record<string, unknown>>): ProbeExtra | null {
  const e = extras[PROBE_SYSTEM_ID];
  if (typeof e !== 'object' || e === null || !('ship' in e) || !('lost' in e)) return null;
  return e as ProbeExtra;
}
