// The pull of the scene's heavy bodies on one gas particle (plan T22): the Float64 reference of
// the force pass's `sphExternalAccel`. The GPU agreement of the two is src/sph/selftest.ts on a
// real GPU; here the reference itself is held to T02's geodesic acceleration and to Newton's law,
// and the shader source is held to the same rule (contract change CCR-6: weight 1 at every
// distance, no blend).
import { describe, expect, it } from 'vitest';
import { mat3MulVec, mat3Transpose, type Vec3 } from '../../src/contracts/math';
import { GEODESIC_BLEND_M, GEODESIC_RANGE_M, MAX_HOLES, lawWeights } from '../../src/contracts/physics';
import { geodesicAccel, holeFrame } from '../../src/physics/kerr/index';
import { sphExternalAccel, type FluidField, type FluidHole } from '../../src/sph/external';
import { SPH_C_ORBIT, SPH_DRIFT_FRAG, SPH_FORCE_FRAG } from '../../src/sph/passes.glsl';

function holeAt(pos: Vec3, mass: number, chi: Vec3, vel: Vec3 = [0, 0, 0]): FluidHole {
  const frame = holeFrame({ mass, chi, pos: [0, 0, 0], vel: [0, 0, 0] });
  return { id: 'hole', pos, vel, mass: frame.hole.mass, spin: frame.hole.a, rot: frame.rot, massSim: mass };
}

function fieldOf(hole: FluidHole | null, bodies: FluidField['bodies'] = []): FluidField {
  const holes = new Array<FluidHole | null>(MAX_HOLES).fill(null);
  holes[0] = hole;
  return { holes, bodies };
}

const rel = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / Math.hypot(b[0], b[1], b[2]);

describe('the pull of a hole', () => {
  const hole = holeAt([5, -3, 2], 10, [0.3, -0.4, 0.75], [1e-3, 2e-3, -1e-3]);
  const x: Vec3 = [5 + 120, -3 + 40, 2 - 30];
  const v: Vec3 = [-0.1, 0.12, 0.03];

  it('on its geodesics is T02\'s geodesic acceleration in the hole\'s own frame, rotated back', () => {
    const got = sphExternalAccel(x, v, fieldOf(hole), 1).acc;
    const local = geodesicAccel(mat3MulVec(hole.rot, [x[0] - 5, x[1] + 3, x[2] - 2]), mat3MulVec(hole.rot, [v[0] - 1e-3, v[1] - 2e-3, v[2] + 1e-3]), { mass: hole.mass, a: hole.spin });
    const want = mat3MulVec(mat3Transpose(hole.rot), local);
    expect(rel(got, want)).toBeLessThan(1e-14);
  });

  it('off its geodesics is Newton\'s law, -M x / r^3', () => {
    const got = sphExternalAccel(x, v, fieldOf(hole), 0).acc;
    const d: Vec3 = [120, 40, -30];
    const r = Math.hypot(...d);
    expect(rel(got, [-hole.mass * d[0] / r ** 3, -hole.mass * d[1] / r ** 3, -hole.mass * d[2] / r ** 3])).toBeLessThan(1e-14);
  });

  it('stays on the geodesics far beyond the old blend band (CCR-6): weight 1 at every distance', () => {
    // Contract change CCR-6 (plans/T00-foundation.md): lawWeights gives a light body geodesic
    // weight 1 about a hole at every distance. The fluid asks lawWeights once per pool and hole.
    for (const dM of [10, GEODESIC_RANGE_M, 1.5 * GEODESIC_RANGE_M, GEODESIC_BLEND_M, 1e5]) {
      expect(lawWeights(1, 'star', 1e6, 'blackhole', dM * 1e6).geodesic).toBe(1);
      const far: Vec3 = [5 + dM * hole.mass, -3, 2];
      const got = sphExternalAccel(far, [0, 0.01, 0], fieldOf(hole), 1).acc;
      const want = mat3MulVec(mat3Transpose(hole.rot), geodesicAccel(mat3MulVec(hole.rot, [dM * hole.mass, 0, 0]), mat3MulVec(hole.rot, [-1e-3, 0.01 - 2e-3, 1e-3]), { mass: hole.mass, a: hole.spin }));
      expect(rel(got, want)).toBeLessThan(1e-13);
    }
  });

  it('allows a step of SPH_C_ORBIT sqrt(r^3 / M), but no finer than at two horizon radii', () => {
    const r = Math.hypot(120, 40, -30);
    expect(sphExternalAccel(x, v, fieldOf(hole), 1).dtOrbit).toBeCloseTo(SPH_C_ORBIT * Math.sqrt(r ** 3 / hole.mass), 10);
    const inside = sphExternalAccel([5, -3, 2.5], v, fieldOf(hole), 1).dtOrbit;
    expect(inside).toBeGreaterThan(SPH_C_ORBIT * Math.sqrt(hole.mass ** 2 * 1.9 ** 3 / hole.mass) * 0.99);
  });
});

describe('the pull of another body', () => {
  it('is Newton\'s law, softened inside the body\'s radius, and adds to the hole\'s', () => {
    const body = { id: 'planet', pos: [10, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3, radius: 2, mass: 1e-3 };
    const outside = sphExternalAccel([13, 4, 0], [0, 0, 0], fieldOf(null, [body]), 0);
    expect(outside.acc[0]).toBeCloseTo(-1e-3 * 3 / 125, 18);
    expect(outside.acc[1]).toBeCloseTo(-1e-3 * 4 / 125, 18);
    const inside = sphExternalAccel([11, 0, 0], [0, 0, 0], fieldOf(null, [body]), 0);
    // Inside the radius the distance in the denominator is the radius: -m d / R^3.
    expect(inside.acc[0]).toBeCloseTo(-1e-3 * 1 / 8, 18);
    const hole = holeAt([0, 0, 0], 1, [0, 0, 0]);
    const both = sphExternalAccel([13, 4, 0], [0, 0, 0], fieldOf(hole, [body]), 0).acc;
    expect(both[0]).toBeCloseTo(outside.acc[0] - 13 / 185 ** 1.5, 15);
  });

  it('is nothing when there is nothing', () => {
    const r = sphExternalAccel([1, 2, 3], [0, 0, 0], fieldOf(null), 0);
    expect(r.acc).toEqual([0, 0, 0]);
    expect(r.dtOrbit).toBe(Infinity);
  });
});

describe('the shader\'s copy', () => {
  it('has a function of the same name and no blend between the laws', () => {
    expect(SPH_FORCE_FRAG).toContain('vec3 sphExternalAccel(');
    for (const src of [SPH_FORCE_FRAG, SPH_DRIFT_FRAG]) {
      expect(src).not.toMatch(/smoothstep/);
      expect(src).not.toMatch(/GEODESIC_(RANGE|BLEND)/);
    }
    // The geodesic bit picks the law outright.
    expect(SPH_FORCE_FRAG).toMatch(/\(\(geodesic >> k\) & 1\) == 1/);
  });
  it('never discards a texel (a GPGPU pass writes every output)', () => {
    for (const src of [SPH_FORCE_FRAG, SPH_DRIFT_FRAG]) expect(src).not.toMatch(/\bdiscard\b/);
  });
});
