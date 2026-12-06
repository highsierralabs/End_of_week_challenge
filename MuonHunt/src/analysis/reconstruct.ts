// The 3D picture (plan T02, architecture 4): density difference per voxel of the site's analysis
// box, positive where the structure is emptier than known, and the strongest spot of each sign.
//
// What it can and cannot show. A detector measures directions, not distances: from one viewpoint
// an object comes out as a streak along the line of sight, and the strongest voxel may lie anywhere
// on it. Two or more well separated viewpoints fix the place; with two or three the picture stays
// blurred and stretched towards the detectors, and the density values are smaller than the true
// difference. Read it for where, not for how dense.
import { SIGNAL_SIGMA, type Body, type ReconResult, type SiteDef, type Vec3 } from '../contracts';
import type { FluxTable } from '../physics';
import { hypothesisTest, type DetectorData } from './hypothesis';
import { SIRT_DEFAULTS, solveSirt, type SirtOptions } from './sirt';
import { buildSystem, densityBounds, voxelCentre, type VoxelGrid } from './system';

/** Voxels seen worse than this (see `coverage`) are not offered as a spot. */
const MIN_PEAK_COVERAGE = 0.01;
/** `coverage` is 1 for voxels seen at least as well as this share of the voxels in use. A single
 *  voxel right beside a detector is seen far better than any other and would dwarf the rest. */
const FULL_COVERAGE_QUANTILE = 0.98;
/** Local maxima of each sign put to the test, and how far apart they must be, in voxels. */
const CANDIDATES = 6;
const SEPARATION = 4;
/** A spot's cluster: neighbors within this many voxels with at least this share of its value. */
const CLUSTER_REACH = 4;
const CLUSTER_SHARE = 0.6;
/** Ball radii tried when asking the counts whether a spot is real, in voxels. */
const TEST_RADII = [1, 2, 3];
/**
 * What the counts must prefer a spot by, in sigma, for it to be offered. One more than
 * SIGNAL_SIGMA, because the best of many candidates and radii is taken. Measured on 1,920 spots of
 * runs with nothing hidden (8 setups): 31 reached 4 (at most 1 in 20 in one setup), none reached
 * 5; every body injected in the tests scored 30 or more.
 */
export const SPOT_SIGMA = SIGNAL_SIGMA + 1;

interface Spot { center: Vec3; value: number }

/** The picture, with how strongly the counts prefer the best spot of each sign (sigma, whether or
 *  not it reaches the bar for being offered); null where the picture has no spot of that sign. */
export interface ReconDetail extends ReconResult {
  voidSigma: number | null;
  denseSigma: number | null;
}

const apart = (grid: VoxelGrid, a: number, b: number): number => {
  const p = voxelCentre(grid, a);
  const q = voxelCentre(grid, b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / grid.voxelM;
};

/** The value-weighted centre of the connected cluster around one voxel. */
function clusterAround(grid: VoxelGrid, delta: Float64Array, seed: number): Spot {
  const value = delta[seed]!;
  const sign = Math.sign(value);
  const [nx, ny, nz] = grid.dims;
  const seen = new Set([seed]);
  const stack = [seed];
  const sum: Vec3 = [0, 0, 0];
  let weight = 0;
  while (stack.length) {
    const j = stack.pop()!;
    const p = voxelCentre(grid, j);
    const w = delta[j]! * delta[j]!;
    sum[0] += w * p[0];
    sum[1] += w * p[1];
    sum[2] += w * p[2];
    weight += w;
    const ix = j % nx;
    const iy = Math.floor(j / nx) % ny;
    const iz = Math.floor(j / (nx * ny));
    const near = [
      ix > 0 ? j - 1 : -1, ix < nx - 1 ? j + 1 : -1,
      iy > 0 ? j - nx : -1, iy < ny - 1 ? j + nx : -1,
      iz > 0 ? j - nx * ny : -1, iz < nz - 1 ? j + nx * ny : -1,
    ];
    for (const k of near) {
      if (k >= 0 && !seen.has(k) && sign * delta[k]! >= CLUSTER_SHARE * sign * value && apart(grid, seed, k) <= CLUSTER_REACH) {
        seen.add(k);
        stack.push(k);
      }
    }
  }
  return { center: [sum[0] / weight, sum[1] / weight, sum[2] / weight], value };
}

/** The strongest voxels of one sign that are well apart from each other, strongest first. */
function candidates(grid: VoxelGrid, delta: Float64Array, coverage: Float32Array, sign: 1 | -1): Spot[] {
  const order: number[] = [];
  for (let j = 0; j < grid.count; j++) {
    if (coverage[j]! >= MIN_PEAK_COVERAGE && sign * delta[j]! > 1e-9) order.push(j);
  }
  order.sort((a, b) => sign * (delta[b]! - delta[a]!));
  const picked: number[] = [];
  for (const j of order) {
    if (picked.every((k) => apart(grid, j, k) > SEPARATION)) picked.push(j);
    if (picked.length === CANDIDATES) break;
  }
  return picked.map((j) => clusterAround(grid, delta, j));
}

/** The 3D picture and its spots. A spot is offered only when `spotSigma` is reached. */
export function reconstruct(
  detectors: readonly DetectorData[],
  known: readonly Body[],
  box: SiteDef['analysis'],
  table: FluxTable,
  options: SirtOptions = SIRT_DEFAULTS,
  spotSigma: number = SPOT_SIGMA,
): ReconResult {
  const detail = reconstructDetailed(detectors, known, box, table, options);
  const { voidSigma, denseSigma, ...result } = detail;
  return {
    ...result,
    voidPeak: voidSigma !== null && voidSigma >= spotSigma ? detail.voidPeak : null,
    densePeak: denseSigma !== null && denseSigma >= spotSigma ? detail.densePeak : null,
  };
}

export function reconstructDetailed(
  detectors: readonly DetectorData[],
  known: readonly Body[],
  box: SiteDef['analysis'],
  table: FluxTable,
  options: SirtOptions = SIRT_DEFAULTS,
): ReconDetail {
  const system = buildSystem(detectors, known, box, table);
  const { grid } = system;
  const used = new Uint8Array(grid.count);
  const information = new Float64Array(grid.count);
  for (let i = 0; i < system.rows; i++) {
    for (let e = system.rowStart[i]!; e < system.rowStart[i + 1]!; e++) {
      const j = system.col[e]!;
      used[j] = 1;
      information[j]! += system.weight[i]! * system.length[e]! * system.length[e]!;
    }
  }
  const ranked = information.filter((x) => x > 0).sort();
  const full = ranked.length ? ranked[Math.floor(FULL_COVERAGE_QUANTILE * (ranked.length - 1))]! : 0;
  const coverage = new Float32Array(grid.count);
  if (full > 0) for (let j = 0; j < grid.count; j++) coverage[j] = Math.min(1, Math.sqrt(information[j]! / full));

  const { lower, upper } = densityBounds(grid, known, used);
  const delta = solveSirt(system, used, lower, upper, options);

  // The iteration always has largest voxels, noise or not, and with few viewpoints the largest is
  // not always the right one. So the local maxima are put to the counts: the one they prefer most
  // is the spot, and it is offered only if they prefer a body there to nothing strongly enough.
  const peak = (sign: 1 | -1): { spot: Spot | null; sigma: number | null } => {
    let best: Spot | null = null;
    let bestSigma = -Infinity;
    for (const spot of candidates(grid, delta, coverage, sign)) {
      for (const r of TEST_RADII) {
        const { sigma } = hypothesisTest(
          detectors,
          known,
          { center: spot.center, radiusM: r * grid.voxelM, sign: sign > 0 ? 'void' : 'dense' },
          table,
        );
        if (sigma > bestSigma) {
          bestSigma = sigma;
          best = spot;
        }
      }
    }
    return { spot: best, sigma: best ? bestSigma : null };
  };
  const up = peak(1);
  const down = peak(-1);

  return {
    min: [grid.min[0], grid.min[1], grid.min[2]],
    dims: [grid.dims[0], grid.dims[1], grid.dims[2]],
    voxelM: grid.voxelM,
    delta: Float32Array.from(delta),
    coverage,
    voidPeak: up.spot,
    densePeak: down.spot,
    voidSigma: up.sigma,
    denseSigma: down.sigma,
  };
}
