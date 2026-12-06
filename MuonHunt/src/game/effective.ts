// What is still there of a hidden body once the bodies after it have been laid over it. In any
// list of bodies a LATER one overrides an earlier one where they overlap (src/contracts/geometry.ts),
// so a room that a later, bigger block covers completely is not in the world at all, and a room
// covered in part is only the rest of it. Judging a marker against the whole shape would call a
// buried room "found". Pure: no DOM, no clocks.
//
// Boxes that stand square to the axes (every box the lab and a challenge can make) are cut exactly:
// the target minus the boxes laid over it is a few smaller boxes, so a block that only touches a face
// takes nothing from it and a strip a tenth of a meter wide is still a strip. Any other shape is
// worked out on a grid of sample points, to within about a cell.
import type { Body, Vec3 } from '../contracts';
import { containsPoint, distance, distanceToShape, shapeBounds, shapeCentre } from '../geometry';

export interface EffectivePart {
  /** some of the body is still there */
  present: boolean;
  /** share of the body that is still there, 0 to 1 (1 when nothing overlaps it) */
  fraction: number;
  /** the middle of what is left (the body's own middle when none of it is covered) */
  centre: Vec3;
  /** the distance (m) from a point to what is left; 0 inside it. Exact when nothing covers the
   *  body and for square boxes, and within about a grid cell when anything else does. */
  distanceFrom(p: Vec3): number;
  /** a few points inside what is left (none when nothing is) */
  samples: Vec3[];
}

const GRID = 14;
/** a piece thinner than this (m) is the touch of two faces, not a strip */
const THIN = 1e-9;

interface Aabb { min: Vec3; max: Vec3 }

/** The box of a box shape that is not turned, else null. */
function squareBox(body: Body): Aabb | null {
  const s = body.shape;
  if (s.kind !== 'box' || (s.yaw ?? 0) !== 0 || (s.pitch ?? 0) !== 0) return null;
  return {
    min: [s.center[0] - s.size[0] / 2, s.center[1] - s.size[1] / 2, s.center[2] - s.size[2] / 2],
    max: [s.center[0] + s.size[0] / 2, s.center[1] + s.size[1] / 2, s.center[2] + s.size[2] / 2],
  };
}

const volume = (b: Aabb): number => (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]) * (b.max[2] - b.min[2]);

/** `a` with `cut` taken out: up to six boxes that do not overlap. */
function subtract(a: Aabb, cut: Aabb): Aabb[] {
  const lo: Vec3 = [Math.max(a.min[0], cut.min[0]), Math.max(a.min[1], cut.min[1]), Math.max(a.min[2], cut.min[2])];
  const hi: Vec3 = [Math.min(a.max[0], cut.max[0]), Math.min(a.max[1], cut.max[1]), Math.min(a.max[2], cut.max[2])];
  // no overlap, or only a face or an edge in common: nothing is taken
  if (lo[0] >= hi[0] - THIN || lo[1] >= hi[1] - THIN || lo[2] >= hi[2] - THIN) return [a];
  const out: Aabb[] = [];
  const rest: Aabb = { min: [...a.min], max: [...a.max] };
  for (let axis = 0; axis < 3; axis++) {
    if (rest.min[axis]! < lo[axis]!) {
      const piece: Aabb = { min: [...rest.min], max: [...rest.max] };
      piece.max[axis] = lo[axis]!;
      out.push(piece);
      rest.min[axis] = lo[axis]!;
    }
    if (rest.max[axis]! > hi[axis]!) {
      const piece: Aabb = { min: [...rest.min], max: [...rest.max] };
      piece.min[axis] = hi[axis]!;
      out.push(piece);
      rest.max[axis] = hi[axis]!;
    }
  }
  return out.filter((p) => volume(p) > 0);
}

function distanceToBox(p: Vec3, b: Aabb): number {
  const d = [0, 1, 2].map((i) => Math.max(b.min[i]! - p[i]!, 0, p[i]! - b.max[i]!));
  return Math.hypot(d[0]!, d[1]!, d[2]!);
}

/** Do the boxes around two shapes touch? A quick way to skip bodies that cannot cover this one. */
function mayOverlap(a: Body, b: Body): boolean {
  const x = shapeBounds(a.shape);
  const y = shapeBounds(b.shape);
  return [0, 1, 2].every((i) => x.min[i]! <= y.max[i]! && y.min[i]! <= x.max[i]!);
}

const centreOfBox = (b: Aabb): Vec3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];

function whole(body: Body): EffectivePart {
  const centre = shapeCentre(body.shape);
  const { min, max } = shapeBounds(body.shape);
  const samples: Vec3[] = [centre];
  for (const fx of [0.25, 0.75]) for (const fy of [0.25, 0.75]) for (const fz of [0.25, 0.75]) {
    const p: Vec3 = [min[0] + (max[0] - min[0]) * fx, min[1] + (max[1] - min[1]) * fy, min[2] + (max[2] - min[2]) * fz];
    if (containsPoint(body.shape, p)) samples.push(p);
  }
  return { present: true, fraction: 1, centre, distanceFrom: (p) => distanceToShape(p, body.shape), samples };
}

const GONE: Omit<EffectivePart, 'centre'> = { present: false, fraction: 0, distanceFrom: () => Infinity, samples: [] };

export function effectivePart(body: Body, later: readonly Body[]): EffectivePart {
  const over = later.filter((b) => mayOverlap(body, b));
  if (over.length === 0) return whole(body);

  // exact: a box square to the axes, with only such boxes laid over it
  const mine = squareBox(body);
  const cuts = over.map(squareBox);
  if (mine && cuts.every((c): c is Aabb => c !== null)) {
    let pieces: Aabb[] = [mine];
    for (const cut of cuts as Aabb[]) pieces = pieces.flatMap((piece) => subtract(piece, cut));
    if (pieces.length === 0) return { ...GONE, centre: shapeCentre(body.shape) };
    const total = pieces.reduce((sum, p) => sum + volume(p), 0);
    if (!(total > 0)) return { ...GONE, centre: shapeCentre(body.shape) };
    const centre: Vec3 = [0, 0, 0];
    for (const piece of pieces) {
      const c = centreOfBox(piece);
      const w = volume(piece) / total;
      for (let i = 0; i < 3; i++) centre[i]! += c[i]! * w;
    }
    const fraction = total / volume(mine);
    if (fraction > 1 - 1e-12) return whole(body);
    return {
      present: true,
      fraction,
      centre,
      distanceFrom: (p) => Math.min(...pieces.map((piece) => distanceToBox(p, piece))),
      samples: pieces.map(centreOfBox),
    };
  }

  // anything else: sample points of the body, and keep those no later body covers
  const { min, max } = shapeBounds(body.shape);
  const step = [0, 1, 2].map((i) => (max[i]! - min[i]!) / GRID);
  const kept: Vec3[] = [];
  let inside = 0;
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      for (let k = 0; k < GRID; k++) {
        const p: Vec3 = [min[0] + (i + 0.5) * step[0]!, min[1] + (j + 0.5) * step[1]!, min[2] + (k + 0.5) * step[2]!];
        if (!containsPoint(body.shape, p)) continue;
        inside++;
        if (!over.some((b) => containsPoint(b.shape, p))) kept.push(p);
      }
    }
  }
  // nothing was covered (the others only touch it, or the grid found no overlap): the whole body
  if (inside === 0 || kept.length === inside) return whole(body);
  if (kept.length === 0) return { ...GONE, centre: shapeCentre(body.shape) };
  const centre: Vec3 = [
    kept.reduce((s, p) => s + p[0], 0) / kept.length,
    kept.reduce((s, p) => s + p[1], 0) / kept.length,
    kept.reduce((s, p) => s + p[2], 0) / kept.length,
  ];
  return {
    present: true,
    fraction: kept.length / inside,
    centre,
    distanceFrom(p) {
      // inside what is left: nothing nearer than that
      if (containsPoint(body.shape, p) && !over.some((b) => containsPoint(b.shape, p))) return 0;
      let best = Infinity;
      for (const q of kept) best = Math.min(best, distance(p, q));
      return best;
    },
    samples: kept.filter((_, i) => i % Math.max(1, Math.floor(kept.length / 24)) === 0),
  };
}
