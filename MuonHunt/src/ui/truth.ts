// Where the hidden things really were, as a radiograph shows them: after the dig, each telescope's
// picture gets a dashed outline where the secret body projects in that telescope's (u, v) frame, and
// a small cross where the visitor's marker was. The projection is the telescope's own (the frame of
// src/geometry): a point at direction d from the middle of the telescope lands at
// (d.r / d.n, d.w / d.n), the same coordinates the picture's squares and the patches' labels use.
// Pure but for `drawTruth`, which paints into a 2D context it is given.
import type { Body, Placement, Shape, Vec3 } from '../contracts';
import { boxAxes, containsPoint, detectorFrame, detectorOrigin, shapeCentre, uvFor } from '../geometry';
import type { Box } from './pixels';

export type Uv = [number, number];

export interface TruthMark {
  /** this is the thing the visitor was asked to find (else another hidden thing) */
  target: boolean;
  /** the outline of the body as the telescope sees it: a convex polygon in (u, v), already cut to
   *  what the picture can show (its square, and the directions above the horizon) */
  outline: Uv[];
  /** `real[i]`: the edge from outline[i] to the next point is the body's own silhouette. The edges that
   *  only run along the edge of the picture or the horizon are the cut, not the body, and are not drawn. */
  real: boolean[];
  /** where its middle is, if the telescope can see it */
  centre: Uv | null;
  /** some of the outline falls inside the picture */
  inView: boolean;
  /** the telescope stands inside the body: every direction ends in it, so there is no outline to draw */
  surrounds: boolean;
}

export interface Truth {
  marks: TruthMark[];
  /** where the visitor's marker was, if the picture shows that direction (else null: nothing is drawn) */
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

/** Closer to the plane of the telescope than this (m along its axis) counts as on it. */
const ON_PLANE = 1e-4;
type Half = [number, number, number];

/** Keep the part of a convex polygon where a*u + b*v + c >= 0. */
function clip(poly: Uv[], [a, b, c]: Half): Uv[] {
  const value = (p: Uv): number => a * p[0] + b * p[1] + c;
  const out: Uv[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const vp = value(p);
    const vq = value(q);
    if (vp >= 0) out.push(p);
    if ((vp >= 0) !== (vq >= 0)) {
      const t = vp / (vp - vq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** One hidden body as one telescope sees it: the outline of what a telescope could count. The body is
 *  cut to the directions in front of the telescope (a body that reaches its plane runs off to the edge
 *  of the picture, not to a made-up corner), above the horizon (no muons come up from below) and
 *  inside the picture; a telescope inside the body sees it in every direction, so draws nothing. */
export function projectBody(placement: Placement, body: Body, uMax: number, target: boolean): TruthMark {
  const none = (surrounds: boolean, centre: Uv | null = null): TruthMark =>
    ({ target, outline: [], real: [], centre, inView: false, surrounds });
  const origin = detectorOrigin(placement);
  if (containsPoint(body.shape, origin)) return none(true);
  const frame = detectorFrame(placement);
  const rel = shapePoints(body.shape).map((p): Vec3 => [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]]);
  const along = rel.map((d) => d[0] * frame.n[0] + d[1] * frame.n[1] + d[2] * frame.n[2]);
  const uvAt = (d: Vec3, a: number): Uv => [(d[0] * frame.r[0] + d[1] * frame.r[1] + d[2] * frame.r[2]) / a, (d[0] * frame.w[0] + d[1] * frame.w[1] + d[2] * frame.w[2]) / a];
  const front = rel.map((_, i) => i).filter((i) => along[i]! > ON_PLANE);
  const back = rel.map((_, i) => i).filter((i) => along[i]! <= ON_PLANE);
  const centre = shapeCentre(body.shape);
  const centreUv = uvOf(placement, centre);
  if (front.length === 0) return none(false, null);
  const points: Uv[] = front.map((i) => uvAt(rel[i]!, along[i]!));
  // where the body crosses the plane of the telescope, its outline runs off to infinity: points on the
  // plane itself stand for that, and the cut to the picture below trims it
  for (const i of front) {
    for (const j of back) {
      const t = (along[i]! - ON_PLANE) / (along[i]! - along[j]!);
      const d: Vec3 = [rel[i]![0] + (rel[j]![0] - rel[i]![0]) * t, rel[i]![1] + (rel[j]![1] - rel[i]![1]) * t, rel[i]![2] + (rel[j]![2] - rel[i]![2]) * t];
      points.push(uvAt(d, ON_PLANE));
    }
  }
  // the cuts: above the horizon (the direction's height is n.y + v w.y), and the picture's square
  const cuts: Half[] = [
    [0, frame.w[1], frame.n[1]],
    [1, 0, uMax], [-1, 0, uMax], [0, 1, uMax], [0, -1, uMax],
  ];
  let polygon = convexHull(points);
  for (const cut of cuts) {
    if (polygon.length < 3) break;
    polygon = clip(polygon, cut);
  }
  if (polygon.length < 3) return none(false, centreUv);
  const scale = Math.max(1, uMax);
  const sharedCut = (p: Uv, q: Uv): boolean =>
    cuts.some(([a, b, c]) => Math.abs(a * p[0] + b * p[1] + c) < 1e-9 * scale && Math.abs(a * q[0] + b * q[1] + c) < 1e-9 * scale);
  const real = polygon.map((p, i) => !sharedCut(p, polygon[(i + 1) % polygon.length]!));
  return { target, outline: polygon, real, centre: centreUv, inView: true, surrounds: false };
}

/** Where the marker shows in a telescope's picture: in its square, in front of it, above its horizon. */
export function crossOf(placement: Placement, marker: Vec3, uMax: number): Uv | null {
  const o = detectorOrigin(placement);
  const d: Vec3 = [marker[0] - o[0], marker[1] - o[1], marker[2] - o[2]];
  const uv = uvOf(placement, marker);
  if (!uv || !(d[1] > 0) || Math.abs(uv[0]) > uMax || Math.abs(uv[1]) > uMax) return null;
  return uv;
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
    cross: marker ? crossOf(placement, marker, uMax) : null,
  };
}

/** The room the marker's cross takes on a picture `size` pixels wide, for the labels to keep clear of. */
export function crossBox(truth: Truth, size: number, uMax: number, ratio: number): Box[] {
  if (!truth.cross) return [];
  const x = ((truth.cross[0] + uMax) / (2 * uMax)) * size;
  const y = ((uMax - truth.cross[1]) / (2 * uMax)) * size;
  const r = 10 * ratio;
  return [{ x: x - r, y: y - r, w: 2 * r, h: 2 * r }];
}

/** Paint the dashed outlines and the cross into a square canvas `size` pixels wide. The target's
 *  outline has long dashes and the others short ones, with no text on the picture itself (a key under
 *  it says which is which); `keepClear` boxes (the patch labels) are left unpainted so they stay readable. */
export function drawTruth(
  ctx: CanvasRenderingContext2D,
  size: number,
  uMax: number,
  truth: Truth,
  ratio: number,
  keepClear: readonly Box[] = [],
): void {
  const toX = (u: number): number => ((u + uMax) / (2 * uMax)) * size;
  const toY = (v: number): number => ((uMax - v) / (2 * uMax)) * size;
  ctx.save();
  // the picture's square, less the labels
  ctx.beginPath();
  ctx.rect(0, 0, size, size);
  for (const box of keepClear) ctx.rect(box.x - 2 * ratio, box.y - 2 * ratio, box.w + 4 * ratio, box.h + 4 * ratio);
  ctx.clip('evenodd');
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  for (const mark of truth.marks) {
    if (!mark.inView || mark.outline.length < 3) continue;
    const path = (): void => {
      ctx.beginPath();
      mark.outline.forEach((p, i) => {
        if (!mark.real[i]) return;
        const q = mark.outline[(i + 1) % mark.outline.length]!;
        ctx.moveTo(toX(p[0]), toY(p[1]));
        ctx.lineTo(toX(q[0]), toY(q[1]));
      });
    };
    // a dark line under a light one, so the outline reads over any color
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(10,7,16,0.85)';
    ctx.lineWidth = (mark.target ? 4.5 : 3.5) * ratio;
    path();
    ctx.stroke();
    ctx.setLineDash(mark.target ? [8 * ratio, 5 * ratio] : [3 * ratio, 4 * ratio]);
    ctx.strokeStyle = mark.target ? 'rgba(255,240,190,1)' : 'rgba(255,240,190,0.78)';
    ctx.lineWidth = (mark.target ? 2.2 : 1.7) * ratio;
    path();
    ctx.stroke();
  }
  ctx.restore();

  if (truth.cross) {
    const [u, v] = truth.cross;
    const x = toX(u);
    const y = toY(v);
    const arm = 6 * ratio;
    ctx.save();
    ctx.lineCap = 'round';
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
    ctx.restore();
  }
}

export interface KeyItem { kind: 'target' | 'other' | 'cross' | 'inside'; text: string }

/** What a picture's key lists after the dig: only what is drawn on it. */
export function truthKeyItems(truth: Truth): KeyItem[] {
  const drawn = truth.marks.filter((m) => m.inView && m.outline.length >= 3);
  const hasTarget = drawn.some((m) => m.target);
  const items: KeyItem[] = [];
  if (hasTarget) items.push({ kind: 'target', text: 'where it really was' });
  if (drawn.some((m) => !m.target)) items.push({ kind: 'other', text: hasTarget ? 'also hidden' : 'where the hidden things were' });
  if (truth.cross) items.push({ kind: 'cross', text: 'your marker' });
  if (truth.marks.some((m) => m.surrounds)) items.push({ kind: 'inside', text: 'the telescope stood inside it' });
  return items;
}
