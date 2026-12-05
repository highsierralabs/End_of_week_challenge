// From a frame to the gas shader's uniforms (plan T23): the camera and the holes relative to the
// fluid's anchor in the textures' unit, and per pool the reference that sets its light, its
// shift and how far its cross-fade from the sphere has gone. No GL: tested in Node.
//
// The one thing to know before changing anything: every position here is subtracted in Float64
// before it is written to a Float32Array, and the subtraction is from the fluid's anchor
// (`FluidTextures.anchor`), not from the render frame's origin: the particle textures are
// relative to the anchor. A pool's reference is worked out once, the first time the pool is
// seen, and kept by pool id, because it describes the star as it was when it was resolved.
import { type Vec3 } from '../../contracts/math';
import { type HoleParams } from '../../contracts/physics';
import { type CameraState, type RenderFrame } from '../../contracts/render';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, holesOf, type SimSnapshot } from '../../contracts/sim';
import { type FluidTextures } from '../../contracts/sph';
import { T_EFF_SUN_K } from '../../contracts/units';
import { dynamicalTime } from '../../physics/tidal/index';
import { TDE_SYSTEM_ID } from '../../sim/systems/tde/protocol';
import { starDisplayScale } from '../bodies/appearance';
import { bodyRedshift } from '../lens/shift';
import { GAS_MAX_HOLES, GAS_MAX_POOLS } from './gas.glsl';
import { type GasSource } from './link';
import { gasDoppler, gasGravityShift, poolReference, type EmissivityLaw, type GasBody, type PoolReference } from './physics';

/** The cross-fade from the sphere to the splats lasts this many of the star's dynamical times after it is resolved. */
export const CROSSFADE_DYNAMICAL_TIMES = 0.4;

/** The uniforms of one frame. Arrays are reused from frame to frame. */
export interface GasUniforms {
  u_cam: Float32Array;
  u_toRender: number;
  u_holeCount: number;
  u_hole: Float32Array;
  u_poolRef: Float32Array;
  u_poolShift: Float32Array;
  u_law: Float32Array;
  u_trueColour: number;
}

export function createGasUniforms(): GasUniforms {
  return {
    u_cam: new Float32Array(3),
    u_toRender: 1,
    u_holeCount: 0,
    u_hole: new Float32Array(4 * GAS_MAX_HOLES),
    u_poolRef: new Float32Array(4 * GAS_MAX_POOLS),
    u_poolShift: new Float32Array(4 * GAS_MAX_POOLS),
    u_law: new Float32Array(2),
    u_trueColour: 0,
  };
}

/** One pool as this frame draws it. */
export interface GasPool {
  readonly slot: number;
  readonly poolId: string;
  readonly bodyId: string;
  /** Index of the body in the snapshot, or -1. */
  readonly index: number;
  readonly body: GasBody;
  readonly ref: PoolReference;
  /** Centre of the gas in the scene and its velocity (units of c). */
  readonly com: Vec3;
  readonly comVel: Vec3;
  /** g of light from the centre to the camera (T04's `bodyRedshift`). */
  readonly g: number;
  /** Share of the splats shown, 0 to 1; the sphere gets the rest. */
  readonly fade: number;
}

/**
 * Rev 10: whether a star still whole adds its own light among this frame's splats (a pool shown,
 * whose stretched share is under 1), from `packGas`'s output. The frame then adds its gas up at the
 * fixed scale (physics.ts gasFrameScale); the lens pass's deposit and the splats both ask this.
 */
export function gasPoolsPlain(pools: readonly GasPool[], uniforms: GasUniforms): boolean {
  for (const p of pools) if (p.fade > 0 && uniforms.u_poolShift[4 * p.slot + 3]! < 1) return true;
  return false;
}

/** What the layer keeps between frames: pool references by pool id, and the worker's scene number they belong to. */
export interface GasMemory {
  readonly refs: Map<string, { readonly body: GasBody; readonly ref: PoolReference; readonly law: EmissivityLaw }>;
  scene: number | null;
}

export function createGasMemory(): GasMemory {
  return { refs: new Map(), scene: null };
}

/** The worker's scene number (T22's `TdeExtra.scene`), or null without the tde system. */
export function gasSceneOf(snapshot: SimSnapshot): number | null {
  const extra = snapshot.extras[TDE_SYSTEM_ID] as { readonly scene?: unknown } | undefined;
  return extra && typeof extra.scene === 'number' ? extra.scene : null;
}

/**
 * Drop references that belong to another scene: pool ids are body ids, the same from one load of
 * a scenario to the next, so without this a new scene's star kept the last one's reference (Rev 2,
 * review finding 6). True when the scene changed.
 */
function followScene(memory: GasMemory, snapshot: SimSnapshot): boolean {
  const scene = gasSceneOf(snapshot);
  if (scene === null || scene === memory.scene) return false;
  memory.scene = scene;
  memory.refs.clear();
  return true;
}

/** A frame with no gas: nothing is live, so every reference goes (Rev 2). */
export function forgetGas(memory: GasMemory, snapshot: SimSnapshot): void {
  followScene(memory, snapshot);
  memory.refs.clear();
}

/** A body of the snapshot as the gas needs it, or null. */
export function gasBodyOf(snapshot: SimSnapshot, index: number): GasBody | null {
  const meta = snapshot.meta[index];
  if (!meta || (meta.kind !== 'star' && meta.kind !== 'cloud')) return null;
  const k = index * BODY_STRIDE;
  const s = snapshot.state;
  return {
    mass: s[k + OFF_MASS] ?? 0,
    radius: s[k + OFF_RADIUS] ?? 0,
    kelvin: meta.temperature ?? T_EFF_SUN_K,
    polytrope: meta.kind === 'cloud' ? null : meta.polytrope ?? 3,
  };
}

const vecAt = (snapshot: SimSnapshot, index: number, off: number): Vec3 => {
  const k = index * BODY_STRIDE + off;
  const s = snapshot.state;
  return [s[k] ?? 0, s[k + 1] ?? 0, s[k + 2] ?? 0];
};

/**
 * Which body's gas is in which pool slot. With the fluid linked, its own list says; without, the
 * snapshot's ghost stars and clouds are taken in order as slots 0, 1, 2, ..., which is how the
 * fluid hands out slots to bodies resolved one after another.
 */
export interface PoolSlot {
  readonly slot: number;
  readonly poolId: string;
  readonly bodyId: string;
  readonly com: Vec3 | null;
  readonly comVel: Vec3 | null;
  /** Share of the body's first mass still held together as a star, 0 to 1; null when not known yet. */
  readonly whole: number | null;
}

export function poolSlots(snapshot: SimSnapshot, source: GasSource | null): PoolSlot[] {
  if (source) {
    return source.pools().map((p) => ({
      slot: p.slot, poolId: p.id, bodyId: p.bodyId, com: p.t > 0 ? p.com : null, comVel: p.t > 0 ? p.comVel : null,
      whole: p.t > 0 && p.initialMass > 0 ? Math.min(1, Math.max(0, p.coreMass / p.initialMass)) : null,
    }));
  }
  const out: PoolSlot[] = [];
  for (let i = 0; i < snapshot.meta.length && out.length < GAS_MAX_POOLS; i++) {
    const m = snapshot.meta[i]!;
    if (m.ghost && (m.kind === 'star' || m.kind === 'cloud')) out.push({ slot: out.length, poolId: m.id, bodyId: m.id, com: null, comVel: null, whole: null });
  }
  return out;
}

/**
 * How much of a pool's light the display stretch acts on: none while most of the star is still
 * held together (its core holds 80 percent of its first mass or more), all once less than 35
 * percent is. A core that survives a partial disruption keeps its own brightness; its tails are
 * stretched. Before the fluid has read the pool back, `whole` is null: the star is treated as
 * whole for its first `CROSSFADE_DYNAMICAL_TIMES` and as debris from three times that.
 */
export function stretchShare(whole: number | null, dynamicalTimesSinceResolved: number): number {
  if (whole !== null) return 1 - smooth01((whole - 0.35) / (0.8 - 0.35));
  return smooth01((dynamicalTimesSinceResolved - CROSSFADE_DYNAMICAL_TIMES) / (2 * CROSSFADE_DYNAMICAL_TIMES));
}

/** smoothstep from 0 to 1 over [0, 1]. */
const smooth01 = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export interface PackInput {
  readonly textures: FluidTextures;
  readonly camera: CameraState;
  readonly frame: RenderFrame;
  readonly snapshot: SimSnapshot;
  readonly law: EmissivityLaw;
  readonly trueColour: boolean;
  readonly source: GasSource | null;
  /** When each body was first seen as gas, sim time (link.ts history). */
  readonly resolvedAt: (bodyId: string) => number | null;
}

/**
 * Fill `out` for one frame and return the pools drawn. Pools whose body cannot be found keep
 * their last reference; a pool never seen before and with no body is not drawn.
 */
export function packGas(out: GasUniforms, memory: GasMemory, input: PackInput): GasPool[] {
  const { textures, camera, frame, snapshot, law } = input;
  followScene(memory, snapshot);
  const unit = textures.unit > 0 ? textures.unit : 1;
  const a = textures.anchor;
  out.u_cam[0] = (camera.pos[0] - a[0]) / unit;
  out.u_cam[1] = (camera.pos[1] - a[1]) / unit;
  out.u_cam[2] = (camera.pos[2] - a[2]) / unit;
  out.u_toRender = unit / (frame.unit > 0 ? frame.unit : 1);
  out.u_law[0] = law.density;
  out.u_law[1] = law.temperature;
  out.u_trueColour = input.trueColour ? 1 : 0;

  const holes = holesOf(snapshot);
  const params: HoleParams[] = holes.map((h) => h.hole);
  out.u_holeCount = Math.min(holes.length, GAS_MAX_HOLES);
  out.u_hole.fill(0);
  for (let k = 0; k < out.u_holeCount; k++) {
    const h = holes[k]!.hole;
    out.u_hole[4 * k] = (h.pos[0] - a[0]) / unit;
    out.u_hole[4 * k + 1] = (h.pos[1] - a[1]) / unit;
    out.u_hole[4 * k + 2] = (h.pos[2] - a[2]) / unit;
    out.u_hole[4 * k + 3] = h.mass / unit;
  }

  out.u_poolRef.fill(0);
  out.u_poolShift.fill(0);
  const pools: GasPool[] = [];
  const slots = poolSlots(snapshot, input.source);
  // The textures' unit of mass is the first resolved body's mass; without the link it is
  // guessed as the mass of the ghost whose radius is the unit of length.
  let massUnit = input.source?.scale?.massUnit ?? 0;
  const live = new Set<string>();
  for (const s of slots) {
    if (s.slot < 0 || s.slot >= GAS_MAX_POOLS) continue;
    live.add(s.poolId);
    const index = snapshot.meta.findIndex((m) => m.id === s.bodyId);
    const body = index >= 0 ? gasBodyOf(snapshot, index) : null;
    if (!(massUnit > 0) && body && Math.abs(body.radius / unit - 1) < 1e-6) massUnit = body.mass;
    let known = memory.refs.get(s.poolId);
    if (!known && s.poolId !== s.bodyId) known = memory.refs.get(s.bodyId);
    if (!known || known.law !== law) {
      const from = known?.body ?? body;
      if (!from) continue;
      known = { body: from, ref: poolReference(from, unit, massUnit > 0 ? massUnit : from.mass, law), law };
      memory.refs.set(s.poolId, known);
    }
    const com = s.com ?? (index >= 0 ? vecAt(snapshot, index, OFF_POS) : null);
    const comVel = s.comVel ?? (index >= 0 ? vecAt(snapshot, index, OFF_VEL) : null);
    if (!com || !comVel) continue;

    // The centre's g in full (T04), and the part of it the shader works out again per particle.
    const g = bodyRedshift(camera, params, com, comVel);
    let potential = 0;
    for (const h of params) potential += h.mass / Math.max(Math.hypot(com[0] - h.pos[0], com[1] - h.pos[1], com[2] - h.pos[2]), 1e-300);
    const lx = camera.pos[0] - com[0];
    const ly = camera.pos[1] - com[1];
    const lz = camera.pos[2] - com[2];
    const ll = Math.hypot(lx, ly, lz) || 1;
    const own = gasGravityShift(1, potential) * gasDoppler(comVel[0], comVel[1], comVel[2], lx / ll, ly / ll, lz / ll);

    const since = input.resolvedAt(s.bodyId);
    const td = dynamicalTime(known.body.mass, known.body.radius);
    // A pool left over when a core became a star again is gas from the start: no sphere.
    const fade = s.poolId !== s.bodyId || since === null || !(td > 0) ? 1 : smooth01((snapshot.t - since) / (CROSSFADE_DYNAMICAL_TIMES * td));

    const r = known.ref;
    const radiusTex = known.body.radius / unit;
    out.u_poolRef[4 * s.slot] = r.rhoRef;
    out.u_poolRef[4 * s.slot + 1] = r.uRef;
    // Rev 9 (with T16 Rev 8): in the display view a star's light is held at the Sun's surface
    // luminance by `starDisplayScale`, as the bodies layer and the fading sphere draw it; the
    // splats, pinned to the sphere's light, carry the same factor so the hand-over does not pop.
    const display = !input.trueColour && known.body.polytrope !== null ? starDisplayScale(known.body.kelvin) : 1;
    out.u_poolRef[4 * s.slot + 2] = r.weight > 0 ? (r.flux * display * radiusTex * radiusTex) / r.weight : 0;
    out.u_poolRef[4 * s.slot + 3] = r.displayScale;
    out.u_poolShift[4 * s.slot] = own > 0 ? g / own : 1;
    out.u_poolShift[4 * s.slot + 1] = fade;
    out.u_poolShift[4 * s.slot + 2] = known.body.mass;
    const ages = since !== null && td > 0 ? (snapshot.t - since) / td : Infinity;
    // A pool left over when a core became a star again is all debris.
    out.u_poolShift[4 * s.slot + 3] = s.poolId !== s.bodyId ? 1 : stretchShare(s.whole, ages);
    pools.push({ slot: s.slot, poolId: s.poolId, bodyId: s.bodyId, index, body: known.body, ref: r, com, comVel, g, fade });
  }
  for (const id of [...memory.refs.keys()]) if (!live.has(id)) memory.refs.delete(id);
  return pools;
}
