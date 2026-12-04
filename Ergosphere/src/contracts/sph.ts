// What the GPU fluid and the rest of the build say to each other (architecture.md section 5.7).
// FROZEN: a change here is a contract change request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: the fluid lives on the main thread's GL
// context and the worker never sees a particle. The worker hears about the gas only through
// `SphReport`s, a few times a second, and the renderer reads the particle textures directly.
// Particle positions in those textures are relative to `anchor`, in units of `unit`: they are
// not render units and not scene coordinates.
import { type Vec3 } from './math';

/** A request to turn one body into particles. Sim units. */
export interface SphPoolSpec {
  /** Pool id; the id of the body it replaces. */
  readonly id: string;
  /** The hole (or heavy body) doing the disrupting, which the particles are stored relative to. */
  readonly anchorId: string;
  /** Polytropic index for a star, null for a cloud. */
  readonly polytrope: 1.5 | 3 | null;
  readonly mass: number;
  readonly radius: number;
  readonly pos: Vec3;
  readonly vel: Vec3;
  /** Clouds only: gas temperature in kelvin. */
  readonly temperature: number | null;
  /** Particles asked for; the fluid may give fewer when its pool is nearly full. */
  readonly count: number;
}

/** What the fluid tells the worker about one pool, by a `report` command to system 'tde'. */
export interface SphReport {
  readonly poolId: string;
  /** Simulation time the numbers were read at. */
  readonly t: number;
  /** Mass and angular momentum (about the hole) swallowed since the last report, per hole. */
  readonly accreted: readonly { readonly holeId: string; readonly mass: number; readonly angMom: Vec3 }[];
  /** Mass still in the pool, split by the sign of its orbital energy about the anchor. */
  readonly bound: number;
  readonly unbound: number;
  /** Centre of mass and its velocity in the scene, sim units: where the worker's ghost body goes. */
  readonly com: Vec3;
  readonly comVel: Vec3;
  /** True when the pool has been retired and its texels freed. */
  readonly retired: boolean;
}

/** The fluid's particle textures, for the layer that draws the gas. One texel per particle. */
export interface FluidTextures {
  /** RGBA32F: position relative to `anchor` in units of `unit` (xyz), smoothing length (w). */
  readonly position: WebGLTexture;
  /** RGBA32F: velocity in units of c (xyz), specific internal energy in c^2 (w). */
  readonly velocity: WebGLTexture;
  /** RGBA32F: density in fluid units (x), particle mass in sim units (y), pool index (z), alive flag (w, 1 or 0). */
  readonly state: WebGLTexture;
  readonly width: number;
  readonly height: number;
  /** Texels in use; the rest are dead. */
  readonly count: number;
  /** Scene position of the particles' origin, sim units, Float64. */
  readonly anchor: Vec3;
  /** Sim lengths per unit of particle position. */
  readonly unit: number;
}
