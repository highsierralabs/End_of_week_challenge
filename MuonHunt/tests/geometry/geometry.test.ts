import { describe, expect, it } from 'vitest';
import { MATERIALS, type Body, type Shape, type Vec3 } from '../../src/contracts';
import {
  bodyAt, boxAxes, containsPoint, densityAt, detectorFrame, detectorOrigin, directionFor, distanceToShape,
  normalize, opacityAlong, rayIntervals, raySegments, shapeBounds, shapeCentre, uvFor,
} from '../../src/geometry';

function expectInterval(origin: Vec3, dir: Vec3, shape: Shape, t0: number, t1: number): void {
  const hits = rayIntervals(origin, normalize(dir), shape);
  expect(hits).toHaveLength(1);
  expect(hits[0]![0]).toBeCloseTo(t0, 6);
  expect(hits[0]![1]).toBeCloseTo(t1, 6);
}
const miss = (origin: Vec3, dir: Vec3, shape: Shape): void => expect(rayIntervals(origin, normalize(dir), shape)).toEqual([]);

const cube: Shape = { kind: 'box', center: [0, 0, 0], size: [2, 2, 2] };
const cylinder: Shape = { kind: 'cylinder', a: [0, 0, 0], b: [0, 0, 10], radius: 1 };
const pyramid: Shape = { kind: 'pyramid', base: [0, 0, 0], halfWidth: 10, height: 10 };
const frustum: Shape = { kind: 'frustum', base: [0, 0, 0], radiusBottom: 10, radiusTop: 5, height: 10 };
const cone: Shape = { kind: 'frustum', base: [0, 0, 0], radiusBottom: 10, radiusTop: 0, height: 10 };
const dome: Shape = { kind: 'dome', base: [0, 0, 0], radii: [10, 5, 10] };
const sphere: Shape = { kind: 'ellipsoid', center: [0, 0, 0], radii: [3, 3, 3] };

describe('ray intervals', () => {
  it('box: through, from inside, behind and past', () => {
    expectInterval([-5, 0, 0], [1, 0, 0], cube, 4, 6);
    expectInterval([0, 0, 0], [1, 0, 0], cube, 0, 1);
    expectInterval([0, 0, 0], [1, 1, 1], cube, 0, Math.sqrt(3));
    miss([5, 0, 0], [1, 0, 0], cube);
    miss([-5, 2, 0], [1, 0, 0], cube);
  });

  it('grazing rays carry nothing', () => {
    miss([0, 2, 0], [1, -1, 0], cube); // touches one edge
    miss([-5, 3, 0], [1, 0, 0], sphere); // tangent
    miss([-5, 0, 11], [1, 0, 0], cylinder); // past the cap
    miss([-20, 10, 0], [1, 0, 0], pyramid); // the apex only
  });

  it('cylinder: across, along and off axis', () => {
    expectInterval([-5, 0, 5], [1, 0, 0], cylinder, 4, 6);
    expectInterval([0, 0, -5], [0, 0, 1], cylinder, 5, 15);
    expectInterval([-5, 0.6, 5], [1, 0, 0], cylinder, 4.2, 5.8);
    miss([2, 0, -5], [0, 0, 1], cylinder);
    const slanted: Shape = { kind: 'cylinder', a: [0, 0, 0], b: [3, 4, 0], radius: 1 };
    expectInterval([0, 0, 0], [3, 4, 0], slanted, 0, 5);
  });

  it('pyramid', () => {
    expectInterval([0, 0, 0], [0, 1, 0], pyramid, 0, 10);
    expectInterval([5, 0, 0], [0, 1, 0], pyramid, 0, 5);
    expectInterval([-20, 5, 0], [1, 0, 0], pyramid, 15, 25);
    expectInterval([0, -5, 0], [0, 1, 0], pyramid, 5, 15);
    // from the middle of the base towards a face at 45 degrees: x = 10 - y and x = y
    expectInterval([0, 0, 0], [1, 1, 0], pyramid, 0, 5 * Math.SQRT2);
    miss([11, 0, 0], [0, 1, 0], pyramid);
  });

  it('truncated cone and cone', () => {
    expectInterval([-20, 5, 0], [1, 0, 0], frustum, 12.5, 27.5);
    expectInterval([7.5, 0, 0], [0, 1, 0], frustum, 0, 5);
    expectInterval([0, -2, 0], [0, 1, 0], frustum, 2, 12);
    expectInterval([0, 20, 0], [0, -1, 0], frustum, 10, 20);
    expectInterval([0, -2, 0], [0, 1, 0], cone, 2, 12);
    expectInterval([0, 20, 0], [0, -1, 0], cone, 10, 20);
    expectInterval([4, 0, 0], [0, 1, 0], cone, 0, 6);
    expectInterval([0, 4, 0], [1, 0, 0], cone, 0, 6);
    miss([-20, 11, 0], [1, 0, 0], frustum);
    // parallel to one side of the cone (the quadratic degenerates to a straight line): from x = 5
    // it leaves through the other side where |5 - s| = 10 - s, at s = 7.5
    expectInterval([5, 0, 0], [-1, 1, 0], cone, 0, 7.5 * Math.SQRT2);
  });

  it('dome, ellipsoid', () => {
    expectInterval([0, -3, 0], [0, 1, 0], dome, 3, 8);
    expectInterval([-20, 3, 0], [1, 0, 0], dome, 12, 28);
    miss([-20, -1, 0], [1, 0, 0], dome);
    expectInterval([0, 0, 0], [0, -1, 0], sphere, 0, 3);
    miss([0, -1, 0], [0, -1, 0], dome);
    expectInterval([-20, 0, 0], [1, 0, 0], { kind: 'ellipsoid', center: [0, 0, 0], radii: [4, 2, 2] }, 16, 24);
  });

  it('every shape agrees with a point-by-point walk, from many directions', () => {
    const shapes: Shape[] = [
      cube, cylinder, pyramid, frustum, cone, dome, sphere,
      { kind: 'box', center: [1, 2, -1], size: [3, 2, 9], yaw: 0.7, pitch: -0.4 },
      { kind: 'cylinder', a: [-3, 1, 2], b: [4, 6, -2], radius: 2 },
    ];
    let seed = 7;
    const next = (): number => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
    for (const shape of shapes) {
      for (let k = 0; k < 60; k++) {
        const origin: Vec3 = [next() * 15, next() * 15, next() * 15];
        const target = shapeCentre(shape);
        const dir = normalize([target[0] - origin[0] + next() * 6, target[1] - origin[1] + next() * 6, target[2] - origin[2] + next() * 6]);
        const hits = rayIntervals(origin, dir, shape);
        const step = 0.02;
        let inside = 0;
        for (let t = step / 2; t < 60; t += step) {
          if (containsPoint(shape, [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t])) inside += step;
        }
        const length = hits.reduce((s, [a, b]) => s + b - a, 0);
        expect(Math.abs(length - inside)).toBeLessThan(0.05);
      }
    }
  });
});

describe('boxes with yaw and pitch', () => {
  it('positive pitch raises the local +z end', () => {
    const box: Shape = { kind: 'box', center: [0, 0, 0], size: [2, 2, 20], pitch: Math.PI / 6 };
    expectInterval([0, 0, 0], [0, 0.5, Math.sqrt(3) / 2], box, 0, 10);
    expectInterval([0, 0, 0], [0, 1, 0], box, 0, 1 / Math.cos(Math.PI / 6));
    expect(containsPoint(box, [0, 4, 8 * Math.cos(Math.PI / 6)])).toBe(true);
    expect(containsPoint(box, [0, -4, 8 * Math.cos(Math.PI / 6)])).toBe(false);
  });

  it('yaw turns about +y by the right hand rule', () => {
    const box: Shape = { kind: 'box', center: [0, 0, 0], size: [2, 2, 20], yaw: Math.PI / 2 };
    const axes = boxAxes(box);
    expect(axes.x[2]).toBeCloseTo(-1, 12);
    expect(axes.z[0]).toBeCloseTo(1, 12);
    expectInterval([0, 0, 0], [1, 0, 0], box, 0, 10);
    expectInterval([0, 0, 0], [0, 0, 1], box, 0, 1);
  });

  it('yaw then pitch', () => {
    const box = { kind: 'box', center: [0, 0, 0], size: [2, 2, 20], yaw: Math.PI / 2, pitch: Math.PI / 4 } as const;
    const shape: Shape = { ...box, center: [0, 0, 0], size: [2, 2, 20] };
    expectInterval([0, 0, 0], [1, 1, 0], shape, 0, 10);
  });
});

describe('points, distances, centres, bounds', () => {
  it('distances to surfaces', () => {
    expect(distanceToShape([0, 0, 0], cube)).toBe(0);
    expect(distanceToShape([4, 0, 0], cube)).toBeCloseTo(3, 9);
    expect(distanceToShape([2, 2, 0], cube)).toBeCloseTo(Math.SQRT2, 9);
    expect(distanceToShape([0, 7, 0], sphere)).toBeCloseTo(4, 6);
    expect(distanceToShape([0, 13, 0], pyramid)).toBeCloseTo(3, 9);
    expect(distanceToShape([10, 10, 0], pyramid)).toBeCloseTo(Math.sqrt(50), 6); // to the face x + y = 10
    expect(distanceToShape([0, -2, 0], pyramid)).toBeCloseTo(2, 9);
    expect(distanceToShape([13, 0, 0], frustum)).toBeCloseTo(3, 9); // to the bottom rim
    expect(distanceToShape([10, 5, 0], frustum)).toBeCloseTo(Math.sqrt(5), 9); // to the side, at (8, 4)
    expect(distanceToShape([0, 12, 0], frustum)).toBeCloseTo(2, 9);
    expect(distanceToShape([0, 9, 0], dome)).toBeCloseTo(4, 6);
    expect(distanceToShape([0, -2, 0], dome)).toBeCloseTo(2, 9);
    expect(distanceToShape([13, -4, 0], dome)).toBeCloseTo(5, 6);
    expect(distanceToShape([4, 0, 5], cylinder)).toBeCloseTo(3, 9);
    expect(distanceToShape([0, 0, 14], cylinder)).toBeCloseTo(4, 9);
  });

  it('centres are centres of volume', () => {
    expect(shapeCentre(pyramid)).toEqual([0, 2.5, 0]);
    expect(shapeCentre(cone)[1]).toBeCloseTo(2.5, 9);
    expect(shapeCentre(dome)[1]).toBeCloseTo((3 / 8) * 5, 9);
    expect(shapeCentre(cylinder)).toEqual([0, 0, 5]);
  });

  it('bounds hold the shape', () => {
    expect(shapeBounds(dome)).toEqual({ min: [-10, 0, -10], max: [10, 5, 10] });
    expect(shapeBounds(cylinder)).toEqual({ min: [-1, -1, 0], max: [1, 1, 10] });
    const turned = shapeBounds({ kind: 'box', center: [0, 0, 0], size: [2, 2, 20], yaw: Math.PI / 2 });
    expect(turned.max[0]).toBeCloseTo(10, 9);
    expect(turned.max[2]).toBeCloseTo(1, 9);
  });
});

describe('opacity', () => {
  const stone: Body = { id: 'stone', material: 'limestone', shape: { kind: 'box', center: [0, 0, 0], size: [10, 10, 10] } };
  const room: Body = { id: 'room', material: 'air', shape: { kind: 'box', center: [0, 0, 0], size: [2, 2, 2] } };
  const lump: Body = { id: 'lump', material: 'ore', shape: { kind: 'ellipsoid', center: [0, 0, 0], radii: [0.5, 0.5, 0.5] } };
  const air = MATERIALS.air.density;

  it('counts density times length in g/cm^2, with later bodies overriding', () => {
    expect(opacityAlong([-20, 0, 0], [1, 0, 0], [stone])).toBeCloseTo(2.2 * 1000, 6);
    expect(opacityAlong([-20, 0, 0], [1, 0, 0], [stone, room])).toBeCloseTo(2.2 * 800 + air * 200, 6);
    expect(opacityAlong([-20, 0, 0], [1, 0, 0], [stone, room, lump])).toBeCloseTo(2.2 * 800 + air * 100 + 4.2 * 100, 6);
    // listed first, the room is filled back in by the stone
    expect(opacityAlong([-20, 0, 0], [1, 0, 0], [room, stone])).toBeCloseTo(2.2 * 1000, 6);
    expect(opacityAlong([0, 0, 0], [0, 1, 0], [stone, room])).toBeCloseTo(air * 100 + 2.2 * 400, 6);
    expect(opacityAlong([0, 20, 0], [0, 1, 0], [stone, room])).toBe(0);
  });

  it('adds separate bodies and leaves the gap empty', () => {
    const far: Body = { id: 'far', material: 'rock', shape: { kind: 'box', center: [20, 0, 0], size: [2, 2, 2] } };
    expect(opacityAlong([-20, 0, 0], [1, 0, 0], [stone, far])).toBeCloseTo(2.2 * 1000 + 2.65 * 200, 6);
  });

  it('handles bodies that overlap in part', () => {
    const a: Body = { id: 'a', material: 'concrete', shape: { kind: 'box', center: [0, 0, 0], size: [4, 2, 2] } };
    const b: Body = { id: 'b', material: 'lead', shape: { kind: 'box', center: [2, 0, 0], size: [4, 2, 2] } };
    expect(opacityAlong([-10, 0, 0], [1, 0, 0], [a, b])).toBeCloseTo(2.3 * 200 + 11.35 * 400, 6);
    expect(opacityAlong([-10, 0, 0], [1, 0, 0], [b, a])).toBeCloseTo(2.3 * 400 + 11.35 * 200, 6);
  });

  it('nested pyramid, cylinder and box against a hand sum', () => {
    const hill: Body = { id: 'hill', material: 'limestone', shape: pyramid };
    const shaft: Body = { id: 'shaft', material: 'air', shape: { kind: 'cylinder', a: [-3, 5, 0], b: [3, 5, 0], radius: 1 } };
    // straight up the axis: 10 m of pyramid of which 2 m is the shaft
    expect(opacityAlong([0, 0, 0], [0, 1, 0], [hill, shaft])).toBeCloseTo(2.2 * 800 + air * 200, 6);
  });

  it('reports segments and the body at a point', () => {
    const segments = raySegments([-20, 0, 0], [1, 0, 0], [stone, room]);
    expect(segments.map((s) => s.body.id)).toEqual(['stone', 'room', 'stone']);
    expect(segments[1]!.t0).toBeCloseTo(19, 9);
    expect(segments[1]!.t1).toBeCloseTo(21, 9);
    expect(bodyAt([0, 0, 0], [stone, room])?.id).toBe('room');
    expect(bodyAt([4, 0, 0], [stone, room])?.id).toBe('stone');
    expect(bodyAt([40, 0, 0], [stone, room])).toBeNull();
    expect(densityAt([4, 0, 0], [stone, room])).toBe(2.2);
  });

  it('copes with many bodies', () => {
    const many: Body[] = [];
    for (let i = 0; i < 200; i++) {
      many.push({ id: `s${i}`, material: 'rock', shape: { kind: 'box', center: [i * 2, 0, 0], size: [1, 1, 1] } });
    }
    expect(opacityAlong([-5, 0, 0], [1, 0, 0], many)).toBeCloseTo(200 * 2.65 * 100, 4);
  });
});

describe('detector frame', () => {
  it('upward detector with the default heading: top is north, right is west', () => {
    const f = detectorFrame({ azimuthDeg: 90, tiltDeg: 0 });
    expect(f.n[1]).toBeCloseTo(1, 12);
    expect(f.r[0]).toBeCloseTo(-1, 12); // west
    expect(f.w[2]).toBeCloseTo(-1, 12); // north
  });

  it('a level detector looking east: top is up', () => {
    const f = detectorFrame({ azimuthDeg: 0, tiltDeg: 90 });
    expect(f.n[0]).toBeCloseTo(1, 12);
    expect(f.r[2]).toBeCloseTo(1, 12);
    expect(f.w[1]).toBeCloseTo(1, 12);
  });

  it('directionFor and uvFor invert each other', () => {
    const f = detectorFrame({ azimuthDeg: 37, tiltDeg: 55 });
    for (const [u, v] of [[0, 0], [1.2, -0.7], [-0.4, 0.9]] as const) {
      const back = uvFor(f, directionFor(f, u, v))!;
      expect(back.u).toBeCloseTo(u, 10);
      expect(back.v).toBeCloseTo(v, 10);
    }
    expect(uvFor(f, [-f.n[0], -f.n[1], -f.n[2]])).toBeNull();
  });

  it('the origin of the lines is half way between the planes', () => {
    const o = detectorOrigin({ position: [1, 2, 3], azimuthDeg: 90, tiltDeg: 0, size: 'large' });
    expect(o[0]).toBeCloseTo(1, 12);
    expect(o[1]).toBeCloseTo(2.8, 12);
    expect(o[2]).toBeCloseTo(3, 12);
  });
});
