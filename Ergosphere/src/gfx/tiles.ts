// How a target is cut into horizontal bands for tiled draws, and how the cases of a shader
// self-test are laid out in a texture. Pure arithmetic, tested in Node (tests/gfx/tiles.test.ts).
//
// The one thing to know before changing anything: the bands must cover every row exactly once.
// A GPGPU pass that skipped a row would leave stale texels, and one that drew a row twice would
// integrate it twice.

/** The number of bands really used: at least one, at most one per row of texels. */
export function tileCount(height: number, rows: number): number {
  const h = Math.max(1, Math.floor(height));
  if (!Number.isFinite(rows)) return 1;
  return Math.max(1, Math.min(h, Math.floor(rows)));
}

/** First row of band `index` of `count`; `tileStart(height, count, count)` is the height. */
export function tileStart(height: number, count: number, index: number): number {
  return Math.floor((Math.max(0, Math.min(count, index)) * Math.floor(height)) / count);
}

export interface SelfTestLayout {
  /** Cases the inputs hold. */
  readonly cases: number;
  /** Cases per row of the output target; the output is `cols` by `rows`. */
  readonly cols: number;
  readonly rows: number;
  /** Width of the input texture: `cols * texelsIn`. Its height is `rows`. */
  readonly inputWidth: number;
}

/** Most cases in a row of a self-test: wide enough to be cheap, narrow enough for any GPU. */
export const SELF_TEST_MAX_COLS = 256;

/**
 * Lay the cases of a self-test out row by row. Case `i` is the output texel
 * `(i % cols, floor(i / cols))` and reads the input texels `(x * texelsIn + j, y)`.
 */
export function selfTestLayout(floatCount: number, texelsIn: number, maxTextureSize: number): SelfTestLayout {
  if (!Number.isInteger(texelsIn) || texelsIn < 1 || texelsIn > 16) throw new RangeError(`texelsIn is 1 to 16, not ${String(texelsIn)}.`);
  const perCase = 4 * texelsIn;
  if (floatCount <= 0 || floatCount % perCase !== 0) {
    throw new RangeError(`A self-test with ${texelsIn} texel(s) per case takes ${perCase} floats per case; ${floatCount} is not a whole number of cases.`);
  }
  const cases = floatCount / perCase;
  const cols = Math.max(1, Math.min(cases, SELF_TEST_MAX_COLS, Math.floor(maxTextureSize / texelsIn)));
  const rows = Math.ceil(cases / cols);
  if (rows > maxTextureSize) throw new RangeError(`${cases} cases do not fit a ${maxTextureSize} texel texture.`);
  return { cases, cols, rows, inputWidth: cols * texelsIn };
}
