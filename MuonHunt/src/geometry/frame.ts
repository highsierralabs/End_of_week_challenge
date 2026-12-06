// The detector frame and radiograph coordinates, exactly as src/contracts/detector.ts states them
// (plan T01).
import { DETECTORS, type Placement, type Vec3 } from '../contracts';
import { add, cross, dot, normalize, scale } from './vec';

export interface DetectorFrame {
  /** the axis */
  n: Vec3;
  /** right of the image */
  r: Vec3;
  /** top of the image */
  w: Vec3;
}

export function detectorFrame(placement: Pick<Placement, 'azimuthDeg' | 'tiltDeg'>): DetectorFrame {
  const a = (placement.azimuthDeg * Math.PI) / 180;
  const t = (placement.tiltDeg * Math.PI) / 180;
  const n: Vec3 = [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)];
  const r: Vec3 = [-Math.sin(a), 0, Math.cos(a)];
  return { n, r, w: cross(r, n) };
}

/** The unit direction of radiograph coordinates (u, v): normalize(n + u r + v w). */
export function directionFor(frame: DetectorFrame, u: number, v: number): Vec3 {
  return normalize(add(frame.n, add(scale(frame.r, u), scale(frame.w, v))));
}

/** The radiograph coordinates of a direction, or null if it points behind the detector's planes. */
export function uvFor(frame: DetectorFrame, dir: Vec3): { u: number; v: number } | null {
  const along = dot(dir, frame.n);
  if (!(along > 1e-9)) return null;
  return { u: dot(dir, frame.r) / along, v: dot(dir, frame.w) / along };
}

/**
 * The middle of the telescope, half way between its planes: the point its accepted muon lines of
 * any one direction pass through on average. `placement.position` is the middle of the lower plane.
 */
export function detectorOrigin(placement: Pick<Placement, 'azimuthDeg' | 'tiltDeg' | 'position' | 'size'>): Vec3 {
  const { n } = detectorFrame(placement);
  return add(placement.position, scale(n, DETECTORS[placement.size].gapM / 2));
}
