// The linear system of the 3D picture (plan T02, architecture 4). For every bin with something to
// say: how much thicker or thinner the rock is than the reference (from the counts), how well that
// is known, and how long the bin's lines run through each voxel of the analysis box:
//   dX_i = sum_j L_ij d_rho_j,   dX positive = less matter, d_rho positive = emptier.
//
// The lines of a bin do not all matter alike. A line's muons change in number by dN/dX per g/cm^2
// of rock more or less on it, and that is zero for a line through less than MIN_DETECTABLE_OPACITY
// of rock: such a line cannot show a change, however many muons it carries. So the lines are
// weighted by dN/dX, and the row is scaled so that it is the exact first-order change of the
// thickness read back from the bin's total.
import { DAY_S, MATERIALS, type Body, type SiteDef, type Vec3 } from '../contracts';
import { raySegments } from '../geometry';
import { MIN_DETECTABLE_OPACITY, type FluxTable } from '../physics';
import type { DetectorData } from './hypothesis';
import { signedDeviance } from './significance';

/** A bin enters only when at least this many muons are expected in it. */
export const MIN_EXPECTED_COUNTS = 10;
/** Rows with fewer expected counts than this have the skewed tail the next comment describes. */
const SKEWED_BELOW = 100;
/** Thinner than this multiple of the threshold opacity, a count says nothing about "emptier". */
const MIN_SENSITIVE = 1.2;
/** Such a thin bin still enters when its counts fall this many sigma short: something dense. */
const THIN_DEFICIT_SIGMA = 3;

export interface VoxelGrid {
  min: Vec3;
  /** the true upper corner of the box; the last voxel of an axis may stick out past it */
  max: Vec3;
  dims: Vec3;
  voxelM: number;
  count: number;
}

export interface LinearSystem {
  grid: VoxelGrid;
  rows: number;
  /** row i holds entries rowStart[i] .. rowStart[i + 1] */
  rowStart: Int32Array;
  col: Int32Array;
  /** path length in the voxel, cm, scaled as the text above says */
  length: Float32Array;
  /** dX_i, g/cm^2 */
  data: Float64Array;
  /** 1 / variance of dX_i */
  weight: Float64Array;
}

export function voxelGrid(box: SiteDef['analysis']): VoxelGrid {
  const dims = [0, 1, 2].map((i) => Math.max(1, Math.ceil((box.max[i]! - box.min[i]!) / box.voxelM - 1e-6))) as Vec3;
  return {
    min: [box.min[0], box.min[1], box.min[2]],
    max: [box.max[0], box.max[1], box.max[2]],
    dims,
    voxelM: box.voxelM,
    count: dims[0] * dims[1] * dims[2],
  };
}

export function voxelCentre(grid: Pick<VoxelGrid, 'min' | 'dims' | 'voxelM'>, index: number): Vec3 {
  const [nx, ny] = grid.dims;
  const ix = index % nx;
  const iy = Math.floor(index / nx) % ny;
  const iz = Math.floor(index / (nx * ny));
  return [
    grid.min[0] + (ix + 0.5) * grid.voxelM,
    grid.min[1] + (iy + 0.5) * grid.voxelM,
    grid.min[2] + (iz + 0.5) * grid.voxelM,
  ];
}

/** Amanatides and Woo's voxel walk over the part of a ray inside the box (and in [t0, t1]). */
export function walkVoxels(grid: VoxelGrid, o: Vec3, d: Vec3, t0: number, t1: number, add: (voxel: number, metres: number) => void): void {
  const h = grid.voxelM;
  for (let axis = 0; axis < 3; axis++) {
    const lo = grid.min[axis]!;
    const hi = grid.max[axis]!;
    if (Math.abs(d[axis]!) < 1e-12) {
      if (o[axis]! < lo || o[axis]! > hi) return;
      continue;
    }
    const a = (lo - o[axis]!) / d[axis]!;
    const b = (hi - o[axis]!) / d[axis]!;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (!(t1 - t0 > 1e-9)) return;
  const cell = [0, 0, 0];
  const step = [0, 0, 0];
  const next = [Infinity, Infinity, Infinity];
  const delta = [Infinity, Infinity, Infinity];
  for (let axis = 0; axis < 3; axis++) {
    const at = o[axis]! + (t0 + 1e-9) * d[axis]! - grid.min[axis]!;
    cell[axis] = Math.min(grid.dims[axis]! - 1, Math.max(0, Math.floor(at / h)));
    if (Math.abs(d[axis]!) < 1e-12) continue;
    step[axis] = d[axis]! > 0 ? 1 : -1;
    const wall = grid.min[axis]! + (cell[axis]! + (d[axis]! > 0 ? 1 : 0)) * h;
    next[axis] = (wall - o[axis]!) / d[axis]!;
    delta[axis] = h / Math.abs(d[axis]!);
  }
  const [nx, ny] = grid.dims;
  let t = t0;
  for (;;) {
    const axis = next[0]! < next[1]! ? (next[0]! < next[2]! ? 0 : 2) : next[1]! < next[2]! ? 1 : 2;
    const end = Math.min(next[axis]!, t1);
    if (end > t) add(cell[0]! + nx * (cell[1]! + ny * cell[2]!), end - t);
    if (next[axis]! >= t1) return;
    t = Math.max(t, end);
    cell[axis]! += step[axis]!;
    if (cell[axis]! < 0 || cell[axis]! >= grid.dims[axis]!) return;
    next[axis]! += delta[axis]!;
  }
}

/**
 * The mean density of the model over each voxel, g/cm^3 (open space counts as zero), found by
 * adding up the overlap of every material segment of a grid of vertical lines with every voxel it
 * crosses: nothing is missed for being thinner than a sample spacing.
 */
export function meanDensity(grid: VoxelGrid, known: readonly Body[], samples = 3): Float64Array {
  const [nx, ny, nz] = grid.dims;
  const h = grid.voxelM;
  const mass = new Float64Array(grid.count);
  const up: Vec3 = [0, 1, 0];
  const o: Vec3 = [0, grid.min[1], 0];
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      for (let a = 0; a < samples; a++) {
        for (let c = 0; c < samples; c++) {
          o[0] = grid.min[0] + (ix + (a + 0.5) / samples) * h;
          o[2] = grid.min[2] + (iz + (c + 0.5) / samples) * h;
          for (const { t0, t1, body } of raySegments(o, up, known)) {
            const rho = MATERIALS[body.material].density;
            const first = Math.floor(t0 / h);
            const last = Math.min(ny - 1, Math.floor((t1 - 1e-12) / h));
            for (let iy = Math.max(0, first); iy <= last; iy++) {
              const overlap = Math.min(t1, (iy + 1) * h) - Math.max(t0, iy * h);
              if (overlap > 0) mass[ix + nx * (iy + ny * iz)]! += rho * overlap;
            }
          }
        }
      }
    }
  }
  const out = new Float64Array(grid.count);
  for (let j = 0; j < grid.count; j++) out[j] = mass[j]! / (samples * samples * h);
  return out;
}

/**
 * The bounds of d_rho per voxel: the matter in it can be emptied (to air), or what is there be
 * replaced by something up to the densest material of the contract. So open space can be filled
 * with something dense but not be emptier than it is.
 */
export function densityBounds(grid: VoxelGrid, known: readonly Body[]): { lower: Float32Array; upper: Float32Array } {
  const densest = Math.max(...Object.values(MATERIALS).map((m) => m.density));
  const rho = meanDensity(grid, known);
  const lower = new Float32Array(grid.count);
  const upper = new Float32Array(grid.count);
  for (let j = 0; j < grid.count; j++) {
    upper[j] = Math.max(0, rho[j]! - MATERIALS.air.density);
    lower[j] = Math.min(0, rho[j]! - densest);
  }
  return { lower, upper };
}

export function buildSystem(
  detectors: readonly DetectorData[],
  box: SiteDef['analysis'],
  table: FluxTable,
): LinearSystem {
  const grid = voxelGrid(box);
  const scratch = new Float64Array(grid.count);
  const touched: number[] = [];
  const rowStart: number[] = [0];
  let col = new Int32Array(1 << 18);
  let len = new Float32Array(1 << 18);
  let used = 0;
  const data: number[] = [];
  const weight: number[] = [];
  const threshold = MIN_DETECTABLE_OPACITY * MIN_SENSITIVE;

  for (const { geom, reference, counts, expected } of detectors) {
    const per = geom.raysPerBin;
    for (let bin = 0; bin < geom.bins * geom.bins; bin++) {
      const mu = expected[bin]!;
      const rate = reference.rate[bin]!;
      const seen = geom.visibleAcceptance[bin]!;
      const cos = geom.cosVisible[bin]!;
      if (!(mu >= MIN_EXPECTED_COUNTS) || !(rate > 0) || !(seen > 0)) continue;
      // Both thicknesses are read from the flux table in the same way, so that counts as expected
      // give exactly zero.
      const intensity = rate / (seen * DAY_S);
      const before = table.opacityFor(cos, intensity);
      const after = table.opacityFor(cos, (intensity * Math.max(0.5, counts[bin]!)) / mu);
      let sensitivity = 0;
      for (let s = 0; s < per; s++) sensitivity += reference.raySens[bin * per + s]!;
      const slope = -table.dLnFluxDOpacity(cos, before);

      // the coefficient of each sample in the row, and the thickness change and its slope
      let sampleWeight: (k: number) => number;
      let change: number;
      let sigmaSlope: number;
      if (before > threshold && sensitivity > 0 && slope > 0) {
        // thickness read from the total = (rate change) / (rate change per g/cm^2 of the total)
        const perGramTotal = rate * slope;
        sampleWeight = (k) => reference.raySens[k]! / perGramTotal;
        change = before - after;
        sigmaSlope = slope;
      } else {
        // Below the momentum threshold the thickness does not show in the counts; only a clear
        // shortfall says that something here is thicker than the threshold. The samples are then
        // weighted by their muons, as a thickness to be found.
        if (!((counts[bin]! - mu) / Math.sqrt(mu) < -THIN_DEFICIT_SIGMA) || !(after > threshold)) continue;
        sigmaSlope = -table.dLnFluxDOpacity(cos, after);
        if (!(sigmaSlope > 0)) continue;
        sampleWeight = (k) => reference.rayRate[k]! / rate;
        change = reference.opacity[bin]! - after;
      }

      touched.length = 0;
      for (let s = 0; s < per; s++) {
        const k = bin * per + s;
        const share = sampleWeight(k);
        if (!(share > 0)) continue;
        const ray = geom.rays[k]!;
        walkVoxels(grid, ray.origin, ray.dir, 0, Infinity, (voxel, metres) => {
          if (scratch[voxel] === 0) touched.push(voxel);
          scratch[voxel]! += share * metres * 100;
        });
      }
      if (touched.length === 0) continue;
      if (used + touched.length > col.length) {
        const size = 2 * (used + touched.length);
        const biggerCol = new Int32Array(size);
        biggerCol.set(col);
        col = biggerCol;
        const biggerLen = new Float32Array(size);
        biggerLen.set(len);
        len = biggerLen;
      }
      for (const voxel of touched) {
        col[used] = voxel;
        len[used] = scratch[voxel]!;
        scratch[voxel] = 0;
        used++;
      }
      rowStart.push(used);
      const sigma = 1 / (sigmaSlope * Math.sqrt(mu));
      let value = change;
      if (mu < SKEWED_BELOW) {
        // With few counts the thickness read from the ratio of counts to expected has a long tail
        // to the thick side (a shortfall of 3 sigma in the counts reads as 7 sigma of thickness).
        // The change is held to what the Poisson deviance of the counts allows.
        const z = Math.abs(signedDeviance(counts[bin]!, mu));
        value = Math.sign(change) * Math.min(Math.abs(change), z * sigma);
      }
      data.push(value);
      weight.push(1 / (sigma * sigma));
    }
  }
  return {
    grid,
    rows: data.length,
    rowStart: Int32Array.from(rowStart),
    col: col.slice(0, used),
    length: len.slice(0, used),
    data: Float64Array.from(data),
    weight: Float64Array.from(weight),
  };
}
