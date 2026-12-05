// Several stars sharing the particle pool (plan T22, Rev 5, review finding 1): three stars asking
// for 4,096 particles each, all queued before one readback, shrink a 16,384-particle star to
// 4,096 in one go; the coarsening must keep its mass, momentum and energy, whatever the factor.
import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/contracts/math';
import { allocateRange, type PoolRange } from '../../src/sph/layout';
import { DEAD_EMPTY } from '../../src/sph/passes.glsl';
import { type ReduceInput } from '../../src/sph/reduce';
import { coarsenPool, planRoom } from '../../src/sph/share';

const N = 16384;

/** A fully live pool of N particles of a star of 1 solar mass: a ball, alternate particles at +0.01 c and -0.01 c along x. */
function star(): ReduceInput {
  const rng = createRng(7);
  const pos = new Float32Array(4 * N);
  const vel = new Float32Array(4 * N);
  const aux = new Float32Array(4 * N);
  for (let i = 0; i < N; i++) {
    let x = 0;
    let y = 0;
    let z = 0;
    do {
      x = 2 * rng.next() - 1;
      y = 2 * rng.next() - 1;
      z = 2 * rng.next() - 1;
    } while (x * x + y * y + z * z > 1);
    pos.set([x, y, z, 0.05], 4 * i);
    vel.set([i % 2 === 0 ? 0.01 : -0.01, 0, 0, 1e-6 * (1 + rng.next())], 4 * i);
  }
  return { pos, vel, aux };
}

/** Mass, momentum, centre of mass and kinetic plus thermal energy of the live texels of a range, Float64. */
function totals(pos: Float32Array, vel: Float32Array, first: number, count: number, m: number): { mass: number; p: number[]; x: number[]; e: number; live: number } {
  let mass = 0;
  let e = 0;
  let live = 0;
  const p = [0, 0, 0];
  const x = [0, 0, 0];
  for (let i = first; i < first + count; i++) {
    if (!(pos[4 * i + 3]! > 0)) continue;
    live++;
    mass += m;
    let v2 = 0;
    for (let c = 0; c < 3; c++) {
      p[c]! += m * vel[4 * i + c]!;
      x[c]! += m * pos[4 * i + c]!;
      v2 += vel[4 * i + c]! ** 2;
    }
    e += m * (0.5 * v2 + vel[4 * i + 3]!);
  }
  return { mass, p, x, e, live };
}

describe('three stars queued before one readback', () => {
  it('plan to shrink a 16,384-particle star to 4,096 at once', () => {
    // fluid.ts's resolve, three times, before the readback that coarsens: each newcomer gets an
    // equal share (the pool over the gas bodies, a power of two), the largest pool gives way.
    const pools: { first: number; count: number; halveTo: number }[] = [{ first: 0, count: N, halveTo: 0 }];
    const waiting: number[] = [];
    for (let k = 0; k < 3; k++) {
      const share = Math.max(256, 2 ** Math.floor(Math.log2(N / (pools.length + waiting.length + 1))));
      const target = Math.min(4096, share);
      const taken: PoolRange[] = pools.map((p) => ({ first: p.first, count: p.count }));
      const range = allocateRange(taken, N, target);
      expect(range === null || range.count < target).toBe(true);
      const plan = planRoom(pools, waiting, [], target, N);
      expect(plan).not.toBeNull();
      for (const [i, size] of plan!) pools[i]!.halveTo = size;
      waiting.push(target);
    }
    expect(pools[0]!.halveTo).toBe(4096);
  });
});

describe('coarsening a pool (Rev 5, review finding 1)', () => {
  const input = star();
  const m = 1 / N;
  const before = totals(input.pos, input.vel, 0, N, m);
  const pos = new Float32Array(4 * N);
  const vel = new Float32Array(4 * N);
  const result = coarsenPool(input, 0, N, 4096, m, pos, vel);
  const after = totals(pos, vel, 0, N, result.particleMassSim);

  it('keeps 4,096 particles and the whole solar mass', () => {
    expect(before.mass).toBeCloseTo(1, 12);
    expect(result.kept).toBe(4096);
    expect(after.live).toBe(4096);
    expect(after.mass).toBeCloseTo(1, 12);
    expect(result.lostSim).toBe(0);
    for (let i = 4096; i < N; i++) expect(pos[4 * i + 3]).toBe(DEAD_EMPTY);
  });

  it('keeps the momentum (zero here: the reviewer saw +0.005 solar masses times c) and the centre of mass', () => {
    for (let c = 0; c < 3; c++) {
      expect(Math.abs(after.p[c]! - before.p[c]!)).toBeLessThan(1e-9);
      expect(Math.abs(after.x[c]! - before.x[c]!)).toBeLessThan(1e-7);
    }
  });

  it('keeps the kinetic and thermal energy: the motion inside each merged group becomes heat', () => {
    // The +-0.01 c motion carries 5e-5 of kinetic energy. Signs are random within a group of four
    // close neighbours (alternation is by index, not by place), so the group means keep on average
    // a quarter of it (E[vbar^2] = v^2 / 4) and three quarters must reappear as heat.
    expect(Math.abs(after.e - before.e) / before.e).toBeLessThan(1e-5);
    let heat = 0;
    for (let i = 0; i < 4096; i++) heat += result.particleMassSim * vel[4 * i + 3]!;
    const thermalBefore = before.e - 0.5 * 1e-4;
    expect(heat - thermalBefore).toBeGreaterThan(0.7 * 0.75 * 0.5 * 1e-4);
  });

  it('merges neighbours, not particles from across the star: the merged particles fill the same ball', () => {
    let rMax = 0;
    let r2 = 0;
    for (let i = 0; i < 4096; i++) {
      const r = Math.hypot(pos[4 * i]!, pos[4 * i + 1]!, pos[4 * i + 2]!);
      rMax = Math.max(rMax, r);
      r2 += r * r;
    }
    // A uniform ball of radius 1 has <r^2> = 3/5; merged groups of four close neighbours keep nearly that.
    expect(r2 / 4096).toBeGreaterThan(0.55);
    expect(rMax).toBeLessThanOrEqual(1);
  });

  it('carries mass, momentum and energy exactly when the live count is not a multiple of the factor', () => {
    const partial = star();
    // Kill every seventh particle: 14,043 alive, coarsened to 4,096 (groups of 3 and 4).
    for (let i = 0; i < N; i += 7) partial.pos[4 * i + 3] = -1;
    const b = totals(partial.pos, partial.vel, 0, N, m);
    const p2 = new Float32Array(4 * N);
    const v2 = new Float32Array(4 * N);
    const r = coarsenPool(partial, 0, N, 4096, m, p2, v2);
    const a = totals(p2, v2, 0, N, r.particleMassSim);
    expect(r.kept).toBe(4096);
    expect(Math.abs(a.mass - b.mass)).toBeLessThan(1e-12);
    for (let c = 0; c < 3; c++) expect(Math.abs(a.p[c]! - b.p[c]!)).toBeLessThan(1e-9);
    expect(Math.abs(a.e - b.e) / b.e).toBeLessThan(1e-5);
  });
});
