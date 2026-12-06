// Cases found by an independent review of src/geometry: rays that only touch a solid, and rays
// that are almost along an axis.
import { describe, expect, it } from 'vitest';
import type { Body, Shape, Vec3 } from '../../src/contracts';
import { normalize, opacityAlong, rayIntervals } from '../../src/geometry';

const intervals = (o: Vec3, d: Vec3, s: Shape): Array<[number, number]> => rayIntervals(o, normalize(d), s);

describe('a ray that lies on a face is not in the material', () => {
  const cube: Shape = { kind: 'box', center: [0, 0, 0], size: [2, 2, 2] };
  it('box: along each of the six faces', () => {
    for (const [o, d] of [
      [[-2, 1, 0], [1, 0, 0]], [[-2, -1, 0], [1, 0, 0]], [[-2, 0, 1], [1, 0, 0]], [[-2, 0, -1], [1, 0, 0]],
      [[1, -2, 0], [0, 1, 0]], [[0, -2, -1], [0, 1, 0]], [[1, 0, -2], [0, 0, 1]], [[0, 1, -2], [0, 0, 1]],
    ] as [Vec3, Vec3][]) {
      expect(intervals(o, d, cube)).toEqual([]);
    }
    // a hair inside is still material
    expect(intervals([-2, 0.999999, 0], [1, 0, 0], cube)).toEqual([[1, 3]]);
  });

  it('it adds no opacity', () => {
    const wall: Body = { id: 'w', material: 'limestone', shape: cube };
    expect(opacityAlong([-2, 1, 0], [1, 0, 0], [wall])).toBe(0);
    expect(opacityAlong([-2, 0.5, 0], [1, 0, 0], [wall])).toBeCloseTo(2.2 * 200, 9);
  });

  it('pyramid base, frustum and cylinder caps, dome floor', () => {
    expect(intervals([-20, 0, 0], [1, 0, 0], { kind: 'pyramid', base: [0, 0, 0], halfWidth: 10, height: 10 })).toEqual([]);
    expect(intervals([-20, 10, 0], [1, 0, 0], { kind: 'frustum', base: [0, 0, 0], radiusBottom: 5, radiusTop: 5, height: 10 })).toEqual([]);
    expect(intervals([-20, 0, 0], [1, 0, 0], { kind: 'cylinder', a: [0, 0, 0], b: [0, 10, 0], radius: 3 })).toEqual([]);
    expect(intervals([-20, 0, 0], [1, 0, 0], { kind: 'dome', base: [0, 0, 0], radii: [5, 5, 5] })).toEqual([]);
    // along the surface of a cylinder's wall (tangent) too
    expect(intervals([-5, 3, 3], [1, 0, 0], { kind: 'cylinder', a: [0, 0, 0], b: [0, 10, 0], radius: 3 })).toEqual([]);
  });
});

describe('rays almost along an axis', () => {
  it('a cylinder 2 micrometers across: a hair off the axis still leaves through the wall', () => {
    const r = 1e-6;
    const shape: Shape = { kind: 'cylinder', a: [0, 0, 0], b: [0, 0, 10], radius: r };
    // starts 0.9 r from the axis and drifts out at 4.75e-8: the wall is reached near 2.1 m
    const o: Vec3 = [0.9 * r, 0, 0];
    const dir: Vec3 = [4.75e-8, 0, 1];
    const hits = intervals(o, dir, shape);
    expect(hits).toHaveLength(1);
    const exact = (r - 0.9 * r) / 4.75e-8; // the wall, to first order
    expect(hits[0]![0]).toBe(0);
    expect(hits[0]![1]).toBeGreaterThan(exact * 0.95);
    expect(hits[0]![1]).toBeLessThan(exact * 1.05);
    expect(hits[0]![1]).toBeLessThan(3);
    // the same ray, pointing the other way across, leaves the other way round
    const back = intervals([-0.9 * r, 0, 0], [-4.75e-8, 0, 1], shape);
    expect(back[0]![1]).toBeCloseTo(hits[0]![1], 3);
  });

  it('exactly along the axis stays inside to the end', () => {
    const shape: Shape = { kind: 'cylinder', a: [0, 0, 0], b: [0, 0, 10], radius: 1 };
    expect(intervals([0.5, 0, -3], [0, 0, 1], shape)).toEqual([[3, 13]]);
    const cone: Shape = { kind: 'frustum', base: [0, 0, 0], radiusBottom: 2, radiusTop: 2, height: 10 };
    expect(intervals([1.5, -3, 0], [0, 1, 0], cone)).toEqual([[3, 13]]);
    // a hair off the axis of a frustum with straight sides
    const hits = intervals([1.9999, -3, 0], [1e-9, 1, 0], cone);
    expect(hits).toHaveLength(1);
    expect(hits[0]![1]).toBeLessThan(13.0001);
  });
});
