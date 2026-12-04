// How HDR radiance becomes a displayable colour: the tone curve, the sRGB transfer function and
// the dither, in Float64. These are the TypeScript twins of the `tonemap` chunk in post.glsl.ts:
// the same names and the same arithmetic, compared on the GPU by selftest.ts (architecture.md
// section 10).
//
// The one thing to know before changing anything: the curve works on one number, the largest
// of the three channels, and the colour is scaled as a whole and then mixed towards white. So
// hue never changes, and no channel can clip before the others: a disk that is far too bright
// goes white, not yellow or a flat primary. A curve applied to each channel by itself, which is
// how such curves are usually published, would do exactly that.

export type Rgb = readonly [number, number, number];

/** Which scalar curve compresses the peak. The values are what the shader's `u_curve` takes. */
export const CURVES = { neutral: 0, filmic: 1 } as const;
export type CurveId = (typeof CURVES)[keyof typeof CURVES];
/** The curve in use unless a dev page asks for the other (plan T06, decision log). */
export const DEFAULT_CURVE: CurveId = CURVES.neutral;

/**
 * Where highlight compression starts and how fast highlights lose their colour: K_s = 0.8 - F90
 * with F90 = 0.04, and K_d = 0.15, from the Khronos PBR Neutral tone mapper (Khronos Group
 * 2024, "PBR Neutral Tone Mapping" specification, the parameter list and the two formulas
 * under "Tone Mapping"; github.com/KhronosGroup/ToneMapping, PBR_Neutral). Read 2026-12-04.
 */
export const TONEMAP_START = 0.76;
export const TONEMAP_DESATURATION = 0.15;
/** Exposed radiance above this is treated as this: far past white, and it keeps infinities out of the arithmetic. */
export const TONEMAP_MAX_IN = 1e6;

/**
 * The neutral curve: the identity up to `TONEMAP_START`, then a hyperbola that approaches 1,
 * meeting the identity with the same slope. Khronos PBR Neutral, the compression formula
 * `p_n = 1 - (1 - K_s)^2 / (p + 1 - 2 K_s)` (source above). The specification's first step, an
 * offset that takes out a surface's 4 percent mirror reflection, is left out: what is drawn
 * here emits light and has no such reflection.
 */
export function tonemapCurveNeutral(x: number): number {
  if (!(x > TONEMAP_START)) return x > 0 ? x : 0;
  const d = 1 - TONEMAP_START;
  return 1 - (d * d) / (x + d - TONEMAP_START);
}

/**
 * The filmic curve: Narkowicz's fit to the ACES reference rendering,
 * `x (2.51 x + 0.03) / (x (2.43 x + 0.59) + 0.14)` limited to 1 (Narkowicz 2016, "ACES Filmic
 * Tone Mapping Curve", knarkowicz.wordpress.com, the function `ACESFilm`; read 2026-12-04).
 * It has a toe that darkens faint light and it lifts mid-grey, which is why it is not the
 * default here.
 */
export function tonemapCurveFilmic(x: number): number {
  if (!(x > 0)) return 0;
  return Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
}

export function tonemapCurve(x: number, curve: CurveId = DEFAULT_CURVE): number {
  return curve === CURVES.filmic ? tonemapCurveFilmic(x) : tonemapCurveNeutral(x);
}

/**
 * Exposed linear radiance to a linear colour between 0 and 1, hue kept. The peak channel is
 * compressed by the curve and the colour scaled with it; then the colour is mixed towards a
 * white of the same peak by `g = 1 - 1 / (K_d (peak - newPeak) + 1)`, the desaturation of the
 * Khronos PBR Neutral specification (source above), so that the more a highlight was
 * compressed the whiter it is.
 */
export function tonemap(color: Rgb, curve: CurveId = DEFAULT_CURVE): Rgb {
  const r = Math.min(color[0] > 0 ? color[0] : 0, TONEMAP_MAX_IN);
  const g = Math.min(color[1] > 0 ? color[1] : 0, TONEMAP_MAX_IN);
  const b = Math.min(color[2] > 0 ? color[2] : 0, TONEMAP_MAX_IN);
  const peak = Math.max(r, g, b);
  if (!(peak > 0)) return [0, 0, 0];
  const newPeak = tonemapCurve(peak, curve);
  const k = newPeak / peak;
  const white = 1 - 1 / (TONEMAP_DESATURATION * Math.max(peak - newPeak, 0) + 1);
  return [r * k + (newPeak - r * k) * white, g * k + (newPeak - g * k) * white, b * k + (newPeak - b * k) * white];
}

/**
 * The sRGB transfer function for one channel: linear light, 0 to 1, to the encoded value, 0 to
 * 1 (IEC 61966-2-1:1999: 12.92 c below 0.0031308, else 1.055 c^(1/2.4) - 0.055).
 */
export function linearToSrgb(c: number): number {
  const x = Math.min(1, Math.max(0, c));
  return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}

/**
 * A 32-bit integer hash: two rounds of xor-shift and multiply with the constants of Wellons'
 * "lowbias32" (Wellons 2018, "Prospecting for Hash Functions", nullprogram.com; the constants
 * are from memory, not re-read, and only the evenness of the output matters here: the tests
 * measure it).
 */
export function hash32(value: number): number {
  let x = value >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

/**
 * Noise for one channel of one pixel of one frame with a triangular distribution on [-1, 1):
 * the sum of two independent uniform values minus one. Triangular noise of one code value
 * makes the rounding error of an 8-bit output independent of the signal in both its mean and
 * its variance, which is what removes banding without the noise itself pulsing (Lipshitz,
 * Wannamaker and Vanderkooy 1992, "Quantization and dither: a theoretical survey", Journal of
 * the Audio Engineering Society 40, 355; cited from memory, not re-read for this build).
 */
export function ditherTriangle(x: number, y: number, seed: number, channel: number): number {
  const inner = hash32(((y >>> 0) + Math.imul(0x85ebca6b, ((seed >>> 0) * 4 + channel) >>> 0)) >>> 0);
  const n = hash32(((x >>> 0) + Math.imul(0x9e3779b9, inner)) >>> 0);
  return ((n & 0xffff) + (n >>> 16)) / 65536 - 1;
}

/**
 * How much of the dither an encoded value `v`, in code values (0 to 255), is given: all of it,
 * except within half a code value of black or white, where it shrinks to nothing. Without
 * that, noise around a black sky would round up to 1 in one pixel out of eight and the sky
 * would never be black.
 */
export function ditherAmplitude(v: number): number {
  return Math.min(1, Math.max(0, 2 * v)) * Math.min(1, Math.max(0, 2 * (255 - v)));
}

/** The 8-bit value a channel is stored as: sRGB-encoded `srgb` (0 to 1) with the dither of its pixel. */
export function ditheredCode(srgb: number, x: number, y: number, seed: number, channel: number): number {
  const v = Math.min(1, Math.max(0, srgb)) * 255;
  return Math.min(255, Math.max(0, Math.round(v + ditherAmplitude(v) * ditherTriangle(x, y, seed, channel))));
}
