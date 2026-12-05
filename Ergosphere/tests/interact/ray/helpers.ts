// Shared set-up for the ray tool's tests (plan T20 Rev 5): a hole like the app's TON 618 and a
// camera riding the time slices that looks at it, built with the Kerr module's own
// `sliceObserver` as the camera rigs build theirs.
//
// The one thing to know before changing anything: the hole's numbers are those the app's first
// scene gives TON 618 (src/scenarios/known.ts and src/data/blackholes.ts: 6.6e10 solar masses,
// the illustrative spin 0.5, a disk to 40 M at 0.14 of the Eddington rate), so a test here checks
// the tool at the size it is used at, with lengths of order 1e11 sim units.
import { type Vec3 } from '../../../src/contracts/math';
import { type HoleParams } from '../../../src/contracts/physics';
import { sliceObserver } from '../../../src/physics/kerr/observers';
import { type RayHole, type RayToolCamera } from '../../../src/interact/ray/trace';

export const TON_MASS = 6.6e10;

export function tonHole(pos: Vec3 = [0, 0, 0], chi = 0.5): RayHole {
  const hole: HoleParams = { mass: TON_MASS, chi: [0, 0, chi], pos, vel: [0, 0, 0] };
  return { id: 'ton-618', hole, disk: { mdot: 0.14, outer: 40, displayKelvin: 8000 } };
}

/**
 * A camera `distanceM` hole masses from the hole, `inclination` from its +z axis in the xz-plane,
 * looking at it, with a vertical field of view `fovY`.
 */
export function cameraAt(hole: RayHole, distanceM: number, inclination: number, fovY: number): RayToolCamera {
  const d = distanceM * hole.hole.mass;
  const c = hole.hole.pos;
  const pos: Vec3 = [c[0] + d * Math.sin(inclination), c[1], c[2] + d * Math.cos(inclination)];
  const forward: Vec3 = [-Math.sin(inclination), 0, -Math.cos(inclination)];
  const up: Vec3 = [-Math.cos(inclination), 0, Math.sin(inclination)];
  const right: Vec3 = [forward[1] * up[2] - forward[2] * up[1], forward[2] * up[0] - forward[0] * up[2], forward[0] * up[1] - forward[1] * up[0]];
  const frame = sliceObserver(pos, [hole.hole], { right, up, forward });
  return { pos, tetrad: frame.tetrad, fovY };
}

export function angle(a: Vec3, b: Vec3): number {
  const cx = a[1] * b[2] - a[2] * b[1];
  const cy = a[2] * b[0] - a[0] * b[2];
  const cz = a[0] * b[1] - a[1] * b[0];
  return Math.atan2(Math.hypot(cx, cy, cz), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
}
