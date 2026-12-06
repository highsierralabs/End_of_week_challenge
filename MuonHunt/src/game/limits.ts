// Ranges shared by the store (which enforces them) and the UI (whose sliders offer them).
import { DETECTORS, type DetectorSize, type SiteDef, type Vec3 } from '../contracts';

export const SIZE_ORDER: DetectorSize[] = ['small', 'standard', 'large'];

export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

const span = (site: SiteDef, axis: 0 | 1 | 2): number => site.analysis.max[axis] - site.analysis.min[axis];

/** The claim marker's radius: smallest, largest, and where it starts, m. */
export function claimRadiusRange(site: SiteDef): { min: number; max: number; initial: number } {
  const voxel = site.analysis.voxelM;
  const smallest = Math.min(span(site, 0), span(site, 1), span(site, 2));
  const min = Math.max(0.25, voxel / 2);
  const max = Math.max(min * 6, smallest / 2);
  return { min, max, initial: clamp(voxel * 2, min, max) };
}

/** The claim marker's centre stays in the site's analysis box. */
export function clampToAnalysis(site: SiteDef, p: Vec3): Vec3 {
  const { min, max } = site.analysis;
  return [clamp(p[0], min[0], max[0]), clamp(p[1], min[1], max[1]), clamp(p[2], min[2], max[2])];
}

/** Where a freely placed lab telescope may stand: around the analysis box and the pads. */
export function positionBounds(site: SiteDef): { min: Vec3; max: Vec3 } {
  const points: Vec3[] = [site.analysis.min, site.analysis.max, ...site.pads.map((p) => p.position)];
  const min = [0, 1, 2].map((i) => Math.min(...points.map((p) => p[i]!))) as Vec3;
  const max = [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i]!))) as Vec3;
  const grow = 0.1 * Math.max(max[0] - min[0], max[2] - min[2]);
  return {
    min: [min[0] - grow, min[1], min[2] - grow],
    max: [max[0] + grow, max[1], max[2] + grow],
  };
}

/** The half angle a telescope sees to each side of its axis, degrees. */
export function viewHalfAngleDeg(size: DetectorSize): number {
  const spec = DETECTORS[size];
  return (Math.atan(spec.sizeM / spec.gapM) * 180) / Math.PI;
}

/** In the lab a marker is right when it is this close to a hidden body's surface, m. */
export function labToleranceM(site: SiteDef): number {
  const widest = Math.max(span(site, 0), span(site, 1), span(site, 2));
  return Math.max(site.analysis.voxelM * 1.5, widest * 0.05);
}

/** The longest single exposure the store asks the engine for, days. */
export const MAX_RUN_DAYS = 365;
