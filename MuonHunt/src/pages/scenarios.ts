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
import { median, upperBoundNoEvents, wilson } from './stats';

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
  /** the offered spot is of the emptier (void) kind, and the dense kind */
  voidSpot: boolean;
  denseSpot: boolean;
  /** distance of the emptier spot from the center of the hidden ball, m; null if there is none */
  spotM: number | null;
  /** where the strongest sight lines cross: distance of the fitted crossing point from the center of the ball, m; null if they do not cross */
  crossingM: number | null;
  /** the root mean square distance of those sight lines from the crossing point (their closest approach), m */
  crossingRmsM: number | null;
  /** how far all the voxels above half the strongest, projected on the line of sight to the ball from the first telescope, extend, m; null with no bright voxel */
  extentM: number | null;
  /** distance of the strongest voxel of the picture from that line of sight, m; null with no bright voxel */
  offsetM: number | null;
  /** how many voxels are above half the strongest */
  brightVoxels: number;
}

/**
 * What a picture shows besides a spot: the voxels brighter than half the strongest, projected on
 * the line of sight from the first telescope to the center of the ball (their extent along it, which
 * counts every such voxel, connected or not), and how far the strongest voxel is off that line.
 */
export function streakOf(recon: ReconResult): { extentM: number; offsetM: number; voxels: number } | null {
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
  let voxels = 0;
  for (let j = 0; j < recon.delta.length; j++) {
    if (recon.delta[j]! < 0.5 * max) continue;
    voxels++;
    const t = dot(sub(voxelCentre(grid, j), origin), dir);
    near = Math.min(near, t);
    far = Math.max(far, t);
  }
  return { extentM: far - near, offsetM: off(voxelCentre(grid, top)), voxels };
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
    voidSpot: recon.voidPeak !== null,
    denseSpot: recon.densePeak !== null,
    spotM: recon.voidPeak ? distance(recon.voidPeak.center, VOID_CENTER) : null,
    crossingM: crossing ? distance(crossing.point, VOID_CENTER) : null,
    crossingRmsM: crossing ? crossing.rmsM : null,
    extentM: streak ? streak.extentM : null,
    offsetM: streak ? streak.offsetM : null,
    brightVoxels: streak ? streak.voxels : 0,
  };
}

export interface RecoverySummary {
  viewpoints: number;
  runs: number;
  /** runs in which an emptier (void) spot was offered: the medians below are over these runs only */
  withSpot: number;
  /** runs in which a dense spot was offered (there is no dense body to find) */
  denseSpots: number;
  /** runs with no spot of either kind, and of those, with bright voxels (a streak) and without (an empty reconstruction) */
  noSpot: number;
  streakRuns: number;
  emptyRuns: number;
  /** runs with the void spot within the ball's radius of its center, and the nominal 95 % lower bound on that share of runs */
  inside: number;
  insideLowerBound: number;
  medianM: number;
  worstM: number;
  /** runs whose strongest sight lines crossed; the median distance of the crossing point from the center; the median closest-approach residual */
  withCrossing: number;
  crossingMedianM: number;
  crossingRmsMedianM: number;
  spotsM: number[];
  /** over the runs with no spot and bright voxels: the median projected extent along the line of sight and offset of the strongest voxel, m */
  extentMedianM: number;
  offsetMedianM: number;
}

export function summarizeRecovery(results: readonly RunResult[]): RecoverySummary {
  const spots = results.filter((r) => r.spotM !== null).map((r) => r.spotM!);
  const crossings = results.filter((r) => r.crossingM !== null);
  const none = results.filter((r) => !r.spot);
  const streaks = none.filter((r) => r.extentM !== null && r.offsetM !== null);
  const inside = spots.filter((m) => m <= VOID_RADIUS_M).length;
  return {
    viewpoints: results[0]?.viewpoints ?? 0,
    runs: results.length,
    withSpot: spots.length,
    denseSpots: results.filter((r) => r.denseSpot).length,
    noSpot: none.length,
    streakRuns: streaks.length,
    emptyRuns: none.length - streaks.length,
    inside,
    insideLowerBound: results.length ? wilson(inside, results.length).low : 0,
    medianM: median(spots),
    worstM: spots.length ? Math.max(...spots) : NaN,
    withCrossing: crossings.length,
    crossingMedianM: median(crossings.map((r) => r.crossingM!)),
    crossingRmsMedianM: median(crossings.map((r) => r.crossingRmsM!)),
    spotsM: spots,
    extentMedianM: median(streaks.map((r) => r.extentM!)),
    offsetMedianM: median(streaks.map((r) => r.offsetM!)),
  };
}

export interface NullSummary {
  runs: number;
  withBlip: number;
  withSpot: number;
  worstSigma: number;
  /** Wilson score intervals, nominal 95 %, for a number of runs fixed in advance */
  blipRate: { low: number; high: number };
  spotRate: { low: number; high: number };
  /** with no spot in any run: the exact one-sided 95 % upper bound on the rate of a spot, 1 - 0.05^(1/n); else null */
  spotZeroBound: number | null;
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
    spotZeroBound: withSpot === 0 && results.length > 0 ? upperBoundNoEvents(results.length) : null,
  };
}
