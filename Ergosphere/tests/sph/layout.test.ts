// Where the fluid's particles live and what its texels hold (plan T22): the texture size, the
// units, how a pool's texels are chosen, and how a star's particle set becomes Float32 texels
// relative to the anchor.
import { describe, expect, it } from 'vitest';
import { type SphPoolSpec } from '../../src/contracts/sph';
import { R_SUN_M, SIM_LENGTH_M } from '../../src/contracts/units';
import { fluidUnits, sampleStar } from '../../src/physics/tidal/index';
import { POOL_MIN_PARTICLES, allocateRange, fluidLayout, fluidScale, packPool, particlesFor } from '../../src/sph/layout';
import { DEAD_EMPTY, SPH_MAX_POOLS } from '../../src/sph/passes.glsl';

const SUN_RADIUS = R_SUN_M / SIM_LENGTH_M;

describe('the particle texture', () => {
  it('holds a power of two of texels, as square as possible, with the index split by log2 of the width', () => {
    for (const [want, w, h] of [[2048, 64, 32], [16384, 128, 128], [8192, 128, 64], [32768, 256, 128], [20000, 128, 128]] as const) {
      const l = fluidLayout(want);
      expect([l.width, l.height]).toEqual([w, h]);
      expect(l.capacity).toBe(w * h);
      expect(1 << l.log2Width).toBe(w);
    }
  });
  it('never holds fewer than the smallest pool, even when asked for nothing or nonsense', () => {
    expect(fluidLayout(0).capacity).toBe(POOL_MIN_PARTICLES);
    expect(fluidLayout(Number.NaN).capacity).toBe(POOL_MIN_PARTICLES);
  });
});

describe('the units of the textures', () => {
  it('take the first body\'s radius and mass as units, so Newton\'s constant is M / R in sim units', () => {
    const s = fluidScale(1, SUN_RADIUS);
    expect(s.unit).toBe(SUN_RADIUS);
    expect(s.massUnit).toBe(1);
    // G M / (R c^2) for the Sun: 1476.6 m / 6.957e8 m = 2.12e-6.
    expect(s.G).toBeCloseTo(2.1225e-6, 9);
  });
});

describe('choosing texels for a pool', () => {
  it('takes the first gap that holds the request', () => {
    expect(allocateRange([], 16384, 4096)).toEqual({ first: 0, count: 4096 });
    expect(allocateRange([{ first: 0, count: 4096 }], 16384, 4096)).toEqual({ first: 4096, count: 4096 });
    expect(allocateRange([{ first: 4096, count: 4096 }], 16384, 4096)).toEqual({ first: 0, count: 4096 });
  });
  it('gives the largest gap left, shrunk to a power of two, when none holds the request', () => {
    expect(allocateRange([{ first: 0, count: 10000 }], 16384, 16384)).toEqual({ first: 10000, count: 4096 });
  });
  it('refuses when no gap holds the smallest pool or every pool slot is in use', () => {
    expect(allocateRange([{ first: 0, count: 16384 - 100 }], 16384, 1000)).toBeNull();
    const full = Array.from({ length: SPH_MAX_POOLS }, (_, k) => ({ first: k * 256, count: 256 }));
    expect(allocateRange(full, 16384, 256)).toBeNull();
  });
  it('gives one star the whole pool, two a half each, three or more a quarter each', () => {
    expect(particlesFor(16384, 1)).toBe(16384);
    expect(particlesFor(16384, 2)).toBe(8192);
    expect(particlesFor(16384, 3)).toBe(4096);
    expect(particlesFor(16384, 7)).toBe(4096);
    expect(particlesFor(512, 4)).toBe(POOL_MIN_PARTICLES);
  });
});

describe('packing a star into its texels', () => {
  const count = 512;
  const set = sampleStar(1.5, count, 3);
  const scale = fluidScale(1, SUN_RADIUS);
  const anchor: [number, number, number] = [1e9, -2e9, 3e8];
  const spec: SphPoolSpec = {
    id: 'star', anchorId: 'hole', polytrope: 1.5, mass: 2, radius: 2 * SUN_RADIUS,
    pos: [anchor[0] + 300 * SUN_RADIUS, anchor[1] - 40 * SUN_RADIUS, anchor[2]], vel: [0.01, -0.02, 0.003], temperature: null, count,
  };
  const texels = 1024;
  const pos = new Float32Array(4 * texels);
  const vel = new Float32Array(4 * texels);
  const info = new Float32Array(4 * texels);
  const range = { first: 256, count: 768 };
  const packed = packPool(spec, set, range, 2, scale, anchor, pos, vel, info);

  it('places the particles about the body\'s centre relative to the anchor, in units of the first body\'s radius', () => {
    let cx = 0;
    for (let i = 0; i < count; i++) cx += pos[4 * (range.first + i)]!;
    // The set is centred on its own centre of mass, so the mean is the body's centre: 300 R_sun = 300 units.
    expect(cx / count).toBeCloseTo(300, 3);
    // Lengths of the body's own units (its radius, 2 R_sun) become 2 texture units.
    const own = fluidUnits(spec.mass, spec.radius);
    expect(own.length / scale.unit).toBeCloseTo(2, 12);
    expect(packed.radius).toBeCloseTo(2, 12);
  });
  it('adds the body\'s velocity to the particles\' own, in c, and keeps the energies non-negative', () => {
    let vx = 0;
    for (let i = 0; i < count; i++) {
      vx += vel[4 * (range.first + i)]!;
      expect(vel[4 * (range.first + i) + 3]!).toBeGreaterThanOrEqual(0);
    }
    expect(vx / count).toBeCloseTo(0.01, 6);
  });
  it('gives every particle an equal share of the body\'s mass and marks the texels it cannot fill as never used', () => {
    expect(packed.particleMassSim).toBeCloseTo(spec.mass / count, 15);
    expect(packed.particleMass).toBeCloseTo(spec.mass / count / scale.massUnit, 15);
    expect(info[4 * range.first]).toBeCloseTo(spec.mass / count, 9);
    expect(info[4 * range.first + 1]).toBe(2);
    for (let i = count; i < range.count; i++) expect(pos[4 * (range.first + i) + 3]).toBe(DEAD_EMPTY);
    // Texels outside the range are not touched.
    expect(pos[4 * (range.first - 1) + 3]).toBe(0);
  });
  it('gives every live particle a positive smoothing length', () => {
    for (let i = 0; i < count; i++) expect(pos[4 * (range.first + i) + 3]!).toBeGreaterThan(0);
  });
});
