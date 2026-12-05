// The lens set-up: lens coordinates, the uniform packing, and the rule that a far camera's ray
// and a near camera's ray are the same ray where the two descriptions overlap.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { MAX_HOLES } from '../../../src/contracts/physics';
import { horizonRadius, kerrHole, photonOrbitRadius } from '../../../src/physics/kerr/index';
import { KERR_UNIFORMS } from '../../../src/physics/kerr/kerr.glsl';
import { LENS } from '../../../src/render/lens/constants';
import { lensEntry, lensMomentum, lensRayBase } from '../../../src/render/lens/march';
import { LENS_UNIFORMS, lensSetup, lensToScene, lensUniformValues, packLensUniforms } from '../../../src/render/lens/setup';
import { cameraAt, holeAt } from './helpers';

const OPTIONS = { aspect: 16 / 9, lensHeight: 720, farLimitM: 30 };

describe('lens coordinates', () => {
  it('put one hole at the origin with its spin along +z and its mass as the unit', () => {
    const hole = holeAt([0.3, -0.4, 0.5], 7, [100, -20, 5]);
    const cam = { ...cameraAt([holeAt([0, 0, 0])], 40, 1.1, 30), pos: [100 + 280, -20, 5 + 70] as Vec3 };
    const s = lensSetup(cam, [hole], OPTIONS);
    expect(s.single).toBe(true);
    expect(s.unit).toBe(7);
    expect(s.holes).toHaveLength(1);
    const h = s.holes[0]!;
    expect(h.mass).toBeCloseTo(1, 14);
    expect(h.a).toBeCloseTo(Math.hypot(0.3, 0.4, 0.5), 12);
    expect(Math.hypot(...h.pos)).toBeLessThan(1e-12);
    expect(h.axis[0]).toBeCloseTo(0, 12);
    expect(h.axis[1]).toBeCloseTo(0, 12);
    expect(h.axis[2]).toBeCloseTo(1, 12);
    // The camera keeps its distance in units of M, and a lens direction turns back to the scene's.
    expect(s.camDist).toBeCloseTo(Math.hypot(280, 70) / 7, 10);
    const back = lensToScene(s, s.toCentre);
    const want = [-280, 0, -70].map((c) => c / Math.hypot(280, 70));
    for (let i = 0; i < 3; i++) expect(back[i]!).toBeCloseTo(want[i]!, 12);
  });

  it('centre several holes on their centre of mass, keep the scene axes and use the total mass', () => {
    const holes = [holeAt([0, 0, 0.5], 3, [10, 0, 0]), holeAt([0, 0.2, 0], 1, [-30, 0, 0])];
    const cam = cameraAt(holes, 400, 1.0, 60);
    const s = lensSetup(cam, holes, OPTIONS);
    expect(s.single).toBe(false);
    expect(s.unit).toBe(4);
    expect(s.origin).toEqual([0, 0, 0]);
    expect(s.holes[0]!.pos[0]).toBeCloseTo(2.5, 12);
    expect(s.holes[1]!.pos[0]).toBeCloseTo(-7.5, 12);
    // The zone holds every hole with the same margin.
    expect(s.zone).toBeCloseTo(7.5 + LENS.zoneM, 12);
    expect(s.inside).toBe(true);
  });

  it('take at most MAX_HOLES holes, skip a hole with no mass, and work with none', () => {
    const many = Array.from({ length: 6 }, (_, i) => holeAt([0, 0, 0.1], i === 2 ? 0 : 1, [i * 50, 0, 0]));
    const cam = cameraAt(many, 800, 1.2, 100);
    expect(lensSetup(cam, many, OPTIONS).holes).toHaveLength(MAX_HOLES);
    const none = lensSetup(cam, [], OPTIONS);
    expect(none.holes).toHaveLength(0);
    expect(none.inside).toBe(false);
    expect(none.unit).toBe(1);
    expect(Number.isFinite(none.camDist)).toBe(true);
  });

  it('give each hole its capture radius and far limit', () => {
    const hole = holeAt([0, 0, 0.9], 2);
    const s = lensSetup(cameraAt([hole], 100, 1.3, 30), [hole], OPTIONS);
    const k = kerrHole(1, 0.9);
    const h = s.holes[0]!;
    expect(h.capture).toBeGreaterThan(horizonRadius(k));
    expect(h.capture).toBeLessThan(photonOrbitRadius(k, 1));
    expect(h.capture).toBeCloseTo(horizonRadius(k) + LENS.captureFraction * (photonOrbitRadius(k, 1) - horizonRadius(k)), 12);
    expect(h.horizon).toBeCloseTo(horizonRadius(k), 12);
    expect(h.far).toBe(30);
  });

  it('march every ray that could cross a disk: the far limit and the zone reach past its outer edge', () => {
    const hole = holeAt([0, 0, 0.5], 3);
    const cam = cameraAt([hole], 3000, 1.2, 900);
    // A disk of 40 M with a far limit of 30 M: rays are marched out to 1.15 * 40 M.
    const s = lensSetup(cam, [hole], { ...OPTIONS, diskOuterM: [40] });
    expect(s.holes[0]!.far).toBeCloseTo(LENS.diskReach * 40, 12);
    expect(s.zone).toBe(LENS.zoneM);
    // A disk of 400 M: the zone grows to hold it with room to spare.
    const wide = lensSetup(cam, [hole], { ...OPTIONS, diskOuterM: [400] });
    expect(wide.holes[0]!.far).toBeCloseTo(LENS.diskReach * 400, 9);
    expect(wide.zone).toBeGreaterThan(wide.holes[0]!.far * 1.1);
    // A disk inside the far limit changes nothing.
    expect(lensSetup(cam, [hole], { ...OPTIONS, diskOuterM: [20] }).holes[0]!.far).toBe(30);
    // The disk belongs to the hole it was given for, also when an earlier hole is dropped.
    const two = lensSetup(cam, [holeAt([0, 0, 0], 0), hole], { ...OPTIONS, diskOuterM: [999, 40] });
    expect(two.holes).toHaveLength(1);
    expect(two.holes[0]!.far).toBeCloseTo(LENS.diskReach * 40, 12);
  });

  it('do not march a hole whose shadow is under half a lens pixel', () => {
    const hole = holeAt([0, 0, 0.5]);
    // 720 rows over a view 2 * 100 M tall from 1e6 M: a pixel is 0.28 M, the shadow 10.4 M: marched.
    expect(lensSetup(cameraAt([hole], 1e6, 1.2, 100), [hole], OPTIONS).holes[0]!.far).toBe(30);
    // The same hole with the view 2 * 1e5 M tall: a pixel is 278 M, the shadow 0.04 pixels: not marched.
    expect(lensSetup(cameraAt([hole], 1e6, 1.2, 1e5), [hole], OPTIONS).holes[0]!.far).toBe(0);
  });
});

describe('the packed uniforms', () => {
  it('hold the set-up as Float32, with the holes in lens coordinates', () => {
    const hole = holeAt([0, 0.6, 0], 5, [1e9, 2e9, -3e9]);
    const cam = { ...cameraAt([holeAt([0, 0, 0])], 60, 0.8, 40) };
    const scene = { ...cam, pos: [cam.pos[0] * 5 + 1e9, cam.pos[1] * 5 + 2e9, cam.pos[2] * 5 - 3e9] as Vec3 };
    const s = lensSetup(scene, [hole], OPTIONS);
    const u = packLensUniforms(s);
    const values = lensUniformValues(u);
    // Nothing of the scene's huge coordinates reaches the arrays: the hole is at the lens origin.
    expect(values[KERR_UNIFORMS.count]).toBe(1);
    expect(Array.from(u.kerr.pos.slice(0, 3))).toEqual([0, 0, 0]);
    expect(u.kerr.massSpin[0]).toBe(1);
    expect(u.kerr.massSpin[1]).toBeCloseTo(0.6, 6);
    expect(Array.from(u.kerr.rot.slice(0, 9))).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    for (const name of Object.values(LENS_UNIFORMS)) expect(values[name]).toBeDefined();
    const camPos = values[LENS_UNIFORMS.camPos] as Float32Array;
    expect(Math.hypot(camPos[0]!, camPos[1]!, camPos[2]!)).toBeCloseTo(60, 3);
    const zone = values[LENS_UNIFORMS.zone] as Float32Array;
    expect(zone[0]).toBeCloseTo(60, 3);
    expect(zone[1]).toBe(LENS.zoneM);
    expect(zone[2]).toBe(1);
    const aux = values[LENS_UNIFORMS.holeAux] as Float32Array;
    expect(aux[2]).toBe(30);
    expect(aux.length).toBe(4 * MAX_HOLES);
    for (const v of Object.values(values)) {
      if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
      else for (const x of v) expect(Number.isFinite(x)).toBe(true);
    }
  });

  it('keep a camera distance beyond Float32 comfort finite', () => {
    const hole = holeAt([0, 0, 0.2]);
    const u = packLensUniforms(lensSetup(cameraAt([hole], 1e25, 1, 1e24), [hole], OPTIONS));
    expect(u.zone[0]).toBe(Math.fround(1e15));
    expect(u.zone[2]).toBe(0);
  });
});

describe('a far camera and a near camera', () => {
  it('describe the same ray where they overlap: a camera on the edge of the zone starts where it stands', () => {
    // A camera a hair outside the zone is carried to the zone along its own ray; one a hair
    // inside starts at itself. The two starting points and momenta must agree.
    for (const chi of [0, 0.998]) {
      const hole = holeAt([0, 0, chi]);
      const near = cameraAt([hole], LENS.zoneM - 1e-6, 1.3, 25);
      const far = cameraAt([hole], LENS.zoneM + 1e-6, 1.3, 25);
      const sNear = lensSetup(near, [hole], OPTIONS);
      const sFar = lensSetup(far, [hole], OPTIONS);
      expect(sNear.inside).toBe(true);
      expect(sFar.inside).toBe(false);
      for (const [x, y] of [[0, 0], [0.4, -0.3], [-0.9, 0.8], [0.2, 0.95]] as const) {
        const a = lensRayBase(sNear, x, y);
        const b = lensRayBase(sFar, x, y);
        const b2 = b.closest[0] ** 2 + b.closest[1] ** 2 + b.closest[2] ** 2;
        const chord = Math.sqrt(sFar.zone ** 2 - b2);
        const lead = b.along - chord;
        expect(lead).toBeGreaterThan(0);
        expect(lead).toBeLessThan(1e-4);
        const raw: Vec3 = [b.closest[0] - chord * b.v[0], b.closest[1] - chord * b.v[1], b.closest[2] - chord * b.v[2]];
        const entry = lensEntry(sFar, raw, b.v, lead);
        const q = lensMomentum(sFar, entry.pos, entry.v);
        for (let i = 0; i < 3; i++) {
          expect(Math.abs(entry.pos[i]! - sNear.camPos[i]!)).toBeLessThan(1e-5);
          // The near camera's momentum comes from its frame, the far one's from the ray's direction alone.
          expect(Math.abs(q[i]! - a.q[i]!)).toBeLessThan(1e-6);
        }
      }
    }
  });

  it('agree on the impact parameter of a pixel however far the camera is, in Float64 and after Float32 packing', () => {
    const hole = holeAt([0, 0, 0]);
    for (const distance of [1e3, 1e6, 1e9]) {
      // The view is 40 M wide at the hole whatever the distance: pixel (0.5, 0) passes 10 M from it.
      const cam = cameraAt([hole], distance, Math.PI / 2, 20);
      const s = lensSetup(cam, [hole], { ...OPTIONS, aspect: 1 });
      const base = lensRayBase(s, 0.5, 0);
      const b = Math.hypot(...base.closest);
      // The camera rides the time slices, falling inwards at about 2M/r, so the hole looks a
      // fraction of about 2M/r smaller than from rest: 10 M to within that.
      expect(Math.abs(b - 10)).toBeLessThan(10 * (4 / distance) + 1e-9);
      // The same arithmetic on the packed Float32 numbers.
      const u = packLensUniforms(s);
      const n = Math.hypot(0.5 * u.tanFov[0]!, 0, 1);
      const perp = [0, 1, 2].map((i) => Math.fround(0.5 * u.perp[i]! + u.perp[6 + i]! - n * u.perp[9 + i]!));
      const par = Math.fround(0.5 * u.par[0]! + u.par[2]! - n * u.par[3]!);
      const perp2 = perp[0]! ** 2 + perp[1]! ** 2 + perp[2]! ** 2;
      const b32 = (u.zone[0]! * Math.sqrt(perp2)) / Math.sqrt(perp2 + par * par);
      expect(Math.abs(b32 - b)).toBeLessThan(1e-4);
    }
  });
});
