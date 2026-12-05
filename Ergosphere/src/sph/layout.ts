// Where the fluid's particles live in its textures and what its numbers mean: the size of the
// particle textures, the units of what they hold, how a pool's texels are chosen, and how a
// star's particle set (plan T21, the body's own units) becomes the Float32 texels of a pool
// (plan T22). Pure arithmetic, tested in Node.
//
// The one thing to know before changing anything: the textures do not hold "fluid units" with
// G = 1. They hold what the contract (src/contracts/sph.ts) promises the gas renderer: lengths
// in units of `unit` (the first resolved body's radius) relative to the anchor, speeds in units
// of c, specific energies in c^2, and densities in units of the first body's mass over `unit`
// cubed. Newton's constant in those units is the number `G` below, about 2e-6 for the Sun, and
// every gravity sum in the shaders is multiplied by it. Positions become Float32 here and only
// here, after the anchor has been subtracted in Float64 (architecture.md section 6).
import { type Vec3 } from '../contracts/math';
import { type SphPoolSpec } from '../contracts/sph';
import { fluidUnits, type ParticleSet } from '../physics/tidal/index';
import { DEAD_EMPTY, SPH_MAX_POOLS } from './passes.glsl';

/** The smallest pool a body is given: fewer particles than this do not make a star. */
export const POOL_MIN_PARTICLES = 256;

export interface FluidLayout {
  /** Texels: a power of two. */
  readonly capacity: number;
  readonly width: number;
  readonly height: number;
  /** log2(width): texel (i mod width, i div width) holds particle i. */
  readonly log2Width: number;
}

/** The texture that holds `capacity` particles (rounded down to a power of two, at least 256): as square as a power of two allows. */
export function fluidLayout(capacity: number): FluidLayout {
  const wanted = Number.isFinite(capacity) ? Math.max(POOL_MIN_PARTICLES, Math.floor(capacity)) : POOL_MIN_PARTICLES;
  const log2 = Math.min(22, Math.floor(Math.log2(wanted)));
  const log2Width = Math.ceil(log2 / 2);
  return { capacity: 1 << log2, width: 1 << log2Width, height: 1 << (log2 - log2Width), log2Width };
}

/** The units of the particle textures in sim units (G = c = 1, solar masses). */
export interface FluidScale {
  /** Sim lengths per texture length; also sim times per texture time, because speeds are in c. */
  readonly unit: number;
  /** Sim masses per texture mass. */
  readonly massUnit: number;
  /** Newton's constant in texture units: massUnit / unit. */
  readonly G: number;
}

/** The scale set by the first body resolved: its radius is the unit of length and its mass the unit of mass. */
export function fluidScale(mass: number, radius: number): FluidScale {
  const unit = radius > 0 && Number.isFinite(radius) ? radius : 1;
  const massUnit = mass > 0 && Number.isFinite(mass) ? mass : 1;
  return { unit, massUnit, G: massUnit / unit };
}

/** A range of texels given to one body. */
export interface PoolRange {
  readonly first: number;
  readonly count: number;
}

/**
 * Choose the texels of a new pool: the first gap between the ranges in use that holds `want`
 * particles, or failing that the largest gap, shrunk to a power of two. Null when no gap holds
 * `POOL_MIN_PARTICLES` or all `SPH_MAX_POOLS` pools are in use.
 */
export function allocateRange(used: readonly PoolRange[], capacity: number, want: number): PoolRange | null {
  if (used.length >= SPH_MAX_POOLS) return null;
  const wanted = Math.max(POOL_MIN_PARTICLES, Math.min(capacity, Math.floor(Number.isFinite(want) ? want : capacity)));
  const sorted = [...used].sort((a, b) => a.first - b.first);
  let best: PoolRange | null = null;
  let cursor = 0;
  for (let k = 0; k <= sorted.length; k++) {
    const end = k < sorted.length ? sorted[k]!.first : capacity;
    const gap = end - cursor;
    if (gap >= wanted) return { first: cursor, count: wanted };
    if (gap > (best?.count ?? 0)) best = { first: cursor, count: gap };
    if (k < sorted.length) cursor = sorted[k]!.first + sorted[k]!.count;
  }
  if (!best || best.count < POOL_MIN_PARTICLES) return null;
  return { first: best.first, count: 1 << Math.floor(Math.log2(best.count)) };
}

/** What `packPool` worked out about a pool besides its texels. */
export interface PackedPool {
  /** Mass of one particle in texture mass units (the shaders' per-pool uniform). */
  readonly particleMass: number;
  /** The same in sim units. */
  readonly particleMassSim: number;
  /** The body's radius in texture lengths. */
  readonly radius: number;
}

/**
 * Write a body's particles into the texels of its range: `pos` (x, y, z relative to the anchor,
 * smoothing length), `vel` (velocity in c in the scene's frame, specific internal energy in
 * c^2) and `info` (particle mass in sim units, pool slot, 0, 0), four floats per texel.
 * `particles` is in the body's own fluid units (G = 1, mass 1, radius 1) and holds at least
 * `range.count` particles of equal mass; `anchor` is the scene position the textures are
 * relative to.
 */
export function packPool(
  spec: SphPoolSpec,
  particles: ParticleSet,
  range: PoolRange,
  slot: number,
  scale: FluidScale,
  anchor: Vec3,
  pos: Float32Array,
  vel: Float32Array,
  info: Float32Array,
): PackedPool {
  const own = fluidUnits(spec.mass, spec.radius);
  const length = own.length / scale.unit;
  const n = Math.min(range.count, particles.count);
  // The body's centre relative to the anchor, in texture lengths: the one Float64 subtraction.
  const cx = (spec.pos[0] - anchor[0]) / scale.unit;
  const cy = (spec.pos[1] - anchor[1]) / scale.unit;
  const cz = (spec.pos[2] - anchor[2]) / scale.unit;
  let total = 0;
  for (let i = 0; i < n; i++) total += particles.mass[i]!;
  const particleMassSim = n > 0 && total > 0 ? spec.mass / n : 0;
  for (let i = 0; i < range.count; i++) {
    const at = 4 * (range.first + i);
    if (i >= n) {
      pos[at] = 0;
      pos[at + 1] = 0;
      pos[at + 2] = 0;
      pos[at + 3] = DEAD_EMPTY;
      vel[at] = 0;
      vel[at + 1] = 0;
      vel[at + 2] = 0;
      vel[at + 3] = 0;
    } else {
      pos[at] = cx + particles.pos[3 * i]! * length;
      pos[at + 1] = cy + particles.pos[3 * i + 1]! * length;
      pos[at + 2] = cz + particles.pos[3 * i + 2]! * length;
      pos[at + 3] = particles.h[i]! * length;
      vel[at] = spec.vel[0] + particles.vel[3 * i]! * own.speed;
      vel[at + 1] = spec.vel[1] + particles.vel[3 * i + 1]! * own.speed;
      vel[at + 2] = spec.vel[2] + particles.vel[3 * i + 2]! * own.speed;
      vel[at + 3] = Math.max(0, particles.u[i]!) * own.energy;
    }
    info[at] = particleMassSim;
    info[at + 1] = slot;
    info[at + 2] = 0;
    info[at + 3] = 0;
  }
  return { particleMass: particleMassSim / scale.massUnit, particleMassSim, radius: length };
}

/**
 * How many particles to ask for when a body is resolved: the whole pool when it is the only
 * star or cloud of the scene, a half when there are two, a quarter for three or more, so that
 * several stars thrown in together all become gas (architecture.md section 5.7).
 */
export function particlesFor(capacity: number, candidates: number): number {
  const share = candidates <= 1 ? 1 : candidates === 2 ? 2 : 4;
  return Math.max(POOL_MIN_PARTICLES, Math.floor(capacity / share));
}
