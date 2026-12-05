// The light-bending map for rasterized layers: where the first image of a point near a hole
// appears. Bodies, gas splats and overlays that are not ray traced use it to be drawn where
// their light arrives from (architecture.md section 5.7). The `lensmap` GLSL chunk is its port.
//
// The one thing to know before changing anything: everything here is for a hole with no spin,
// for the first image only, and for radii of at least two Schwarzschild radii (4 M); below that
// these functions clamp the radius and say so through `lensmapValid`; they never return NaN.
// There are two kinds of function. `lensmapEmissionAngle` and `lensmapImpact` are the
// closed-form approximation of Beloborodov (2002) for light leaving its source outwards towards
// a distant camera: impact parameter within 0.5 percent from 4 M out, bending angle within the
// paper's 3 percent from 6 M out. `lensmapApparent` (since Rev 2) is exact: it solves for the
// ray between point and camera with the exact sweep of sweep.ts, so it also holds for light
// that passes the hole on its way, and far away it is the point-lens equation. Spin, second
// images and anything near the photon ring are the ray tracer's business.
import { type Vec3 } from '../../contracts/math';
import { SWEEP_CRITICAL_B, SWEEP_PHOTON_U, sweepCarlson, sweepQuadrature } from './sweep';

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

/** The upper end of the ray parameter of `lensmapSweep`: just short of the photon orbit, where the sweep is infinite. */
export const LENSMAP_SIGMA_MAX = 3 - 1e-6;

/**
 * The angle at the hole between the two ends of a light ray that joins the radii 1/uLo and
 * 1/uHi (units of M, uLo <= uHi <= 1/4), as a function of one parameter sigma that orders the
 * rays from the radial one (sigma = 0, no sweep) to those that wind towards the photon orbit
 * (sigma -> 3, a sweep without bound). Exact for a hole without spin (sweep.ts):
 *   0 <= sigma <= 1: b = sigma sqrt(27), no turning point anywhere; the sweep from uLo to uHi.
 *   1 <  sigma <= 2: turning point u2 from 1/3 down to uHi, before the nearer end; the same.
 *   2 <  sigma <  3: turning point u2 from uHi up to 1/3, between the two ends; the sweeps from
 *                    each end to it, added.
 * The three pieces meet where they share a ray, and along them the sweep only grows (tested).
 */
export function lensmapSweep(sigma: number, uLo: number, uHi: number): number {
  if (sigma <= 1) return sweepQuadrature(uLo, uHi, Math.max(sigma, 0) * SWEEP_CRITICAL_B);
  if (sigma <= 2) return sweepCarlson(uLo, uHi, SWEEP_PHOTON_U + (sigma - 1) * (uHi - SWEEP_PHOTON_U));
  const u2 = uHi + (Math.min(sigma, LENSMAP_SIGMA_MAX) - 2) * (SWEEP_PHOTON_U - uHi);
  return sweepCarlson(uLo, u2, u2) + sweepCarlson(uHi, u2, u2);
}

/** The impact parameter, in units of M, of the ray `sigma` of `lensmapSweep`: from 1/b^2 = u2^2 (1 - 2 u2) beyond sigma = 1. */
export function lensmapSweepImpact(sigma: number, uHi: number): number {
  if (sigma <= 1) return Math.max(sigma, 0) * SWEEP_CRITICAL_B;
  const u2 = sigma <= 2 ? SWEEP_PHOTON_U + (sigma - 1) * (uHi - SWEEP_PHOTON_U) : uHi + (Math.min(sigma, LENSMAP_SIGMA_MAX) - 2) * (SWEEP_PHOTON_U - uHi);
  return 1 / Math.sqrt(Math.max(u2 * u2 * (1 - 2 * u2), 1e-300));
}

/**
 * The ray parameter of `lensmapSweep` whose sweep is `phi` (0 to pi): the Illinois variant of
 * regula falsi on [0, LENSMAP_SIGMA_MAX], which keeps a bracket and so cannot fail. Measured
 * (2026-12-04): 10 to 65 evaluations, 21 on average, over points from 5 M to 10^6 M and angles
 * from 1 to 179.99 degrees; a whole `lensmapApparentInto` about 5 microseconds in Node.
 */
export function lensmapSolveSweep(phi: number, uLo: number, uHi: number): number {
  let lo = 0;
  let hi = LENSMAP_SIGMA_MAX;
  let flo = -phi;
  let fhi = lensmapSweep(hi, uLo, uHi) - phi;
  if (!(flo < 0)) return 0;
  if (!(fhi > 0)) return hi;
  let side = 0;
  let s = 0.5 * (lo + hi);
  for (let i = 0; i < 64; i++) {
    s = (lo * fhi - hi * flo) / (fhi - flo);
    if (!(s > lo && s < hi)) s = 0.5 * (lo + hi);
    const fs = lensmapSweep(s, uLo, uHi) - phi;
    if (fs < 0) {
      lo = s;
      flo = fs;
      if (side < 0) fhi *= 0.5;
      side = -1;
    } else {
      hi = s;
      fhi = fs;
      if (side > 0) flo *= 0.5;
      side = 1;
    }
    if (!(Math.abs(fs) > 1e-13) || hi - lo < 1e-14) break;
  }
  return s;
}

/**
 * Where to draw a point so that straight-line perspective puts it where its first lensed image
 * is, written into `out` (no allocation). `point` and `camera` are positions relative to the
 * hole; the result is too. The point keeps its distance from the camera and moves, in the plane
 * through hole, camera and point, to the direction its light arrives from: the angle alpha_D
 * from the hole's direction that a static observer at the camera measures,
 * sin(alpha_D) = (b/D) sqrt(1 - 2M/D) (Beloborodov 2002, eq 10, exact).
 *
 * The ray is found exactly for a hole without spin (Rev 2): the one whose sweep round the hole
 * (`lensmapSweep`) equals the angle at the hole between point and camera. That holds for a
 * point near the hole and for a source far behind it, where it becomes the point-lens equation
 * (tested). Before Rev 2 this used Beloborodov's relation at both ends of the ray, which covers
 * light leaving its source outwards only and gave twice the Einstein radius for a source behind
 * the hole. Both radii are held at 4 M or more, as for the rest of this file; a point straight
 * behind the hole is put on its Einstein ring on an arbitrary side.
 */
export function lensmapApparentInto(out: number[] | Float64Array, point: Vec3, camera: Vec3, mass: number): number[] | Float64Array {
  const px = point[0];
  const py = point[1];
  const pz = point[2];
  const cx = camera[0];
  const cy = camera[1];
  const cz = camera[2];
  out[0] = px;
  out[1] = py;
  out[2] = pz;
  const R = Math.hypot(px, py, pz);
  const D = Math.hypot(cx, cy, cz);
  if (!(R > 0) || !(D > 0) || !(mass > 0) || !Number.isFinite(R) || !Number.isFinite(D)) return out;
  const ncx = cx / D;
  const ncy = cy / D;
  const ncz = cz / D;
  const cosPsi = clamp1((px * ncx + py * ncy + pz * ncz) / R);
  // The unit vector perpendicular to the camera's direction, on the point's side.
  let sx = px / R - ncx * cosPsi;
  let sy = py / R - ncy * cosPsi;
  let sz = pz / R - ncz * cosPsi;
  const pn = Math.hypot(sx, sy, sz);
  if (pn > 1e-12) {
    sx /= pn;
    sy /= pn;
    sz /= pn;
  } else if (cosPsi > 0) {
    // Straight in front of the hole (or straight behind the camera): no bend.
    return out;
  } else {
    // Straight behind: any side. Cross nc with the axis it is least along.
    const ax = Math.abs(ncx) <= Math.abs(ncy) && Math.abs(ncx) <= Math.abs(ncz) ? 1 : 0;
    const ay = ax === 0 && Math.abs(ncy) <= Math.abs(ncz) ? 1 : 0;
    const az = ax === 0 && ay === 0 ? 1 : 0;
    sx = ncy * az - ncz * ay;
    sy = ncz * ax - ncx * az;
    sz = ncx * ay - ncy * ax;
    const n = Math.hypot(sx, sy, sz);
    sx /= n;
    sy /= n;
    sz /= n;
  }
  const phi = Math.atan2(pn, cosPsi);
  const rh = Math.max(R / mass, LENSMAP_MIN_RADIUS_M);
  const dh = Math.max(D / mass, LENSMAP_MIN_RADIUS_M);
  const uLo = 1 / Math.max(rh, dh);
  const uHi = 1 / Math.min(rh, dh);
  const sigma = lensmapSolveSweep(phi, uLo, uHi);
  const b = lensmapSweepImpact(sigma, uHi);
  const sA = Math.min(1, (b / dh) * Math.sqrt(Math.max(1 - 2 / dh, 0)));
  // Without a turning point between the ends, a camera nearer the hole than the point looks away from it.
  const cA = (sigma <= 2 && dh < rh ? -1 : 1) * Math.sqrt(Math.max(1 - sA * sA, 0));
  const lx = px - cx;
  const ly = py - cy;
  const lz = pz - cz;
  const len = Math.hypot(lx, ly, lz);
  out[0] = cx + (sA * sx - cA * ncx) * len;
  out[1] = cy + (sA * sy - cA * ncy) * len;
  out[2] = cz + (sA * sz - cA * ncz) * len;
  return out;
}

/** `lensmapApparentInto` into a new vector. */
export function lensmapApparent(point: Vec3, camera: Vec3, mass: number): Vec3 {
  const out: [number, number, number] = [0, 0, 0];
  lensmapApparentInto(out, point, camera, mass);
  return out;
}
