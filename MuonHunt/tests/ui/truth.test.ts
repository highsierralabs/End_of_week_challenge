import { describe, expect, it, vi } from 'vitest';
import type { Body, Placement, Shape, Vec3 } from '../../src/contracts';
import { shapeBounds } from '../../src/geometry';
import { convexHull, drawTruth, projectBody, shapePoints, truthFor, uvOf, type Truth } from '../../src/ui/truth';

const scope = (patch: Partial<Placement> = {}): Placement =>
  ({ id: 'A', padId: 'p1', position: [0, 0, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', ...patch });

const box = (center: Vec3, size: Vec3 = [2, 2, 2], id = 'room'): Body =>
  ({ id, material: 'air', shape: { kind: 'box', center, size } });

describe('where a point lands in a telescope\'s picture', () => {
  it('is the middle for a point straight above, and east is to the left, north to the top', () => {
    const up = uvOf(scope(), [0, 18, 0])!;
    expect(Math.abs(up[0])).toBeLessThan(1e-9);
    expect(Math.abs(up[1])).toBeLessThan(1e-9);
    // the picture's right side is west, its top north (the page's own N, E, S, W letters)
    const east = uvOf(scope(), [6, 18, 0])!;
    expect(east[0]).toBeLessThan(-0.3);
    expect(Math.abs(east[1])).toBeLessThan(1e-9);
    const north = uvOf(scope(), [0, 18, -6])!;
    expect(north[1]).toBeGreaterThan(0.3);
    expect(Math.abs(north[0])).toBeLessThan(1e-9);
    // the tangent of the angle off the axis, as the picture's rings are
    expect(Math.abs(uvOf(scope(), [18 - 0.15, 18, 0])![0])).toBeCloseTo(Math.tan(Math.atan2(17.85, 17.85)), 1);
  });

  it('is nothing for a point behind the telescope (below it, or on its plane)', () => {
    expect(uvOf(scope(), [0, -5, 0])).toBeNull();
    expect(uvOf(scope(), [3, 0.15, 0])).toBeNull();
  });

  it('follows a telescope that leans: its middle looks along its axis', () => {
    const leaning = scope({ tiltDeg: 45, azimuthDeg: 270 });
    // azimuth 270 leans toward -z (north): a point 18 m up and 18 m north is on the axis
    const on = uvOf(leaning, [0, 18.15, -18])!;
    expect(Math.abs(on[0])).toBeLessThan(0.02);
    expect(Math.abs(on[1])).toBeLessThan(0.02);
  });
});

describe('the outline of a body', () => {
  it('has a hull of the corners that the telescope sees, and its middle', () => {
    const mark = projectBody(scope(), box([6, 18, 0], [4, 4, 4]), 1.25, true);
    expect(mark.target).toBe(true);
    expect(mark.inView).toBe(true);
    expect(mark.outline.length).toBeGreaterThanOrEqual(4);
    expect(mark.centre![0]).toBeLessThan(-0.3);
    // the middle is inside its own outline
    const us = mark.outline.map((p) => p[0]);
    expect(Math.min(...us)).toBeLessThan(mark.centre![0]);
    expect(Math.max(...us)).toBeGreaterThan(mark.centre![0]);
  });

  it('is out of view for a body far to the side, and empty for one behind', () => {
    expect(projectBody(scope(), box([60, 10, 0]), 1.25, true).inView).toBe(false);
    const behind = projectBody(scope(), box([0, -20, 0]), 1.25, true);
    expect(behind.outline).toEqual([]);
    expect(behind.inView).toBe(false);
    expect(behind.centre).toBeNull();
  });

  it('is a bigger outline for a bigger or nearer body', () => {
    const width = (b: Body): number => {
      const us = projectBody(scope(), b, 1.25, true).outline.map((p) => p[0]);
      return Math.max(...us) - Math.min(...us);
    };
    expect(width(box([0, 18, 0], [4, 4, 4]))).toBeGreaterThan(width(box([0, 18, 0], [2, 2, 2])));
    expect(width(box([0, 9, 0], [2, 2, 2]))).toBeGreaterThan(width(box([0, 18, 0], [2, 2, 2])));
  });
});

describe('points that span a shape', () => {
  const shapes: Shape[] = [
    { kind: 'box', center: [1, 5, 2], size: [2, 3, 4] },
    { kind: 'box', center: [1, 5, 2], size: [2, 3, 8], yaw: 0.5, pitch: 0.4 },
    { kind: 'ellipsoid', center: [-3, 6, 1], radii: [2, 1, 3] },
    { kind: 'pyramid', base: [0, 0, 0], halfWidth: 20, height: 30 },
    { kind: 'frustum', base: [0, 0, 0], radiusBottom: 10, radiusTop: 4, height: 20 },
    { kind: 'dome', base: [0, 0, 0], radii: [10, 6, 10] },
    { kind: 'cylinder', a: [0, 0, 0], b: [0, 10, 5], radius: 2 },
  ];
  it.each(shapes.map((s) => [s.kind, s] as const))('%s: some points, all inside its bounds', (_kind, shape) => {
    const points = shapePoints(shape);
    expect(points.length).toBeGreaterThanOrEqual(5);
    const b = shapeBounds(shape);
    for (const p of points) {
      for (let i = 0; i < 3; i++) {
        expect(p[i]).toBeGreaterThanOrEqual(b.min[i]! - 1e-6);
        expect(p[i]).toBeLessThanOrEqual(b.max[i]! + 1e-6);
      }
    }
  });

  it('hulls: a square with a point in it is four corners', () => {
    const hull = convexHull([[0, 0], [2, 0], [2, 2], [0, 2], [1, 1], [1, 0.5]]);
    expect(hull).toHaveLength(4);
    expect(convexHull([[0, 0], [1, 1]])).toHaveLength(2);
  });
});

describe('what is drawn after the dig', () => {
  const placement = scope();
  const bodies = [box([4, 18, -3], [3, 3, 3], 'room'), box([-6, 12, 5], [2, 2, 2], 'decoy')];

  it('marks only the target in a level, every body in the lab, and the visitor\'s marker', () => {
    const level = truthFor(placement, 1.25, bodies, 'room', false, [4, 18, -3]);
    expect(level.marks.map((m) => m.target)).toEqual([true, false]);
    expect(level.cross).not.toBeNull();
    const lab = truthFor(placement, 1.25, bodies, null, true, null);
    expect(lab.marks.map((m) => m.target)).toEqual([true, true]);
    expect(lab.cross).toBeNull();
    const choose = truthFor(placement, 1.25, bodies, null, false, null);
    expect(choose.marks.map((m) => m.target)).toEqual([false, false]);
  });

  function recorder() {
    const calls: string[] = [];
    const ctx = new Proxy({}, {
      get: (_t, name: string) => {
        if (name === 'measureText') return (text: string) => ({ width: text.length * 7 });
        return (...args: unknown[]): void => { calls.push(`${name}${args.length && typeof args[0] === 'string' ? ` ${args[0]}` : ''}`); };
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    return { ctx, calls };
  }

  it('draws a dashed outline, a label and a cross, and no label for what is out of view', () => {
    const truth = truthFor(placement, 1.25, [...bodies, box([90, 10, 0], [2, 2, 2], 'far')], 'room', false, [1, 18, -3]);
    const { ctx, calls } = recorder();
    drawTruth(ctx, 400, 1.25, truth, 1);
    expect(calls.filter((c) => c === 'setLineDash').length).toBeGreaterThan(2);
    expect(calls).toContain('fillText where it really was');
    expect(calls).toContain('fillText also hidden');
    // one label each for target and decoys, however many decoys there are
    expect(calls.filter((c) => c.startsWith('fillText')).length).toBe(2);
    expect(calls.filter((c) => c === 'stroke').length).toBeGreaterThanOrEqual(6);
  });

  it('draws nothing for a marker outside the picture', () => {
    const truth: Truth = { marks: [], cross: [5, 5] };
    const { ctx, calls } = recorder();
    drawTruth(ctx, 400, 1.25, truth, 1);
    expect(calls.filter((c) => c === 'stroke')).toHaveLength(0);
  });

  it('is cheap: the outline of a body is worked out in well under a millisecond', () => {
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) projectBody(placement, bodies[0]!, 1.25, true);
    expect(performance.now() - t0).toBeLessThan(200);
    vi.restoreAllMocks();
  });
});
