// What the fluid knows about its gas, worked out on the CPU from a readback of the particle
// textures (plan T22): who died since the last look and what swallowed them, the mass that is
// bound to the hole and the mass that is leaving, each pool's centre of mass, its energies, the
// self-bound core if there is one, and the largest stable time step.
//
// The one thing to know before changing anything: this runs on numbers that are a few substeps
// old by the time it sees them, and it is the only place where a death is counted. A particle
// is counted the first time it is seen dead (`seenAlive` goes from 1 to 0), so a readback that
// was started before its pool was seeded must never reach `reducePools`: the caller drops it by
// its epoch. All sums here are Float64; the textures are Float32, so a total of n particles is
// good to about 1e-7 of itself, not n times that. Texture units throughout (layout.ts) unless a
// name says sim.
import { cross, mat3MulVec, mat3Transpose, type Vec3 } from '../contracts/math';
import { momentumFromVelocity, properTimeRate } from '../physics/kerr/index';
import { MIN_CAPTURE_RATE } from '../sim/core/absorb';
import { geodesicBindingEnergy } from '../physics/nbody/index';
import { type FluidField, type FluidHole } from './external';
import { type FluidScale } from './layout';
import { DEAD_EMPTY, DEAD_ESCAPED, DEAD_NOT_FINITE, DEAD_REMOVED, SPH_DEAD_BODY_BASE } from './passes.glsl';

/** A core smaller than this many particles is noise, not a star. */
export const CORE_MIN_PARTICLES = 32;
/** Rounds of the core search: the bound set, then its centre, then the bound set again. */
const CORE_ROUNDS = 8;

/** What the reduction needs to know about a pool. */
export interface ReducePool {
  readonly first: number;
  readonly count: number;
  /** Mass of one particle, texture mass units and sim units. */
  readonly particleMass: number;
  readonly particleMassSim: number;
  /** Slot of the hole the pool's orbital energies are taken about, or -1 when there is none. */
  readonly holeSlot: number;
  /** Bit k set: the pool moves on hole k's geodesics. */
  readonly geodesicMask: number;
}

/** The readback: four floats per texel, as the force pass wrote them. */
export interface ReduceInput {
  /** x, y, z relative to the anchor; smoothing length, or the code of a death when not above zero. */
  readonly pos: Float32Array;
  /** Velocity in c; specific internal energy in c^2. */
  readonly vel: Float32Array;
  /** Stable time step, gravitational potential from the gas, div v, signal speed. */
  readonly aux: Float32Array;
}

/** What was swallowed by one body since the last reduction. Sim units. */
export interface Tally {
  /** Rest mass of the particles. */
  rest: number;
  /** Mass-energy the swallower gains: for a hole, each particle's rest mass times its energy at infinity, with its sign (Rev 5: negative from the ergosphere). */
  mass: number;
  /** For a hole: angular momentum about it. For another body: linear momentum. */
  readonly vector: [number, number, number];
}

/** Everything the reduction finds out about one pool. Reused from one reduction to the next. */
export interface PoolSums {
  /** Particles alive. */
  alive: number;
  /** Their mass, sim units. */
  massSim: number;
  /** Mass with negative and with non-negative orbital energy about the pool's hole, sim units. With no hole, everything is bound. */
  boundSim: number;
  unboundSim: number;
  /** Centre of mass relative to the anchor and its velocity. */
  readonly com: [number, number, number];
  readonly comVel: [number, number, number];
  /** Energies in texture mass units times c^2: motion about the centre of mass, heat, the gas's own gravity. */
  kinetic: number;
  thermal: number;
  potential: number;
  /** Linear momentum (texture mass times c). */
  readonly momentum: [number, number, number];
  /** Angular momentum about the pool's hole (or the anchor), all gas and bound gas outside the core. */
  readonly angMom: [number, number, number];
  readonly angMomBound: [number, number, number];
  /** The largest stable step of any of its particles, and the texel that sets it (-1: none). */
  dtMin: number;
  dtMinAt: number;
  /** The self-bound core: particles, mass in sim units, centre and velocity. */
  coreCount: number;
  coreMassSim: number;
  readonly corePos: [number, number, number];
  readonly coreVel: [number, number, number];
  /** Since the last reduction, by slot. */
  readonly byHole: Tally[];
  readonly byBody: Tally[];
  /** Rest mass that left beyond the far radius, that stopped being finite, and that the CPU removed. Sim units, since the last reduction. */
  escapedSim: number;
  lostSim: number;
  removedSim: number;
}

const tally = (): Tally => ({ rest: 0, mass: 0, vector: [0, 0, 0] });

export function createPoolSums(holeSlots: number, bodySlots: number): PoolSums {
  return {
    alive: 0, massSim: 0, boundSim: 0, unboundSim: 0, com: [0, 0, 0], comVel: [0, 0, 0], kinetic: 0, thermal: 0, potential: 0,
    momentum: [0, 0, 0], angMom: [0, 0, 0], angMomBound: [0, 0, 0], dtMin: Infinity, dtMinAt: -1, coreCount: 0, coreMassSim: 0, corePos: [0, 0, 0], coreVel: [0, 0, 0],
    byHole: Array.from({ length: holeSlots }, tally), byBody: Array.from({ length: bodySlots }, tally), escapedSim: 0, lostSim: 0, removedSim: 0,
  };
}

function clearSums(s: PoolSums): void {
  s.alive = 0;
  s.massSim = 0;
  s.boundSim = 0;
  s.unboundSim = 0;
  s.kinetic = 0;
  s.thermal = 0;
  s.potential = 0;
  s.dtMin = Infinity;
  s.dtMinAt = -1;
  s.coreCount = 0;
  s.coreMassSim = 0;
  s.escapedSim = 0;
  s.lostSim = 0;
  s.removedSim = 0;
  for (const v of [s.com, s.comVel, s.momentum, s.angMom, s.angMomBound, s.corePos, s.coreVel]) v.fill(0);
  for (const t of [...s.byHole, ...s.byBody]) {
    t.rest = 0;
    t.mass = 0;
    t.vector.fill(0);
  }
}

/** The work arrays of the reduction, one entry per texel. */
export interface ReduceScratch {
  /** 1 while a particle was alive at the last reduction. Set to 1 by the caller when a pool is seeded. */
  readonly seenAlive: Uint8Array;
  /** Specific orbital energy about the pool's hole in c^2; NaN for a dead particle. */
  readonly energy: Float64Array;
  /** 1 for a member of its pool's self-bound core. */
  readonly core: Uint8Array;
}

export function createReduceScratch(capacity: number): ReduceScratch {
  return { seenAlive: new Uint8Array(capacity), energy: new Float64Array(capacity).fill(NaN), core: new Uint8Array(capacity) };
}

/**
 * What a hole gains from a particle that crossed its horizon at `x` (relative to the hole) with
 * velocity `v` (relative to it): the energy at infinity E = -p_t per unit rest mass and the
 * angular momentum x cross p, as the worker does for a point body (src/sim/core/absorb.ts,
 * `swallow`, after Bardeen, Press and Teukolsky 1972 and Thorne 1974). E keeps its sign (Rev 5,
 * review finding 4): inside a spinning hole's ergosphere a future-directed timelike state can
 * have E < 0, and swallowing it lowers the hole's mass and brings angular momentum against the
 * spin (the Penrose process; Christodoulou 1970). Validity is the point body's: the state must be
 * slower than light by more than MIN_CAPTURE_RATE (T02's `properTimeRate`; a Kerr-Schild
 * coordinate velocity taken with dt > 0 is always future-directed) and its constants finite.
 * Where the particle's Float32 state fails that, the rest mass and the Newtonian x cross v stand
 * in, unrepaired (rescaling the velocity would invent the energy it then hands to the hole).
 */
function swallowedBy(hole: FluidHole, x: Vec3, v: Vec3): { energy: number; angMom: Vec3 } {
  const xh = mat3MulVec(hole.rot, x);
  const vh = mat3MulVec(hole.rot, v);
  const kerr = { mass: hole.mass, a: hole.spin };
  // At or past light speed no momentum exists (T02's momentumFromVelocity returns NaN there).
  if (!(properTimeRate(xh, vh, kerr) > MIN_CAPTURE_RATE)) return { energy: 1, angMom: cross(x, v) };
  const p = momentumFromVelocity(xh, vh, kerr);
  const energy = -p[0];
  const l = mat3MulVec(mat3Transpose(hole.rot), cross(xh, [p[1], p[2], p[3]]));
  if (Number.isFinite(energy) && Number.isFinite(l[0] + l[1] + l[2])) return { energy, angMom: l };
  return { energy: 1, angMom: cross(x, v) };
}

/**
 * Reduce a readback. `sums[k]` is filled for `pools[k]`; `scratch.seenAlive` is updated, so
 * each death is counted once. `scale.unit` turns texture lengths into sim lengths for the
 * angular momentum handed to a hole.
 */
export function reducePools(input: ReduceInput, pools: readonly ReducePool[], field: FluidField, scale: FluidScale, scratch: ReduceScratch, sums: PoolSums[]): void {
  const { pos, vel, aux } = input;
  const { seenAlive, energy, core } = scratch;
  for (let k = 0; k < pools.length; k++) {
    const pool = pools[k]!;
    const s = sums[k]!;
    clearSums(s);
    const hole = pool.holeSlot >= 0 ? field.holes[pool.holeSlot] ?? null : null;
    const onGeodesics = hole !== null && ((pool.geodesicMask >> pool.holeSlot) & 1) === 1;
    const m = pool.particleMass;
    const mSim = pool.particleMassSim;
    const hx = hole ? hole.pos[0] : 0;
    const hy = hole ? hole.pos[1] : 0;
    const hz = hole ? hole.pos[2] : 0;
    const hvx = hole ? hole.vel[0] : 0;
    const hvy = hole ? hole.vel[1] : 0;
    const hvz = hole ? hole.vel[2] : 0;
    let kineticAll = 0;
    let deepest = -1;
    let deepestPhi = Infinity;
    for (let i = pool.first; i < pool.first + pool.count; i++) {
      const at = 4 * i;
      const h = pos[at + 3]!;
      const x = pos[at]!;
      const y = pos[at + 1]!;
      const z = pos[at + 2]!;
      const vx = vel[at]!;
      const vy = vel[at + 1]!;
      const vz = vel[at + 2]!;
      core[i] = 0;
      if (!(h > 0)) {
        energy[i] = NaN;
        if (seenAlive[i] === 1) {
          seenAlive[i] = 0;
          const code = Math.round(h);
          const slot = -code - 1;
          if (code === DEAD_ESCAPED) s.escapedSim += mSim;
          else if (code === DEAD_REMOVED || code === DEAD_EMPTY) s.removedSim += mSim;
          else if (code === DEAD_NOT_FINITE || !Number.isFinite(h)) s.lostSim += mSim;
          else if (slot >= 0 && slot < s.byHole.length && field.holes[slot]) {
            const by = field.holes[slot]!;
            const got = swallowedBy(by, [x - by.pos[0], y - by.pos[1], z - by.pos[2]], [vx - by.vel[0], vy - by.vel[1], vz - by.vel[2]]);
            const t = s.byHole[slot]!;
            t.rest += mSim;
            t.mass += mSim * got.energy;
            t.vector[0] += mSim * scale.unit * got.angMom[0];
            t.vector[1] += mSim * scale.unit * got.angMom[1];
            t.vector[2] += mSim * scale.unit * got.angMom[2];
          } else if (slot >= SPH_DEAD_BODY_BASE && slot - SPH_DEAD_BODY_BASE < s.byBody.length && field.bodies[slot - SPH_DEAD_BODY_BASE]) {
            const t = s.byBody[slot - SPH_DEAD_BODY_BASE]!;
            t.rest += mSim;
            t.mass += mSim;
            t.vector[0] += mSim * vx;
            t.vector[1] += mSim * vy;
            t.vector[2] += mSim * vz;
          } else s.lostSim += mSim;
        }
        continue;
      }
      seenAlive[i] = 1;
      s.alive++;
      s.com[0] += x;
      s.com[1] += y;
      s.com[2] += z;
      s.momentum[0] += vx;
      s.momentum[1] += vy;
      s.momentum[2] += vz;
      kineticAll += 0.5 * (vx * vx + vy * vy + vz * vz);
      s.thermal += vel[at + 3]!;
      const phi = aux[at + 1]!;
      s.potential += 0.5 * phi;
      if (phi < deepestPhi) {
        deepestPhi = phi;
        deepest = i;
      }
      const dt = aux[at]!;
      if (dt < s.dtMin) {
        s.dtMin = dt;
        s.dtMinAt = i;
      }
      // Orbital energy and angular momentum about the pool's hole (the anchor when there is none).
      const rx = x - hx;
      const ry = y - hy;
      const rz = z - hz;
      const wx = vx - hvx;
      const wy = vy - hvy;
      const wz = vz - hvz;
      const lx = ry * wz - rz * wy;
      const ly = rz * wx - rx * wz;
      const lz = rx * wy - ry * wx;
      s.angMom[0] += lx;
      s.angMom[1] += ly;
      s.angMom[2] += lz;
      let e = -1;
      if (hole) {
        if (onGeodesics) {
          const a = mat3MulVec(hole.rot, [rx, ry, rz]);
          const b = mat3MulVec(hole.rot, [wx, wy, wz]);
          e = geodesicBindingEnergy(a[0], a[1], a[2], b[0], b[1], b[2], hole.mass, hole.spin);
        } else {
          const r = Math.sqrt(rx * rx + ry * ry + rz * rz);
          e = 0.5 * (wx * wx + wy * wy + wz * wz) - (r > 0 ? hole.mass / r : 0);
        }
      }
      energy[i] = e;
      if (e < 0) s.boundSim += mSim;
      else s.unboundSim += mSim;
    }
    const n = s.alive;
    s.massSim = n * mSim;
    if (n > 0) {
      for (let c = 0; c < 3; c++) {
        s.com[c] = s.com[c]! / n;
        s.comVel[c] = s.momentum[c]! / n;
        s.momentum[c] = s.momentum[c]! * m;
        s.angMom[c] = s.angMom[c]! * m;
      }
      const v2 = s.comVel[0] * s.comVel[0] + s.comVel[1] * s.comVel[1] + s.comVel[2] * s.comVel[2];
      s.kinetic = m * (kineticAll - 0.5 * n * v2);
      s.thermal *= m;
      s.potential *= m;
    }
    if (deepest >= 0) findCore(input, pool, hole, deepest, scratch, s);
    // The plane of the returning gas: bound to the hole and not part of the core.
    if (hole) {
      for (let i = pool.first; i < pool.first + pool.count; i++) {
        if (!(pos[4 * i + 3]! > 0) || core[i] === 1 || !(energy[i]! < 0)) continue;
        const at = 4 * i;
        const rx = pos[at]! - hx;
        const ry = pos[at + 1]! - hy;
        const rz = pos[at + 2]! - hz;
        const wx = vel[at]! - hvx;
        const wy = vel[at + 1]! - hvy;
        const wz = vel[at + 2]! - hvz;
        s.angMomBound[0] += m * (ry * wz - rz * wy);
        s.angMomBound[1] += m * (rz * wx - rx * wz);
        s.angMomBound[2] += m * (rx * wy - ry * wx);
      }
    }
  }
}

/**
 * The self-bound core of a pool: start from the particle deepest in the gas's own potential;
 * call bound every particle whose energy in the core's frame, (1/2) |v - v_core|^2 + u + phi,
 * is negative and which lies inside the core's tidal (Hill) sphere about the pool's hole,
 * d (m_core / 3 M)^(1/3); move the centre to the bound set's centre of mass; repeat. This
 * estimator is this build's own, in the spirit of the iterative energy criterion that
 * simulations of partial disruptions use; `phi` is the potential of all the gas, not of the
 * core alone, which overstates the binding of gas that is merely near the core, and the Hill
 * sphere is what keeps a stream that has no core from counting as one.
 */
function findCore(input: ReduceInput, pool: ReducePool, hole: FluidHole | null, seed: number, scratch: ReduceScratch, s: PoolSums): void {
  const { pos, vel, aux } = input;
  const { core } = scratch;
  let cx = pos[4 * seed]!;
  let cy = pos[4 * seed + 1]!;
  let cz = pos[4 * seed + 2]!;
  let cvx = vel[4 * seed]!;
  let cvy = vel[4 * seed + 1]!;
  let cvz = vel[4 * seed + 2]!;
  let count = s.alive;
  for (let round = 0; round < CORE_ROUNDS; round++) {
    let reach2 = Infinity;
    if (hole && hole.mass > 0) {
      const d = Math.hypot(cx - hole.pos[0], cy - hole.pos[1], cz - hole.pos[2]);
      // The core's mass as a length: G times its mass in texture units is its sim mass over the unit.
      const coreMassLength = count * pool.particleMassSim;
      const hill = d * Math.cbrt(coreMassLength / (3 * hole.massSim));
      reach2 = hill * hill;
    }
    let n = 0;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let svx = 0;
    let svy = 0;
    let svz = 0;
    for (let i = pool.first; i < pool.first + pool.count; i++) {
      const at = 4 * i;
      core[i] = 0;
      if (!(pos[at + 3]! > 0)) continue;
      const dx = pos[at]! - cx;
      const dy = pos[at + 1]! - cy;
      const dz = pos[at + 2]! - cz;
      if (dx * dx + dy * dy + dz * dz > reach2) continue;
      const wx = vel[at]! - cvx;
      const wy = vel[at + 1]! - cvy;
      const wz = vel[at + 2]! - cvz;
      if (0.5 * (wx * wx + wy * wy + wz * wz) + vel[at + 3]! + aux[at + 1]! >= 0) continue;
      core[i] = 1;
      n++;
      sx += pos[at]!;
      sy += pos[at + 1]!;
      sz += pos[at + 2]!;
      svx += vel[at]!;
      svy += vel[at + 1]!;
      svz += vel[at + 2]!;
    }
    if (n === 0) {
      count = 0;
      break;
    }
    const settled = n === count && round > 0;
    count = n;
    cx = sx / n;
    cy = sy / n;
    cz = sz / n;
    cvx = svx / n;
    cvy = svy / n;
    cvz = svz / n;
    if (settled) break;
  }
  if (count < CORE_MIN_PARTICLES) {
    for (let i = pool.first; i < pool.first + pool.count; i++) core[i] = 0;
    count = 0;
  }
  s.coreCount = count;
  s.coreMassSim = count * pool.particleMassSim;
  s.corePos[0] = cx;
  s.corePos[1] = cy;
  s.corePos[2] = cz;
  s.coreVel[0] = cvx;
  s.coreVel[1] = cvy;
  s.coreVel[2] = cvz;
}

/**
 * The radius about a centre that holds the fraction `fraction` of a pool's live particles.
 * Sorting allocates: for a read-out, not for the frame loop.
 */
export function massRadius(input: ReduceInput, pool: ReducePool, centre: Vec3, fraction: number): number {
  const r: number[] = [];
  for (let i = pool.first; i < pool.first + pool.count; i++) {
    const at = 4 * i;
    if (!(input.pos[at + 3]! > 0)) continue;
    r.push(Math.hypot(input.pos[at]! - centre[0], input.pos[at + 1]! - centre[1], input.pos[at + 2]! - centre[2]));
  }
  if (r.length === 0) return 0;
  r.sort((a, b) => a - b);
  return r[Math.min(r.length - 1, Math.max(0, Math.ceil(Math.min(1, Math.max(0, fraction)) * r.length) - 1))]!;
}
