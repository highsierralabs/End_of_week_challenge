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
// says. How many stops "a few" is depends on the view (Rev 9): 4 in true colour, 16 in the
// display view, where a star's surface is far brighter than the disk's display scale and must be
// allowed to clip rather than set the exposure.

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
/**
 * Texels this many stops below the brightest texel, or darker, count as being at that level. The
 * meter of true colour, where every surface is drawn at its physical radiance: a camera exposed
 * for the brightest thing in view.
 */
export const METER_RANGE_STOPS = 4;
/**
 * The same range in the display view (Rev 9, 2026-12-05). There the disk is drawn at a display
 * scale (its brightest ring face-on at radiance 0.5, plan T04) while a star's surface keeps its
 * radiance, up to about 500 for a 31,000 K companion (plan T16), so the two are not on one scale
 * and metering for the brightest patch put the disk 8 stops down. With 16 stops the floor sits
 * near the sky's own level: the frame is metered as a plain log-average of what is in it, so a
 * star in a corner clips to white, as a highlight does in a camera, and only a star covering
 * about a third of the frame or more closes the exposure down.
 */
export const METER_DISPLAY_RANGE_STOPS = 16;

/** The meter's range for a view: the display view's wide one, or true colour's narrow one. */
export function meterRangeStops(trueColour: boolean): number {
  return trueColour ? METER_RANGE_STOPS : METER_DISPLAY_RANGE_STOPS;
}
/**
 * The most the automatic exposure may be, in stops: 0, the exposure the scene is drawn for.
 * The sky map puts the faintest naked-eye stars just above black where radiance 1 is white
 * (plan T05, `SKY_FLUX_V0`), the lens pass draws a disk's hottest ring at radiance 1 and a
 * star's surface at 8 (plan T04). So metering may close the exposure down when something
 * bright fills the frame, and never opens it past this. A camera is the same: its exposure
 * has a longest shutter time and a widest aperture, and a photograph of the night sky taken at
 * that limit is black with points of light on it, not grey. Without the limit a frame of sky
 * alone was metered about ten stops up (seen in the app, rev 2) and every star was a white disc.
 */
export const EXPOSURE_SKY_STOPS = 0;
/**
 * The sky's own reference exposure, in stops (QA rev, 2026-12-05): how far the automatic exposure
 * may open past `EXPOSURE_SKY_STOPS` while nothing in view is brighter than the stars. A camera
 * pointed at a star field with nothing bright in it exposes for the stars; at 0 stops a black
 * hole with no disk was a black shadow on a nearly black sky (mean 0.4 of 255 in the app). 2.5
 * stops (5.7 times) shows the stars to about magnitude 6 as clear points and lets the brightest
 * bloom a little, while the meter's frame stays almost black: still a night sky, not grey.
 */
export const EXPOSURE_STARS_STOPS = 2.5;
/**
 * The brightest metered patch (a texel of the smallest bloom level, the mean of a large part of
 * the frame) may be at most this luminance after the exposure is opened past
 * `EXPOSURE_SKY_STOPS`. A sky of stars alone meters at about 0.001; a disk or a star's surface
 * covering a few percent of a patch is above this already, so with any of them in view the
 * ceiling is back at `EXPOSURE_SKY_STOPS` and the scene is drawn as before.
 */
export const STARFIELD_PATCH_MAX = 0.015;
/** Exposure is kept within this many stops of 1, so that nothing downstream meets an infinity. */
export const EXPOSURE_LIMIT_STOPS = 40;
/** Seconds for the exposure to cover most of the way: quick to darken, slower to brighten, as an eye is. */
export const ADAPT_DARKEN_S = 0.3;
export const ADAPT_BRIGHTEN_S = 0.6;

/** A texel's luminance as the meter counts it: what is not a number, or is negative, is black. */
function metered(texels: ArrayLike<number>, i: number): number {
  const y = luminance(texels[i * 4]!, texels[i * 4 + 1]!, texels[i * 4 + 2]!);
  return y > 0 && Number.isFinite(y) ? y : 0;
}

/**
 * The frame's metered luminance from RGBA texels (four numbers each, linear radiance): the
 * log-average (Reinhard et al. 2002, equation 1) of the texels' luminances, each raised to at
 * least `2^-rangeStops` of the brightest (`METER_RANGE_STOPS` unless told otherwise). The
 * texels are those of the smallest bloom level, each already the mean of a large patch of the
 * frame, so the brightest of them is a bright region and not a stray pixel. Null for a frame
 * with no light in it, which says nothing about what exposure to use. Allocates nothing.
 */
export function meterLuminance(texels: ArrayLike<number>, rangeStops: number = METER_RANGE_STOPS): number | null {
  const n = Math.floor(texels.length / 4);
  let high = 0;
  for (let i = 0; i < n; i++) high = Math.max(high, metered(texels, i));
  if (!(high > 0)) return null;
  const range = rangeStops > 0 && Number.isFinite(rangeStops) ? rangeStops : METER_RANGE_STOPS;
  const floor = high * 2 ** -range;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.log(Math.max(metered(texels, i), floor));
  return Math.exp(sum / n);
}

/** What `meterFrame` measures: the metered luminance and the brightest patch, both in linear radiance. */
export interface MeterReading {
  readonly luminance: number;
  readonly high: number;
}

/** `meterLuminance` and the brightest patch it was measured against. Null for a frame with no light. Allocates one small object. */
export function meterFrame(texels: ArrayLike<number>, rangeStops: number = METER_RANGE_STOPS): MeterReading | null {
  const lum = meterLuminance(texels, rangeStops);
  if (lum === null) return null;
  const n = Math.floor(texels.length / 4);
  let high = 0;
  for (let i = 0; i < n; i++) high = Math.max(high, metered(texels, i));
  return { luminance: lum, high };
}

/**
 * How far the automatic exposure may open, in stops, given the brightest metered patch: up to
 * `EXPOSURE_STARS_STOPS` while that patch would stay at or below `STARFIELD_PATCH_MAX`, never less
 * than `EXPOSURE_SKY_STOPS`. An unknown patch (not a number, none at all) gives the plain ceiling.
 */
export function skyCeilingStops(high: number): number {
  if (!(high > 0) || !Number.isFinite(high)) return EXPOSURE_SKY_STOPS;
  const room = Math.log2(STARFIELD_PATCH_MAX / high);
  return Math.min(EXPOSURE_STARS_STOPS, Math.max(EXPOSURE_SKY_STOPS, room));
}

/** The exposure, in stops (powers of two), that puts a metered luminance at the key. */
export function exposureStops(metered: number): number {
  if (!(metered > 0) || !Number.isFinite(metered)) return 0;
  return clampStops(Math.log2(EXPOSURE_KEY / metered));
}

/**
 * The exposure the automatic control aims for, in stops, for a metered luminance: what puts it
 * at the key, but never more than the ceiling `skyCeilingStops(high)`, which is
 * `EXPOSURE_SKY_STOPS` unless the frame's brightest patch `high` is no brighter than a star
 * field. Without `high` the ceiling is `EXPOSURE_SKY_STOPS`. The limit is part of the target,
 * not of the easing, so the exposure never spends time heading for a value it may not reach.
 */
export function autoExposureStops(metered: number, high: number = Number.POSITIVE_INFINITY): number {
  if (!(metered > 0) || !Number.isFinite(metered)) return 0;
  return Math.min(skyCeilingStops(high), exposureStops(metered));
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
