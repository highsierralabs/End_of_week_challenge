// The two live experiments of the Validation page (plan T08), run through the engine contract so
// the page can use the worker engine and the tests the local one.
//
//  - Recovery: a hidden ball of air, radius 5 m, in a limestone pyramid with two known rooms; the
//    spot of the 3D picture against the truth, from 1, 2 and 3 viewpoints, over many seeds.
//  - Nothing hidden: the same pyramid with no secret; how often chance alone gives a 4 sigma blip
//    in a radiograph and a 5 sigma spot in the 3D picture.
//
// The site and the telescopes are those of tests/analysis/fixtures.ts (plan T02), copied here
// because source files do not import from tests.
import { triangulate, voxelCentre } from '../analysis';
import { type Body, type Engine, type Placement, type ReconResult, type SiteDef, type Vec3 } from '../contracts';
import { detectorOrigin, distance, dot, normalize, sub } from '../geometry';
import { median, wilson } from './stats';

export const DAYS = 60;

export const TEST_PYRAMID: SiteDef = {
  id: 'pyramid',
  name: 'Test pyramid',
  blurb: 'A limestone pyramid with two known rooms, as in the engine tests.',
  altitudeM: 60,
  known: [
    { id: 'pyramid', material: 'limestone', shape: { kind: 'pyramid', base: [0, 0, 0], halfWidth: 115, height: 139 } },
    { id: 'lower', material: 'air', shape: { kind: 'box', center: [0, 24, 0], size: [5, 6, 6] } },
    { id: 'upper', material: 'air', shape: { kind: 'box', center: [-10, 46, 8], size: [10, 6, 5] } },
  ],
  pads: [],
  analysis: { min: [-45, 10, -45], max: [45, 100, 45], voxelM: 3 },
  view: { target: [0, 40, 0], distance: 300, azimuthDeg: 45, elevationDeg: 20 },
};

export const VOID_CENTER: Vec3 = [6, 62, 4];
export const VOID_RADIUS_M = 5;

export const HIDDEN_VOID: Body = {
  id: 'hidden',
  material: 'air',
  shape: { kind: 'ellipsoid', center: VOID_CENTER, radii: [VOID_RADIUS_M, VOID_RADIUS_M, VOID_RADIUS_M] },
};

const telescope = (id: string, position: Vec3): Placement => ({
  id, padId: null, position, azimuthDeg: 90, tiltDeg: 0, size: 'large',
});

/** Three 2 m telescopes looking straight up from inside the pyramid; the first k are used. */
export const VIEWPOINTS: readonly Placement[] = [
  telescope('west', [-12, 21, 0]),
  telescope('east', [14, 21, 10]),
  telescope('north', [0, 12, -22]),
];

export interface RunResult {
  seed: number;
  viewpoints: number;
  hidden: boolean;
  /** radiograph regions at or beyond the signal threshold (4 sigma), over all telescopes */
  blips: number;
  /** the largest |smoothed sigma| in any bin of any radiograph */
  maxSigma: number;
  /** a 3D spot of either sign was offered: the analysis wants the counts to prefer it by 5 sigma and at least two telescopes, 8 degrees apart, to see it */
  spot: boolean;
  /** distance of the emptier spot from the center of the hidden ball, m; null if none */
  spotM: number | null;
  /** where the strongest sight lines cross, distance from the center of the ball, m; null if they do not */
  crossingM: number | null;
  /** how far the bright voxels (above half the strongest) run along the line of sight to the ball from the first telescope, m; null with no bright voxel */
  streakLengthM: number | null;
  /** distance of the strongest voxel of the picture from that line of sight, m; null with no bright voxel */
  streakOffsetM: number | null;
}

/**
 * What a picture with no spot shows: the voxels brighter than half the strongest, along the line of
 * sight from the first telescope to the center of the ball, and how far the strongest voxel is off it.
 */
export function streakOf(recon: ReconResult): { lengthM: number; offsetM: number } | null {
  let top = -1;
  let max = 0;
  for (let j = 0; j < recon.delta.length; j++) {
    if (recon.delta[j]! > max) {
      max = recon.delta[j]!;
      top = j;
    }
  }
  if (top < 0) return null;
  const grid = { min: recon.min, dims: recon.dims, voxelM: recon.voxelM, count: recon.delta.length };
  const origin = detectorOrigin(VIEWPOINTS[0]!);
  const dir = normalize(sub(VOID_CENTER, origin));
  const off = (p: Vec3): number => {
    const rel = sub(p, origin);
    const t = dot(rel, dir);
    return Math.hypot(rel[0] - t * dir[0], rel[1] - t * dir[1], rel[2] - t * dir[2]);
  };
  let near = Infinity;
  let far = -Infinity;
  for (let j = 0; j < recon.delta.length; j++) {
    if (recon.delta[j]! < 0.5 * max) continue;
    const t = dot(sub(voxelCentre(grid, j), origin), dir);
    near = Math.min(near, t);
    far = Math.max(far, t);
  }
  return { lengthM: far - near, offsetM: off(voxelCentre(grid, top)) };
}

/**
 * One experiment: configure, place, expose, reconstruct. `pause` is awaited between the steps: an
 * engine on the page's own thread passes a function that lets the browser draw and answer input,
 * so no stretch of work runs for more than a few tenths of a second; a worker engine needs none.
 */
export async function runOnce(
  engine: Engine,
  options: { seed: number; viewpoints: number; hidden: boolean; days?: number; pause?: () => Promise<void> },
): Promise<RunResult> {
  const { seed, viewpoints, hidden, days = DAYS, pause } = options;
  await engine.configure({ site: TEST_PYRAMID, secrets: hidden ? [HIDDEN_VOID] : [], seed, weather: true, barometer: true });
  await pause?.();
  await engine.setPlacements(VIEWPOINTS.slice(0, viewpoints).map((p) => ({ ...p })));
  await pause?.();
  const state = await engine.expose(days);
  await pause?.();
  const recon = await engine.reconstruct();

  let maxSigma = 0;
  for (const image of state.images) for (const s of image.sigma) maxSigma = Math.max(maxSigma, Math.abs(s));

  const best = new Map<string, (typeof state.peaks)[number]>();
  for (const peak of state.peaks) if (peak.sign === 1 && !best.has(peak.detectorId)) best.set(peak.detectorId, peak);
  const crossing = hidden && best.size >= 2 ? triangulate([...best.values()]) : null;
  const streak = hidden ? streakOf(recon) : null;

  return {
    seed,
    viewpoints,
    hidden,
    blips: state.peaks.length,
    maxSigma,
    spot: recon.voidPeak !== null || recon.densePeak !== null,
    spotM: recon.voidPeak ? distance(recon.voidPeak.center, VOID_CENTER) : null,
    crossingM: crossing ? distance(crossing.point, VOID_CENTER) : null,
    streakLengthM: streak ? streak.lengthM : null,
    streakOffsetM: streak ? streak.offsetM : null,
  };
}

export interface RecoverySummary {
  viewpoints: number;
  runs: number;
  /** runs with a 3D spot of the emptier kind */
  withSpot: number;
  /** runs with the spot within the ball's radius of its center */
  inside: number;
  medianM: number;
  worstM: number;
  /** runs whose sight lines crossed */
  withCrossing: number;
  crossingMedianM: number;
  spotsM: number[];
  /** the median, over runs, of the streak's length and of the strongest voxel's offset from the line of sight, m */
  streakLengthMedianM: number;
  streakOffsetMedianM: number;
}

export function summarizeRecovery(results: readonly RunResult[]): RecoverySummary {
  const spots = results.filter((r) => r.spotM !== null).map((r) => r.spotM!);
  const crossings = results.filter((r) => r.crossingM !== null).map((r) => r.crossingM!);
  return {
    viewpoints: results[0]?.viewpoints ?? 0,
    runs: results.length,
    withSpot: spots.length,
    inside: spots.filter((m) => m <= VOID_RADIUS_M).length,
    medianM: median(spots),
    worstM: spots.length ? Math.max(...spots) : NaN,
    withCrossing: crossings.length,
    crossingMedianM: median(crossings),
    spotsM: spots,
    streakLengthMedianM: median(results.filter((r) => r.streakLengthM !== null).map((r) => r.streakLengthM!)),
    streakOffsetMedianM: median(results.filter((r) => r.streakOffsetM !== null).map((r) => r.streakOffsetM!)),
  };
}

export interface NullSummary {
  runs: number;
  withBlip: number;
  withSpot: number;
  worstSigma: number;
  blipRate: { low: number; high: number };
  spotRate: { low: number; high: number };
}

export function summarizeNull(results: readonly RunResult[]): NullSummary {
  const withBlip = results.filter((r) => r.blips > 0).length;
  const withSpot = results.filter((r) => r.spot).length;
  return {
    runs: results.length,
    withBlip,
    withSpot,
    worstSigma: results.reduce((m, r) => Math.max(m, r.maxSigma), 0),
    blipRate: wilson(withBlip, results.length),
    spotRate: wilson(withSpot, results.length),
  };
}
