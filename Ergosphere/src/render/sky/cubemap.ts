// Directions on the sky and where they fall on a cube map (plan T05): right ascension and
// declination to a unit vector, a unit vector to a cube face and a place on it, and back.
//
// The one thing to know before changing anything: `CUBE_FACES` is not a free choice. It is the
// rule the GPU itself uses when a shader calls `texture(samplerCube, direction)` (OpenGL ES 3.0
// specification, "Cube Map Texture Selection": the table of sc, tc and ma per major axis),
// written out as a basis per face. The stars are drawn into each face with this basis, so a
// lookup by direction finds them again. Change a sign here and the sky is mirrored on one face
// only. The dev page checks the table against the GPU: it looks a star up by its direction.
import { type Vec3 } from '../../contracts/math';

export interface CubeFace {
  readonly name: string;
  /** The face's outward axis: the direction at the centre of the face. */
  readonly forward: Vec3;
  /** The direction in which the face's texture coordinate s grows. */
  readonly right: Vec3;
  /** The direction in which the face's texture coordinate t grows. */
  readonly up: Vec3;
}

/** The six faces in the order of the GL constants TEXTURE_CUBE_MAP_POSITIVE_X + i. */
export const CUBE_FACES: readonly CubeFace[] = [
  { name: '+x', forward: [1, 0, 0], right: [0, 0, -1], up: [0, -1, 0] },
  { name: '-x', forward: [-1, 0, 0], right: [0, 0, 1], up: [0, -1, 0] },
  { name: '+y', forward: [0, 1, 0], right: [1, 0, 0], up: [0, 0, 1] },
  { name: '-y', forward: [0, -1, 0], right: [1, 0, 0], up: [0, 0, -1] },
  { name: '+z', forward: [0, 0, 1], right: [1, 0, 0], up: [0, -1, 0] },
  { name: '-z', forward: [0, 0, -1], right: [-1, 0, 0], up: [0, -1, 0] },
];

/**
 * The unit vector of a place on the sky: x towards right ascension 0 on the equator, y towards
 * right ascension 6 h, z towards the north celestial pole. Angles in radians.
 */
export function raDecToDir(ra: number, dec: number): Vec3 {
  const c = Math.cos(dec);
  return [c * Math.cos(ra), c * Math.sin(ra), Math.sin(dec)];
}

/** Right ascension (0 to 2 pi) and declination of a direction, radians. The direction need not be unit. */
export function dirToRaDec(dir: Vec3): { ra: number; dec: number } {
  const n = Math.hypot(dir[0], dir[1], dir[2]);
  if (!(n > 0)) return { ra: 0, dec: 0 };
  let ra = Math.atan2(dir[1], dir[0]);
  if (ra < 0) ra += 2 * Math.PI;
  return { ra, dec: Math.asin(Math.min(Math.max(dir[2] / n, -1), 1)) };
}

/** Where a direction lands: the face (0 to 5) and the texture coordinates on it, each 0 to 1. */
export interface CubePlace {
  readonly face: number;
  readonly s: number;
  readonly t: number;
}

/**
 * The face a direction points into and its texture coordinates there, as the GPU computes them.
 * The face is the one whose axis has the largest component; on a tie x wins over y over z. A
 * zero vector goes to the centre of +x.
 */
export function dirToCube(dir: Vec3): CubePlace {
  const ax = Math.abs(dir[0]);
  const ay = Math.abs(dir[1]);
  const az = Math.abs(dir[2]);
  let face: number;
  if (ax >= ay && ax >= az) face = dir[0] >= 0 ? 0 : 1;
  else if (ay >= az) face = dir[1] >= 0 ? 2 : 3;
  else face = dir[2] >= 0 ? 4 : 5;
  const f = CUBE_FACES[face]!;
  const m = dir[0] * f.forward[0] + dir[1] * f.forward[1] + dir[2] * f.forward[2];
  if (!(m > 0)) return { face: 0, s: 0.5, t: 0.5 };
  const u = (dir[0] * f.right[0] + dir[1] * f.right[1] + dir[2] * f.right[2]) / m;
  const v = (dir[0] * f.up[0] + dir[1] * f.up[1] + dir[2] * f.up[2]) / m;
  return { face, s: (u + 1) / 2, t: (v + 1) / 2 };
}

/** The unit direction of texture coordinates (s, t), each 0 to 1, on a face. The inverse of `dirToCube`. */
export function cubeToDir(face: number, s: number, t: number): Vec3 {
  const f = CUBE_FACES[face];
  if (!f) throw new RangeError(`A cube has faces 0 to 5, not ${face}.`);
  const u = 2 * s - 1;
  const v = 2 * t - 1;
  const x = f.forward[0] + u * f.right[0] + v * f.up[0];
  const y = f.forward[1] + u * f.right[1] + v * f.up[1];
  const z = f.forward[2] + u * f.right[2] + v * f.up[2];
  const n = Math.hypot(x, y, z);
  return [x / n, y / n, z / n];
}

/** The solid angle seen from the centre of a cube of half-width 1 of the rectangle from (0,0) to (u,v) on a face. */
function cornerArea(u: number, v: number): number {
  return Math.atan2(u * v, Math.sqrt(u * u + v * v + 1));
}

/**
 * The solid angle, in steradians, of texel (i, j) of a face `size` texels wide: exact, from the
 * closed form for a rectangle on a plane at distance 1. The texels of one face add up to a
 * sixth of the sphere. A texel at the centre of a face covers 5.2 times the solid angle of one
 * in a corner.
 */
export function texelSolidAngle(size: number, i: number, j: number): number {
  const u0 = (2 * i) / size - 1;
  const u1 = (2 * (i + 1)) / size - 1;
  const v0 = (2 * j) / size - 1;
  const v1 = (2 * (j + 1)) / size - 1;
  return cornerArea(u1, v1) - cornerArea(u0, v1) - cornerArea(u1, v0) + cornerArea(u0, v0);
}
