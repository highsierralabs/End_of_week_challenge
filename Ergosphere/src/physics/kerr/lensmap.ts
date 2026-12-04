// The light-bending map for rasterized layers: where the first image of a point near a hole
// appears, from the closed-form approximation of Beloborodov (2002). Bodies, gas splats and
// overlays that are not ray traced use it to be drawn roughly where their light arrives from
// (architecture.md section 5.7). The `lensmap` GLSL chunk is its port.
//
// The one thing to know before changing anything: the formula is for a hole with no spin, for
// the first image only, and for emission radii of at least two Schwarzschild radii (4 M), the
// range the paper covers. Below that these functions clamp the radius and say so through
// `lensmapValid`; they never return NaN. Measured against integrated rays (the tests), the
// impact parameter it gives is within 0.5 percent from 4 M outward; the bending angle itself is
// within the paper's 3 percent from 6 M outward and much worse for grazing rays at 4 M. Spin,
// second images and anything near the photon ring are the ray tracer's business.
import { add, dot, norm, scale, sub, type Vec3 } from '../../contracts/math';

/** The smallest emission radius the approximation covers, in units of M: two Schwarzschild radii (Beloborodov 2002, section 2). */
export const LENSMAP_MIN_RADIUS_M = 4;

const clamp1 = (x: number): number => Math.min(1, Math.max(-1, x));

/**
 * The angle alpha between a photon's direction and the outward radial direction at radius
 * `radius`, given the angle `psi` between the radial direction there and the direction in
 * which the photon finally escapes: 1 - cos(alpha) = (1 - cos(psi)) (1 - 2M/R)
 * (Beloborodov 2002, ApJ 566, L85, arXiv:astro-ph/0201117, eq 1). It is evaluated in the
 * equivalent half-angle form sin(alpha/2) = sin(psi/2) sqrt(1 - 2M/R), which keeps its digits
 * for small angles in the shader's Float32.
 */
export function lensmapEmissionAngle(radius: number, psi: number, mass: number): number {
  const R = Math.max(radius, LENSMAP_MIN_RADIUS_M * mass, 1e-300);
  return 2 * Math.asin(clamp1(Math.sin(0.5 * psi) * Math.sqrt(Math.max(1 - (2 * mass) / R, 0))));
}

/**
 * `lensmapImpact` with the angle given as s = sin(psi/2) and c = cos(psi/2). With
 * q = sin(alpha/2) = s sqrt(1 - 2M/R) (eq 1 in half-angle form), sin(alpha) = 2 q sqrt(1 - q^2)
 * and 1 - q^2 = c^2 + (2M/R) s^2, so eq 10 becomes
 *   b = 2 R s sqrt(c^2 + (2M/R) s^2),
 * with no inverse trigonometry and no difference of nearly equal numbers. That matters on the
 * GPU, whose sine and arc sine are only good to about 1e-4.
 */
export function lensmapImpactHalf(radius: number, sinHalfPsi: number, cosHalfPsi: number, mass: number): number {
  const R = Math.max(radius, LENSMAP_MIN_RADIUS_M * mass, 1e-300);
  const s = Math.min(1, Math.max(0, sinHalfPsi));
  return 2 * R * s * Math.sqrt(Math.max(cosHalfPsi * cosHalfPsi + ((2 * mass) / R) * s * s, 0));
}

/**
 * The impact parameter at which a distant observer sees a point at radius `radius` whose
 * direction from the hole makes the angle `psi` with the line from the hole to the observer:
 * b = R sin(alpha) / sqrt(1 - 2M/R) (the same paper, eq 10) with alpha from eq 1. In flat
 * space it would be R sin(psi).
 */
export function lensmapImpact(radius: number, psi: number, mass: number): number {
  return lensmapImpactHalf(radius, Math.abs(Math.sin(0.5 * psi)), Math.cos(0.5 * psi), mass);
}

/**
 * Whether the map covers a point at this radius: at least 4 M. No test on the angle is needed.
 * Eq 1 bounds cos(alpha) below by 4M/R - 1, so by eq 10 the impact parameter it returns is
 * never less than sqrt(8 M R), which for R of 4 M or more is at least 4 sqrt(2) M: the value
 * for a ray that turns round at 4 M. So even a ray that starts inward stays, according to the
 * map itself, in the region the paper covers.
 */
export function lensmapValid(radius: number, mass: number): boolean {
  return radius >= LENSMAP_MIN_RADIUS_M * mass;
}

/**
 * Where to draw a point so that straight-line perspective puts it where its first lensed image
 * is. `point` and `camera` are positions relative to the hole; the result is too. The point
 * keeps its distance from the camera and moves, in the plane through hole, camera and point,
 * to the direction its light arrives from.
 *
 * Eq 1 is applied at both ends of the same ray, as the paper notes one may (its eq 3): with
 * psi_R and psi_D the angles from the point and from the camera to the ray's final direction,
 * the angle at the hole between point and camera is psi_R - psi_D, and the camera sees the
 * image at the angle alpha_D from the hole's direction, sin(alpha_D) = (b/D) sqrt(1 - 2M/D)
 * (eq 10 at the camera's radius D). The two unknowns are found by a few fixed-point rounds,
 * starting from a camera at infinity. This two-ended use is this build's own step; the test
 * compares it with traced rays.
 */
export function lensmapApparent(point: Vec3, camera: Vec3, mass: number): Vec3 {
  const R = norm(point);
  const D = norm(camera);
  if (!(R > 0) || !(D > 0) || !(mass > 0)) return point;
  const np = scale(point, 1 / R);
  const nc = scale(camera, 1 / D);
  const cosPsi = clamp1(dot(np, nc));
  // The unit vector perpendicular to the camera's direction, on the point's side. Its length
  // before normalising is sin(psi). Everything below works with sines and cosines of half
  // angles and never takes an inverse: see lensmapImpactHalf.
  const perp = sub(np, scale(nc, cosPsi));
  const pn = norm(perp);
  if (!(pn > 1e-6)) return point;
  const side = scale(perp, 1 / pn);
  const sinHalf = cosPsi > -0.5 ? pn / Math.sqrt(2 * (1 + cosPsi)) : Math.sqrt(0.5 * (1 - cosPsi));
  const cosHalf = Math.sqrt(Math.max(0.5 * (1 + cosPsi), 0));

  const Dc = Math.max(D, LENSMAP_MIN_RADIUS_M * mass);
  const sD = Math.sqrt(Math.max(1 - (2 * mass) / Dc, 1e-300));
  // sin(alpha_D), and sin(psi_D / 2) from eq 1 at the camera.
  let sA = 0;
  let sHalfD = 0;
  for (let i = 0; i < 6; i++) {
    // Sine and cosine of (psi + psi_D)/2, held at a right angle once the sum passes pi.
    const cHalfD = Math.sqrt(Math.max(1 - sHalfD * sHalfD, 0));
    const cSum = Math.max(0, cosHalf * cHalfD - sinHalf * sHalfD);
    const sSum = cSum > 0 ? Math.min(1, sinHalf * cHalfD + cosHalf * sHalfD) : 1;
    const b = lensmapImpactHalf(R, sSum, cSum, mass);
    sA = Math.min(1, (b / Dc) * sD);
    const cA = Math.sqrt(Math.max(1 - sA * sA, 0));
    sHalfD = Math.min(1, sA / Math.sqrt(2 * (1 + cA)) / sD);
  }
  // The camera looks back at the hole along -nc; the image is alpha_D away from that, towards `side`.
  const dir = add(scale(nc, -Math.sqrt(Math.max(1 - sA * sA, 0))), scale(side, sA));
  return add(camera, scale(dir, norm(sub(point, camera))));
}
