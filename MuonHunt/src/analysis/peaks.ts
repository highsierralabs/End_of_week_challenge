// Peaks of a radiograph as lines of sight, and where such lines cross (plan T02, architecture 4).
import { SIGNAL_SIGMA, type Peak, type Vec3 } from '../contracts';
import { directionFor, dot, sub } from '../geometry';
import type { DetectorGeometry } from './expectation';

export const MAX_PEAKS_PER_DETECTOR = 3;
/** How far behind its detector a crossing may lie and still count as at it, m. */
const BEHIND_M = 1e-6;

/**
 * The strongest connected regions (neighbors in the 8 directions) of one sign at or beyond
 * `threshold` sigma, at most `limit` of them, strongest first. A region's line of sight goes
 * through the centre of its upper half, weighted by sigma squared.
 */
export function findPeaks(
  geom: DetectorGeometry,
  sigma: ArrayLike<number>,
  threshold: number = SIGNAL_SIGMA,
  limit: number = MAX_PEAKS_PER_DETECTOR,
): Peak[] {
  const { bins, uMax, du, frame, origin } = geom;
  const seen = new Uint8Array(bins * bins);
  const peaks: Peak[] = [];
  for (let start = 0; start < bins * bins; start++) {
    const value = sigma[start]!;
    // a region of zeros has no strength and no centre
    if (seen[start] || value === 0 || !(Math.abs(value) >= threshold)) continue;
    const sign: 1 | -1 = value > 0 ? 1 : -1;
    const region = [start];
    seen[start] = 1;
    let best = 0;
    for (let head = 0; head < region.length; head++) {
      const at = region[head]!;
      best = Math.max(best, sign * sigma[at]!);
      const ix = at % bins;
      const iy = (at - ix) / bins;
      for (let y = Math.max(0, iy - 1); y <= Math.min(bins - 1, iy + 1); y++) {
        for (let x = Math.max(0, ix - 1); x <= Math.min(bins - 1, ix + 1); x++) {
          const next = y * bins + x;
          if (!seen[next] && sign * sigma[next]! > 0 && sign * sigma[next]! >= threshold) {
            seen[next] = 1;
            region.push(next);
          }
        }
      }
    }
    let su = 0;
    let sv = 0;
    let sw = 0;
    for (const at of region) {
      const s = sign * sigma[at]!;
      if (s < best / 2) continue;
      const ix = at % bins;
      const iy = (at - ix) / bins;
      su += s * s * (-uMax + (ix + 0.5) * du);
      sv += s * s * (-uMax + (iy + 0.5) * du);
      sw += s * s;
    }
    const u = su / sw;
    const v = sv / sw;
    peaks.push({
      detectorId: geom.placement.id,
      origin: [origin[0], origin[1], origin[2]],
      direction: directionFor(frame, u, v),
      sigma: best,
      sign,
      u,
      v,
    });
  }
  return peaks.sort((a, b) => b.sigma - a.sigma).slice(0, limit);
}

export interface Crossing {
  /** the point nearest to all the lines, in the least squares sense */
  point: Vec3;
  /** root mean square distance of the lines from it, m */
  rmsM: number;
}

type Line = Pick<Peak, 'origin' | 'direction'>;

/** Distance from a point to the line of sight (the half line in front of the detector), m. */
export function distanceToSightLine(point: Vec3, line: Line): number {
  const rel = sub(point, line.origin);
  const t = Math.max(0, dot(rel, line.direction));
  return Math.hypot(
    rel[0] - t * line.direction[0],
    rel[1] - t * line.direction[1],
    rel[2] - t * line.direction[2],
  );
}

/**
 * Where two or more lines of sight come closest. Null for fewer than two lines, for lines that are
 * all but parallel, or when the nearest point lies behind a detector (a point at a detector is not
 * behind it). Lines of one detector cannot fix a distance; give lines from different places.
 */
export function triangulate(lines: readonly Line[]): Crossing | null {
  if (lines.length < 2) return null;
  // solve sum (I - d d^T) x = sum (I - d d^T) o
  const a = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const b = [0, 0, 0];
  for (const { origin, direction } of lines) {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const p = (i === j ? 1 : 0) - direction[i]! * direction[j]!;
        a[3 * i + j]! += p;
        b[i]! += p * origin[j]!;
      }
    }
  }
  const [a0, a1, a2, a3, a4, a5, a6, a7, a8] = a as [number, number, number, number, number, number, number, number, number];
  const c0 = a4 * a8 - a5 * a7;
  const c1 = a5 * a6 - a3 * a8;
  const c2 = a3 * a7 - a4 * a6;
  const det = a0 * c0 + a1 * c1 + a2 * c2;
  if (!(Math.abs(det) > 1e-4 * lines.length ** 3)) return null;
  const [b0, b1, b2] = b as [number, number, number];
  const point: Vec3 = [
    (c0 * b0 + (a2 * a7 - a1 * a8) * b1 + (a1 * a5 - a2 * a4) * b2) / det,
    (c1 * b0 + (a0 * a8 - a2 * a6) * b1 + (a2 * a3 - a0 * a5) * b2) / det,
    (c2 * b0 + (a1 * a6 - a0 * a7) * b1 + (a0 * a4 - a1 * a3) * b2) / det,
  ];
  if (lines.some((l) => dot(sub(point, l.origin), l.direction) < -BEHIND_M)) return null;
  const rms = Math.sqrt(lines.reduce((s, l) => s + distanceToSightLine(point, l) ** 2, 0) / lines.length);
  return { point, rmsM: rms };
}
