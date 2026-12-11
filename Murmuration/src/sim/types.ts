// The simulation's data types: the contract of architecture 5 between the simulation and the scene.
// World: x right, y up, z toward the viewer, in metres.

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Params {
  /** Multiplier, 0..2, default 1. */
  separation: number;
  /** Multiplier, 0..2, default 1. */
  alignment: number;
  /** Multiplier, 0..2, default 1. */
  cohesion: number;
  /** Metres, 10..80, default 40. */
  fearRadius: number;
  /** Half width of the roost drift, metres; set from the aspect ratio. */
  boundsX: number;
}

export interface Flock {
  capacity: number;
  /** count <= capacity; only [0, count) is live. */
  count: number;
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  /** Wing-beat phase, radians, kept in [0, 2 pi). */
  phase: Float32Array;
  /** 0..1: 1 inside the falcon's fear radius, spreading to neighbours and decaying. */
  alarm: Float32Array;
}

export interface Falcon {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  autopilot: boolean;
}
