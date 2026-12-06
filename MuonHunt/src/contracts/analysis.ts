// FROZEN contract (plan T00).
import type { Vec3 } from './geometry';
import type { ClaimSign } from './level';

/** One detector's radiograph so far. See detector.ts for the array layout. */
export interface DetectorImage {
  detectorId: string;
  bins: number;
  uMax: number;
  /** days this detector has counted since it was placed or reset */
  days: number;
  /** muons counted */
  total: number;
  /** muons counted per bin */
  counts: Float32Array;
  /** expected for the known structure over the same days (with the weather correction if on) */
  expected: Float32Array;
  /** smoothed signed significance of counts against expected: + more muons (emptier) */
  sigma: Float32Array;
  /** rock thickness of the known structure along each bin, g/cm^2; NaN below the horizon */
  opacity: Float32Array;
  /** thickness the counts imply, g/cm^2; NaN where too few counts or below the horizon */
  impliedOpacity: Float32Array;
}

/** A significant region of one radiograph, as a line of sight from that detector. */
export interface Peak {
  detectorId: string;
  origin: Vec3;
  direction: Vec3;
  /** smoothed significance, always positive */
  sigma: number;
  /** +1 excess (emptier), -1 deficit (denser) */
  sign: 1 | -1;
  /** radiograph coordinates of the region's centre */
  u: number;
  v: number;
}

/** The 3D picture: density difference per voxel, positive = emptier than the known structure,
 *  g/cm^3. Index ix + nx*(iy + ny*iz); voxel (0,0,0) starts at `min`. */
export interface ReconResult {
  min: Vec3;
  dims: Vec3;
  voxelM: number;
  delta: Float32Array;
  /** how well each voxel is seen, 0..1 (1 = the best seen voxel) */
  coverage: Float32Array;
  /** the strongest emptier and denser spots, if any stand out */
  voidPeak: { center: Vec3; value: number } | null;
  densePeak: { center: Vec3; value: number } | null;
}

export interface Hypothesis { center: Vec3; radiusM: number; sign: ClaimSign }

export interface HypothesisResult {
  /** sign(lr) * sqrt(|2 lr|): how many sigma better than "nothing there" (negative: worse) */
  sigma: number;
  logLikelihoodRatio: number;
}
