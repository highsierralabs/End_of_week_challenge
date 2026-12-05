// Several stars sharing the particle pool (plan T22, Rev 4 and Rev 5): which pools give up texels
// for a newcomer, and how a pool is coarsened to fewer, heavier particles. Pure arithmetic on a
// readback, tested in Node.
//
// The one thing to know before changing anything: every particle of a pool has the same mass (the
// shaders take it from one uniform per pool), so a coarsened pool's particle mass is its live mass
// over the particles it keeps, and what merging changes (mass, momentum, centre of mass, kinetic
// plus thermal energy) is put back exactly by the corrections at the end of `coarsenPool`. Before
// Rev 5 a pool shrunk by four kept every other particle with twice the mass: half the star's mass
// vanished uncounted, and the survivors' velocities were not the groups' (review finding 1).
import { POOL_MIN_PARTICLES, allocateRange, type PoolRange } from './layout';
import { DEAD_EMPTY, SPH_MAX_POOLS } from './passes.glsl';
import { type ReduceInput } from './reduce';

export interface CoarsenResult {
  /** Live particles written (the first `kept` texels of the range). */
  readonly kept: number;
  /** The mass of each, sim units: the live mass over `kept`. */
  readonly particleMassSim: number;
  /** Mass that could not be carried over, sim units (0: merging keeps it all). */
  readonly lostSim: number;
  /** Specific energy the clamp of a negative internal energy added back (c^2 per unit mass, summed over particles; 0 almost always). */
  readonly clampedEnergy: number;
}

/** Put the k-th smallest (by coordinate `axis`) of idx[lo, hi) at idx[k], smaller ones before it, larger ones after (quickselect). */
function select(idx: Int32Array, pos: Float32Array, axis: number, lo: number, hi: number, k: number): void {
  let l = lo;
  let r = hi - 1;
  while (l < r) {
    const pivot = pos[4 * idx[(l + r) >> 1]! + axis]!;
    let i = l;
    let j = r;
    while (i <= j) {
      while (pos[4 * idx[i]! + axis]! < pivot) i++;
      while (pos[4 * idx[j]! + axis]! > pivot) j--;
      if (i <= j) {
        const t = idx[i]!;
        idx[i] = idx[j]!;
        idx[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) r = j;
    else if (k >= i) l = i;
    else return;
  }
}

/**
 * Split idx[lo, hi) into `groups` spatially compact groups of nearly equal size (sizes differ by at
 * most one): halve along the longest side of the bounding box at the right rank, recursively (a
 * k-d split). Writes the group boundaries into `ends` from `slot` on; returns the next slot.
 */
function split(idx: Int32Array, pos: Float32Array, lo: number, hi: number, groups: number, ends: Int32Array, slot: number): number {
  if (groups <= 1) {
    ends[slot] = hi;
    return slot + 1;
  }
  const left = groups >> 1;
  const mid = lo + Math.round(((hi - lo) * left) / groups);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let n = lo; n < hi; n++) {
    for (let c = 0; c < 3; c++) {
      const x = pos[4 * idx[n]! + c]!;
      if (x < min[c]!) min[c] = x;
      if (x > max[c]!) max[c] = x;
    }
  }
  let axis = 0;
  for (let c = 1; c < 3; c++) if (max[c]! - min[c]! > max[axis]! - min[axis]!) axis = c;
  if (mid > lo && mid < hi) select(idx, pos, axis, lo, hi, mid);
  const next = split(idx, pos, lo, mid, left, ends, slot);
  return split(idx, pos, mid, hi, groups - left, ends, next);
}

/**
 * Coarsen the pool in texels [first, first + count) of a readback to at most `target` particles,
 * writing the new texels into `pos` and `vel` (layout.ts's seed format): the live particles are
 * cut into `target` groups of close neighbours (sizes differing by at most one, whatever the
 * factor), and each group becomes one particle at its centre of mass, moving with its mean
 * velocity, with its mean internal energy plus the kinetic energy of the motion inside the group
 * (so the merge turns that motion into heat instead of losing it), and a smoothing length that
 * holds the same neighbour mass, h' = (mean h^3 * m' / m)^(1/3). Every merged particle has the
 * mass m' = (live mass) / kept. Because groups can differ in size by one, the merged particles'
 * momentum, centre of mass and energy are then put back on the true totals by one uniform shift of
 * velocity and position and one uniform change of internal energy (all Float64). What merging
 * cannot keep is the gas's self-gravity on scales below a group: the forces are worked out again
 * before the next step. Allocates: once per newcomer, not per frame.
 */
export function coarsenPool(input: ReduceInput, first: number, count: number, target: number, particleMassSim: number, pos: Float32Array, vel: Float32Array): CoarsenResult {
  const live: number[] = [];
  for (let i = first; i < first + count; i++) if (input.pos[4 * i + 3]! > 0) live.push(i);
  const kept = Math.max(0, Math.min(Math.floor(target), count, live.length));
  for (let k = 0; k < count; k++) {
    const at = 4 * (first + k);
    pos.fill(0, at, at + 3);
    pos[at + 3] = DEAD_EMPTY;
    vel.fill(0, at, at + 4);
  }
  if (kept === 0) return { kept: 0, particleMassSim, lostSim: live.length * particleMassSim, clampedEnergy: 0 };
  const idx = Int32Array.from(live);
  const ends = new Int32Array(kept);
  split(idx, input.pos, 0, idx.length, kept, ends, 0);
  const n = live.length;
  const ratio = n / kept;
  const merged = new Float64Array(8 * kept);
  // The true totals, per unit particle mass (Float64 over the Float32 readback).
  const tx = [0, 0, 0];
  const tp = [0, 0, 0];
  let te = 0;
  let start = 0;
  for (let g = 0; g < kept; g++) {
    const end = ends[g]!;
    const size = end - start;
    let x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0, u = 0, h3 = 0, v2 = 0;
    for (let q = start; q < end; q++) {
      const at = 4 * idx[q]!;
      const px = input.pos[at]!, py = input.pos[at + 1]!, pz = input.pos[at + 2]!, h = input.pos[at + 3]!;
      const wx = input.vel[at]!, wy = input.vel[at + 1]!, wz = input.vel[at + 2]!, e = Math.max(0, input.vel[at + 3]!);
      x += px;
      y += py;
      z += pz;
      vx += wx;
      vy += wy;
      vz += wz;
      u += e;
      h3 += h * h * h;
      v2 += wx * wx + wy * wy + wz * wz;
      tx[0]! += px;
      tx[1]! += py;
      tx[2]! += pz;
      tp[0]! += wx;
      tp[1]! += wy;
      tp[2]! += wz;
      te += 0.5 * (wx * wx + wy * wy + wz * wz) + e;
    }
    x /= size;
    y /= size;
    z /= size;
    vx /= size;
    vy /= size;
    vz /= size;
    // Mean of |v - vbar|^2 = mean |v|^2 - |vbar|^2: the group's internal motion, made heat.
    const spread = Math.max(0, v2 / size - (vx * vx + vy * vy + vz * vz));
    merged.set([x, y, z, Math.cbrt((h3 / size) * ratio), vx, vy, vz, u / size + 0.5 * spread], 8 * g);
    start = end;
  }
  // Put the merged particles (each `ratio` particle masses) back on the true totals.
  const dx = [0, 0, 0];
  const dv = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    let sx = 0;
    let sv = 0;
    for (let g = 0; g < kept; g++) {
      sx += merged[8 * g + c]!;
      sv += merged[8 * g + 4 + c]!;
    }
    dx[c] = (tx[c]! - ratio * sx) / n;
    dv[c] = (tp[c]! - ratio * sv) / n;
  }
  let e = 0;
  for (let g = 0; g < kept; g++) {
    for (let c = 0; c < 3; c++) {
      merged[8 * g + c] = merged[8 * g + c]! + dx[c]!;
      merged[8 * g + 4 + c] = merged[8 * g + 4 + c]! + dv[c]!;
    }
    const wx = merged[8 * g + 4]!, wy = merged[8 * g + 5]!, wz = merged[8 * g + 6]!;
    e += ratio * (0.5 * (wx * wx + wy * wy + wz * wz) + merged[8 * g + 7]!);
  }
  const du = (te - e) / n;
  let clampedEnergy = 0;
  for (let g = 0; g < kept; g++) {
    const at = 4 * (first + g);
    let u = merged[8 * g + 7]! + du;
    if (u < 0) {
      clampedEnergy -= u;
      u = 0;
    }
    for (let c = 0; c < 4; c++) pos[at + c] = merged[8 * g + c]!;
    for (let c = 0; c < 3; c++) vel[at + c] = merged[8 * g + 4 + c]!;
    vel[at + 3] = u;
  }
  return { kept, particleMassSim: particleMassSim * ratio, lostSim: 0, clampedEnergy };
}

/** What `planRoom` needs to know about a live pool. */
export interface RoomPool {
  readonly first: number;
  readonly count: number;
  /** The size it is already planned to shrink to (0: none). */
  readonly halveTo: number;
}

/**
 * Which pools to shrink so that gaps open for the stars already waiting (`waiting`, their wanted
 * counts, in order) and then for one of `target` texels: the largest first, each halved while it
 * is larger than `target` and its half holds POOL_MIN_PARTICLES. Returns the new size by index of
 * `pools` (several halvings of one pool fold into one size), or null when that cannot open them.
 * `placed` are ranges already given to waiting stars.
 */
export function planRoom(pools: readonly RoomPool[], waiting: readonly number[], placed: readonly PoolRange[], target: number, capacity: number): Map<number, number> | null {
  const plan = new Map<number, number>();
  const sizeOf = (k: number): number => plan.get(k) ?? (pools[k]!.halveTo > 0 ? pools[k]!.halveTo : pools[k]!.count);
  const wants = [...waiting, target];
  const fits = (): boolean => {
    const taken: PoolRange[] = [...pools.map((p, k) => ({ first: p.first, count: sizeOf(k) })), ...placed];
    for (const w of wants) {
      const range = allocateRange(taken, capacity, w);
      if (!range || range.count < w) return false;
      taken.push(range);
    }
    return true;
  };
  for (let round = 0; round < 4 * SPH_MAX_POOLS; round++) {
    if (fits()) return plan;
    let largest = -1;
    for (let k = 0; k < pools.length; k++) {
      const size = sizeOf(k);
      if (size > target && size / 2 >= POOL_MIN_PARTICLES && (largest < 0 || size > sizeOf(largest))) largest = k;
    }
    if (largest < 0) return null;
    plan.set(largest, sizeOf(largest) / 2);
  }
  return null;
}
