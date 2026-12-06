// Where the hidden things really were, as a radiograph shows them: after the dig, each telescope's
// picture gets a dashed outline where the secret body projects in that telescope's (u, v) frame, and
// a small cross where the visitor's marker was. The projection is the telescope's own (the frame of
// src/geometry): a point at direction d from the middle of the telescope lands at
// (d.r / d.n, d.w / d.n), the same coordinates the picture's squares and the patches' labels use.
// Pure but for `drawTruth`, which paints into a 2D context it is given.
import type { Body, Placement, Shape, Vec3 } from '../contracts';
import { boxAxes, detectorFrame, detectorOrigin, shapeCentre, uvFor } from '../geometry';

export type Uv = [number, number];

export interface TruthMark {
  /** this is the thing the visitor was asked to find (else another hidden thing) */
  target: boolean;
  /** the outline of the body as the telescope sees it: a convex polygon in (u, v) */
  outline: Uv[];
  /** where its middle is, if the telescope can see it */
  centre: Uv | null;
  /** some of the outline falls inside the picture */
  inView: boolean;
}

export interface Truth {
  marks: TruthMark[];
  /** where the visitor's marker was, if it is in front of the telescope */
  cross: Uv | null;
}

/** points on a unit sphere that are spread evenly (the Fibonacci spiral) */
function spherePoints(count: number): Vec3[] {
  const out: Vec3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    out.push([Math.cos(golden * i) * r, y, Math.sin(golden * i) * r]);
  }
  return out;
}

const SPHERE = spherePoints(96);
const RING = 28;

function ring(center: Vec3, a: Vec3, b: Vec3, radius: number): Vec3[] {
  return Array.from({ length: RING }, (_, i) => {
    const t = (i / RING) * Math.PI * 2;
    const c = Math.cos(t) * radius;
    const s = Math.sin(t) * radius;
    return [center[0] + a[0] * c + b[0] * s, center[1] + a[1] * c + b[1] * s, center[2] + a[2] * c + b[2] * s] as Vec3;
  });
}

/** Points that span a convex solid: its corners, or samples of its curved surface. Every solid of
 *  the contract is convex, so the outline of these points is the outline of the solid. */
export function shapePoints(shape: Shape): Vec3[] {
  switch (shape.kind) {
    case 'box': {
      const { x, y, z } = boxAxes(shape);
      const [hx, hy, hz] = [shape.size[0] / 2, shape.size[1] / 2, shape.size[2] / 2];
      const out: Vec3[] = [];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        out.push([
          shape.center[0] + sx * hx * x[0] + sy * hy * y[0] + sz * hz * z[0],
          shape.center[1] + sx * hx * x[1] + sy * hy * y[1] + sz * hz * z[1],
          shape.center[2] + sx * hx * x[2] + sy * hy * y[2] + sz * hz * z[2],
        ]);
      }
      return out;
    }
    case 'ellipsoid':
      return SPHERE.map((p) => [
        shape.center[0] + p[0] * shape.radii[0], shape.center[1] + p[1] * shape.radii[1], shape.center[2] + p[2] * shape.radii[2],
      ] as Vec3);
    case 'dome':
      return [
        ...SPHERE.filter((p) => p[1] >= 0).map((p) => [
          shape.base[0] + p[0] * shape.radii[0], shape.base[1] + p[1] * shape.radii[1], shape.base[2] + p[2] * shape.radii[2],
        ] as Vec3),
        ...ring(shape.base, [1, 0, 0], [0, 0, 1], 1).map((p) => [
          shape.base[0] + (p[0] - shape.base[0]) * shape.radii[0], shape.base[1], shape.base[2] + (p[2] - shape.base[2]) * shape.radii[2],
        ] as Vec3),
      ];
    case 'pyramid': {
      const [bx, by, bz] = shape.base;
      const w = shape.halfWidth;
      return [
        [bx - w, by, bz - w], [bx + w, by, bz - w], [bx + w, by, bz + w], [bx - w, by, bz + w], [bx, by + shape.height, bz],
      ];
    }
    case 'frustum': {
      const [bx, by, bz] = shape.base;
      return [
        ...ring([bx, by, bz], [1, 0, 0], [0, 0, 1], shape.radiusBottom),
        ...ring([bx, by + shape.height, bz], [1, 0, 0], [0, 0, 1], shape.radiusTop),
      ];
    }
    case 'cylinder': {
      const axis: Vec3 = [shape.b[0] - shape.a[0], shape.b[1] - shape.a[1], shape.b[2] - shape.a[2]];
      const len = Math.hypot(...axis) || 1;
      const n: Vec3 = [axis[0] / len, axis[1] / len, axis[2] / len];
      // any two directions across the axis
      const helper: Vec3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      const a = cross(n, helper);
      const al = Math.hypot(...a) || 1;
      const u: Vec3 = [a[0] / al, a[1] / al, a[2] / al];
      const v = cross(n, u);
      return [...ring(shape.a, u, v, shape.radius), ...ring(shape.b, u, v, shape.radius)];
    }
  }
}

/** The convex hull of points in the plane (Andrew's monotone chain), counterclockwise. */
export function convexHull(points: readonly Uv[]): Uv[] {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (sorted.length < 3) return sorted;
  const turn = (o: Uv, a: Uv, b: Uv): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Uv[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && turn(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Uv[] = [];
  for (const p of [...sorted].reverse()) {
    while (upper.length >= 2 && turn(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Where a world point is in a telescope's picture, or null if it is behind the telescope. */
export function uvOf(placement: Placement, point: Vec3): Uv | null {
  const o = detectorOrigin(placement);
  const hit = uvFor(detectorFrame(placement), [point[0] - o[0], point[1] - o[1], point[2] - o[2]]);
  return hit ? [hit.u, hit.v] : null;
}

/** One hidden body as one telescope sees it: the outline of the parts in front of the telescope. */
export function projectBody(placement: Placement, body: Body, uMax: number, target: boolean): TruthMark {
  const points = shapePoints(body.shape).map((p) => uvOf(placement, p)).filter((p): p is Uv => p !== null);
  const outline = convexHull(points);
  const inView = outline.length > 0 && Math.min(...outline.map((p) => p[0])) <= uMax && Math.max(...outline.map((p) => p[0])) >= -uMax
    && Math.min(...outline.map((p) => p[1])) <= uMax && Math.max(...outline.map((p) => p[1])) >= -uMax;
  return { target, outline, centre: uvOf(placement, shapeCentre(body.shape)), inView };
}

/**
 * What to draw on a telescope's picture once the dig is over: every hidden body, the one asked for
 * marked as the target (all of them are, in the lab), and the visitor's marker.
 * `targetId` is null where there is no one thing to find.
 */
export function truthFor(
  placement: Placement,
  uMax: number,
  bodies: readonly Body[],
  targetId: string | null,
  inLab: boolean,
  marker: Vec3 | null,
): Truth {
  return {
    marks: bodies.map((b) => projectBody(placement, b, uMax, inLab || (targetId !== null && b.id === targetId))),
    cross: marker ? uvOf(placement, marker) : null,
  };
}

const TEXT_TARGET = 'where it really was';
const TEXT_OTHER = 'also hidden';

/** Paint the dashed outlines, their labels and the cross into a square canvas `size` pixels wide. */
export function drawTruth(ctx: CanvasRenderingContext2D, size: number, uMax: number, truth: Truth, ratio: number): void {
  const toX = (u: number): number => ((u + uMax) / (2 * uMax)) * size;
  const toY = (v: number): number => ((uMax - v) / (2 * uMax)) * size;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const labelled = new Set<string>();
  for (const mark of truth.marks) {
    if (!mark.inView || mark.outline.length < 2) continue;
    const path = (): void => {
      ctx.beginPath();
      mark.outline.forEach(([u, v], i) => (i === 0 ? ctx.moveTo(toX(u), toY(v)) : ctx.lineTo(toX(u), toY(v))));
      ctx.closePath();
    };
    // a dark line under a light one, so the outline reads over any color
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(10,7,16,0.85)';
    ctx.lineWidth = (mark.target ? 4.5 : 3.5) * ratio;
    path();
    ctx.stroke();
    ctx.setLineDash([7 * ratio, 5 * ratio]);
    ctx.strokeStyle = mark.target ? 'rgba(255,240,190,1)' : 'rgba(255,240,190,0.7)';
    ctx.lineWidth = (mark.target ? 2.2 : 1.6) * ratio;
    path();
    ctx.stroke();

    const text = mark.target ? TEXT_TARGET : TEXT_OTHER;
    if (labelled.has(text) && !mark.target) continue;
    labelled.add(text);
    ctx.setLineDash([]);
    ctx.font = `600 ${(mark.target ? 12.5 : 11.5) * ratio}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(text).width + 12 * ratio;
    const height = 19 * ratio;
    const minX = Math.min(...mark.outline.map((p) => toX(p[0])));
    const maxY = Math.max(...mark.outline.map((p) => toY(p[1])));
    const minY = Math.min(...mark.outline.map((p) => toY(p[1])));
    const left = Math.min(size - width - 2 * ratio, Math.max(2 * ratio, minX));
    // under the outline if there is room, else over it
    const top = maxY + 5 * ratio + height < size - 2 * ratio ? maxY + 5 * ratio : Math.max(2 * ratio, minY - 5 * ratio - height);
    ctx.fillStyle = 'rgba(14,10,18,0.9)';
    ctx.fillRect(left, top, width, height);
    ctx.fillStyle = mark.target ? 'rgba(255,240,190,1)' : 'rgba(255,240,190,0.75)';
    ctx.fillRect(left, top, 2 * ratio, height);
    ctx.fillStyle = '#fff6e4';
    ctx.fillText(text, left + 7 * ratio, top + height / 2 + ratio * 0.5);
  }

  if (truth.cross) {
    const [u, v] = truth.cross;
    if (Math.abs(u) <= uMax && Math.abs(v) <= uMax) {
      const x = toX(u);
      const y = toY(v);
      const arm = 6 * ratio;
      const stroke = (width: number, color: string): void => {
        ctx.setLineDash([]);
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(x - arm, y - arm); ctx.lineTo(x + arm, y + arm);
        ctx.moveTo(x - arm, y + arm); ctx.lineTo(x + arm, y - arm);
        ctx.stroke();
      };
      stroke(4.5 * ratio, 'rgba(10,7,16,0.9)');
      stroke(2 * ratio, '#ffffff');
    }
  }
  ctx.restore();
}
