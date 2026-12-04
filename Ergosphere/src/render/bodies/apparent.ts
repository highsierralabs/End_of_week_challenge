// Where a rasterized body or trail point is drawn so that it sits on its first lensed image
// (plan T16): the true position moved by T02's light-bending map (Beloborodov 2002, in
// src/physics/kerr/lensmap.ts), summed over the holes of the scene. Float64, on the CPU.
//
// The one thing to know before changing anything: this runs on the CPU in Float64 and not in
// the vertex shader, although the `lensmap` chunk exists. The map rebuilds a direction from the
// angle it makes with the hole, and for a body a billion gravitational radii from the hole seen
// from close by, Float32 leaves that angle good to a few ten-thousandths of a radian: the body
// would shake by pixels. The formula itself lives only in T02's file; this file decides when it
// applies and blends it in and out.
import { type Vec3 } from '../../contracts/math';
import { LENSMAP_MIN_RADIUS_M, lensmapApparent } from '../../physics/kerr/lensmap';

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
    const image = lensmapApparent(rel, cam, h.mass);
    const dx = image[0] - rel[0];
    const dy = image[1] - rel[1];
    const dz = image[2] - rel[2];
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) continue;
    out[0] = out[0]! + w * dx;
    out[1] = out[1]! + w * dy;
    out[2] = out[2]! + w * dz;
    any = true;
  }
  return any;
}
