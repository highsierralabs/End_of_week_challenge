// What is still there of a hidden body once the bodies after it have been laid over it. In any
// list of bodies a LATER one overrides an earlier one where they overlap (src/contracts/geometry.ts),
// so a room that a later, bigger block covers completely is not in the world at all, and a room
// covered in part is only the rest of it. Judging a marker against the whole shape would call a
// buried room "found". Pure: no DOM, no clocks.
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
   *  body, and within about a grid cell (a fourteenth of its size) when something does. */
  distanceFrom(p: Vec3): number;
}

const GRID = 14;

/** Do the boxes around two shapes touch? A quick way to skip bodies that cannot cover this one. */
function mayOverlap(a: Body, b: Body): boolean {
  const x = shapeBounds(a.shape);
  const y = shapeBounds(b.shape);
  return [0, 1, 2].every((i) => x.min[i]! <= y.max[i]! && y.min[i]! <= x.max[i]!);
}

export function effectivePart(body: Body, later: readonly Body[]): EffectivePart {
  const over = later.filter((b) => mayOverlap(body, b));
  if (over.length === 0) {
    const centre = shapeCentre(body.shape);
    return { present: true, fraction: 1, centre, distanceFrom: (p) => distanceToShape(p, body.shape) };
  }
  const { min, max } = shapeBounds(body.shape);
  const step = [0, 1, 2].map((i) => (max[i]! - min[i]!) / GRID);
  const kept: Vec3[] = [];
  let inside = 0;
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      for (let k = 0; k < GRID; k++) {
        const p: Vec3 = [min[0]! + (i + 0.5) * step[0]!, min[1]! + (j + 0.5) * step[1]!, min[2]! + (k + 0.5) * step[2]!];
        if (!containsPoint(body.shape, p)) continue;
        inside++;
        if (!over.some((b) => containsPoint(b.shape, p))) kept.push(p);
      }
    }
  }
  if (inside === 0 || kept.length === 0) {
    return { present: false, fraction: 0, centre: shapeCentre(body.shape), distanceFrom: () => Infinity };
  }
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
  };
}
