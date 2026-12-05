// From a snapshot to instance arrays: which bodies the layer draws, where, lit by what; the
// first-image shift; and the trails' segments.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { AU_M, SIM_LENGTH_M } from '../../../src/contracts/units';
import { lensmapApparent } from '../../../src/physics/kerr/lensmap';
import { IMAGE_SCALE_LIMIT, LENS_REACH_M, lensDisplacement, lensWeight, placeBody, toCoordinateAngle, type LensingHole } from '../../../src/render/bodies/apparent';
import { starDisplayScale, starRadiance } from '../../../src/render/bodies/appearance';
import { BODY_KIND_CODE } from '../../../src/render/bodies/bodies.glsl';
import { layers } from '../../../src/render/bodies/layer';
import { notes } from '../../../src/render/bodies/notes';
import { TRAIL_CURVE_STEP, TRAIL_OPACITY, createBodyInstances, createTrailInstances, lampOf, lensingHoles, lightShift, packBodies, packTrails, sampleTrails, shiftBrightness } from '../../../src/render/bodies/pack';
import { TrailStore, readTrailsPayload } from '../../../src/render/bodies/trails';
import { createFlatView, setFlatView } from '../../../src/render/bodies/view';
import { frameAt, makeCamera, makeSnapshot, movingCamera, type TestBody } from './helpers';

const viewFrom = (pos: Vec3, unit = 1): ReturnType<typeof createFlatView> => setFlatView(createFlatView(), makeCamera(pos), frameAt([0, 0, 0], unit), 1600, 900);

describe('the first-image shift', () => {
  const hole: LensingHole = { pos: [0, 0, 0], mass: 1 };

  it('is T02\'s light-bending map where the map applies, and keeps the distance from the camera', () => {
    const p: Vec3 = [-60, 25, 4];
    const c: Vec3 = [300, 0, 0];
    const out = [0, 0, 0];
    expect(lensDisplacement(p[0], p[1], p[2], c[0], c[1], c[2], [hole], out)).toBe(true);
    // T02's map, turned from the static observer's angle to the coordinates' (Rev 2).
    const image = [...lensmapApparent(p, c, 1)];
    toCoordinateAngle(image, c, 1);
    for (let k = 0; k < 3; k++) expect(out[k]).toBeCloseTo(image[k]! - p[k]!, 12);
    const before = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
    const after = Math.hypot(p[0] + out[0]! - c[0], p[1] + out[1]! - c[1], p[2] + out[2]! - c[2]);
    expect(after).toBeCloseTo(before, 9);
    // The image is pushed away from the hole: farther from the line of sight to the hole than the point.
    const off = (y: number, z: number): number => Math.hypot(y, z);
    expect(off(p[1] + out[1]!, p[2] + out[2]!) / (c[0] - (p[0] + out[0]!))).toBeGreaterThan(off(p[1], p[2]) / (c[0] - p[0]));
  });

  it('puts a star far behind a hole outside the shadow, between one and two Einstein radii out', () => {
    // A point mass bends light by 4M/b, so a source exactly behind it at distance Ds, seen from
    // Dl in front, appears as a ring of angular radius sqrt(4 M Dls / (Dl Ds)) (the point-lens
    // equation; Einstein 1936, Science 84, 506, as every lensing text gives it; quoted from
    // memory). For Dl = Dls = 10,000 M that is 0.014142 rad, and a source a hair off the axis
    // has its first image just outside it.
    //
    // KNOWN LIMIT, reported to the orchestrator for plan T02: `lensmapApparent` gives 2.00 times
    // that here. Beloborodov's relation is for light that leaves its source moving outwards; a
    // source behind the hole sends its light inwards first, and there the relation overestimates
    // the impact parameter (by the square root of 2 for a camera at infinity, by 2 for a camera
    // as far as the source). The bounds below hold for the map as it is and for a corrected one.
    const d = 1e4;
    const beta = 1e-5;
    const p: Vec3 = [-d, 2 * d * beta, 0];
    const out = [0, 0, 0];
    lensDisplacement(p[0], p[1], p[2], d, 0, 0, [hole], out);
    const theta = Math.atan2(p[1] + out[1]!, d - (p[0] + out[0]!));
    const ring = Math.sqrt((4 * d) / (d * 2 * d));
    expect(ring).toBeCloseTo(0.014142, 6);
    expect(theta / ring).toBeGreaterThan(0.99);
    expect(theta / ring).toBeLessThan(2.01);
    // Whatever the factor, the image is well outside the shadow (sqrt(27) M seen from 10,000 M).
    expect(theta).toBeGreaterThan(10 * (Math.sqrt(27) / d));
  });

  it('turns the static observer\'s angle into the coordinate angle the camera\'s optics take', () => {
    // tan(alpha_coordinate) = tan(alpha_static) / sqrt(1 - 2M/D): the radial leg of a static
    // observer in Kerr-Schild coordinates (derivation beside toCoordinateAngle; plan T16 Rev 2).
    const c: Vec3 = [120, 0, 0];
    for (const alpha of [0.05, 0.27, 0.9]) {
      const len = 70;
      const image = [120 - len * Math.cos(alpha), len * Math.sin(alpha), 0];
      toCoordinateAngle(image, c, 1);
      const dx = 120 - image[0]!;
      const dy = image[1]!;
      expect(Math.hypot(dx, dy, image[2]!)).toBeCloseTo(len, 10);
      expect(dy / dx).toBeCloseTo(Math.tan(alpha) / Math.sqrt(1 - 2 / 120), 12);
    }
    // Far from the hole it changes almost nothing: 1e-4 of the angle at 10,000 M.
    const far = [1e4 - 50, 10, 0];
    toCoordinateAngle(far, [1e4, 0, 0], 1);
    expect(Math.abs(far[1]! / (1e4 - far[0]!) - 0.2) / 0.2).toBeLessThan(1.1e-4);
  });

  it('fades out beyond its reach and inside 4 M, with no jump', () => {
    const c: Vec3 = [1e6, 0, 0];
    // Line of sight passing the hole at distance b: weight 1 inside half the reach, 0 beyond it.
    const at = (b: number): number => lensWeight(-1e6, b, 0, c[0], b, 0, hole);
    expect(at(0.4 * LENS_REACH_M)).toBe(1);
    expect(at(1.01 * LENS_REACH_M)).toBe(0);
    expect(at(0.75 * LENS_REACH_M)).toBeCloseTo(0.5, 6);
    // The bend at the reach is 4M/b = 2e-4 rad: a fifth of a pixel at a thousand pixels per radian.
    expect(4 / LENS_REACH_M).toBeCloseTo(2e-4, 12);
    const out = [9, 9, 9];
    expect(lensDisplacement(-1e6, 2 * LENS_REACH_M, 0, c[0], 2 * LENS_REACH_M, 0, [hole], out)).toBe(false);
    expect(out).toEqual([0, 0, 0]);
    // Inside 4 M the map does not apply.
    expect(lensWeight(3, 1, 0, 300, 0, 0, hole)).toBe(0);
    expect(lensWeight(6, 1, 0, 300, 0, 0, hole)).toBeGreaterThan(0);
    expect(lensWeight(6, 1, 0, 300, 0, 0, hole)).toBeLessThan(1);
    expect(lensWeight(1, 1, 1, 0, 0, 0, { pos: [0, 0, 0], mass: 0 })).toBe(0);
  });
});

const SCENE: TestBody[] = [
  { id: 'hole', kind: 'blackhole', pos: [0, 0, 0], mass: 1e6, chi: [0, 0, 0.5], disk: { mdot: 0.1, outer: 20, displayKelvin: 6500 } },
  { id: 'star', kind: 'star', pos: [3e8, 0, 0], mass: 1, radius: 5e5, temperature: 5772 },
  { id: 'near', kind: 'planet', pos: [3e8, 1e7, 0], mass: 1e-3, radius: 5e4 },
  { id: 'far', kind: 'planet', pos: [-3e8, 0, 2e7], mass: 3e-6, radius: 4e3, color: '#336699' },
  { id: 'gas', kind: 'star', pos: [5e7, 0, 0], mass: 1, radius: 5e5, temperature: 5772, ghost: true },
  { id: 'probe', kind: 'probe', pos: [1e8, 1e8, 0], vel: [0, 0.01, 0] },
  { id: 'cloud', kind: 'cloud', pos: [0, 2e8, 0], mass: 1, radius: 1e6, temperature: 4000 },
];

describe('packing bodies', () => {
  it('draws stars, planets, probes and clouds, and leaves holes, gas and the lens stage\'s bodies alone', () => {
    const snapshot = makeSnapshot(SCENE);
    const view = viewFrom([0, 0, 5e9], 1e6);
    const holes = lensingHoles(snapshot, []);
    expect(holes).toEqual([{ mass: 1e6, pos: [0, 0, 0] }]);
    const out = createBodyInstances();
    expect(packBodies(out, snapshot, view, [], holes)).toBe(5);
    const kinds = Array.from({ length: 5 }, (_, i) => out.look[i * 4]);
    expect(kinds).toEqual([BODY_KIND_CODE.star, BODY_KIND_CODE.planet, BODY_KIND_CODE.planet, BODY_KIND_CODE.probe, BODY_KIND_CODE.cloud]);
    // Body 2 ('near') is the lens stage's this frame.
    expect(packBodies(out, snapshot, view, [2], holes)).toBe(4);
    expect(Array.from({ length: 4 }, (_, i) => out.look[i * 4])).toEqual([BODY_KIND_CODE.star, BODY_KIND_CODE.planet, BODY_KIND_CODE.probe, BODY_KIND_CODE.cloud]);
    // Radii in render units; a probe has none. The star's line of sight passes 300 M from the
    // hole, whose lensing enlarges its image a little (Rev 2: drawn at the image's size).
    expect(out.center[3]! / 0.5).toBeGreaterThan(1);
    expect(out.center[3]! / 0.5).toBeLessThan(1.01);
    expect(out.center[2 * 4 + 3]).toBe(0);
    for (let i = 0; i < 16; i++) expect(Number.isFinite(out.center[i]!)).toBe(true);
  });

  it('lights a planet by the nearest star, else by a hole\'s disk, else from over the camera\'s shoulder', () => {
    const snapshot = makeSnapshot(SCENE);
    expect(lampOf(snapshot, 2)).toBe(1);
    expect(lampOf(snapshot, 3)).toBe(1);
    const noStar = makeSnapshot(SCENE.filter((b) => b.kind !== 'star'));
    expect(noStar.meta[lampOf(noStar, 1)]!.id).toBe('hole');
    const alone = makeSnapshot([{ id: 'p', kind: 'planet', pos: [0, 0, 0], mass: 1e-6, radius: 1 }]);
    expect(lampOf(alone, 0)).toBe(-1);

    const out = createBodyInstances();
    const view = viewFrom([3e8, 1e7, 4e7], 1e6);
    packBodies(out, snapshot, view, [], []);
    // 'near' is the second instance; its star is 1e7 away along -y.
    expect([out.light[4], out.light[5], out.light[6], out.light[7]]).toEqual([0, -1, 0, 1]);
    // The Sun's light is close to white, a little warm.
    expect(out.tint[4]).toBeCloseTo(1, 6);
    expect(out.tint[6]).toBeGreaterThan(0.7);
    packBodies(out, alone, viewFrom([0, 0, 10]), [], []);
    // No lamp: towards the camera (which looks along -z from +z), up and to the left.
    expect(out.light[2]).toBeGreaterThan(0.5);
    expect(out.light[1]).toBeGreaterThan(0.3);
    expect(out.light[0]).toBeLessThan(-0.3);
    expect(Math.hypot(out.light[0]!, out.light[1]!, out.light[2]!)).toBeCloseTo(1, 6);
  });

  it('writes positions relative to the camera, exact to Float32 rounding 40 au from the origin', () => {
    const au = AU_M / SIM_LENGTH_M;
    const km = 1000 / SIM_LENGTH_M;
    const snapshot = makeSnapshot([{ id: 'neptune', kind: 'planet', pos: [40 * au, 0, 0], mass: 5e-5, radius: 24622 * km }]);
    const view = viewFrom([40 * au + 25622 * km, 100 * km, 0]);
    const out = createBodyInstances();
    packBodies(out, snapshot, view, [], []);
    expect(out.center[0]).toBe(Math.fround(-25622 * km));
    expect(out.center[1]).toBe(Math.fround(-100 * km));
    expect(out.center[3]).toBe(Math.fround(24622 * km));
  });

  it('moves a body to its first image when its light passes a hole', () => {
    const snapshot = makeSnapshot([
      { id: 'hole', kind: 'blackhole', pos: [0, 0, 0], mass: 1 },
      { id: 'star', kind: 'star', pos: [-200, 30, 0], mass: 1e-6, radius: 2, temperature: 6000 },
    ]);
    const view = viewFrom([0, 0, 0]);
    view.cx = 500;
    const out = createBodyInstances();
    packBodies(out, snapshot, view, [], lensingHoles(snapshot, []));
    const image = [...lensmapApparent([-200, 30, 0], [500, 0, 0], 1)];
    toCoordinateAngle(image, [500, 0, 0], 1);
    expect(out.center[0]).toBeCloseTo(image[0]! - 500, 3);
    expect(out.center[1]).toBeCloseTo(image[1]!, 3);
    expect(out.center[1]).toBeGreaterThan(30);
  });

  it('draws a body at the size of its lensed image and of a moving camera\'s view', () => {
    // At rest in flat space, nothing changes.
    const at = [0, 0, 0];
    const still = viewFrom([0, 0, 100]);
    expect(placeBody(still, [], 3, -2, 0, 1.5, at)).toBeCloseTo(1, 10);
    [3, -2, -100].forEach((v, i) => expect(at[i]).toBeCloseTo(v, 9));
    // A camera moving at beta towards a body straight ahead sees it smaller by
    // sqrt((1 - beta) / (1 + beta)): the aberration formula of the test in view.test.ts near theta = 0.
    for (const beta of [0.2, 0.6]) {
      const moving = setFlatView(createFlatView(), movingCamera([0, 0, 100], beta), frameAt(), 1600, 900);
      expect(placeBody(moving, [], 0, 0, 0, 0.01, at)).toBeCloseTo(Math.sqrt((1 - beta) / (1 + beta)), 6);
    }
    // Next to a hole the image is enlarged: the first image of a point lens is never fainter than
    // its source, mu+ = (u^2 + 2) / (2 u sqrt(u^2 + 4)) + 1/2 >= 1 (Schneider, Ehlers and Falco
    // 1992, Gravitational Lenses, section 2.5; quoted from memory). For a star 31 M from the hole
    // beside it, seen from 120 M (the hand-over case), rays integrated with T02's reference
    // stepper gave an image 1.026 times the area (plan T16 Rev 2, spin 0.3); the map gives about that.
    const side = setFlatView(createFlatView(), makeCamera([120, 0, 0], [-1, 0, 0], [0, 0, 1]), frameAt(), 1280, 720);
    const beside = placeBody(side, [{ pos: [0, 0, 0], mass: 1 }], 0, 31, 0, 1.3, at);
    expect(beside * beside).toBeGreaterThan(1.01);
    expect(beside * beside).toBeLessThan(1.05);
    // Far behind the hole T02's map is poor (its slope falls below 1 there); the factor is held at 1.
    const behind = setFlatView(createFlatView(), makeCamera([500, 0, 0], [-1, 0, 0], [0, 0, 1]), frameAt(), 1600, 900);
    const s = placeBody(behind, [{ pos: [0, 0, 0], mass: 1 }], -200, 30, 0, 1, at);
    expect(s).toBeGreaterThanOrEqual(1);
    expect(s).toBeLessThan(IMAGE_SCALE_LIMIT);
  });

  it('shifts the light of a moving star as the lens pass does, and leaves probes alone', () => {
    // A star moving away from a camera at rest in flat space along the line of sight: its light
    // arrives shifted by g = sqrt((1 - beta) / (1 + beta)) (the relativistic Doppler factor;
    // Einstein 1905, section 7; Rybicki and Lightman 1979, eq 4.12; quoted from memory). The
    // lens pass draws it as the blackbody at g T, a planet g^4 times as bright.
    const beta = 0.18;
    const g = Math.sqrt((1 - beta) / (1 + beta));
    const snapshot = makeSnapshot([
      { id: 'star', kind: 'star', pos: [0, 0, -1000], vel: [0, 0, -beta], mass: 1, radius: 5, temperature: 5772 },
      { id: 'planet', kind: 'planet', pos: [3, 0, -1000], vel: [0, 0, -beta], mass: 1e-6, radius: 1, color: '#808080' },
      { id: 'probe', kind: 'probe', pos: [-3, 0, -1000], vel: [0, 0, -beta] },
    ]);
    const camera = makeCamera([0, 0, 0]);
    const view = setFlatView(createFlatView(), camera, frameAt(), 1600, 900);
    const shifted = createBodyInstances();
    const plain = createBodyInstances();
    packBodies(shifted, snapshot, view, [], [], { camera, holes: [] });
    packBodies(plain, snapshot, view, [], [], null);
    expect(lightShift(snapshot, 0, { camera, holes: [] })).toBeCloseTo(g, 4);
    const want = [0, 0, 0];
    starRadiance(5772 * lightShift(snapshot, 0, { camera, holes: [] }), want);
    for (let c = 0; c < 3; c++) expect(shifted.color[c]).toBeCloseTo(want[c]!, 4);
    // About half the light in this view at a fifth of the speed of light (the notes say so).
    const lum = (a: ArrayLike<number>, o: number): number => 0.2126 * a[o]! + 0.7152 * a[o + 1]! + 0.0722 * a[o + 2]!;
    expect(lum(shifted.color, 0) / lum(plain.color, 0)).toBeGreaterThan(0.4);
    expect(lum(shifted.color, 0) / lum(plain.color, 0)).toBeLessThan(0.6);
    expect(5772 * g).toBeGreaterThan(4750);
    expect(5772 * g).toBeLessThan(4850);
    for (let c = 0; c < 3; c++) expect(shifted.color[4 + c]! / plain.color[4 + c]!).toBeCloseTo(shiftBrightness(g), 3);
    for (let c = 0; c < 3; c++) expect(shifted.color[8 + c]).toBe(plain.color[8 + c]);
    // Moving across the line of sight, only time dilation is left: g = 1/gamma.
    const across = makeSnapshot([{ id: 'star', kind: 'star', pos: [0, 0, -1000], vel: [0.6, 0, 0], mass: 1, radius: 5, temperature: 5772 }]);
    expect(lightShift(across, 0, { camera, holes: [] })).toBeCloseTo(0.8, 3);
    expect(shiftBrightness(20)).toBe(1e4);
  });
});

describe('packing trails', () => {
  it('samples each frame, follows the body, and fades from the body to the oldest point', () => {
    const store = new TrailStore();
    const view = viewFrom([0, 0, 2000]);
    let rev = -1;
    // A body on a circle of radius 100 at a tenth of light speed, and one that stands still.
    for (let i = 0; i <= 60; i++) {
      const a = i * 0.05;
      const snapshot = makeSnapshot(
        [
          { id: 'mover', kind: 'planet', pos: [100 * Math.cos(a), 100 * Math.sin(a), 0], mass: 1e-6, radius: 1 },
          { id: 'still', kind: 'star', pos: [300, 0, 0], mass: 1, radius: 1, temperature: 5000 },
        ],
        (100 * a) / 0.1,
      );
      rev = sampleTrails(store, snapshot, view, rev, null);
    }
    expect(rev).toBe(1);
    expect(store.get('still')!.count).toBe(1);
    const mover = store.get('mover')!;
    expect(mover.count).toBeGreaterThan(3);
    expect(mover.x(mover.count - 1)).toBeCloseTo(100 * Math.cos(3), 12);

    const last = makeSnapshot([{ id: 'mover', kind: 'planet', pos: [100 * Math.cos(3), 100 * Math.sin(3), 0], mass: 1e-6, radius: 1 }], 3000);
    const out = createTrailInstances(2);
    const count = packTrails(out, store, last, view, [], 0.75);
    // Rev 7: at least one piece per pair of kept points (more where the trail turns).
    expect(count).toBeGreaterThanOrEqual(mover.count - 1);
    // The arrays grew past their first two segments without losing any.
    expect(out.p0.length).toBeGreaterThanOrEqual(count * 4);
    expect(out.p0[3]).toBe(0);
    expect(out.p1[(count - 1) * 4 + 3]).toBeCloseTo(TRAIL_OPACITY, 6);
    for (let i = 1; i < count; i++) {
      expect(out.p1[i * 4 + 3]).toBeGreaterThan(out.p1[(i - 1) * 4 + 3]!);
      // Each segment starts where the last one ended.
      for (let c = 0; c < 4; c++) expect(out.p0[i * 4 + c]).toBe(out.p1[(i - 1) * 4 + c]);
    }
    expect(out.tint[3]).toBe(0.75);
    // Relative to the camera: the camera is 2,000 up the z axis.
    expect(out.p1[(count - 1) * 4 + 2]).toBe(-2000);
  });

  it('Rev 7: joins thinned points of an orbit by a curve that stays on the orbit, not by chords', () => {
    // A circle of radius 100 sampled every degree, thinned with a tolerance of 0.86: the kept
    // points are then about 15 degrees apart, whose chords sag 100 (1 - cos 7.5 deg) = 0.86 inside
    // the circle at their middles (the visitor QA's polygon). Seen from far along the axis.
    const store = new TrailStore();
    const trail = store.open('mover');
    for (let deg = 0; deg <= 300; deg++) {
      const a = (deg * Math.PI) / 180;
      trail.add(100 * Math.cos(a), 100 * Math.sin(a), 0, deg, 0.86);
    }
    const kept = trail.count;
    expect(kept).toBeGreaterThan(15);
    expect(kept).toBeLessThan(40);
    const view = viewFrom([0, 0, 2000]);
    const last = makeSnapshot([{ id: 'mover', kind: 'planet', pos: [100 * Math.cos((300 * Math.PI) / 180), 100 * Math.sin((300 * Math.PI) / 180), 0], mass: 1e-6, radius: 1 }], 300);
    const out = createTrailInstances(16);
    const count = packTrails(out, store, last, view, [], 0.75);
    expect(count).toBeGreaterThan(3 * (kept - 1));
    let worst = 0;
    let turnMost = 0;
    for (let i = 0; i < count; i++) {
      const o = i * 4;
      // Each piece's middle: within a tenth of the 0.86 sag of the chords.
      const mx = 0.5 * (out.p0[o]! + out.p1[o]!);
      const my = 0.5 * (out.p0[o + 1]! + out.p1[o + 1]!);
      worst = Math.max(worst, Math.abs(Math.hypot(mx, my) - 100));
      if (i > 0) {
        const ux = out.p1[o - 4]! - out.p0[o - 4]!;
        const uy = out.p1[o - 3]! - out.p0[o - 3]!;
        const vx = out.p1[o]! - out.p0[o]!;
        const vy = out.p1[o + 1]! - out.p0[o + 1]!;
        turnMost = Math.max(turnMost, Math.acos(Math.min(1, (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy)))));
      }
    }
    console.log(`trail curve: ${kept} kept points, ${count} pieces, worst sag ${worst.toFixed(4)} of radius 100, largest turn between pieces ${((turnMost * 180) / Math.PI).toFixed(2)} deg`);
    expect(worst).toBeLessThan(0.1);
    expect(turnMost).toBeLessThan(TRAIL_CURVE_STEP * 1.5);
  });

  it('takes the worker\'s points when it ships them and forgets bodies that are gone', () => {
    const store = new TrailStore();
    const view = viewFrom([0, 0, 2000]);
    const body: TestBody = { id: 'a', kind: 'planet', pos: [30, 0, 0], mass: 1e-6, radius: 1 };
    const payload = readTrailsPayload({ epoch: 1, restart: [], ids: ['a', 'gone'], counts: [3, 1], points: new Float64Array([0, 0, 0, 0, 10, 4, 0, 100, 20, 0, 0, 200, 5, 5, 5, 50]) });
    let rev = sampleTrails(store, makeSnapshot([body], 300, 1), view, -1, payload);
    const trail = store.get('a')!;
    // Three shipped points and the body's own position at the snapshot's time.
    expect(trail.count).toBeGreaterThanOrEqual(3);
    expect([trail.x(0), trail.t(0)]).toEqual([0, 0]);
    expect([trail.x(trail.count - 1), trail.t(trail.count - 1)]).toEqual([30, 300]);
    expect(store.get('gone')).toBeUndefined();
    // The same snapshot drawn again (a resize, a capture) adds nothing.
    const before = trail.count;
    rev = sampleTrails(store, makeSnapshot([body], 300, 1), view, rev, payload);
    expect(trail.count).toBe(before);
    // The body leaves: its trail goes with the next revision.
    sampleTrails(store, makeSnapshot([], 301, 2), view, rev, null);
    expect(store.size).toBe(0);
  });
});

describe('the bodies layers and notes', () => {
  it('are two layers of the scene stage, bodies before trails', () => {
    expect(layers.map((l) => [l.id, l.stage])).toEqual([
      ['bodies', 'scene'],
      ['bodies.trails', 'scene'],
    ]);
    expect(layers[0]!.order).toBeLessThan(layers[1]!.order);
  });

  it('have notes that are well formed and say what is made up', () => {
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
    for (const n of notes) {
      expect(n.id).toMatch(/^bodies-[a-z-]+$/);
      expect(n.feature).toBe('picture');
      expect(n.body.length).toBeGreaterThan(200);
      expect(n.approximations.length).toBeGreaterThanOrEqual(3);
      for (const s of n.sources) expect(Boolean(s.doi ?? s.arxiv ?? s.url)).toBe(true);
      expect(n.sources.length).toBeGreaterThanOrEqual(1);
      expect(n.body).not.toMatch(/[<>]/);
      expect(n.body).not.toMatch(/[A-Za-z]:\\|localhost|\d+\.\d+\.\d+\.\d+/);
    }
    const text = notes.map((n) => `${n.body}\n${n.approximations.join('\n')}`).join('\n');
    // Numbers the notes quote, with what stands behind each.
    expect(text).toContain('two and a half times');
    expect(text).toContain('about 20,000 M');
    expect(LENS_REACH_M).toBe(20000);
    // (R_sun / 1 au)^2 = 1 / 46,000: a white surface at the Earth against the Sun's surface.
    expect(text).toContain('about 46,000 times dimmer');
    expect((AU_M / 6.957e8) ** 2).toBeGreaterThan(45500);
    expect((AU_M / 6.957e8) ** 2).toBeLessThan(46500);
  });

  it('scales the surface of a star in the display view by the factor of its unshifted temperature, as the lens pass does (Rev 8)', () => {
    const beta = 0.18;
    const snapshot = makeSnapshot([
      { id: 'hot', kind: 'star', pos: [0, 0, -1000], vel: [0, 0, -beta], mass: 1, radius: 5, temperature: 31000 },
      { id: 'cool', kind: 'star', pos: [20, 0, -1000], mass: 0.2, radius: 1, temperature: 3200 },
    ]);
    const camera = makeCamera([0, 0, 0]);
    const view = setFlatView(createFlatView(), camera, frameAt(), 1600, 900);
    const shift = { camera, holes: [] };
    const truth = createBodyInstances();
    const display = createBodyInstances();
    packBodies(truth, snapshot, view, [], [], shift, false);
    packBodies(display, snapshot, view, [], [], shift, true);
    const g = lightShift(snapshot, 0, shift);
    const want = [0, 0, 0];
    starRadiance(31000 * g, want);
    for (let c = 0; c < 3; c++) {
      expect(truth.color[c]).toBeCloseTo(want[c]!, 3);
      // The Doppler shift is kept: g T's blackbody, times the factor of T itself.
      expect(display.color[c]! / truth.color[c]!).toBeCloseTo(starDisplayScale(31000), 5);
      // An M dwarf is unchanged.
      expect(display.color[4 + c]).toBe(truth.color[4 + c]);
    }
  });
});

