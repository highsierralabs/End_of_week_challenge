// The linear system of the 3D picture (plan T02, architecture 4). For every bin with something to
// say: how much thicker or thinner the rock is than the reference (from the counts), how well that
// is known, and how long the bin's lines run through each voxel of the analysis box:
//   dX_i = sum_j L_ij d_rho_j,   dX positive = less matter, d_rho positive = emptier.
import { DAY_S, MATERIALS, type Body, type SiteDef, type Vec3 } from '../contracts';
import { raySegments } from '../geometry';
import { HORIZON_COS, MIN_DETECTABLE_OPACITY, type FluxTable } from '../physics';
import type { DetectorData } from './hypothesis';

/** A bin enters only when at least this many muons are expected in it. */
export const MIN_EXPECTED_COUNTS = 10;
/** Thinner than this multiple of the threshold opacity, a count says nothing about "emptier". */
const MIN_SENSITIVE = 1.2;
/** Such a thin bin still enters when its counts fall this many sigma short: something dense. */
const THIN_DEFICIT_SIGMA = 3;

export interface VoxelGrid {
  min: Vec3;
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
  /** path length in the voxel, cm */
  length: Float32Array;
  /** dX_i, g/cm^2 */
  data: Float64Array;
  /** 1 / variance of dX_i */
  weight: Float64Array;
}

export function voxelGrid(box: SiteDef['analysis']): VoxelGrid {
  const dims = [0, 1, 2].map((i) => Math.max(1, Math.ceil((box.max[i]! - box.min[i]!) / box.voxelM - 1e-6))) as Vec3;
  return { min: [box.min[0], box.min[1], box.min[2]], dims, voxelM: box.voxelM, count: dims[0] * dims[1] * dims[2] };
}

export function voxelCentre(grid: VoxelGrid, index: number): Vec3 {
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

/** Amanatides and Woo's voxel walk over the part [t0, t1] of a ray that lies in the grid. */
function walkVoxels(grid: VoxelGrid, o: Vec3, d: Vec3, t0: number, t1: number, add: (voxel: number, metres: number) => void): void {
  const h = grid.voxelM;
  for (let axis = 0; axis < 3; axis++) {
    const lo = grid.min[axis]!;
    const hi = lo + grid.dims[axis]! * h;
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

/** The bounds of d_rho per voxel: the matter in it can be emptied, or replaced by something up to
 *  the densest material of the contract. Voxels with no matter of the model are held at zero. */
export function densityBounds(grid: VoxelGrid, known: readonly Body[], used: Uint8Array): { lower: Float32Array; upper: Float32Array } {
  const densest = Math.max(...Object.values(MATERIALS).map((m) => m.density));
  const lower = new Float32Array(grid.count);
  const upper = new Float32Array(grid.count);
  // Sample points of each voxel against the model: walk the bodies once, last one winning.
  const n = 3;
  const [nx, ny] = grid.dims;
  const o: Vec3 = [0, 0, 0];
  const up: Vec3 = [0, 1, 0];
  const sum = new Float64Array(grid.count);
  const hits = new Int32Array(grid.count);
  for (let iz = 0; iz < grid.dims[2]; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      for (let a = 0; a < n; a++) {
        for (let c = 0; c < n; c++) {
          // one vertical line gives all the sample heights of a column of voxels
          o[0] = grid.min[0] + (ix + (a + 0.5) / n) * grid.voxelM;
          o[1] = grid.min[1];
          o[2] = grid.min[2] + (iz + (c + 0.5) / n) * grid.voxelM;
          for (const { t0, t1, body } of raySegments(o, up, known)) {
            const rho = MATERIALS[body.material].density;
            const step = grid.voxelM / n;
            for (let s = Math.max(0, Math.ceil(t0 / step - 0.5)); s < ny * n && (s + 0.5) * step < t1; s++) {
              const j = ix + nx * (Math.floor(s / n) + ny * iz);
              sum[j]! += rho;
              hits[j]! += 1;
            }
          }
        }
      }
    }
  }
  for (let j = 0; j < grid.count; j++) {
    if (!used[j]) continue;
    // a voxel crossed by a line through the model but missed by every sample: a sliver of matter
    const rho = hits[j]! > 0 ? sum[j]! / hits[j]! : 0;
    upper[j] = Math.max(0, rho - MATERIALS.air.density);
    lower[j] = hits[j]! > 0 ? Math.min(0, rho - densest) : 0;
  }
  return { lower, upper };
}

export function buildSystem(
  detectors: readonly DetectorData[],
  known: readonly Body[],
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
      const cos = geom.cosCentre[bin]!;
      if (!(mu >= MIN_EXPECTED_COUNTS) || !(rate > 0) || !(cos > HORIZON_COS)) continue;
      // Both thicknesses are read from the flux table in the same way, so that counts as expected
      // give exactly zero.
      const intensity = rate / (geom.acceptance[bin]! * DAY_S);
      let before = table.opacityFor(cos, intensity);
      const after = table.opacityFor(cos, (intensity * Math.max(0.5, counts[bin]!)) / mu);
      let at = before;
      if (!(before > threshold)) {
        // Below the momentum threshold the thickness does not show in the counts; only a clear
        // shortfall says that something here is thicker than the threshold.
        if (!((counts[bin]! - mu) / Math.sqrt(mu) < -THIN_DEFICIT_SIGMA) || !(after > threshold)) continue;
        before = reference.opacity[bin]!;
        at = after;
      }
      // how fast ln(flux) falls with thickness here: that fixes how well dX is known
      const slope = Math.log(table.flux(cos, at * 0.97) / table.flux(cos, at * 1.03)) / (0.06 * at);
      if (!(slope > 0)) continue;

      let total = 0;
      for (let s = 0; s < per; s++) total += reference.rayRate[bin * per + s]!;
      touched.length = 0;
      for (let s = 0; s < per; s++) {
        const k = bin * per + s;
        const share = reference.rayRate[k]! / total;
        if (!(share > 0)) continue;
        const ray = geom.rays[k]!;
        for (const segment of raySegments(ray.origin, ray.dir, known)) {
          walkVoxels(grid, ray.origin, ray.dir, segment.t0, segment.t1, (voxel, metres) => {
            if (scratch[voxel] === 0) touched.push(voxel);
            scratch[voxel]! += share * metres * 100;
          });
        }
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
      data.push(before - after);
      weight.push(slope * slope * mu);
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
