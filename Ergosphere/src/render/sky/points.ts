// The stars as points (plan T05 rev 3): a lookup table that lets a shader find, for any direction,
// the few stars near it, so that a star can be drawn at the resolution of the screen instead of
// the cube's. The cube's texels are 2 / size radians at a face's centre: on the phone tier's 512
// cube that is 3.9e-3 rad, about six screen pixels of a phone, and a star there is a smudge
// eleven pixels wide whatever the lens pass does. Points have no such floor.
//
// The one thing to know before changing anything: a star is listed in every bin its reach
// (`STAR_POINT_REACH`) touches, so a lookup reads ONE bin, the one its direction falls in, and
// still finds every star that can light it, also across a face's edge. The shader may therefore
// only draw a star out to that reach; where a pixel's footprint on the sky is so large that four
// standard deviations would pass it, the caller uses the cube's mip levels instead. Both conserve
// each star's flux (the patch is normalised on the sphere, as `starRadiance` is).
import { type StarAttributes, starRadiance } from './splat';
import { CUBE_FACES } from './cubemap';

/** Bins along an edge of each cube face. */
export const STAR_POINT_GRID = 128;
/**
 * A star is listed in every bin within this many radians of it. A bin is 2 / 128 = 0.0156 rad
 * across at a face's centre and about a third of that in a corner.
 */
export const STAR_POINT_REACH = 0.006;
/** The shader reads at most this many entries of a bin (the fullest bin of the catalogue that ships holds 16). Each bin's entries are sorted brightest first, so a fuller bin would lose its faintest. */
export const STAR_POINT_BIN_MAX = 24;
/** Width of the lookup textures, texels. */
export const STAR_POINT_TEXTURE_WIDTH = 1024;
/** Points on the reach's circle used to find the bins it touches. */
const RING = 24;

/** The two lookup textures as the GPU has them; null while the context is lost. */
export interface SkyPointTextures {
  readonly index: WebGLTexture | null;
  readonly entries: WebGLTexture | null;
}

/** What the pipeline looks for on the `SkyResource` it is given: a sky that can be drawn as points. */
export interface SkyWithPoints {
  readonly points: SkyPointTextures;
}

export interface StarPointTable {
  /** Per bin (face * GRID^2 + j * GRID + i): first entry and count, as RGBA32F texels (start, count, 0, 0). Rows of `STAR_POINT_TEXTURE_WIDTH`. */
  readonly index: Float32Array;
  readonly indexRows: number;
  /** Per entry two RGBA32F texels: (direction x, y, z, flux r) and (flux g, flux b, 0, 0). */
  readonly entries: Float32Array;
  readonly entryRows: number;
  /** Entries in all (a star counts once per bin it is listed in). */
  readonly entryCount: number;
  /** The fullest bin, before the cap; and how many entries the cap left out. */
  readonly binMax: number;
  readonly dropped: number;
}

/** The bin a direction falls in, as the shader's `starPointBin` finds it. */
export function starPointBin(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  let face: number;
  if (ax >= ay && ax >= az) face = x >= 0 ? 0 : 1;
  else if (ay >= az) face = y >= 0 ? 2 : 3;
  else face = z >= 0 ? 4 : 5;
  const f = CUBE_FACES[face]!;
  const m = x * f.forward[0] + y * f.forward[1] + z * f.forward[2];
  if (!(m > 0)) return 0;
  const u = (x * f.right[0] + y * f.right[1] + z * f.right[2]) / m;
  const v = (x * f.up[0] + y * f.up[1] + z * f.up[2]) / m;
  const g = STAR_POINT_GRID;
  const i = Math.min(Math.max(Math.floor(((u + 1) / 2) * g), 0), g - 1);
  const j = Math.min(Math.max(Math.floor(((v + 1) / 2) * g), 0), g - 1);
  return face * g * g + j * g + i;
}

/** Build the table from the stars' directions (the cube's frame) and fluxes. Deterministic. */
export function buildStarPoints(stars: readonly StarAttributes[]): StarPointTable {
  const bins = 6 * STAR_POINT_GRID * STAR_POINT_GRID;
  const lists: number[][] = Array.from({ length: bins }, () => []);
  const all: { dir: Float32Array; flux: Float32Array; at: number }[] = [];
  for (const s of stars) for (let i = 0; i < s.count; i++) all.push({ dir: s.dir, flux: s.flux, at: i });
  const touched = new Set<number>();
  for (let n = 0; n < all.length; n++) {
    const { dir, at } = all[n]!;
    const x = dir[3 * at]!;
    const y = dir[3 * at + 1]!;
    const z = dir[3 * at + 2]!;
    // Two directions at right angles to the star's, to walk round the circle of its reach.
    const ref = Math.abs(z) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let ex = ref[1]! * z - ref[2]! * y;
    let ey = ref[2]! * x - ref[0]! * z;
    let ez = ref[0]! * y - ref[1]! * x;
    const en = Math.hypot(ex, ey, ez);
    ex /= en;
    ey /= en;
    ez /= en;
    const fx = y * ez - z * ey;
    const fy = z * ex - x * ez;
    const fz = x * ey - y * ex;
    touched.clear();
    touched.add(starPointBin(x, y, z));
    for (const r of [0.25 * STAR_POINT_REACH, 0.5 * STAR_POINT_REACH, 0.75 * STAR_POINT_REACH, STAR_POINT_REACH]) {
      for (let k = 0; k < RING; k++) {
        const a = (2 * Math.PI * k) / RING;
        const c = r * Math.cos(a);
        const s = r * Math.sin(a);
        touched.add(starPointBin(x + c * ex + s * fx, y + c * ey + s * fy, z + c * ez + s * fz));
      }
    }
    for (const b of touched) lists[b]!.push(n);
  }
  const brightness = (n: number): number => {
    const { flux, at } = all[n]!;
    return flux[3 * at]! + flux[3 * at + 1]! + flux[3 * at + 2]!;
  };
  let entryCount = 0;
  let binMax = 0;
  let dropped = 0;
  for (const list of lists) {
    binMax = Math.max(binMax, list.length);
    // Brightest first, ties by order, so that the cap drops the faintest and the order is fixed.
    list.sort((p, q) => brightness(q) - brightness(p) || p - q);
    if (list.length > STAR_POINT_BIN_MAX) {
      dropped += list.length - STAR_POINT_BIN_MAX;
      list.length = STAR_POINT_BIN_MAX;
    }
    entryCount += list.length;
  }
  const W = STAR_POINT_TEXTURE_WIDTH;
  const indexRows = Math.ceil(bins / W);
  const index = new Float32Array(indexRows * W * 4);
  const entryRows = Math.max(1, Math.ceil((2 * entryCount) / W));
  const entries = new Float32Array(entryRows * W * 4);
  let next = 0;
  for (let b = 0; b < bins; b++) {
    const list = lists[b]!;
    index[4 * b] = next;
    index[4 * b + 1] = list.length;
    for (const n of list) {
      const { dir, flux, at } = all[n]!;
      const t = 8 * next;
      entries[t] = dir[3 * at]!;
      entries[t + 1] = dir[3 * at + 1]!;
      entries[t + 2] = dir[3 * at + 2]!;
      entries[t + 3] = flux[3 * at]!;
      entries[t + 4] = flux[3 * at + 1]!;
      entries[t + 5] = flux[3 * at + 2]!;
      next++;
    }
  }
  return { index, indexRows, entries, entryRows, entryCount, binMax, dropped };
}

/**
 * Radiance in direction (x, y, z) from the stars of the table, each a Gaussian of standard
 * deviation `sigma` normalised on the sphere: the twin of the GLSL `starPoints`. `sigma` must
 * keep four standard deviations inside `STAR_POINT_REACH` (`starPointSigmaOk`).
 */
export function starPoints(table: StarPointTable, x: number, y: number, z: number, sigma: number): [number, number, number] {
  const b = starPointBin(x, y, z);
  const start = table.index[4 * b]!;
  const count = Math.min(table.index[4 * b + 1]!, STAR_POINT_BIN_MAX);
  const out: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < count; k++) {
    const t = 8 * (start + k);
    const dx = x - table.entries[t]!;
    const dy = y - table.entries[t + 1]!;
    const dz = z - table.entries[t + 2]!;
    const r = starRadiance(dx * dx + dy * dy + dz * dz, sigma);
    out[0] += r * table.entries[t + 3]!;
    out[1] += r * table.entries[t + 4]!;
    out[2] += r * table.entries[t + 5]!;
  }
  return out;
}

/** True when a star of this width can be drawn from the table: its patch (four standard deviations) lies within the reach. */
export function starPointSigmaOk(sigma: number): boolean {
  return sigma > 0 && 4 * sigma <= STAR_POINT_REACH;
}
