// What a rasterized body looks like (plan T16): how bright and what colour a star's surface is,
// how a star smaller than a pixel keeps its light, and the look each planet gets from its id.
// Pure and Float64; the fragment shader in bodies.glsl.ts mirrors the functions marked "twin".
//
// The one thing to know before changing anything: the lens stage (T04) draws the same stars and
// planets when they are close to a hole, and a body handed from one to the other must not
// change. Whatever sets a star's radiance or a planet's surface is therefore in this file and
// in the `starsurface` and `planetsurface` chunks, for the lens stage to use too.
import { type Vec3 } from '../../contracts/math';
import { GM_EARTH_M3_S2, GM_SUN_M3_S2, T_EFF_SUN_K } from '../../contracts/units';
import { blackbodyLookup } from '../../physics/disk/blackbody';

/**
 * Scene radiance at the centre of the disc of a star at the Sun's effective temperature. The
 * sky map (T05) puts white at about 1 and its brightest stars near 5, so a star's surface at 8
 * is a light source to the bloom without swamping the picture. Other temperatures scale by the
 * blackbody's own luminance (T03's table), which is steep: about 66 times this at 30,000 K and
 * a sixtieth at 3,000 K.
 */
export const STAR_SUN_RADIANCE = 8;

/**
 * Linear limb darkening, I(mu) / I(1) = 1 - u (1 - mu), with mu the cosine of the angle between
 * the line of sight and the surface normal. u = 0.6 is the grey atmosphere in the Eddington
 * approximation, I(mu) / I(1) = (2 + 3 mu) / 5, close to the Sun's in visible light.
 * UNVERIFIED: written from memory of the textbook result (Mihalas, Stellar Atmospheres; Rybicki
 * and Lightman, Radiative Processes in Astrophysics), not checked against a page. The notes say
 * so. One coefficient serves every star and every colour.
 */
export const STAR_LIMB_U = 0.6;

/** Mean intensity of the limb-darkened disc over its centre's: the integral of 2 mu (1 - u (1 - mu)) is 1 - u / 3. */
export const STAR_DISC_MEAN = 1 - STAR_LIMB_U / 3;

/** Twin of the shader's `starLimb`. */
export function starLimb(mu: number): number {
  const m = Math.min(1, Math.max(0, mu));
  return 1 - STAR_LIMB_U * (1 - m);
}

const SUN_LOG_LUMINANCE = blackbodyLookup(T_EFF_SUN_K)[3];

/** Linear sRGB radiance at the centre of the disc of a star of this effective temperature, into `out`. Never NaN, never above 60,000. */
export function starRadiance(kelvin: number, out: Float32Array | number[], offset = 0): void {
  const k = kelvin > 0 && Number.isFinite(kelvin) ? kelvin : T_EFF_SUN_K;
  const c = blackbodyLookup(k);
  const scale = Math.min(6e4, STAR_SUN_RADIANCE * Math.exp(Math.min(40, Math.max(-40, c[3] - SUN_LOG_LUMINANCE))));
  out[offset] = Math.max(0, c[0]) * scale;
  out[offset + 1] = Math.max(0, c[1]) * scale;
  out[offset + 2] = Math.max(0, c[2]) * scale;
}

const displayScratch = [0, 0, 0];

/**
 * Rev 8: the display view's factor on a star's surface radiance. In the display view a disk is
 * drawn at its own display scale and the frame is metered as a plain log-average (plan T06 Rev 9),
 * so a hot star's face at `starRadiance` (about 166 in luminance at 15,500 K, 554 at 31,000 K)
 * clipped to pure white and only its limb showed a colour. The factor holds the centre's BT.709
 * luminance at the Sun's, `STAR_SUN_RADIANCE`: min(1, STAR_SUN_RADIANCE / Y(starRadiance(T))).
 * It is taken from the star's own (unshifted) temperature, so the Doppler ratios across a star and
 * between stars moving differently are kept. The Sun and every cooler star get 1: an M dwarf
 * stays as dim and orange as before. True colour does not use it. Never NaN, in (0, 1].
 */
export function starDisplayScale(kelvin: number): number {
  starRadiance(kelvin, displayScratch);
  const y = 0.2126 * displayScratch[0]! + 0.7152 * displayScratch[1]! + 0.0722 * displayScratch[2]!;
  return y > STAR_SUN_RADIANCE && Number.isFinite(y) ? STAR_SUN_RADIANCE / y : 1;
}

/**
 * A star whose disc is under two pixels across is cross-faded into a small Gaussian point that
 * carries the same total light, so that it neither vanishes between pixels nor flickers as it
 * moves. These three numbers are the standard deviation of the point in pixels and the disc
 * radii, in pixels, between which the fade happens.
 */
export const POINT_SIGMA_PX = 0.7;
export const POINT_BLEND_LO_PX = 1;
export const POINT_BLEND_HI_PX = 2;

/** Share of a star drawn as a resolved disc, 0 to 1, for a disc of radius `thetaPx` pixels. Twin of the shader's `starDiscShare`. */
export function starDiscShare(thetaPx: number): number {
  const t = Math.min(1, Math.max(0, (thetaPx - POINT_BLEND_LO_PX) / (POINT_BLEND_HI_PX - POINT_BLEND_LO_PX)));
  return t * t * (3 - 2 * t);
}

/**
 * Peak of the Gaussian point over the radiance at the disc's centre, for a disc of radius
 * `thetaPx` pixels: the disc's light, pi theta^2 times the mean intensity, spread over the
 * Gaussian's area 2 pi sigma^2. Twin of the shader's `starPointPeak`.
 */
export function starPointPeak(thetaPx: number): number {
  return (STAR_DISC_MEAN * thetaPx * thetaPx) / (2 * POINT_SIGMA_PX * POINT_SIGMA_PX);
}

/**
 * Radiance of the lit side of a planet, for a surface of albedo colour 1 facing its star: every
 * planet is shown as if the exposure were set for it. A white matt surface a distance d from a
 * star of radius R has (R / d)^2 of the radiance of the star's surface: 1 part in 46,000 at the
 * Earth's distance from the Sun, far below what one picture can hold. The notes say that the
 * brightness of a planet does not fall with distance from its star.
 */
export const PLANET_LIT_RADIANCE = 0.55;
/** Light on the unlit side, as a share of the lit side, so a planet in front of black sky still has an edge. */
export const PLANET_AMBIENT = 0.012;
/** A planet is never drawn smaller than this radius in pixels; an unresolved cloud likewise. */
export const PLANET_MIN_PX = 1.5;
/** Radius in pixels of the dot a probe is drawn as. */
export const PROBE_DOT_PX = 2;

/** Planets at least this heavy (ten Earths, in sim mass units) get bands; lighter ones get a mottled surface. */
export const BANDED_MASS = (10 * GM_EARTH_M3_S2) / GM_SUN_M3_S2;

/** A repeatable 32-bit number from a body's id (FNV-1a). */
export function hashId(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** One sRGB channel, 0 to 1, as linear light (IEC 61966-2-1). */
export function srgbToLinear(c: number): number {
  const x = Math.min(1, Math.max(0, c));
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

/** '#rrggbb' as linear RGB into `out`; false when the text is not a colour. */
export function parseColour(text: string | null | undefined, out: Float32Array | number[], offset = 0): boolean {
  if (typeof text !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(text)) return false;
  const n = Number.parseInt(text.slice(1), 16);
  out[offset] = srgbToLinear(((n >> 16) & 255) / 255);
  out[offset + 1] = srgbToLinear(((n >> 8) & 255) / 255);
  out[offset + 2] = srgbToLinear((n & 255) / 255);
  return true;
}

/** Surface colours a planet without a colour of its own is given, by its id. sRGB. */
const PLANET_PALETTE: readonly string[] = ['#c9a36b', '#8fa7c9', '#b5654a', '#d8c9a3', '#6f93a8', '#a88f6a', '#9aa07a', '#c2b3d0'];

export interface PlanetLook {
  /** Linear RGB albedo colour. */
  readonly base: readonly [number, number, number];
  /** Bands round the axis (a giant) or a mottled surface. */
  readonly banded: boolean;
  /** 0 to 1, different for every id: it shifts the pattern. */
  readonly seed: number;
  /** Unit axis the bands circle, in the scene's axes: within about 30 degrees of +z. */
  readonly axis: Vec3;
}

/** The look of a planet: its own colour if it has one, else one of the palette by its id; bands for the heavy ones. */
export function planetLook(id: string, mass: number, colour: string | null): PlanetLook {
  const h = hashId(id);
  const base: number[] = [0, 0, 0];
  if (!parseColour(colour, base)) parseColour(PLANET_PALETTE[h % PLANET_PALETTE.length]!, base);
  const tilt = (((h >>> 8) & 255) / 255) * 0.5;
  const turn = (((h >>> 16) & 255) / 255) * 2 * Math.PI;
  return {
    base: [base[0]!, base[1]!, base[2]!],
    banded: mass >= BANDED_MASS,
    seed: ((h >>> 4) & 0xffff) / 0xffff,
    axis: [Math.sin(tilt) * Math.cos(turn), Math.sin(tilt) * Math.sin(turn), Math.cos(tilt)],
  };
}

/**
 * The colour a body's trail and markers are drawn in, linear RGB with its largest channel at 1,
 * into `out`: its own colour if it has one; a star's blackbody colour; a planet's palette
 * colour; a neutral for anything else.
 */
export function bodyTint(id: string, kind: string, colour: string | null, kelvin: number | null, out: Float32Array | number[], offset = 0): void {
  if (!parseColour(colour, out, offset)) {
    if ((kind === 'star' || kind === 'cloud') && kelvin !== null && kelvin > 0) {
      const c = blackbodyLookup(kelvin);
      out[offset] = Math.max(0, c[0]);
      out[offset + 1] = Math.max(0, c[1]);
      out[offset + 2] = Math.max(0, c[2]);
    } else if (kind === 'planet') {
      parseColour(PLANET_PALETTE[hashId(id) % PLANET_PALETTE.length]!, out, offset);
    } else {
      out[offset] = 0.7;
      out[offset + 1] = 0.72;
      out[offset + 2] = 0.78;
    }
  }
  const m = Math.max(out[offset]!, out[offset + 1]!, out[offset + 2]!, 1e-6);
  out[offset] = out[offset]! / m;
  out[offset + 1] = out[offset + 1]! / m;
  out[offset + 2] = out[offset + 2]! / m;
}

/** One channel of linear light, 0 to 1, as sRGB (IEC 61966-2-1): the inverse of `srgbToLinear`. */
export function linearToSrgb(c: number): number {
  const x = Math.min(1, Math.max(0, c));
  return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}
