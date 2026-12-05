// Where a rasterized body or trail point is drawn so that it sits on its first lensed image
// (plan T16): the true position moved by T02's light-bending map (Beloborodov 2002, in
// src/physics/kerr/lensmap.ts), summed over the holes of the scene. Float64, on the CPU.
//
// The one thing to know before changing anything: this runs on the CPU in Float64 and not in
// the vertex shader, although the `lensmap` chunk exists. The map rebuilds a direction from the
// angle it makes with the hole, and for a body a billion gravitational radii from the hole seen
// from close by, Float32 leaves that angle good to a few ten-thousandths of a radian: the body
// would shake by pixels. The formula itself lives only in T02's file; this file decides when it
// applies and blends it in and out. Since Rev 2 it also turns the map's angle (a static
// observer's) into a Kerr-Schild coordinate angle, hands the line of sight to the camera's optics
// (`apparentRel` in view.ts, the inverse of the lens pass's pixel-to-ray set-up), and sizes a
// body to its image, so that a body is drawn where and as large as the lens pass draws it.
import { type Vec3 } from '../../contracts/math';
import { LENSMAP_MIN_RADIUS_M, lensmapApparent } from '../../physics/kerr/lensmap';
import { apparentRel, type FlatView } from './view';

/** The least a hole must tell the displacement: where it is and how heavy. Sim units. */
export interface LensingHole {
  readonly pos: Vec3;
  readonly mass: number;
}

/**
 * Lines of sight that pass farther than this many gravitational radii from a hole are left
 * alone. Light passing at impact parameter b is bent by about 4M/b radians (the leading term of
 * `weakDeflection`), so at this distance the bend is 2e-4 radians, a fifth of a pixel in a
 * picture a thousand pixels per radian wide.
 */
export const LENS_REACH_M = 20000;

/**
 * The map covers emission radii from 4 M outward (`LENSMAP_MIN_RADIUS_M`). Its displacement is
 * blended in between that radius and this many M, so a point crossing 4 M does not jump. Inside
 * the lens zone bodies are drawn by the lens stage, so only trail points ever use the blend.
 */
export const LENS_FULL_RADIUS_M = 8;

const smooth = (lo: number, hi: number, x: number): number => {
  if (x <= lo) return 0;
  if (x >= hi) return 1;
  const t = (x - lo) / (hi - lo);
  return t * t * (3 - 2 * t);
};

/**
 * How much of hole `h`'s displacement applies to the point `p` seen from `c` (both scene
 * positions): 0 when the line of sight passes farther than `LENS_REACH_M` from the hole or the
 * point is inside 4 M, 1 well inside the reach and outside 8 M. Cheap: one cross product.
 */
export function lensWeight(px: number, py: number, pz: number, cx: number, cy: number, cz: number, h: LensingHole): number {
  const m = h.mass;
  if (!(m > 0)) return 0;
  const rx = px - h.pos[0];
  const ry = py - h.pos[1];
  const rz = pz - h.pos[2];
  const inner = smooth(LENSMAP_MIN_RADIUS_M * m, LENS_FULL_RADIUS_M * m, Math.hypot(rx, ry, rz));
  if (inner === 0) return 0;
  // Distance from the hole to the straight line through camera and point.
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const len = Math.hypot(dx, dy, dz);
  if (!(len > 0)) return 0;
  const ax = ry * dz - rz * dy;
  const ay = rz * dx - rx * dz;
  const az = rx * dy - ry * dx;
  const b = Math.hypot(ax, ay, az) / len;
  return inner * (1 - smooth(0.5 * LENS_REACH_M * m, LENS_REACH_M * m, b));
}

/**
 * Turn the image `lensmapApparent` gives (relative to the hole, in place) from the angle a
 * static observer at the camera would see to the Kerr-Schild coordinate angle of the same ray.
 *
 * The map's last step puts the image at the angle alpha a static observer at distance D measures
 * from the hole's direction (its eq 10 at the camera). In Kerr-Schild coordinates, with H = M/D
 * and n the outward radial unit vector, that observer's legs are the tangential unit vectors t
 * and e_r = (2H / sqrt(1 - 2H), sqrt(1 - 2H) n) (orthogonal to its four-velocity
 * (1 / sqrt(1 - 2H), 0) and of unit length in g = eta + 2H l l). A ray it sees at angle alpha
 * from the inward radial therefore runs along the coordinate direction
 * -cos(alpha) sqrt(1 - 2H) n + sin(alpha) t: tan(alpha_coordinate) = tan(alpha) / sqrt(1 - 2M/D).
 * (This build's own algebra, for a hole without spin; plan T16 Rev 2.)
 * The coordinate direction is what the camera's optics (`apparentRel` in view.ts) take, as the
 * lens pass does. At 120 M from the hole this moves an image 0.27 rad off the hole by 2 pixels
 * of a 720-pixel picture; at 10,000 M by under a hundredth of that.
 */
export function toCoordinateAngle(image: number[], camera: Vec3, mass: number): void {
  const D = Math.hypot(camera[0], camera[1], camera[2]);
  if (!(D > 0) || !(mass > 0)) return;
  const squeeze = Math.sqrt(Math.max(1 - (2 * mass) / Math.max(D, LENSMAP_MIN_RADIUS_M * mass), 0));
  // The line of sight from the camera, and its part along the direction to the hole.
  const lx = image[0]! - camera[0];
  const ly = image[1]! - camera[1];
  const lz = image[2]! - camera[2];
  const len = Math.hypot(lx, ly, lz);
  if (!(len > 0)) return;
  const ix = -camera[0] / D;
  const iy = -camera[1] / D;
  const iz = -camera[2] / D;
  const along = lx * ix + ly * iy + lz * iz;
  const k = along * (squeeze - 1);
  const nx = lx + k * ix;
  const ny = ly + k * iy;
  const nz = lz + k * iz;
  const n = Math.hypot(nx, ny, nz);
  if (!(n > 0) || !Number.isFinite(n)) return;
  image[0] = camera[0] + (nx * len) / n;
  image[1] = camera[1] + (ny * len) / n;
  image[2] = camera[2] + (nz * len) / n;
}

/**
 * The displacement that takes the scene point `p` to where its first lensed image is drawn from
 * the camera at `c`, into `out` (sim units; add it to the point). The displacements of the
 * holes are added, which is right when one hole matters and a picture otherwise. The image
 * keeps the point's distance from the camera, so its depth is unchanged. Returns true when
 * anything was applied.
 *
 * `lensmapApparent` allocates a few small tuples per call; it is reached only for points whose
 * line of sight passes within `LENS_REACH_M` of a hole.
 */
export function lensDisplacement(px: number, py: number, pz: number, cx: number, cy: number, cz: number, holes: readonly LensingHole[], out: Float64Array | number[]): boolean {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  let any = false;
  for (let i = 0; i < holes.length; i++) {
    const h = holes[i]!;
    const w = lensWeight(px, py, pz, cx, cy, cz, h);
    if (!(w > 0)) continue;
    const rel: Vec3 = [px - h.pos[0], py - h.pos[1], pz - h.pos[2]];
    const cam: Vec3 = [cx - h.pos[0], cy - h.pos[1], cz - h.pos[2]];
    const image = [...lensmapApparent(rel, cam, h.mass)];
    toCoordinateAngle(image, cam, h.mass);
    const dx = image[0]! - rel[0];
    const dy = image[1]! - rel[1];
    const dz = image[2]! - rel[2];
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) continue;
    out[0] = out[0]! + w * dx;
    out[1] = out[1]! + w * dy;
    out[2] = out[2]! + w * dz;
    any = true;
  }
  return any;
}

/** The radius of a body is drawn at most this many times larger or smaller than it is. */
export const IMAGE_SCALE_LIMIT = 5;

const lensShift = new Float64Array(3);

/**
 * Where a point is drawn, as an offset from the camera (sim units), into `out`: moved to its
 * first lensed image (`lensDisplacement`) and then to where the camera's own optics put that line
 * of sight (`apparentRel`). Its distance from the camera is kept.
 */
export function placePoint(view: FlatView, holes: readonly LensingHole[], x: number, y: number, z: number, out: Float64Array | number[], offset = 0): void {
  lensDisplacement(x, y, z, view.cx, view.cy, view.cz, holes, lensShift);
  apparentRel(view, x - view.cx + lensShift[0]!, y - view.cy + lensShift[1]!, z - view.cz + lensShift[2]!, out, offset);
}

/**
 * Unit direction from the camera to where the scene point (x, y, z) is drawn, into `out`: with
 * the lensing (`placePoint`), or through the camera's optics alone when `holes` is empty.
 */
function seenDirection(view: FlatView, holes: readonly LensingHole[], x: number, y: number, z: number, out: Float64Array): void {
  placePoint(view, holes, x, y, z, out);
  const n = Math.hypot(out[0]!, out[1]!, out[2]!);
  const s = n > 0 ? 1 / n : 0;
  out[0] = out[0]! * s;
  out[1] = out[1]! * s;
  out[2] = out[2]! * s;
}

const plusA = new Float64Array(3);
const minusA = new Float64Array(3);
const plusB = new Float64Array(3);
const minusB = new Float64Array(3);
const NO_HOLES: readonly LensingHole[] = [];

/**
 * The solid angle the picture of the small cross of half-width `eps` about (x, y, z), at right
 * angles to the line of sight (unit vectors a and b), covers, over the one it covers seen along
 * straight lines.
 */
function areaRatio(view: FlatView, holes: readonly LensingHole[], x: number, y: number, z: number, eps: number, d: number, a: readonly number[], b: readonly number[]): number {
  seenDirection(view, holes, x + eps * a[0]!, y + eps * a[1]!, z + eps * a[2]!, plusA);
  seenDirection(view, holes, x - eps * a[0]!, y - eps * a[1]!, z - eps * a[2]!, minusA);
  seenDirection(view, holes, x + eps * b[0]!, y + eps * b[1]!, z + eps * b[2]!, plusB);
  seenDirection(view, holes, x - eps * b[0]!, y - eps * b[1]!, z - eps * b[2]!, minusB);
  const jax = plusA[0]! - minusA[0]!;
  const jay = plusA[1]! - minusA[1]!;
  const jaz = plusA[2]! - minusA[2]!;
  const jbx = plusB[0]! - minusB[0]!;
  const jby = plusB[1]! - minusB[1]!;
  const jbz = plusB[2]! - minusB[2]!;
  const drawn = Math.hypot(jay * jbz - jaz * jby, jaz * jbx - jax * jbz, jax * jby - jay * jbx);
  // The same two chords seen along straight lines: 2 sin(atan(eps / d)) each, at right angles.
  const chord = (2 * eps) / Math.hypot(d, eps);
  const ratio = drawn / (chord * chord);
  return ratio > 0 && Number.isFinite(ratio) ? ratio : 1;
}

const crossA = [0, 0, 0];
const crossB = [0, 0, 0];

/**
 * Where a sphere of radius `radius` centred at the scene point (x, y, z) is drawn: the centre's
 * place (as `placePoint`) into `out`, and the returned factor its radius is drawn at. The factor
 * is the square root of the ratio of the solid angle the drawn picture covers to the one the
 * sphere covers seen along straight lines, measured by placing the four points one radius to
 * either side across the line of sight: the camera's aberration (exact) times the lensing
 * magnification of T02's map, which is held at 1 or more because a first image is never fainter
 * than its source (the map's own slope falls below 1 for a point far behind a hole, where it is
 * known to be poor). A round sphere stands in for the stretched image the lens pass draws, with
 * the same area and so, the surface brightness being unchanged, the same light. 1 for a camera at
 * rest far from every hole; between 1/5 and 5 always.
 */
export function placeBody(view: FlatView, holes: readonly LensingHole[], x: number, y: number, z: number, radius: number, out: Float64Array | number[]): number {
  placePoint(view, holes, x, y, z, out);
  const lx = x - view.cx;
  const ly = y - view.cy;
  const lz = z - view.cz;
  const d = Math.hypot(lx, ly, lz);
  if (!(radius > 0) || !(d > radius) || !Number.isFinite(d)) return 1;
  const eps = Math.min(Math.max(radius, 1e-6 * d), 0.25 * d);
  // Two unit vectors across the line of sight: from the view's up direction, else its right.
  let ax = view.uy * lz - view.uz * ly;
  let ay = view.uz * lx - view.ux * lz;
  let az = view.ux * ly - view.uy * lx;
  let an = Math.hypot(ax, ay, az);
  if (!(an > 1e-9 * d)) {
    ax = view.ry * lz - view.rz * ly;
    ay = view.rz * lx - view.rx * lz;
    az = view.rx * ly - view.ry * lx;
    an = Math.hypot(ax, ay, az);
  }
  if (!(an > 0)) return 1;
  crossA[0] = ax / an;
  crossA[1] = ay / an;
  crossA[2] = az / an;
  crossB[0] = (ly * crossA[2]! - lz * crossA[1]!) / d;
  crossB[1] = (lz * crossA[0]! - lx * crossA[2]!) / d;
  crossB[2] = (lx * crossA[1]! - ly * crossA[0]!) / d;
  const optics = areaRatio(view, NO_HOLES, x, y, z, eps, d, crossA, crossB);
  const both = holes.length > 0 ? areaRatio(view, holes, x, y, z, eps, d, crossA, crossB) : optics;
  const ratio = optics * Math.max(both / optics, 1);
  let s = Math.min(Math.max(Math.sqrt(ratio), 1 / IMAGE_SCALE_LIMIT), IMAGE_SCALE_LIMIT);
  // The drawn sphere must stay in front of the camera: never as large as its distance.
  if (radius * s > 0.999 * d) s = Math.max(1, (0.999 * d) / radius);
  return s;
}
