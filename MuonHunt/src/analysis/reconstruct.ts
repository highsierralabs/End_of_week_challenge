// The 3D picture (plan T02, architecture 4): density difference per voxel of the site's analysis
// box, positive where the structure is emptier than known, and the strongest spot of each sign.
//
// What it can and cannot show. A detector measures directions, not distances: from one viewpoint
// an object comes out as a streak along the line of sight. Two or more well separated viewpoints
// fix the place; with two or three the picture stays blurred and stretched towards the detectors,
// and the density values are smaller than the true difference. Read it for where, not for how
// dense. A voxel that the counts do not tell apart from "no change" at the level of
// `GATE_SIGMA` is shown as no change, so that voxels seen by a few noisy lines, such as those
// at the edge of the box, cannot dominate the picture.
import { SIGNAL_SIGMA, type Body, type ReconResult, type SiteDef, type Vec3 } from '../contracts';
import type { FluxTable } from '../physics';
import { hypothesisTest, type DetectorData } from './hypothesis';
import { SIRT_DEFAULTS, solveSirt, type SirtOptions } from './sirt';
import { buildSystem, densityBounds, voxelCentre, type VoxelGrid } from './system';

/** Voxels seen worse than this (see `coverage`) are not offered as a spot. */
const MIN_PEAK_COVERAGE = 0.01;
/**
 * `coverage` is 1 for voxels seen at least as well as the median voxel in use, and falls with the
 * root of the information below that. The best seen voxel is always one beside a detector, where
 * all the lines run together, so it is no yardstick for the rest.
 */
export const FULL_COVERAGE_QUANTILE = 0.5;
/** Local maxima of each sign put to the test, and how far apart they must be, in voxels. */
const CANDIDATES = 6;
const SEPARATION = 4;
/** A spot's cluster: the connected voxels with at least this share of the candidate's value. */
const CLUSTER_SHARE = 0.5;
/** The core of a cluster: the connected voxels with this share of the peak. */
const CORE_SHARE = 0.8;
/** Ball radii tried when asking the counts whether a spot is real, in voxels. */
const TEST_RADII = [1, 2, 3];
/**
 * A spot is a place, and not just a direction, only where at least two detectors each see it alone
 * (by the test, at SEEN_SIGMA) from directions at least this many degrees apart: their lines
 * cross there. One detector measures a direction; the picture of what it sees is a streak along
 * the line of sight, of which every point fits as well as any other.
 */
export const MIN_PARALLAX_DEG = 8;
/**
 * What one detector's own counts must prefer the spot by to count as seeing it: half of
 * SIGNAL_SIGMA. This only has to keep out a detector that adds nothing (chance gives 2.5 sigma
 * for the best of a search less than 1 time in 100); the two together must reach SPOT_SIGMA.
 */
export const SEEN_SIGMA = SIGNAL_SIGMA / 2;

/**
 * Below this many sigma (of the voxel taken alone) the picture shows no change; above the second
 * it shows the full estimate; in between it fades in.
 */
export const GATE_SIGMA: readonly [number, number] = [4.5, 6.5];
/**
 * A connected group of voxels of one sign with fewer voxels than this is a speck, not a structure
 * at the resolution of the picture (a body worth finding spans many voxels, and the smoothing
 * spreads it over more), and is dropped.
 */
export const MIN_VOXELS = 6;

/**
 * What the counts must prefer a spot by, in sigma, for it to be offered. One more than
 * SIGNAL_SIGMA, because the best of many candidates and radii is taken. Measured on 1,920 spots of
 * runs with nothing hidden (8 setups): 31 reached 4 (at most 1 in 20 in one setup), none reached
 * 5; every body injected in the tests scored 30 or more.
 */
export const SPOT_SIGMA = SIGNAL_SIGMA + 1;

interface Spot { center: Vec3; value: number }

/** The picture, with how strongly the counts prefer the best spot of each sign (sigma, whether or
 *  not it reaches the bar for being offered) and whether it is a place; null where the picture has
 *  no spot of that sign. */
export interface ReconDetail extends ReconResult {
  voidSigma: number | null;
  denseSigma: number | null;
  /** whether the spot is a place (crossed by two views) and not just a direction */
  voidPlaced: boolean;
  densePlaced: boolean;
}

/** The value-weighted centre of the connected voxels with `share` of the seed's value. */
function clusterAround(grid: VoxelGrid, delta: Float64Array, seed: number, share: number = CLUSTER_SHARE): Spot {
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
      if (k >= 0 && !seen.has(k) && sign * delta[k]! >= share * sign * value) {
        seen.add(k);
        stack.push(k);
      }
    }
  }
  return { center: [sum[0] / weight, sum[1] / weight, sum[2] / weight], value };
}

/** Zero the connected groups (faces shared) of one sign that have fewer than MIN_VOXELS voxels. */
function dropSpecks(grid: VoxelGrid, delta: Float64Array): void {
  const [nx, ny, nz] = grid.dims;
  const seen = new Uint8Array(grid.count);
  for (let start = 0; start < grid.count; start++) {
    if (seen[start] || delta[start] === 0) continue;
    const sign = Math.sign(delta[start]!);
    const group = [start];
    seen[start] = 1;
    for (let h = 0; h < group.length; h++) {
      const j = group[h]!;
      const ix = j % nx;
      const iy = Math.floor(j / nx) % ny;
      const iz = Math.floor(j / (nx * ny));
      const near = [
        ix > 0 ? j - 1 : -1, ix < nx - 1 ? j + 1 : -1,
        iy > 0 ? j - nx : -1, iy < ny - 1 ? j + nx : -1,
        iz > 0 ? j - nx * ny : -1, iz < nz - 1 ? j + nx * ny : -1,
      ];
      for (const k of near) {
        if (k >= 0 && !seen[k] && Math.sign(delta[k]!) === sign) {
          seen[k] = 1;
          group.push(k);
        }
      }
    }
    if (group.length < MIN_VOXELS) for (const j of group) delta[j] = 0;
  }
}

/** The angle at a point between the directions to two detectors, degrees. */
function parallaxDeg(point: Vec3, a: Vec3, b: Vec3): number {
  const u = [a[0] - point[0], a[1] - point[1], a[2] - point[2]];
  const v = [b[0] - point[0], b[1] - point[1], b[2] - point[2]];
  const cos = (u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) / (Math.hypot(...u) * Math.hypot(...v) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

const apart = (grid: VoxelGrid, a: number, b: number): number => {
  const p = voxelCentre(grid, a);
  const q = voxelCentre(grid, b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / grid.voxelM;
};

/** The strongest voxels of one sign that are well apart from each other, strongest first. */
function candidates(grid: VoxelGrid, delta: Float64Array, coverage: Float32Array, sign: 1 | -1): number[] {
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
  return picked;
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
  const { voidSigma, denseSigma, voidPlaced, densePlaced, ...result } = detail;
  return {
    ...result,
    voidPeak: voidSigma !== null && voidSigma >= spotSigma && voidPlaced ? detail.voidPeak : null,
    densePeak: denseSigma !== null && denseSigma >= spotSigma && densePlaced ? detail.densePeak : null,
  };
}

export function reconstructDetailed(
  detectors: readonly DetectorData[],
  known: readonly Body[],
  box: SiteDef['analysis'],
  table: FluxTable,
  options: SirtOptions = SIRT_DEFAULTS,
  gate: readonly [number, number] = GATE_SIGMA,
): ReconDetail {
  const system = buildSystem(detectors, box, table);
  const { grid } = system;
  const used = new Uint8Array(grid.count);
  // what the rows say about each voxel taken alone: how well it is seen, and the sum of the data
  // it is in, over the root of that
  const information = new Float64Array(grid.count);
  const evidence = new Float64Array(grid.count);
  for (let i = 0; i < system.rows; i++) {
    for (let e = system.rowStart[i]!; e < system.rowStart[i + 1]!; e++) {
      const j = system.col[e]!;
      const l = system.length[e]!;
      used[j] = 1;
      information[j]! += system.weight[i]! * l * l;
      evidence[j]! += system.weight[i]! * l * system.data[i]!;
    }
  }
  const ranked = information.filter((x) => x > 0).sort();
  const full = ranked.length ? ranked[Math.floor(FULL_COVERAGE_QUANTILE * (ranked.length - 1))]! : 0;
  const coverage = new Float32Array(grid.count);
  if (full > 0) for (let j = 0; j < grid.count; j++) coverage[j] = Math.min(1, Math.sqrt(information[j]! / full));

  const { lower, upper } = densityBounds(grid, known);
  const solved = solveSirt(system, used, lower, upper, options);

  // A voxel is shown as it is estimated only to the degree that the counts, looked at for that
  // voxel alone, say it differs from no change, and in the same direction.
  const delta = new Float64Array(grid.count);
  const [low, high] = gate;
  for (let j = 0; j < grid.count; j++) {
    if (!(information[j]! > 0) || solved[j] === 0) continue;
    const z = evidence[j]! / Math.sqrt(information[j]!);
    if (Math.sign(z) !== Math.sign(solved[j]!)) continue;
    const share = Math.min(1, Math.max(0, (Math.abs(z) - low) / Math.max(high - low, 1e-9)));
    delta[j] = solved[j]! * share;
  }

  dropSpecks(grid, delta);

  // The iteration always has largest voxels, noise or not, and with few viewpoints the largest is
  // not always the right one. So the local maxima are put to the counts: the one they prefer most
  // is the spot, and it is offered only if they prefer a body there to nothing strongly enough.
  const peak = (sign: 1 | -1): { spot: Spot | null; sigma: number | null; placed: boolean } => {
    let best: Spot | null = null;
    let bestSigma = -Infinity;
    let bestRadius = 0;
    let bestSeed = -1;
    for (const seed of candidates(grid, delta, coverage, sign)) {
      const spot = clusterAround(grid, delta, seed);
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
          bestSeed = seed;
          bestRadius = r * grid.voxelM;
        }
      }
    }
    if (!best) return { spot: null, sigma: null, placed: false };
    // The centre of a cluster that depth information barely holds in place is dragged along its
    // stretch. Try its core and its peak voxel too, and keep the place the counts prefer.
    const choices: Vec3[] = [clusterAround(grid, delta, bestSeed, CORE_SHARE).center, voxelCentre(grid, bestSeed)];
    let centre = best.center;
    for (const c of choices) {
      for (const r of TEST_RADII) {
        const { sigma } = hypothesisTest(detectors, known, { center: c, radiusM: r * grid.voxelM, sign: sign > 0 ? 'void' : 'dense' }, table);
        if (sigma > bestSigma) {
          bestSigma = sigma;
          bestRadius = r * grid.voxelM;
          centre = c;
        }
      }
    }
    best = { ...best, center: centre };
    let placed = false;
    if (detectors.length > 1) {
      // which detectors, alone, see the body there, and how far apart are their views of it
      const seeing = detectors.filter((d) => hypothesisTest([d], known, { center: best!.center, radiusM: bestRadius, sign: sign > 0 ? 'void' : 'dense' }, table).sigma >= SEEN_SIGMA);
      for (let a = 0; a < seeing.length && !placed; a++) {
        for (let b = a + 1; b < seeing.length && !placed; b++) placed = parallaxDeg(best.center, seeing[a]!.geom.origin, seeing[b]!.geom.origin) >= MIN_PARALLAX_DEG;
      }
    }
    return { spot: { center: best.center, value: best.value }, sigma: bestSigma, placed };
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
    voidPlaced: up.placed,
    densePlaced: down.placed,
  };
}
