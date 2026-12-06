// Opacity (density times length) of a ray through a list of bodies (plan T01, architecture 5).
// In any list a later body overrides an earlier one where they overlap.
import { MATERIALS, type Body, type Vec3 } from '../contracts';
import { containsPoint, rayCrossing } from './shapes';

export interface RaySegment {
  /** distances along the ray, m */
  t0: number;
  t1: number;
  /** the body that fills this stretch */
  body: Body;
}

// Scratch space, grown as needed: this runs for every sub-ray of every radiograph bin.
let spans = new Float64Array(128);
let cuts = new Float64Array(128);
let owners = new Int32Array(64);

/** Calls visit(bodyIndex, t0, t1) for each stretch of the ray that lies in some body. */
function walk(origin: Vec3, dir: Vec3, bodies: readonly Body[], visit: (index: number, t0: number, t1: number) => void): void {
  if (spans.length < 2 * bodies.length) {
    spans = new Float64Array(4 * bodies.length);
    cuts = new Float64Array(4 * bodies.length);
    owners = new Int32Array(2 * bodies.length);
  }
  let hits = 0;
  for (let i = 0; i < bodies.length; i++) {
    if (rayCrossing(origin, dir, bodies[i]!.shape, spans, 2 * hits)) owners[hits++] = i;
  }
  if (hits === 0) return;
  const n = 2 * hits;
  // insertion sort: the list is short
  for (let i = 0; i < n; i++) {
    const v = spans[i]!;
    let j = i - 1;
    while (j >= 0 && cuts[j]! > v) {
      cuts[j + 1] = cuts[j]!;
      j--;
    }
    cuts[j + 1] = v;
  }
  for (let k = 0; k + 1 < n; k++) {
    const t0 = cuts[k]!;
    const t1 = cuts[k + 1]!;
    if (!(t1 > t0)) continue;
    const mid = (t0 + t1) / 2;
    for (let h = hits - 1; h >= 0; h--) {
      if (spans[2 * h]! < mid && spans[2 * h + 1]! > mid) {
        visit(owners[h]!, t0, t1);
        break;
      }
    }
  }
}

/**
 * Opacity in g/cm^2 from `origin` to infinity along the unit direction `dir`. Air bodies count
 * with the density of air; space outside every body counts as zero (the open atmosphere is already
 * part of the sky spectrum).
 */
export function opacityAlong(origin: Vec3, dir: Vec3, bodies: readonly Body[]): number {
  let sum = 0;
  walk(origin, dir, bodies, (i, t0, t1) => {
    sum += MATERIALS[bodies[i]!.material].density * (t1 - t0);
  });
  return sum * 100; // metres to centimetres
}

/** The stretches of a ray through the bodies, nearest first, after overriding. */
export function raySegments(origin: Vec3, dir: Vec3, bodies: readonly Body[]): RaySegment[] {
  const out: RaySegment[] = [];
  walk(origin, dir, bodies, (i, t0, t1) => {
    const body = bodies[i]!;
    const last = out[out.length - 1];
    if (last && last.body === body && Math.abs(last.t1 - t0) < 1e-9) last.t1 = t1;
    else out.push({ t0, t1, body });
  });
  return out;
}

/** The body that fills a point (the last that contains it), or null in open space. */
export function bodyAt(p: Vec3, bodies: readonly Body[]): Body | null {
  for (let i = bodies.length - 1; i >= 0; i--) {
    if (containsPoint(bodies[i]!.shape, p)) return bodies[i]!;
  }
  return null;
}

/** Density at a point, g/cm^3; 0 outside every body. */
export function densityAt(p: Vec3, bodies: readonly Body[]): number {
  const body = bodyAt(p, bodies);
  return body ? MATERIALS[body.material].density : 0;
}
