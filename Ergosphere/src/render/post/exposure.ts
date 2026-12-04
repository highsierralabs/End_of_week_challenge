// Automatic exposure: how bright the frame is, what exposure that asks for, and how the
// exposure in use eases towards it. Pure and Float64; the layer in layer.ts feeds it the
// smallest bloom level, read back from the GPU.
//
// The one thing to know before changing anything: the plain log-average of a frame fails on
// exactly the pictures this build shows. A bright disk on a black sky has a log-average far
// below the disk (most of the frame is nearly black), so an exposure that puts that average at
// mid-grey burns the disk out completely. So texels darker than a few stops below the frame's
// highlights are counted as if they were at that level: the black sky cannot pull the exposure
// up without limit, and a frame that is evenly lit is still metered exactly as the textbook
// says.

/** Luminance of linear sRGB (ITU-R BT.709 primaries, D65): the Y row of the RGB to XYZ matrix. */
export function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The scene's log-average luminance is mapped to this value, the "key" of a normally lit
 * scene (Reinhard, Stark, Shirley and Ferwerda 2002, "Photographic tone reproduction for
 * digital images", ACM Transactions on Graphics 21, 267: equations 1 and 2, a = 0.18; cited
 * from memory, the paper was not re-read for this build).
 */
export const EXPOSURE_KEY = 0.18;
/** Texels this many stops below the brightest texel, or darker, count as being at that level. */
export const METER_RANGE_STOPS = 4;
/** Exposure is kept within this many stops of 1, so that nothing downstream meets an infinity. */
export const EXPOSURE_LIMIT_STOPS = 40;
/** Seconds for the exposure to cover most of the way: quick to darken, slower to brighten, as an eye is. */
export const ADAPT_DARKEN_S = 0.3;
export const ADAPT_BRIGHTEN_S = 1.2;

/** A texel's luminance as the meter counts it: what is not a number, or is negative, is black. */
function metered(texels: ArrayLike<number>, i: number): number {
  const y = luminance(texels[i * 4]!, texels[i * 4 + 1]!, texels[i * 4 + 2]!);
  return y > 0 && Number.isFinite(y) ? y : 0;
}

/**
 * The frame's metered luminance from RGBA texels (four numbers each, linear radiance): the
 * log-average (Reinhard et al. 2002, equation 1) of the texels' luminances, each raised to at
 * least `2^-METER_RANGE_STOPS` of the brightest. The texels are those of the smallest bloom
 * level, each already the mean of a large patch of the frame, so the brightest of them is a
 * bright region and not a stray pixel. Null for a frame with no light in it, which says
 * nothing about what exposure to use. Allocates nothing.
 */
export function meterLuminance(texels: ArrayLike<number>): number | null {
  const n = Math.floor(texels.length / 4);
  let high = 0;
  for (let i = 0; i < n; i++) high = Math.max(high, metered(texels, i));
  if (!(high > 0)) return null;
  const floor = high * 2 ** -METER_RANGE_STOPS;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.log(Math.max(metered(texels, i), floor));
  return Math.exp(sum / n);
}

/** The exposure, in stops (powers of two), that puts a metered luminance at the key. */
export function exposureStops(metered: number): number {
  if (!(metered > 0) || !Number.isFinite(metered)) return 0;
  return clampStops(Math.log2(EXPOSURE_KEY / metered));
}

export function clampStops(stops: number): number {
  if (!Number.isFinite(stops)) return 0;
  return Math.min(EXPOSURE_LIMIT_STOPS, Math.max(-EXPOSURE_LIMIT_STOPS, stops));
}

/**
 * The exposure in use after `dt` wall seconds, eased from `stops` towards `target`: an
 * exponential approach in stops, so the same change always takes the same time whatever the
 * frame rate. A `dt` of zero or less changes nothing.
 */
export function easeExposure(stops: number, target: number, dt: number): number {
  if (!(dt > 0)) return stops;
  const tau = target < stops ? ADAPT_DARKEN_S : ADAPT_BRIGHTEN_S;
  return clampStops(stops + (target - stops) * (1 - Math.exp(-dt / tau)));
}

/** The factor radiance is multiplied by: 2 to the power of the automatic stops plus the visitor's trim. */
export function exposureFactor(stops: number, trim: number): number {
  return 2 ** clampStops(clampStops(stops) + (Number.isFinite(trim) ? trim : 0));
}
