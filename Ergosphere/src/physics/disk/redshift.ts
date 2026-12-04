// How much the light of the disk is shifted on its way out: the ratio of a photon's energy at
// infinity to its energy in the frame of the gas that emitted it (architecture.md section 5.2,
// "g"), and the gas's four-velocity for the general case of several holes.
//
// The one thing to know before changing anything: the functions whose names start with `disk`
// have GLSL twins of the same name in disk.glsl.ts, in units of the hole's mass. The lens pass
// multiplies `diskRedshift` by the camera's own factor: the full g is
// (p . u_camera) / (p . u_gas), and this file supplies the gas's half of it.
import { type Vec3, type Vec4 } from '../../contracts/math';
import { orbitOmega, orbitUt } from './orbit';

/** The largest shift returned. Light bluer than this would need gas on the photon orbit itself. */
export const DISK_REDSHIFT_MAX = 16;

/** Angular velocity of the disk's gas at radius `r`, in units where M = 1; `a` is the spin a/M. */
export function diskOmega(r: number, a: number): number {
  return orbitOmega(r, a);
}

/** The gas's `u^t` at radius `r`, in units where M = 1: far-away time per unit of the gas's own time. */
export function diskUt(r: number, a: number): number {
  return orbitUt(r, a);
}

/**
 * The redshift factor of the disk for one hole: photon energy at infinity over photon energy
 * in the gas's frame, `g = 1 / (u^t (1 - Omega b))`.
 *
 * The gas moves on a circular geodesic, so its four-velocity is `u^t (1, 0, 0, Omega)` in
 * Boyer-Lindquist coordinates and the energy it measures for a photon of four-momentum p is
 * `-p . u = u^t (E - Omega L_z)`, with E and L_z the photon's conserved energy and axial
 * angular momentum (Page and Thorne 1974 eq. 7b defines E, L and Omega of the gas this way).
 * Only the ratio `b = L_z / E` matters. Gas coming towards the viewer has
 * `b` of the same sign as its rotation, which makes g larger: that side is bluer and brighter.
 *
 * Units where M = 1: `r` and `b` in units of the hole's mass, `a` the spin a/M. Seen face-on
 * from far away (`b = 0`) without spin this is `sqrt(1 - 3/r)`. The result is kept between 0
 * and DISK_REDSHIFT_MAX; it is 0 for a photon that could not have left the gas.
 */
export function diskRedshift(r: number, a: number, b: number): number {
  const doppler = 1 - diskOmega(r, a) * b;
  // A photon with 1 - Omega b <= 0 cannot have left gas on this orbit: it contributes nothing.
  if (!(doppler > 0)) return 0;
  const g = 1 / (diskUt(r, a) * doppler);
  return Number.isFinite(g) ? Math.min(Math.max(g, 0), DISK_REDSHIFT_MAX) : 0;
}

/**
 * The four-velocity of the disk's gas at a point of the disk, as contravariant components
 * (t, x, y, z) in the hole's own Kerr-Schild Cartesian frame (spin along +z, hole at the
 * origin), in units where M = 1.
 *
 * On a circular equatorial orbit the Kerr-Schild time and azimuth differ from the
 * Boyer-Lindquist ones only by functions of radius, which the orbit keeps fixed, so the
 * angular velocity is the same in both and the Cartesian velocity is a rigid turn about z:
 * `u = u^t (1, -Omega y, Omega x, 0)`. The radius of the orbit is the Kerr-Schild r, which on
 * the equator is `sqrt(x^2 + y^2 - a^2)`. The lens pass uses this when there are several
 * holes, as `g = (p . u_camera) / (p . u)` with the metric of them all; for one hole it gives
 * exactly `diskRedshift`, which a test checks.
 */
export function diskFourVelocity(pos: Vec3, a: number): Vec4 {
  // A point that is not a point has gas at rest: a harmless unit vector, never NaN.
  if (!Number.isFinite(pos[0]) || !Number.isFinite(pos[1]) || !Number.isFinite(a)) return [1, 0, 0, 0];
  const r = Math.sqrt(Math.max(pos[0] * pos[0] + pos[1] * pos[1] - a * a, 1e-12));
  const omega = diskOmega(r, a);
  const ut = diskUt(r, a);
  return [ut, -ut * omega * pos[1], ut * omega * pos[0], 0];
}
