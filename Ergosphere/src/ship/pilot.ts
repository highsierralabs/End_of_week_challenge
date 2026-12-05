// What the pilot is asking for, as one small store shared by the three parts that fly the ship
// (plan T19): the ship rig (which reads the keys and the look controls), the link (which turns
// the wishes into commands for the worker) and the panel (which shows and changes them).
//
// The one thing to know before changing anything: a camera rig is handed the input and the
// snapshot and nothing else. It cannot send a command. So the keys held for thrust are written
// here by the rig, once per frame, and sent by the link, which the panel attaches to the app's
// services. Nothing here is the truth about the ship: the worker's read-out
// (`extras.probe.ship`) is, and the link corrects this store from it (a retrograde burn the
// worker ended is switched off here too).
import { signal, type Signal } from '@preact/signals';
import { type Vec3, ZERO3 } from '../contracts/math';

/** The id of the ship's camera rig, as written into saved poses (`CameraPose.rig`). */
export const SHIP_RIG_ID = 'ship';

/** A direction of the orbital frame the engine is locked to. */
export type ThrustLock = 'off' | 'prograde' | 'retrograde' | 'inward' | 'outward' | 'normal' | 'antinormal';

/** The orbital-frame components (forward, left, up) of each lock: the contract's `thrust` command. */
export const LOCK_AXES: Readonly<Record<ThrustLock, Vec3>> = {
  off: [0, 0, 0],
  prograde: [1, 0, 0],
  retrograde: [-1, 0, 0],
  inward: [0, 1, 0],
  outward: [0, -1, 0],
  normal: [0, 0, 1],
  antinormal: [0, 0, -1],
};

/** Where the view can be snapped to. */
export type LookAt = 'prograde' | 'retrograde' | 'hole' | 'away' | 'normal';

/** The throttle's range and start, in multiples of the local pull of gravity m / d^2. */
export const THROTTLE_MIN = 0.01;
export const THROTTLE_MAX = 10;
export const THROTTLE_DEFAULT = 0.3;

export interface Pilot {
  /** The engine's direction lock. */
  readonly lock: Signal<ThrustLock>;
  /** Thrust as a multiple of the local pull of gravity (of one g where nothing pulls). */
  readonly throttle: Signal<number>;
  /** The push asked for with the keys or the touch stick: a direction in the scene's axes, length at most 1; zero for none. Written by the rig. */
  readonly keys: Signal<Vec3>;
  /** A cap on the engine in g, or null for none. */
  readonly limitG: Signal<number | null>;
  /** True: the view is from just behind the ship; false: from the seat. */
  readonly chase: Signal<boolean>;
  /** A request to snap the view; the rig takes it and sets this back to null. */
  readonly look: Signal<LookAt | null>;
}

export function createPilot(): Pilot {
  return {
    lock: signal<ThrustLock>('off'),
    throttle: signal(THROTTLE_DEFAULT),
    keys: signal<Vec3>(ZERO3),
    limitG: signal<number | null>(null),
    chase: signal(false),
    look: signal<LookAt | null>(null),
  };
}

/** The one pilot of the page. The rig, the link and the panel all use this one. */
export const pilot: Pilot = createPilot();

/** Everything off and back to the start: for a new scene, and for tests. */
export function resetPilot(p: Pilot = pilot): void {
  p.lock.value = 'off';
  p.throttle.value = THROTTLE_DEFAULT;
  p.keys.value = ZERO3;
  p.limitG.value = null;
  p.chase.value = false;
  p.look.value = null;
}
