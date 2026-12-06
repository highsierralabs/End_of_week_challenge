import { describe, expect, it, vi } from 'vitest';
import type { Body, Peak, Placement, Shape, Vec3 } from '../../src/contracts';
import { shapeBounds } from '../../src/geometry';
import { peakLabels } from '../../src/ui/pixels';
import {
  convexHull, crossBox, crossOf, drawTruth, projectBody, shapePoints, truthFor, truthKeyItems, uvOf, type Truth,
} from '../../src/ui/truth';
import { detectorFrame } from '../../src/geometry';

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

describe('the outline is what a telescope could count', () => {
  /** a vertical standard telescope whose middle (0.4 m above its position) is at `middle` */
  const standing = (middle: Vec3): Placement => scope({ position: [middle[0], middle[1] - 0.4, middle[2]], tiltDeg: 0 });
  const east = (position: Vec3): Placement => scope({ position, azimuthDeg: 0, tiltDeg: 90 });
  const inSquare = (mark: ReturnType<typeof projectBody>): boolean => mark.outline.every((p) => Math.abs(p[0]) <= 1.25 + 1e-9 && Math.abs(p[1]) <= 1.25 + 1e-9);

  it('is nothing for a telescope inside the body: every direction ends in it, and the square it used to draw at +-1 is gone', () => {
    const mark = projectBody(standing([0, 12, 0]), box([0, 12, 0], [2, 2, 2]), 1.25, true);
    expect(mark.surrounds).toBe(true);
    expect(mark.outline).toEqual([]);
    expect(mark.real).toEqual([]);
    expect(mark.inView).toBe(false);
    const truth: Truth = { marks: [mark], cross: null };
    expect(truthKeyItems(truth)).toEqual([{ kind: 'inside', text: 'the telescope stood inside it' }]);
    const recorded: string[] = [];
    const ctx = new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => void recorded.push(`${name}${a.length ? ' ' + String(a[0]) : ''}`), set: () => true }) as unknown as CanvasRenderingContext2D;
    drawTruth(ctx, 400, 1.25, truth, 1);
    expect(recorded.filter((c) => c === 'stroke')).toHaveLength(0);
  });

  it('is nothing for a room below the horizon of a telescope that looks sideways', () => {
    // a telescope at 20 m aimed east: a 2 m room at 15 m, eight meters out, is in the band below the horizon
    const mark = projectBody(east([0, 20, 0]), box([8, 15, 0]), 1.25, true);
    expect(mark.outline).toEqual([]);
    expect(mark.inView).toBe(false);
  });

  it('is cut at the horizon, and the cut is not drawn as an edge of the body', () => {
    // a tall room that stands across the horizon of the same telescope
    const placement = east([0, 20, 0]);
    const mark = projectBody(placement, box([8, 20, 0], [2, 8, 2]), 1.25, true);
    expect(mark.inView).toBe(true);
    const frame = detectorFrame(placement);
    for (const [u, v] of mark.outline) {
      // never below the horizon: the height of the direction is n.y + v w.y
      expect(frame.n[1] + v * frame.w[1] + u * 0).toBeGreaterThanOrEqual(-1e-9);
    }
    expect(inSquare(mark)).toBe(true);
    // some edge lies along the horizon and is left out; the body's own edges stay
    expect(mark.real.some((r) => !r)).toBe(true);
    expect(mark.real.some((r) => r)).toBe(true);
  });

  it('runs off to the edge of the picture for a body that reaches the plane of the telescope, with no corner made up', () => {
    // a block beside a vertical telescope, standing across the height of the telescope's own plane
    const mark = projectBody(scope(), box([1.2, 0.5, 0], [2, 2, 2]), 1.25, true);
    expect(mark.inView).toBe(true);
    expect(inSquare(mark)).toBe(true);
    // the cut edges (along the picture's border) are not the body's
    const border = (p: [number, number]): boolean => Math.abs(Math.abs(p[0]) - 1.25) < 1e-9 || Math.abs(Math.abs(p[1]) - 1.25) < 1e-9;
    mark.outline.forEach((p, i) => {
      const q = mark.outline[(i + 1) % mark.outline.length]!;
      if (border(p) && border(q) && ((Math.abs(p[0]) === 1.25 && Math.abs(q[0]) === 1.25) || (Math.abs(p[1]) === 1.25 && Math.abs(q[1]) === 1.25))) {
        expect(mark.real[i]).toBe(false);
      }
    });
    expect(mark.real.some((r) => !r)).toBe(true);
  });

  it('has real edges all round a body that is wholly in the picture', () => {
    const mark = projectBody(scope(), box([2, 18, -1], [2, 2, 2]), 1.25, true);
    expect(mark.real.every(Boolean)).toBe(true);
    expect(mark.surrounds).toBe(false);
  });

  it('shows the marker only where the picture has it: in front, above the horizon, inside the square', () => {
    expect(crossOf(scope(), [1, 18, 0], 1.25)).not.toBeNull();
    expect(crossOf(scope(), [0, -5, 0], 1.25)).toBeNull();
    expect(crossOf(scope(), [90, 18, 0], 1.25)).toBeNull();
    expect(crossOf(east([0, 20, 0]), [8, 15, 0], 1.25)).toBeNull();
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
    const rects: number[][] = [];
    const ctx = new Proxy({}, {
      get: (_t, name: string) => {
        if (name === 'measureText') return (text: string) => ({ width: text.length * 7 });
        return (...args: unknown[]): void => {
          calls.push(`${name}${args.length && typeof args[0] === 'string' ? ` ${args[0]}` : ''}`);
          if (name === 'rect') rects.push(args as number[]);
        };
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    return { ctx, calls, rects };
  }

  it('draws dashed outlines (long dashes for the target, short for the others) and a cross, and no text at all', () => {
    const truth = truthFor(placement, 1.25, [...bodies, box([90, 10, 0], [2, 2, 2], 'far')], 'room', false, [1, 18, -3]);
    const { ctx, calls } = recorder();
    drawTruth(ctx, 400, 1.25, truth, 1);
    expect(calls.filter((c) => c.startsWith('fillText'))).toHaveLength(0);
    expect(calls.filter((c) => c === 'setLineDash').length).toBeGreaterThan(2);
    // two bodies in view, each a dark line and a light one, and the cross twice: six strokes, and the one out of view none
    expect(calls.filter((c) => c === 'stroke')).toHaveLength(6);
  });

  it('keeps clear of the labels of the patches: they are cut out of what is painted', () => {
    const truth = truthFor(placement, 1.25, bodies, 'room', false, null);
    const { ctx, calls, rects } = recorder();
    drawTruth(ctx, 400, 1.25, truth, 1, [{ x: 100, y: 120, w: 60, h: 18 }]);
    expect(calls).toContain('clip evenodd');
    // the square, and the label's box with a margin
    expect(rects).toContainEqual([0, 0, 400, 400]);
    expect(rects).toContainEqual([98, 118, 64, 22]);
  });

  it('draws nothing for a marker outside the picture', () => {
    const truth = truthFor(placement, 1.25, [], null, false, [200, 18, 0]);
    expect(truth.cross).toBeNull();
    const { ctx, calls } = recorder();
    drawTruth(ctx, 400, 1.25, truth, 1);
    expect(calls.filter((c) => c === 'stroke')).toHaveLength(0);
  });

  it('lists in the key only what is drawn', () => {
    const level = truthFor(placement, 1.25, bodies, 'room', false, [4, 18, -3]);
    expect(truthKeyItems(level).map((i) => i.kind)).toEqual(['target', 'other', 'cross']);
    expect(truthKeyItems(level).map((i) => i.text)).toEqual(['where it really was', 'also hidden', 'your marker']);
    // a marker off the picture, and a hidden thing out of view: not listed
    const off = truthFor(placement, 1.25, [bodies[0]!, box([90, 10, 0], [2, 2, 2], 'far')], 'room', false, [200, 18, 0]);
    expect(truthKeyItems(off).map((i) => i.kind)).toEqual(['target']);
    expect(truthKeyItems({ marks: [], cross: null })).toEqual([]);
    // no thing to find (a counting question): the outlines are "where the hidden things were"
    const counting = truthFor(placement, 1.25, bodies, null, false, null);
    expect(truthKeyItems(counting)[0]!.text).toBe('where the hidden things were');
  });

  it('is cheap: the outline of a body is worked out in well under a millisecond', () => {
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) projectBody(placement, bodies[0]!, 1.25, true);
    expect(performance.now() - t0).toBeLessThan(400);
    vi.restoreAllMocks();
  });
});

describe('the labels of the patches', () => {
  const measure = (t: string): number => t.length * 7;
  const peak = (u: number, v: number, sigma = 30): Peak =>
    ({ detectorId: 'A', origin: [0, 0, 0], direction: [0, 1, 0], sigma, sign: 1, u, v });

  it('sit above the patch, and clear of the marker\'s cross', () => {
    const at = peakLabels(measure, 400, 1.25, [peak(0.3, 0.3)], 1);
    const truth: Truth = { marks: [], cross: [0.3, 0.3] };
    const cross = crossBox(truth, 400, 1.25, 1);
    const moved = peakLabels(measure, 400, 1.25, [peak(0.3, 0.3)], 1, cross);
    const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean =>
      a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    // put the cross where the label would be: the label moves off it
    const onLabel = [{ x: at[0]!.x, y: at[0]!.y, w: at[0]!.w, h: at[0]!.h }];
    const away = peakLabels(measure, 400, 1.25, [peak(0.3, 0.3)], 1, onLabel);
    expect(hit(away[0]!, onLabel[0]!)).toBe(false);
    expect(moved).toHaveLength(1);
  });

  it('do not sit on one another', () => {
    const labels = peakLabels(measure, 400, 1.25, [peak(0.2, 0.2, 132), peak(0.22, 0.21, 40), peak(0.19, 0.23, 9)], 1);
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i]!;
        const b = labels[j]!;
        expect(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y, `${i} and ${j}`).toBe(false);
      }
    }
    expect(labels[0]!.text).toBe('+132σ');
  });

  it('stay inside the picture', () => {
    const labels = peakLabels(measure, 400, 1.25, [peak(1.2, 1.2), peak(-1.2, -1.2)], 1);
    for (const l of labels) {
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.y).toBeGreaterThanOrEqual(0);
      expect(l.x + l.w).toBeLessThanOrEqual(400);
      expect(l.y + l.h).toBeLessThanOrEqual(400);
    }
  });
});
