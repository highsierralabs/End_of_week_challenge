// FROZEN contract (plan T00).
import type { Vec3 } from './geometry';

export type DetectorSize = 'small' | 'standard' | 'large';

export interface DetectorSpec {
  size: DetectorSize;
  label: string;
  /** side of each square position-sensitive plane, m */
  sizeM: number;
  /** distance between the two planes, m */
  gapM: number;
  /** angular bins per side of the radiograph */
  bins: number;
}

/**
 * Where a telescope stands and where it looks.
 *
 * Axis frame (use `detectorFrame` in src/geometry, never re-derive it): azimuth a is measured from
 * +x (east) towards +z (south); tilt t is the zenith angle of the axis (0 = straight up).
 *   axis  n = [sin t cos a, cos t, sin t sin a]
 *   right r = [-sin a, 0, cos a]
 *   up    w = cross(r, n)
 * A direction for radiograph coordinates (u, v) is normalize(n + u r + v w).
 * The default heading for an upward detector is azimuth 90 degrees (towards +z): then the top of
 * the image is north and its right is west, as in the published pyramid radiographs.
 *
 * Radiograph arrays are bins*bins long, index iy*bins + ix; ix = 0 is u = -uMax (left) and
 * iy = 0 is v = -uMax (bottom), uMax = sizeM / gapM.
 */
export interface Placement {
  id: string;
  /** the pad it stands on, or null for free placement (lab) */
  padId: string | null;
  position: Vec3;
  azimuthDeg: number;
  tiltDeg: number;
  size: DetectorSize;
}
