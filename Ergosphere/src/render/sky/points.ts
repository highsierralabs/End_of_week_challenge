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
  const builder = startStarPoints(stars);
  while (!builder.step(Infinity));
  return builder.result();
}

/** A table being built a slice at a time (Rev 5): `step` until it returns true, then `result`. */
export interface StarPointBuilder {
  /** Work until `performance.now()` passes `deadline` (Infinity: to the end). True when the table is done. */
  step(deadline: number): boolean;
  /** The table; throws before `step` has returned true. */
  result(): StarPointTable;
}

/** Stars binned between two looks at the clock. */
const STARS_PER_LOOK = 256;

/**
 * Start building the table (Rev 5, backlog D4). The same table as before, built so that it can
 * be spread over many short slices: binning the fainter stars took about 0.3 s of the main
 * thread in one go, the first frame gap after the first picture. Each star's bins are found once
 * (deduplicated with a stamp per bin, not a set), the pairs are sorted by bin with a counting
 * sort, and each bin is ordered brightest first with ties by order, exactly as before.
 */
export function startStarPoints(stars: readonly StarAttributes[]): StarPointBuilder {
  const bins = 6 * STAR_POINT_GRID * STAR_POINT_GRID;
  let total = 0;
  for (const s of stars) total += s.count;
  // Star n is star `at[n]` of list `of[n]`.
  const of = new Int32Array(total);
  const at = new Int32Array(total);
  const bright = new Float64Array(total);
  {
    let n = 0;
    for (let k = 0; k < stars.length; k++) {
      const s = stars[k]!;
      for (let i = 0; i < s.count; i++, n++) {
        of[n] = k;
        at[n] = i;
        bright[n] = s.flux[3 * i]! + s.flux[3 * i + 1]! + s.flux[3 * i + 2]!;
      }
    }
  }
  const ringCos = new Float64Array(RING);
  const ringSin = new Float64Array(RING);
  for (let k = 0; k < RING; k++) {
    ringCos[k] = Math.cos((2 * Math.PI * k) / RING);
    ringSin[k] = Math.sin((2 * Math.PI * k) / RING);
  }
  const radii = [0.25 * STAR_POINT_REACH, 0.5 * STAR_POINT_REACH, 0.75 * STAR_POINT_REACH, STAR_POINT_REACH];
  const stamp = new Int32Array(bins).fill(-1);
  // (bin, star) pairs, in star order; grown as needed.
  let pairBin = new Int32Array(Math.max(64, total * 4));
  let pairStar = new Int32Array(pairBin.length);
  let pairs = 0;
  const add = (b: number, n: number): void => {
    if (stamp[b] === n) return;
    stamp[b] = n;
    if (pairs === pairBin.length) {
      const grow = (a: Int32Array<ArrayBuffer>): Int32Array<ArrayBuffer> => {
        const bigger = new Int32Array(a.length * 2);
        bigger.set(a);
        return bigger;
      };
      pairBin = grow(pairBin);
      pairStar = grow(pairStar);
    }
    pairBin[pairs] = b;
    pairStar[pairs] = n;
    pairs++;
  };

  let phase: 'bin' | 'order' | 'pack' | 'done' = 'bin';
  let next = 0;
  let starts: Int32Array | null = null;
  let members: Int32Array | null = null;
  let orderedBin = 0;
  let table: StarPointTable | null = null;
  let binMax = 0;
  let dropped = 0;
  let entryCount = 0;
  const clock = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  const binStar = (n: number): void => {
    const s = stars[of[n]!]!;
    const i = at[n]!;
    const x = s.dir[3 * i]!;
    const y = s.dir[3 * i + 1]!;
    const z = s.dir[3 * i + 2]!;
    // Two directions at right angles to the star's, to walk round the circle of its reach.
    const near = Math.abs(z) < 0.9;
    const rx = near ? 0 : 1;
    const rz = near ? 1 : 0;
    let ex = -rz * y;
    let ey = rz * x - rx * z;
    let ez = rx * y;
    const en = Math.hypot(ex, ey, ez);
    ex /= en;
    ey /= en;
    ez /= en;
    const fx = y * ez - z * ey;
    const fy = z * ex - x * ez;
    const fz = x * ey - y * ex;
    add(starPointBin(x, y, z), n);
    for (const r of radii) {
      for (let k = 0; k < RING; k++) {
        const c = r * ringCos[k]!;
        const sn = r * ringSin[k]!;
        add(starPointBin(x + c * ex + sn * fx, y + c * ey + sn * fy, z + c * ez + sn * fz), n);
      }
    }
  };

  return {
    step(deadline) {
      while (phase !== 'done') {
        if (phase === 'bin') {
          while (next < total) {
            const stop = Math.min(total, next + STARS_PER_LOOK);
            for (; next < stop; next++) binStar(next);
            if (clock() > deadline) return false;
          }
          // Counting sort of the pairs by bin; within a bin they stay in star order.
          const count = new Int32Array(bins + 1);
          for (let p = 0; p < pairs; p++) count[pairBin[p]! + 1]!++;
          for (let b = 0; b < bins; b++) count[b + 1]! += count[b]!;
          starts = count;
          members = new Int32Array(pairs);
          const fill = count.slice(0, bins);
          for (let p = 0; p < pairs; p++) members[fill[pairBin[p]!]!++] = pairStar[p]!;
          phase = 'order';
          if (clock() > deadline) return false;
        } else if (phase === 'order') {
          const st = starts!;
          const m = members!;
          for (; orderedBin < bins; orderedBin++) {
            const a = st[orderedBin]!;
            const b = st[orderedBin + 1]!;
            const len = b - a;
            binMax = Math.max(binMax, len);
            if (len > 1) {
              // Brightest first, ties by order, so that the cap drops the faintest and the order is fixed.
              const list = Array.from(m.subarray(a, b));
              list.sort((p, q) => bright[q]! - bright[p]! || p - q);
              m.set(list, a);
            }
            entryCount += Math.min(len, STAR_POINT_BIN_MAX);
            if (len > STAR_POINT_BIN_MAX) dropped += len - STAR_POINT_BIN_MAX;
            if ((orderedBin & 1023) === 1023 && clock() > deadline) {
              orderedBin++;
              return false;
            }
          }
          phase = 'pack';
        } else {
          const st = starts!;
          const m = members!;
          const W = STAR_POINT_TEXTURE_WIDTH;
          const indexRows = Math.ceil(bins / W);
          const index = new Float32Array(indexRows * W * 4);
          const entryRows = Math.max(1, Math.ceil((2 * entryCount) / W));
          const entries = new Float32Array(entryRows * W * 4);
          let e = 0;
          for (let b = 0; b < bins; b++) {
            const a = st[b]!;
            const len = Math.min(st[b + 1]! - a, STAR_POINT_BIN_MAX);
            index[4 * b] = e;
            index[4 * b + 1] = len;
            for (let k = 0; k < len; k++) {
              const n = m[a + k]!;
              const s = stars[of[n]!]!;
              const i = at[n]!;
              const t = 8 * e;
              entries[t] = s.dir[3 * i]!;
              entries[t + 1] = s.dir[3 * i + 1]!;
              entries[t + 2] = s.dir[3 * i + 2]!;
              entries[t + 3] = s.flux[3 * i]!;
              entries[t + 4] = s.flux[3 * i + 1]!;
              entries[t + 5] = s.flux[3 * i + 2]!;
              e++;
            }
          }
          table = { index, indexRows, entries, entryRows, entryCount, binMax, dropped };
          phase = 'done';
        }
      }
      return true;
    },
    result() {
      if (!table) throw new Error('The star table is not built yet: call step until it returns true.');
      return table;
    },
  };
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
