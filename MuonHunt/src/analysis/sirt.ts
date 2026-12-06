// Weighted SIRT (simultaneous iterative reconstruction) with bounds and light smoothing (plan T02,
// architecture 4). The step is the separable-surrogate form of weighted least squares:
//   x_j += sum_i L_ij w_i r_i / (sum_i L_ij w_i R_i),  r_i the residual, R_i = sum_j L_ij,
// which descends sum_i w_i r_i^2 itself. (The textbook SIRT step divides each residual by R_i
// first; that overrates lines that only clip a corner of the box and fills the corners with noise.)
import type { LinearSystem } from './system';

export interface SirtOptions {
  iterations: number;
  /** step length, 0..2 */
  relaxation: number;
  /** damping added to a voxel's weight, as a fraction of the typical (mean) voxel weight: holds
   *  back the voxels that few or noisy lines see */
  damping: number;
  /** share of a voxel replaced by the mean of its neighbors after each iteration */
  smoothing: number;
}

// Chosen by measuring where an injected void or ore body comes out (plan T02, Decision log).
// Without damping or smoothing the voxels that few lines see fill with noise.
export const SIRT_DEFAULTS: SirtOptions = { iterations: 40, relaxation: 1, damping: 0.3, smoothing: 0.1 };

/** The neighbor mean over the voxels in use, blended in by `share`. */
export function smoothField(
  x: Float64Array,
  into: Float64Array,
  used: Uint8Array,
  dims: readonly [number, number, number],
  share: number,
): void {
  const [nx, ny, nz] = dims;
  let j = 0;
  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++, j++) {
        if (!used[j]) {
          into[j] = 0;
          continue;
        }
        let sum = 0;
        let n = 0;
        if (ix > 0 && used[j - 1]) { sum += x[j - 1]!; n++; }
        if (ix < nx - 1 && used[j + 1]) { sum += x[j + 1]!; n++; }
        if (iy > 0 && used[j - nx]) { sum += x[j - nx]!; n++; }
        if (iy < ny - 1 && used[j + nx]) { sum += x[j + nx]!; n++; }
        if (iz > 0 && used[j - nx * ny]) { sum += x[j - nx * ny]!; n++; }
        if (iz < nz - 1 && used[j + nx * ny]) { sum += x[j + nx * ny]!; n++; }
        into[j] = n > 0 ? (1 - share) * x[j]! + (share * sum) / n : x[j]!;
      }
    }
  }
}

/** Solve for the density difference per voxel, g/cm^3. */
export function solveSirt(
  system: LinearSystem,
  used: Uint8Array,
  lower: Float32Array,
  upper: Float32Array,
  options: SirtOptions = SIRT_DEFAULTS,
): Float64Array {
  const { rows, rowStart, col, length, data, weight, grid } = system;
  const count = grid.count;
  const x = new Float64Array(count);
  const next = new Float64Array(count);
  const gradient = new Float64Array(count);
  const norm = new Float64Array(count);
  for (let i = 0; i < rows; i++) {
    let sum = 0;
    for (let e = rowStart[i]!; e < rowStart[i + 1]!; e++) sum += length[e]!;
    for (let e = rowStart[i]!; e < rowStart[i + 1]!; e++) norm[col[e]!]! += weight[i]! * length[e]! * sum;
  }
  let total = 0;
  let seen = 0;
  for (let j = 0; j < count; j++) {
    if (norm[j]! > 0) {
      total += norm[j]!;
      seen++;
    }
  }
  const mu = seen > 0 ? (options.damping * total) / seen : 0;

  for (let it = 0; it < options.iterations; it++) {
    gradient.fill(0);
    for (let i = 0; i < rows; i++) {
      const from = rowStart[i]!;
      const to = rowStart[i + 1]!;
      let model = 0;
      for (let e = from; e < to; e++) model += length[e]! * x[col[e]!]!;
      const share = weight[i]! * (data[i]! - model);
      for (let e = from; e < to; e++) gradient[col[e]!]! += length[e]! * share;
    }
    for (let j = 0; j < count; j++) {
      if (!(norm[j]! > 0)) continue;
      const value = x[j]! + (options.relaxation * gradient[j]!) / (norm[j]! + mu);
      x[j] = Math.min(upper[j]!, Math.max(lower[j]!, value));
    }
    if (options.smoothing > 0 && it < options.iterations - 1) {
      smoothField(x, next, used, grid.dims, options.smoothing);
      for (let j = 0; j < count; j++) x[j] = Math.min(upper[j]!, Math.max(lower[j]!, next[j]!));
    }
  }
  return x;
}
