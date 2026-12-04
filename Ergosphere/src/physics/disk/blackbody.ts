// The colour and brightness of a hot surface: Planck's law seen through the CIE 1931 standard
// observer, and the one table from temperature to linear sRGB that the lens pass uploads
// (architecture.md section 5.2, "a redshifted blackbody is a blackbody").
//
// The one thing to know before changing anything: the table stores colour and brightness
// separately. Three numbers are a linear sRGB colour of luminance exactly 1; the fourth is the
// natural logarithm of the luminance. Brightness runs over about sixty powers of e between
// 500 K and 1e8 K, so it can only be interpolated as a logarithm, and `blackbodyLookup` here is
// the Float64 twin of the GLSL function of the same name in disk.glsl.ts: change both or neither.
import { C_M_S, H_PLANCK_J_S, K_BOLTZMANN_J_K } from '../../contracts/units';
import { CMF_MAX_NM, CMF_MIN_NM, cieXBar, cieYBar, cieZBar } from './cmf';

/** First radiation constant for radiance, 2 h c^2, in W m^2 per steradian. */
export const PLANCK_C1L = 2 * H_PLANCK_J_S * C_M_S * C_M_S;
/** Second radiation constant h c / k, in metre kelvin (about 1.4388e-2). */
export const PLANCK_C2 = (H_PLANCK_J_S * C_M_S) / K_BOLTZMANN_J_K;

/**
 * Planck's law: the spectral radiance of a blackbody per unit wavelength, in W m^-3 sr^-1,
 * `2 h c^2 / lambda^5 / (exp(h c / lambda k T) - 1)`. The constants are the exact SI ones of
 * contracts/units.ts, and the test integrates this over all wavelengths and recovers the
 * Stefan-Boltzmann law. Zero for a temperature or wavelength that is not positive.
 */
export function planckRadiance(wavelengthM: number, kelvin: number): number {
  if (!(wavelengthM > 0) || !(kelvin > 0)) return 0;
  const u = PLANCK_C2 / (wavelengthM * kelvin);
  // Beyond u of about 709 the exponential overflows; the radiance there is below 1e-300 anyway.
  if (u > 700) return 0;
  return PLANCK_C1L / (wavelengthM ** 5 * Math.expm1(u));
}

// The colour-matching functions on a 1 nm grid, filled on first use. One nanometre is far finer
// than either factor of the integrand varies: at 500 K, the steepest case, Planck's law changes
// by 6 percent per nanometre and the trapezium rule is good to a few parts in ten thousand.
const STEP_NM = 1;
const SAMPLES = Math.round((CMF_MAX_NM - CMF_MIN_NM) / STEP_NM) + 1;
let cmf: { x: Float64Array; y: Float64Array; z: Float64Array } | null = null;
function colourMatching(): { x: Float64Array; y: Float64Array; z: Float64Array } {
  if (cmf) return cmf;
  const x = new Float64Array(SAMPLES);
  const y = new Float64Array(SAMPLES);
  const z = new Float64Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i++) {
    const nm = CMF_MIN_NM + i * STEP_NM;
    // The trapezium rule's half weights at the two ends are folded in here.
    const w = (i === 0 || i === SAMPLES - 1 ? 0.5 : 1) * STEP_NM * 1e-9;
    x[i] = cieXBar(nm) * w;
    y[i] = cieYBar(nm) * w;
    z[i] = cieZBar(nm) * w;
  }
  cmf = { x, y, z };
  return cmf;
}

/**
 * CIE 1931 tristimulus values of a blackbody: the integral of Planck's law against each
 * colour-matching function over 360 to 830 nm, in W m^-2 sr^-1. Y is the radiance weighted by
 * the eye's brightness response (multiply by 683 lm/W for candela per square metre).
 */
export function blackbodyXYZ(kelvin: number): [number, number, number] {
  const { x, y, z } = colourMatching();
  let X = 0;
  let Y = 0;
  let Z = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const b = planckRadiance((CMF_MIN_NM + i * STEP_NM) * 1e-9, kelvin);
    X += b * x[i]!;
    Y += b * y[i]!;
    Z += b * z[i]!;
  }
  return [X, Y, Z];
}

/** The CIE 1931 chromaticity coordinates (x, y) of a blackbody. */
export function blackbodyChromaticity(kelvin: number): [number, number] {
  const [X, Y, Z] = blackbodyXYZ(kelvin);
  const sum = X + Y + Z;
  // Too cold to register at all: report the coldest colour the table holds, not 0 / 0.
  if (!(sum > 0)) return kelvin === BLACKBODY_MIN_KELVIN ? [1 / 3, 1 / 3] : blackbodyChromaticity(BLACKBODY_MIN_KELVIN);
  return [X / sum, Y / sum];
}

// The sRGB primaries and white point as CIE 1931 (x, y): Stokes, Anderson, Chandrasekar and
// Motta 1996, "A Standard Default Color Space for the Internet: sRGB" (W3C), Table 0.2; the
// same numbers are in IEC 61966-2-1:1999 and ITU-R BT.709. The matrix is derived from them
// here, not typed in, so it cannot carry a rounding of someone else's.
const SRGB_RED: readonly [number, number] = [0.64, 0.33];
const SRGB_GREEN: readonly [number, number] = [0.3, 0.6];
const SRGB_BLUE: readonly [number, number] = [0.15, 0.06];
const SRGB_WHITE: readonly [number, number] = [0.3127, 0.329];

type M3 = readonly [number, number, number, number, number, number, number, number, number];

function invert3(m: M3): M3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A / det, (c * h - b * i) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, (c * d - a * f) / det, C / det, (b * g - a * h) / det, (a * e - b * d) / det];
}

function xyzFromChromaticity(xy: readonly [number, number]): [number, number, number] {
  return [xy[0] / xy[1], 1, (1 - xy[0] - xy[1]) / xy[1]];
}

/**
 * The matrix from CIE XYZ to linear sRGB, row-major. Built the standard way: scale each
 * primary's XYZ so that equal amounts of the three make the white point, then invert.
 */
export const XYZ_TO_SRGB: M3 = ((): M3 => {
  const r = xyzFromChromaticity(SRGB_RED);
  const g = xyzFromChromaticity(SRGB_GREEN);
  const b = xyzFromChromaticity(SRGB_BLUE);
  const w = xyzFromChromaticity(SRGB_WHITE);
  const inv = invert3([r[0], g[0], b[0], r[1], g[1], b[1], r[2], g[2], b[2]]);
  const sr = inv[0] * w[0] + inv[1] * w[1] + inv[2] * w[2];
  const sg = inv[3] * w[0] + inv[4] * w[1] + inv[5] * w[2];
  const sb = inv[6] * w[0] + inv[7] * w[1] + inv[8] * w[2];
  return invert3([r[0] * sr, g[0] * sg, b[0] * sb, r[1] * sr, g[1] * sg, b[1] * sb, r[2] * sr, g[2] * sg, b[2] * sb]);
})();

/** Linear sRGB from CIE XYZ. Components may be negative: the colour is then outside the sRGB gamut. */
export function xyzToLinearSrgb(X: number, Y: number, Z: number): [number, number, number] {
  const m = XYZ_TO_SRGB;
  return [m[0] * X + m[1] * Y + m[2] * Z, m[3] * X + m[4] * Y + m[5] * Z, m[6] * X + m[7] * Y + m[8] * Z];
}

/**
 * Bring a linear sRGB colour of luminance `luminance` inside the gamut by mixing it with the
 * grey of the same luminance (the white point, D65) just far enough that no component is
 * negative. Luminance is linear in the components, so the mix keeps it exactly; only the
 * saturation changes. A colour already inside is returned as it is.
 */
export function desaturateIntoGamut(rgb: readonly [number, number, number], luminance: number): [number, number, number] {
  const low = Math.min(rgb[0], rgb[1], rgb[2]);
  if (low >= 0 || !(luminance > 0)) return [Math.max(rgb[0], 0), Math.max(rgb[1], 0), Math.max(rgb[2], 0)];
  // Along grey + t (rgb - grey) the lowest component reaches zero at t = grey / (grey - low).
  const t = luminance / (luminance - low);
  return [Math.max(luminance + t * (rgb[0] - luminance), 0), Math.max(luminance + t * (rgb[1] - luminance), 0), Math.max(luminance + t * (rgb[2] - luminance), 0)];
}

/** The table runs from this temperature (a surface too cold to see glowing) ... */
export const BLACKBODY_MIN_KELVIN = 500;
/** ... to this one, past which the visible colour no longer changes and brightness grows as T. */
export const BLACKBODY_MAX_KELVIN = 1e8;
/** Entries in the table, evenly spaced in the logarithm of temperature (about 2.4 percent apart). */
export const BLACKBODY_TABLE_SIZE = 512;

export interface BlackbodyTable {
  /** Entries along the temperature axis; the texture is this wide and one texel high. */
  readonly size: number;
  readonly minKelvin: number;
  readonly maxKelvin: number;
  /**
   * `size` RGBA texels for an RGBA32F texture: linear sRGB of luminance 1 (already inside the
   * gamut), then the natural logarithm of the luminance in W m^-2 sr^-1.
   */
  readonly data: Float32Array;
  /** The same numbers before rounding to Float32, for the Float64 reference lookup. */
  readonly exact: Float64Array;
}

/** The temperature of table entry `i`. */
export function blackbodyTableKelvin(i: number): number {
  return BLACKBODY_MIN_KELVIN * Math.exp((i / (BLACKBODY_TABLE_SIZE - 1)) * Math.log(BLACKBODY_MAX_KELVIN / BLACKBODY_MIN_KELVIN));
}

/** One table entry computed from scratch: the colour of luminance 1 and the log of the luminance. */
export function blackbodyEntry(kelvin: number): [number, number, number, number] {
  const [X, Y, Z] = blackbodyXYZ(kelvin);
  // Nothing visible at all (far below the table's range): a neutral colour and "minus infinity".
  if (!(Y > 0)) return [1, 1, 1, -745];
  const rgb = desaturateIntoGamut(xyzToLinearSrgb(X / Y, 1, Z / Y), 1);
  return [rgb[0], rgb[1], rgb[2], Math.log(Y)];
}

function buildTable(): BlackbodyTable {
  const exact = new Float64Array(BLACKBODY_TABLE_SIZE * 4);
  for (let i = 0; i < BLACKBODY_TABLE_SIZE; i++) exact.set(blackbodyEntry(blackbodyTableKelvin(i)), i * 4);
  return { size: BLACKBODY_TABLE_SIZE, minKelvin: BLACKBODY_MIN_KELVIN, maxKelvin: BLACKBODY_MAX_KELVIN, data: Float32Array.from(exact), exact };
}

/** The table the `blackbody` GLSL chunk reads. Built once, when this module is first imported. */
export const BLACKBODY_TABLE: BlackbodyTable = buildTable();

/**
 * Colour (linear sRGB of luminance 1) and log luminance of a blackbody, by interpolation in the
 * table: the Float64 twin of the GLSL `blackbodyLookup`. Colour and log luminance are linear in
 * the logarithm of temperature between entries. Outside the table the colour is that of the
 * nearest end and the log luminance continues along the slope of the last interval, which above
 * 1e8 K is the Rayleigh-Jeans law (brightness proportional to temperature) and below 500 K
 * falls to nothing within a few percent of temperature. `kelvin` is kept between 1 and 1e30.
 */
export function blackbodyLookup(kelvin: number, table: ArrayLike<number> = BLACKBODY_TABLE.exact): [number, number, number, number] {
  const n = BLACKBODY_TABLE_SIZE;
  const span = Math.log(BLACKBODY_MAX_KELVIN / BLACKBODY_MIN_KELVIN);
  const t = kelvin > 1 ? Math.min(kelvin, 1e30) : 1;
  const u = (Math.log(t / BLACKBODY_MIN_KELVIN) / span) * (n - 1);
  const i = Math.min(Math.max(Math.floor(u), 0), n - 2);
  const f = u - i;
  const fc = Math.min(Math.max(f, 0), 1);
  const a = i * 4;
  const b = a + 4;
  return [
    table[a]! + (table[b]! - table[a]!) * fc,
    table[a + 1]! + (table[b + 1]! - table[a + 1]!) * fc,
    table[a + 2]! + (table[b + 2]! - table[a + 2]!) * fc,
    // Not clamped: this is the extrapolation outside the table.
    table[a + 3]! + (table[b + 3]! - table[a + 3]!) * f,
  ];
}

/**
 * The linear sRGB radiance of a blackbody, scaled by `exp(-logExposure)`: the Float64 twin of
 * the GLSL `blackbodyRadiance`. The exponent is clamped so the result is finite for any input.
 */
export function blackbodyRadiance(kelvin: number, logExposure = 0, table: ArrayLike<number> = BLACKBODY_TABLE.exact): [number, number, number] {
  const [r, g, b, lnY] = blackbodyLookup(kelvin, table);
  const s = Math.exp(Math.min(Math.max(lnY - logExposure, -80), 80));
  return [r * s, g * s, b * s];
}
