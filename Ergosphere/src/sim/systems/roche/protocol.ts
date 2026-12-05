// What the Roche system (plan T34, backlog B11) tells the main thread: each planet or moon it has
// torn apart, with the state the debris is laid out from. The worker half (system.ts) writes it
// into every snapshot's `extras.roche`; the swarm's debris layer (src/render/swarm/debris.ts)
// reads it. Types and constants only, so both halves can import this file.
//
// The one thing to know before changing anything: the payload crosses the worker port by
// structured clone, so it is plain data, every number in sim units in the scene's frame, and it
// holds the last few disruptions of the scene in full, not only the new ones: a snapshot the main
// thread drops (a frame skipped) must not lose a planet's debris. The layer tells them apart by
// `scene` and `seq`.
import { type Vec3 } from '../../../contracts/math';
import { type BodyKind } from '../../../contracts/scene';
import { type Rigidity } from '../../../physics/tidal/roche';

/** The system's id: its key in a snapshot's `extras`. */
export const ROCHE_SYSTEM_ID = 'roche';

/** How many disruptions of a scene the payload carries: the oldest drop out beyond this. */
export const ROCHE_KEPT = 8;

/** One planet or moon torn apart, at the moment it was. Sim units, scene coordinates. */
export interface RocheDisruption {
  /** Counts up from 1 within a scene. */
  readonly seq: number;
  readonly t: number;
  readonly bodyId: string;
  readonly name: string;
  /** The body's colour (#rrggbb), or null for the default. */
  readonly color: string | null;
  readonly mass: number;
  readonly radius: number;
  readonly rigidity: Rigidity;
  /** Position and velocity of the planet's centre when it was torn. */
  readonly pos: Vec3;
  readonly vel: Vec3;
  /** The body whose tide did it: a hole, a star or a bigger planet. */
  readonly primaryId: string;
  readonly primaryName: string;
  readonly primaryKind: BodyKind;
  readonly primaryMass: number;
  readonly primaryPos: Vec3;
  readonly primaryVel: Vec3;
  /** The Roche limit that was crossed and the distance between the centres when the planet was torn. */
  readonly rocheLimit: number;
  readonly distance: number;
}

/** `extras.roche` of every snapshot. */
export interface RocheExtra {
  /** Changes whenever a scene is loaded: disruptions of an older scene are gone. */
  readonly scene: number;
  /** The scene's disruptions, oldest first, at most ROCHE_KEPT. */
  readonly disruptions: readonly RocheDisruption[];
}
