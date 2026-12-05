// Still-frame detection, the sub-pixel shifts of an accumulation, the sizes of the canvas and
// the lens target, and the depth mapping of the scene stage.
import { describe, expect, it } from 'vitest';
import { QUALITY_TIERS, TIER_BUDGET } from '../../../src/contracts/render';
import { DEFAULT_VIEW } from '../../../src/contracts/scene';
import { HDR_MAX, LENS_SKY_DISTANCE, SCENE_DEPTH_NEAR, SCENE_DEPTH_OCTAVES, distanceSkyFrom, encodeLensDistance, hdrSafe, lensDistanceSafe, sceneDepth } from '../../../src/render/pipeline/depth';
import { FORMATS } from '../../../src/gfx/formats';
import { createFrame } from '../../../src/render/pipeline/frame';
import { canvasSize, lensSide } from '../../../src/render/pipeline/sizes';
import { ACCUM_FRAMES, StillTracker, jitterAt } from '../../../src/render/pipeline/still';
import { cameraAt, snapshotOf, type TestBody } from './helpers';

const bodies: TestBody[] = [
  { id: 'h', kind: 'blackhole', pos: [0, 0, 0], mass: 10 },
  { id: 's', kind: 'star', pos: [100, 0, 0], mass: 1, radius: 5 },
];

describe('StillTracker', () => {
  const frame = createFrame();
  const numbers = new Float64Array([30, 2048, 1, 1]);
  const sky = {};
  const observe = (t: StillTracker, over: Partial<{ snapshot: ReturnType<typeof snapshotOf>; camera: ReturnType<typeof cameraAt>; width: number; numbers: Float64Array; objects: unknown[] }> = {}) =>
    t.observe(over.snapshot ?? snapshotOf(bodies), over.camera ?? cameraAt([0, -300, 0]), frame, over.width ?? 800, 600, over.numbers ?? numbers, over.objects ?? [DEFAULT_VIEW, sky, null]);

  it('says no the first time and yes while nothing changes, even through new but equal objects', () => {
    const t = new StillTracker();
    expect(observe(t)).toBe(false);
    expect(observe(t)).toBe(true);
    expect(observe(t)).toBe(true);
  });

  it('notices each thing the lens stage reads', () => {
    const changes: [string, Parameters<typeof observe>[1]][] = [
      ['the camera position', { camera: cameraAt([0, -300.0000001, 0]) }],
      ['the field of view', { camera: cameraAt([0, -300, 0], 0.81) }],
      ['the moving flag', { camera: cameraAt([0, -300, 0], 0.8, true) }],
      ['the simulation time', { snapshot: snapshotOf(bodies, 1e-9) }],
      ['a body that moved while paused', { snapshot: snapshotOf([bodies[0]!, { ...bodies[1]!, pos: [100, 0, 1e-7] }]) }],
      ['a body whose mass was edited', { snapshot: snapshotOf([{ ...bodies[0]!, mass: 10.5 }, bodies[1]!]) }],
      ['a body that was added', { snapshot: snapshotOf([...bodies, { id: 'p', kind: 'planet', pos: [1, 2, 3] }]) }],
      ['the canvas size', { width: 801 }],
      ['a budget value or the sphere list', { numbers: new Float64Array([30, 2048, 1, 0]) }],
      ['the view settings, replaced', { objects: [{ ...DEFAULT_VIEW }, sky, null] }],
      ['the sky', { objects: [DEFAULT_VIEW, {}, null] }],
    ];
    for (const [name, over] of changes) {
      const t = new StillTracker();
      observe(t);
      expect(observe(t), 'baseline').toBe(true);
      expect(observe(t, over), name).toBe(false);
      // And the changed state is itself still, once it has been seen twice.
      expect(observe(t, over), `${name}, held`).toBe(true);
    }
  });

  it('notices a change of the frame of reference', () => {
    const t = new StillTracker();
    observe(t);
    expect(observe(t)).toBe(true);
    frame.origin[0] = 5;
    expect(observe(t)).toBe(false);
    frame.origin[0] = 0;
    frame.unit = 2;
    expect(observe(t)).toBe(false);
    frame.unit = 1;
  });

  it('forgets on reset, and copes with a scene that grows past its buffer', () => {
    const t = new StillTracker();
    observe(t);
    t.reset();
    expect(observe(t)).toBe(false);
    const many: TestBody[] = Array.from({ length: 300 }, (_, i) => ({ id: `b${i}`, kind: 'planet' as const, pos: [i, 0, 0] as const }));
    expect(observe(t, { snapshot: snapshotOf(many) })).toBe(false);
    expect(observe(t, { snapshot: snapshotOf(many) })).toBe(true);
    expect(observe(t, { snapshot: snapshotOf([...many.slice(0, 299), { id: 'b299', kind: 'planet', pos: [299, 0, 1] }]) })).toBe(false);
  });

  it('never calls a scene with a NaN in it still', () => {
    const t = new StillTracker();
    const broken = snapshotOf([{ id: 'h', kind: 'blackhole', pos: [Number.NaN, 0, 0], mass: 1 }]);
    observe(t, { snapshot: broken });
    expect(observe(t, { snapshot: broken })).toBe(false);
  });
});

describe('jitterAt', () => {
  it('does not shift the first frame of an accumulation', () => {
    const out = [9, 9];
    jitterAt(0, out);
    expect(out).toEqual([0, 0]);
  });

  it('stays inside the texel and covers it evenly', () => {
    const out = new Float32Array(2);
    let sx = 0;
    let sy = 0;
    const cells = new Set<number>();
    for (let i = 1; i < ACCUM_FRAMES; i++) {
      jitterAt(i, out);
      expect(out[0]).toBeGreaterThanOrEqual(-0.5);
      expect(out[0]).toBeLessThan(0.5);
      expect(out[1]).toBeGreaterThanOrEqual(-0.5);
      expect(out[1]).toBeLessThan(0.5);
      sx += out[0]!;
      sy += out[1]!;
      cells.add(Math.floor((out[0]! + 0.5) * 4) * 4 + Math.floor((out[1]! + 0.5) * 4));
    }
    // The mean shift is a small fraction of a texel, and all sixteen quarters of the texel are visited.
    expect(Math.abs(sx / ACCUM_FRAMES)).toBeLessThan(0.03);
    expect(Math.abs(sy / ACCUM_FRAMES)).toBeLessThan(0.03);
    expect(cells.size).toBe(16);
  });

  it('starts with the Halton points in bases 2 and 3', () => {
    // 1/2, 1/4, 3/4 in base 2 and 1/3, 2/3, 1/9 in base 3, each less a half.
    const want = [[0, 1 / 3 - 0.5], [-0.25, 2 / 3 - 0.5], [0.25, 1 / 9 - 0.5]];
    want.forEach(([x, y], i) => {
      const out = [0, 0];
      jitterAt(i + 1, out);
      expect(out[0]).toBeCloseTo(x!, 12);
      expect(out[1]).toBeCloseTo(y!, 12);
    });
  });
});

describe('sizes', () => {
  it('caps the pixel ratio by the tier', () => {
    expect(canvasSize(412, 915, 3.5, TIER_BUDGET.phone, 8192)).toEqual({ width: 618, height: 1373, pixelRatio: 1.5 });
    expect(canvasSize(1280, 720, 1, TIER_BUDGET.desktop, 16384)).toEqual({ width: 1280, height: 720, pixelRatio: 1 });
    expect(canvasSize(1280, 720, 2.5, TIER_BUDGET.desktop, 16384)).toEqual({ width: 2560, height: 1440, pixelRatio: 2 });
    for (const tier of QUALITY_TIERS) expect(canvasSize(1000, 500, 8, TIER_BUDGET[tier], 16384).pixelRatio).toBe(TIER_BUDGET[tier].maxPixelRatio);
  });

  it('never asks for more than the GPU can make, keeping the shape', () => {
    const size = canvasSize(3000, 1500, 2, TIER_BUDGET.desktop, 4096);
    expect(size.width).toBe(4096);
    expect(size.height).toBe(2048);
    expect(size.pixelRatio).toBeCloseTo(4096 / 3000, 12);
  });

  it('survives sizes that are not sizes', () => {
    for (const bad of [0, -5, Number.NaN, Infinity]) {
      const size = canvasSize(bad, bad, bad, TIER_BUDGET.laptop, 4096);
      expect(size.width).toBeGreaterThanOrEqual(1);
      expect(size.height).toBeGreaterThanOrEqual(1);
      expect(Number.isFinite(size.pixelRatio)).toBe(true);
    }
  });

  it('sizes the lens target from the scale, at least one pixel', () => {
    expect(lensSide(2560, 1)).toBe(2560);
    expect(lensSide(2560, 0.5)).toBe(1280);
    expect(lensSide(1373, 0.25)).toBe(343);
    expect(lensSide(3, 0.05)).toBe(1);
    expect(lensSide(100, Number.NaN)).toBe(100);
    expect(lensSide(100, 7)).toBe(100);
  });
});

describe('sceneDepth', () => {
  it('runs from 0 at the near limit to 1 at the far end and for the sky', () => {
    expect(sceneDepth(SCENE_DEPTH_NEAR)).toBe(0);
    expect(sceneDepth(0)).toBe(0);
    expect(sceneDepth(SCENE_DEPTH_NEAR * 2 ** SCENE_DEPTH_OCTAVES)).toBeCloseTo(1, 12);
    expect(sceneDepth(LENS_SKY_DISTANCE)).toBe(1);
    expect(sceneDepth(1)).toBeCloseTo(Math.log2(1e9) / 100, 12);
  });

  it('is monotonic and resolves a part in a hundred thousand everywhere, in 24 bits', () => {
    let previous = -1;
    for (let e = -9; e <= 21; e += 0.25) {
      const d = 10 ** e;
      const depth = sceneDepth(d);
      expect(depth).toBeGreaterThan(previous);
      previous = depth;
      // Two points 1e-5 apart in relative distance differ by more than one step of a 24-bit buffer.
      expect(Math.round(sceneDepth(d * (1 + 1e-5)) * 2 ** 24)).toBeGreaterThan(Math.round(depth * 2 ** 24));
    }
  });
});

describe('hdrSafe and lensDistanceSafe', () => {
  it('take out what is not a radiance', () => {
    expect(hdrSafe(Number.NaN)).toBe(0);
    expect(hdrSafe(-Infinity)).toBe(0);
    expect(hdrSafe(-1)).toBe(0);
    expect(hdrSafe(0)).toBe(0);
    expect(hdrSafe(0.25)).toBe(0.25);
    expect(hdrSafe(Infinity)).toBe(HDR_MAX);
    expect(hdrSafe(1e9)).toBe(HDR_MAX);
    // The limit fits a half float, whose largest finite value is 65504.
    expect(HDR_MAX).toBeLessThan(65504);
  });

  it('treat anything that is not a positive distance below the sky as the sky', () => {
    for (const bad of [Number.NaN, Infinity, -Infinity, 0, -3, LENS_SKY_DISTANCE, 1e35]) expect(lensDistanceSafe(bad)).toBe(LENS_SKY_DISTANCE);
    expect(lensDistanceSafe(12.5)).toBe(12.5);
  });
});

describe('the stored hit distance on every target format', () => {
  // What an 8-bit normalized target stores for a value: clamped to 0..1, 256 steps.
  const storeR8 = (x: number): number => Math.round(Math.min(1, Math.max(0, Number.isNaN(x) ? 0 : x)) * 255) / 255;

  it('chooses the sky threshold from the formats the kit really gave', () => {
    expect(distanceSkyFrom(FORMATS.r32f, FORMATS.r32f)).toBe(LENS_SKY_DISTANCE);
    expect(distanceSkyFrom(FORMATS.r16f, FORMATS.r16f)).toBe(65504);
    expect(distanceSkyFrom(FORMATS.r32f, FORMATS.r16f)).toBe(65504);
    expect(distanceSkyFrom(FORMATS.r8, FORMATS.r8)).toBe(0);
    expect(distanceSkyFrom(FORMATS.r32f, FORMATS.r8)).toBe(0);
  });

  it('stores sky as 0 and reads it back as sky, also through an 8-bit fallback (the defect: 1e30 came back as a hit at 1)', () => {
    // The old encoding, for the record: the sentinel through an 8-bit target is a hit one render unit away.
    expect(lensDistanceSafe(storeR8(LENS_SKY_DISTANCE))).toBe(1);
    const skyFrom = distanceSkyFrom(FORMATS.r8, FORMATS.r8);
    for (const lensValue of [storeR8(LENS_SKY_DISTANCE), storeR8(0.5), 0]) {
      const stored = storeR8(encodeLensDistance(lensValue, skyFrom));
      expect(stored).toBe(0);
      expect(lensDistanceSafe(stored)).toBe(LENS_SKY_DISTANCE);
      expect(sceneDepth(lensDistanceSafe(stored))).toBe(1);
    }
  });

  it('keeps real distances and turns every kind of sky into 0 on float targets', () => {
    for (const sky of [Number.NaN, Infinity, -Infinity, 0, -2, LENS_SKY_DISTANCE, 1e35]) expect(encodeLensDistance(sky, LENS_SKY_DISTANCE)).toBe(0);
    expect(encodeLensDistance(12.5, LENS_SKY_DISTANCE)).toBe(12.5);
    expect(encodeLensDistance(1e20, LENS_SKY_DISTANCE)).toBe(1e20);
    // Half floats: the lens stage's 1e30 arrives as 65504 or as infinity, both sky; nearer hits stay.
    expect(encodeLensDistance(65504, 65504)).toBe(0);
    expect(encodeLensDistance(Infinity, 65504)).toBe(0);
    expect(encodeLensDistance(30000, 65504)).toBe(30000);
    expect(lensDistanceSafe(encodeLensDistance(30000, 65504))).toBe(30000);
  });
});
