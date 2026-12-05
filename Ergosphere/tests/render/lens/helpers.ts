// Shared set-up for the lens tests: a hole, a camera riding the time slices that looks at it,
// and the angle between two directions.
//
// The one thing to know before changing anything: the camera here is built with the Kerr
// module's own `sliceObserver`, the same call the camera rigs make, so a test that uses it
// exercises the lens set-up with a frame of exactly the kind the app hands it.
import { type Vec3 } from '../../../src/contracts/math';
import { type HoleParams } from '../../../src/contracts/physics';
import { sliceObserver } from '../../../src/physics/kerr/index';
import { type LensCamera } from '../../../src/render/lens/setup';

export function holeAt(chi: Vec3, mass = 1, pos: Vec3 = [0, 0, 0]): HoleParams {
  return { mass, chi, pos, vel: [0, 0, 0] };
}

/**
 * A camera `distance` from the origin, at angle `inclination` from the +z axis in the xz-plane,
 * looking at the origin. Screen right is +y; up is the part of +z at right angles to the view.
 * `halfWidth` is the half-width of the view at the origin, in the same length unit.
 */
export function cameraAt(holes: readonly HoleParams[], distance: number, inclination: number, halfWidth: number): LensCamera & { tan: number } {
  const pos: Vec3 = [distance * Math.sin(inclination), 0, distance * Math.cos(inclination)];
  const forward: Vec3 = [-Math.sin(inclination), 0, -Math.cos(inclination)];
  const up: Vec3 = [-Math.cos(inclination), 0, Math.sin(inclination)];
  const frame = sliceObserver(pos, holes, { right: [0, 1, 0], up, forward });
  const tan = halfWidth / distance;
  return { pos, tetrad: frame.tetrad, fovY: 2 * Math.atan(tan), tan };
}

/** The angle between two directions, good for small angles too. */
export function angle(a: Vec3, b: Vec3): number {
  const cx = a[1] * b[2] - a[2] * b[1];
  const cy = a[2] * b[0] - a[0] * b[2];
  const cz = a[0] * b[1] - a[1] * b[0];
  return Math.atan2(Math.hypot(cx, cy, cz), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
}

export function quantile(values: number[], f: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))]! : 0;
}
