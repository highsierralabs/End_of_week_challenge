// The reference ray tracer against published numbers: the size of the shadow with and without
// spin, the bending of a distant ray, where a face-on disk is seen, and the view from inside.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { type HoleParams } from '../../../src/contracts/physics';
import {
  constantsOfMotion,
  geodesicRhsHoles,
  kerrHole,
  photonMomentum,
  photonOrbitImpact,
  sliceObserver,
  traceRay,
  type ObserverFrame,
  type RayResult,
} from '../../../src/physics/kerr/index';
import { axesLookingAtOrigin, sceneHole } from './helpers';

function cameraAt(pos: Vec3, holes: readonly HoleParams[]): { pos: Vec3; frame: ObserverFrame } {
  return { pos, frame: sliceObserver(pos, holes, axesLookingAtOrigin(pos)) };
}

/** A ray at angle `theta` from the camera's forward leg, towards its right leg. */
function shoot(cam: { pos: Vec3; frame: ObserverFrame }, theta: number, holes: readonly HoleParams[], phi = 0): RayResult {
  return traceRay({ pos: cam.pos, tetrad: cam.frame.tetrad }, [Math.sin(theta) * Math.cos(phi), Math.sin(theta) * Math.sin(phi), Math.cos(theta)], holes, { rtol: 1e-11 });
}

/** The angle between `inside` (captured) and `outside` (escaped) where the outcome changes. */
function edgeAngle(cam: { pos: Vec3; frame: ObserverFrame }, holes: readonly HoleParams[], inside: number, outside: number): number {
  let lo = inside;
  let hi = outside;
  expect(shoot(cam, lo, holes).outcome).toBe('captured');
  expect(shoot(cam, hi, holes).outcome).toBe('escaped');
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (lo + hi);
    if (shoot(cam, mid, holes).outcome === 'captured') lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

describe('the shadow', () => {
  it('has critical impact parameter sqrt(27) M without spin', () => {
    // b = 3 sqrt(3) M (Gralla and Lupsasca, arXiv:1910.12873, eq 71; Luminet 1979).
    const holes = [sceneHole(1, 0)];
    const cam = cameraAt([100, 0, 0], holes);
    const theta = edgeAngle(cam, holes, 0, 0.3);
    const p = photonMomentum(cam.frame, [Math.sin(theta), 0, Math.cos(theta)]);
    const c = constantsOfMotion(cam.pos, p, kerrHole(1, 0));
    expect(Math.sqrt(c.carter + c.lz * c.lz) / c.energy).toBeCloseTo(Math.sqrt(27), 7);
    // The same from another place and for another mass: only b/M matters.
    const big = [sceneHole(4e6, 0)];
    const cam2 = cameraAt([0, 3e8, 4e8], big);
    const theta2 = edgeAngle(cam2, big, 0, 0.3);
    const p2 = photonMomentum(cam2.frame, [Math.sin(theta2), 0, Math.cos(theta2)]);
    const c2 = constantsOfMotion(cam2.pos, p2, kerrHole(4e6, 0));
    expect(Math.sqrt(c2.carter + c2.lz * c2.lz) / c2.energy / 4e6).toBeCloseTo(Math.sqrt(27), 6);
  });

  it('has its edges where the equatorial photon orbits put them, for a spinning hole seen edge-on', () => {
    // An observer in the equatorial plane: the shadow's two edges on the equator are the rays
    // with the L_z/E of the prograde and retrograde circular photon orbits (Bardeen, Press and
    // Teukolsky 1972, eqs 2.12, 2.13 and 2.18; the critical curve of Gralla and Lupsasca,
    // arXiv:1910.12881, eq 107). With the spin along +z the camera's right leg at (D, 0, 0)
    // is +y, and light arriving from that side has gone round clockwise: the retrograde edge.
    for (const chi of [0.9, 0.998]) {
      const holes = [sceneHole(1, chi)];
      const hole = kerrHole(1, chi);
      const cam = cameraAt([100, 0, 0], holes);
      const lambdaAt = (theta: number): number => {
        const c = constantsOfMotion(cam.pos, photonMomentum(cam.frame, [Math.sin(theta), 0, Math.cos(theta)]), hole);
        return c.lz / c.energy;
      };
      expect(lambdaAt(edgeAngle(cam, holes, 0, 0.1))).toBeCloseTo(photonOrbitImpact(hole, -1), 6);
      expect(lambdaAt(edgeAngle(cam, holes, 0, -0.1))).toBeCloseTo(photonOrbitImpact(hole, 1), 6);
    }
  });
});

describe('rays that escape', () => {
  it('come from the direction the bending series gives', () => {
    // Keeton and Petters 2005, arXiv:gr-qc/0511019, eq 25, all six terms they give.
    const holes = [sceneHole(1, 0)];
    const cam = cameraAt([1e5, 0, 0], holes);
    for (const b0 of [30, 100, 2000]) {
      const theta = Math.asin(b0 / 1e5);
      const dir: Vec3 = [Math.sin(theta), 0, Math.cos(theta)];
      const p = photonMomentum(cam.frame, dir);
      const c = constantsOfMotion(cam.pos, p, kerrHole(1, 0));
      const u = c.energy / Math.abs(c.lz);
      const series = 4 * u + ((15 * Math.PI) / 4) * u * u + (128 / 3) * u ** 3 + ((3465 * Math.PI) / 64) * u ** 4 + (3584 / 5) * u ** 5 + ((255255 * Math.PI) / 256) * u ** 6;
      const ray = traceRay({ pos: cam.pos, tetrad: cam.frame.tetrad }, dir, holes);
      expect(ray.outcome).toBe('escaped');
      expect(ray.nullError).toBeLessThan(1e-9);
      // The ray leaves the camera along minus the photon's velocity.
      const d0 = geodesicRhsHoles(cam.pos, p, holes).dx;
      const n0 = Math.hypot(d0[1], d0[2], d0[3]);
      const cos = -(d0[1] * ray.direction[0] + d0[2] * ray.direction[1] + d0[3] * ray.direction[2]) / n0;
      // What is left out: the seventh-order term at 30 M (about 1e-6), and the bend the photon
      // still has to make after the camera, M b / D^2 (2e-7 for the widest ray).
      expect(Math.abs(Math.acos(Math.min(1, cos)) - series)).toBeLessThan(b0 === 30 ? 5e-6 : 3e-7);
    }
  });

  it('go straight in flat space, and say so when the step cap runs out', () => {
    const cam = cameraAt([10, 0, 0], []);
    const flat = traceRay({ pos: cam.pos, tetrad: cam.frame.tetrad }, [0.6, 0, 0.8], []);
    expect(flat.outcome).toBe('escaped');
    expect(flat.direction[0]).toBeCloseTo(-0.8, 14);
    expect(flat.direction[1]).toBeCloseTo(0.6, 14);
    const holes = [sceneHole(1, 0.3)];
    const cam2 = cameraAt([50, 0, 0], holes);
    const cut = traceRay({ pos: cam2.pos, tetrad: cam2.frame.tetrad }, [0.5, 0, 0.5], holes, { maxSteps: 3 });
    expect(cut.outcome).toBe('unresolved');
    expect(cut.steps).toBe(3);
    for (const v of [...cut.direction, ...cut.position, ...cut.momentum]) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('a disk seen face-on', () => {
  it('is seen at about one M more than its radius ("just add one"), with or without spin', () => {
    // Gralla and Lupsasca, arXiv:1910.12873, eq 1: for an equatorial disk viewed face-on,
    // b/M ~ r_s/M + 1, "holding empirically to 10% accuracy at all spin" for the direct image.
    for (const chi of [0, 0.9]) {
      const holes = [sceneHole(1, chi)];
      const hole = kerrHole(1, chi);
      const cam = cameraAt([0, 0, 1000], holes);
      for (const b0 of [7, 10, 20]) {
        const dir: Vec3 = [b0 / 1000, 0, 1];
        const c = constantsOfMotion(cam.pos, photonMomentum(cam.frame, dir), hole);
        // For light arriving along the axis, b = sqrt(eta + a^2) (the same paper, eq 61).
        const b = Math.sqrt(c.carter / (c.energy * c.energy) + chi * chi);
        const ray = traceRay({ pos: cam.pos, tetrad: cam.frame.tetrad }, dir, holes);
        expect(ray.crossings.length).toBeGreaterThanOrEqual(1);
        const first = ray.crossings[0]!;
        expect(Math.abs(first.r + 1 - b) / b).toBeLessThan(0.1);
        // The crossing carries the photon's own constants: what the disk's redshift needs.
        const there = constantsOfMotion(first.pos, first.momentum, hole);
        expect(there.energy).toBeCloseTo(c.energy, 12);
        // The crossing point is read off a cubic through the step, good to about 1e-8.
        expect(Math.abs(there.lz - c.lz)).toBeLessThan(1e-7);
        expect(Math.abs(there.carter / c.carter - 1)).toBeLessThan(1e-7);
        expect(Math.abs(there.mu2)).toBeLessThan(1e-7);
        expect(first.pos[2]).toBe(0);
        expect(first.affine).toBeGreaterThan(900);
      }
    }
  });
});

describe('the view from inside the horizon', () => {
  it('still sees the sky looking outward and black looking inward', () => {
    // A slice observer at r = 1.5 M of a hole with no spin (plan T04's check). Light can still
    // arrive from outside, so the outward half of the sky is not black; nothing arrives from
    // the centre.
    const holes = [sceneHole(1, 0)];
    const pos: Vec3 = [1.5, 0, 0];
    const frame = sliceObserver(pos, holes, { right: [0, 1, 0], up: [0, 0, 1], forward: [1, 0, 0] });
    const out = traceRay({ pos, tetrad: frame.tetrad }, [0, 0, 1], holes);
    expect(out.outcome).toBe('escaped');
    expect(out.direction[0]).toBeCloseTo(1, 9);
    const slanted = traceRay({ pos, tetrad: frame.tetrad }, [0.3, 0.1, 1], holes);
    expect(slanted.outcome).toBe('escaped');
    const inward = traceRay({ pos, tetrad: frame.tetrad }, [0, 0, -1], holes, { maxSteps: 20_000 });
    expect(inward.outcome).toBe('captured');
    expect(inward.hole).toBe(0);
    for (const v of [...inward.direction, ...inward.position]) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('two holes', () => {
  it('captures a ray aimed at either and names which', () => {
    const holes: HoleParams[] = [
      { mass: 1, chi: [0, 0, 0.5], pos: [-15, 0, 0], vel: [0, 0, 0] },
      { mass: 1, chi: [0, 0.5, 0], pos: [15, 0, 0], vel: [0, 0, 0] },
    ];
    const pos: Vec3 = [0, 0, 400];
    const frame = sliceObserver(pos, holes, { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] });
    const at = (x: number): RayResult => traceRay({ pos, tetrad: frame.tetrad }, [x / 400, 0, 1], holes);
    const left = at(-15);
    const right = at(15);
    expect(left.outcome).toBe('captured');
    expect(left.hole).toBe(0);
    expect(right.outcome).toBe('captured');
    expect(right.hole).toBe(1);
    // Between them the light passes through, bent a little by each; the two pulls cancel
    // sideways by symmetry of the masses, to the accuracy the differing spins allow.
    const mid = at(0);
    expect(mid.outcome).toBe('escaped');
    expect(mid.direction[2]).toBeLessThan(-0.99);
    expect(at(120).outcome).toBe('escaped');
  });
});

describe('the far end of a traced ray (Rev 2)', () => {
  it('adds the rest of the bend exactly: the default far radius agrees with a ray followed a thousand times farther', () => {
    // Before Rev 2 the closed-form tail was off by 4.8e-4 rad at 45 degrees (plan T04's
    // finding). Now it is the exact sweep to infinity (sweep.ts), so stopping at 1,000 M or at
    // 10^6 M must give the same direction; what is left is the spin's share of the tail, of
    // order a M / b^2 at the far radius, and the integrator's own error.
    const rows: string[] = [];
    for (const chi of [0, 0.9]) {
      const holes = [sceneHole(1, chi)];
      const cam = cameraAt([0, 30, 4], holes);
      let worst = 0;
      for (const deg of [30, 45, 90, 135]) {
        const theta = (deg * Math.PI) / 180;
        const dir: Vec3 = [Math.sin(theta), 0, Math.cos(theta)];
        const near = traceRay({ pos: cam.pos, tetrad: cam.frame.tetrad }, dir, holes, { rtol: 1e-12 });
        const far = traceRay({ pos: cam.pos, tetrad: cam.frame.tetrad }, dir, holes, { rtol: 1e-12, farRadius: 1e6, maxSteps: 2_000_000 });
        expect(near.outcome).toBe('escaped');
        expect(far.outcome).toBe('escaped');
        const d = Math.hypot(near.direction[0] - far.direction[0], near.direction[1] - far.direction[1], near.direction[2] - far.direction[2]);
        rows.push(`chi ${chi}, ${deg} deg: ${d.toExponential(2)} rad`);
        worst = Math.max(worst, d);
      }
      expect(worst).toBeLessThan(chi === 0 ? 1e-9 : 1e-8);
    }
    console.log(rows.join('\n'));
  });
});
