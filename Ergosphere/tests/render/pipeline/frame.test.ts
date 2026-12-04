// The frame of reference over a table of scenes (plan T06: the focused hole, else the heaviest
// hole in view, else the focused body, else the camera), and the list of bodies handed to the
// lens stage as spheres.
import { describe, expect, it } from 'vitest';
import { MAX_SPHERES } from '../../../src/contracts/physics';
import { TIER_BUDGET, toRender } from '../../../src/contracts/render';
import { VIEW_ZONE_M, chooseFrame, chooseLensSpheres, createFrame, holeInView } from '../../../src/render/pipeline/frame';
import { cameraAt, snapshotOf, type TestBody } from './helpers';

const AU = 1.013e8; // one astronomical unit in sim lengths, roughly: 1.496e11 m over 1476.6 m
const sgrA: TestBody = { id: 'sgr', kind: 'blackhole', pos: [0, 0, 0], mass: 4.3e6 };
const small: TestBody = { id: 'small', kind: 'blackhole', pos: [5e8, 0, 0], mass: 10 };
const sun: TestBody = { id: 'sun', kind: 'star', pos: [1e12, 2e12, 0], mass: 1, radius: 4.7e5 };
const neptune: TestBody = { id: 'neptune', kind: 'planet', pos: [1e12 + 30 * AU, 2e12, 0], mass: 5e-5, radius: 1.7e4 };
const probe: TestBody = { id: 'probe', kind: 'probe', pos: [3, 4, 5] };

describe('chooseFrame', () => {
  // The camera looks along +y from the origin's -y side unless a row says otherwise.
  const rows: { name: string; bodies: TestBody[]; camera: [number, number, number]; focus: string | null; origin: readonly number[]; unit: number; holeId: string | null }[] = [
    { name: 'one hole, focused', bodies: [sgrA], camera: [0, -1e9, 0], focus: 'sgr', origin: [0, 0, 0], unit: 4.3e6, holeId: 'sgr' },
    { name: 'one hole in view, nothing focused', bodies: [sgrA], camera: [0, -1e9, 0], focus: null, origin: [0, 0, 0], unit: 4.3e6, holeId: 'sgr' },
    { name: 'the focused hole wins over a heavier one in view', bodies: [sgrA, small], camera: [0, -1e9, 0], focus: 'small', origin: [5e8, 0, 0], unit: 10, holeId: 'small' },
    { name: 'the heaviest hole in view wins over a focused planet', bodies: [sgrA, small, neptune], camera: [0, -1e9, 0], focus: 'neptune', origin: [0, 0, 0], unit: 4.3e6, holeId: 'sgr' },
    { name: 'a hole behind the camera does not count: the focused star', bodies: [sgrA, sun], camera: [0, 1e10, 0], focus: 'sun', origin: [1e12, 2e12, 0], unit: 4.7e5, holeId: null },
    { name: 'a hole behind the camera, nothing focused: the camera itself, in units of the hole', bodies: [sgrA], camera: [0, 1e10, 0], focus: null, origin: [0, 1e10, 0], unit: 4.3e6, holeId: null },
    { name: 'the camera inside the zone of a hole it is not looking at', bodies: [sgrA], camera: [0, 30 * 4.3e6, 0], focus: null, origin: [0, 0, 0], unit: 4.3e6, holeId: 'sgr' },
    { name: 'no hole at all: the focused planet, in units of its radius', bodies: [sun, neptune], camera: [1e12 + 30 * AU, 2e12 - 5e4, 0], focus: 'neptune', origin: [1e12 + 30 * AU, 2e12, 0], unit: 1.7e4, holeId: null },
    { name: 'a focused probe has no radius or mass: one sim length', bodies: [probe], camera: [0, -100, 0], focus: 'probe', origin: [3, 4, 5], unit: 1, holeId: null },
    { name: 'an empty scene: the camera, one sim length', bodies: [], camera: [7, 8, 9], focus: null, origin: [7, 8, 9], unit: 1, holeId: null },
    { name: 'a focus that names no body is no focus', bodies: [sun], camera: [7, 8, 9], focus: 'gone', origin: [7, 8, 9], unit: 1, holeId: null },
  ];
  for (const row of rows) {
    it(row.name, () => {
      const frame = chooseFrame(snapshotOf(row.bodies), cameraAt(row.camera), row.focus, 16 / 9, createFrame());
      expect(frame.origin).toEqual(row.origin);
      expect(frame.unit).toBe(row.unit);
      expect(frame.holeId).toBe(row.holeId);
    });
  }

  it('prefers the earlier of two equal holes, so twins do not make the origin flicker', () => {
    const a: TestBody = { id: 'a', kind: 'blackhole', pos: [-50, 0, 0], mass: 30 };
    const b: TestBody = { id: 'b', kind: 'blackhole', pos: [50, 0, 0], mass: 30 };
    expect(chooseFrame(snapshotOf([a, b]), cameraAt([0, -5000, 0]), null, 1, createFrame()).holeId).toBe('a');
    expect(chooseFrame(snapshotOf([b, a]), cameraAt([0, -5000, 0]), null, 1, createFrame()).holeId).toBe('b');
  });

  it('never gives a unit or an origin that is not a usable number', () => {
    const broken: TestBody = { id: 'x', kind: 'blackhole', pos: [Number.NaN, 0, Infinity], mass: Number.NaN };
    const star: TestBody = { id: 's', kind: 'star', pos: [Number.NaN, 1, 2], mass: -1, radius: Number.NaN };
    for (const focus of ['x', 's', null]) {
      const frame = chooseFrame(snapshotOf([broken, star]), cameraAt([0, -10, 0]), focus, 1, createFrame());
      expect(frame.unit).toBeGreaterThan(0);
      expect(Number.isFinite(frame.unit)).toBe(true);
      expect(frame.origin.every(Number.isFinite)).toBe(true);
    }
  });

  it('keeps Float32 honest: positions relative to the chosen origin are small where it matters', () => {
    // A camera 1,000 km from Neptune, 30 au from a star that is a light year from the scene's zero.
    const km = 1000 / 1476.6;
    const camera = cameraAt([1e12 + 30 * AU, 2e12 - 1000 * km - 1.7e4, 0]);
    const frame = chooseFrame(snapshotOf([sun, neptune]), camera, 'neptune', 1, createFrame());
    const relative = toRender(frame, camera.pos);
    // About 1.04 planet radii away. Float32 holds that to 6 parts in a hundred million, which
    // of a radius of 25,000 km is a metre and a half; counted from the scene's zero it would be off by thousands of kilometres.
    expect(Math.hypot(...relative)).toBeLessThan(2);
    expect(Math.abs(Math.fround(relative[1]) - relative[1]) * frame.unit * 1476.6).toBeLessThan(2);
    expect(Math.abs(Math.fround(camera.pos[1]) - camera.pos[1]) * 1476.6).toBeGreaterThan(10_000);
  });
});

describe('holeInView', () => {
  const hole: TestBody = { id: 'h', kind: 'blackhole', pos: [0, 0, 0], mass: 1 };
  const snapshot = snapshotOf([hole]);
  it('is true straight ahead and false straight behind, far away', () => {
    expect(holeInView(snapshot, 0, cameraAt([0, -1e6, 0]), 16 / 9)).toBe(true);
    expect(holeInView(snapshot, 0, cameraAt([0, 1e6, 0]), 16 / 9)).toBe(false);
  });
  it('follows the corner of the picture, not just its middle', () => {
    // fovY 0.8: half-height 0.4 rad. At 16:9 the corner is at atan(tan(0.4) * hypot(1, 16/9)) = 0.71 rad.
    const at = (angle: number) => cameraAt([-1e6 * Math.sin(angle), -1e6 * Math.cos(angle), 0]);
    expect(holeInView(snapshot, 0, at(0.65), 16 / 9)).toBe(true);
    expect(holeInView(snapshot, 0, at(0.8), 16 / 9)).toBe(false);
    expect(holeInView(snapshot, 0, at(0.65), 0.5)).toBe(false);
  });
  it('is true from anywhere inside the hole zone, whichever way the camera looks', () => {
    expect(holeInView(snapshot, 0, cameraAt([0, VIEW_ZONE_M * 0.9, 0]), 1)).toBe(true);
    expect(holeInView(snapshot, 0, cameraAt([0, VIEW_ZONE_M * 40, 0]), 1)).toBe(false);
  });
  it('widens with the zone as the camera comes close', () => {
    // 3 zone radii away and 0.9 rad off axis: the zone itself (asin(1/3) = 0.34 rad wide) reaches into the picture.
    const camera = cameraAt([-3 * VIEW_ZONE_M * Math.sin(0.9), -3 * VIEW_ZONE_M * Math.cos(0.9), 0]);
    expect(holeInView(snapshot, 0, camera, 16 / 9)).toBe(true);
  });
});

describe('chooseLensSpheres', () => {
  const hole: TestBody = { id: 'h', kind: 'blackhole', pos: [0, 0, 0], mass: 10 };
  const zone = TIER_BUDGET.desktop.farLimitM;

  it('takes stars and planets whose surface is inside the lens zone, nearest first', () => {
    const bodies: TestBody[] = [
      hole,
      { id: 'far', kind: 'star', pos: [zone * 10 + 50, 0, 0], mass: 1, radius: 1 },
      { id: 'near', kind: 'planet', pos: [0, 60, 0], mass: 0, radius: 1 },
      { id: 'mid', kind: 'star', pos: [0, 0, 150], mass: 1, radius: 5 },
      // Its centre is outside the zone but its surface reaches in.
      { id: 'giant', kind: 'star', pos: [-400, 0, 0], mass: 1, radius: 150 },
    ];
    const out = chooseLensSpheres(snapshotOf(bodies), zone, []);
    expect(out.map((i) => bodies[i]!.id)).toEqual(['near', 'mid', 'giant']);
  });

  it('leaves out probes, clouds, holes and bodies resolved into gas', () => {
    const bodies: TestBody[] = [
      hole,
      { id: 'probe', kind: 'probe', pos: [20, 0, 0] },
      { id: 'cloud', kind: 'cloud', pos: [0, 20, 0], radius: 3 },
      { id: 'ghost', kind: 'star', pos: [0, 0, 20], radius: 1, ghost: true },
      { id: 'second', kind: 'blackhole', pos: [30, 30, 0], mass: 1 },
    ];
    expect(chooseLensSpheres(snapshotOf(bodies), zone, [9, 9, 9])).toEqual([]);
  });

  it('keeps the nearest MAX_SPHERES and measures in the gravitational radii of the nearest hole', () => {
    const bodies: TestBody[] = [hole, { id: 'tiny', kind: 'blackhole', pos: [10000, 0, 0], mass: 0.1 }];
    for (let i = 0; i < 12; i++) bodies.push({ id: `p${i}`, kind: 'planet', pos: [0, 20 + i * 10, 0], radius: 0.5 });
    // A twentieth of a length from the tiny hole is half of one of its radii: nearer, in the
    // units of its own hole, than any planet is to the big one (1.95 M, 2.95 M, ...).
    bodies.push({ id: 'moth', kind: 'planet', pos: [10000.05, 0, 0], radius: 0 });
    const out: number[] = [];
    chooseLensSpheres(snapshotOf(bodies), zone, out);
    expect(out).toHaveLength(MAX_SPHERES);
    expect(out.map((i) => bodies[i]!.id)).toEqual(['moth', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  });

  it('gives nothing in a scene with no hole', () => {
    expect(chooseLensSpheres(snapshotOf([sun, neptune]), zone, [])).toEqual([]);
  });

  it('reuses the list it is given', () => {
    const out: number[] = [];
    const bodies: TestBody[] = [hole, { id: 's', kind: 'star', pos: [50, 0, 0], radius: 1 }];
    expect(chooseLensSpheres(snapshotOf(bodies), zone, out)).toBe(out);
    expect(out).toEqual([1]);
  });
});
