// How the lens stage's picture reaches full size (plan T06 rev 6): the sky looked up again at
// full resolution from the escaping rays' directions, and a sharper upsampler for everything
// else. These are the TypeScript twins of the `skyresolve` chunk in pipeline.glsl.ts, with the
// same names and arithmetic; selftest.ts compares the two on the GPU (architecture.md section 10).
//
// The one thing to know before changing anything: the lens stage writes, per lens texel, the
// direction its ray left for the sky (in the sky cube's axes) and the factor on the sky's
// radiance, with the factor 0 wherever anything but sky is in the texel. The full-size lookup
// interpolates the four directions around a pixel, so it is only right where the map from
// pixel to sky direction is smooth over a lens texel: every one of the four must be sky alone,
// their factors alike and their directions close. Anywhere else the pipeline keeps the lens
// stage's own colour, smoothed. Surface brightness is kept because the cube holds radiance and
// a lookup reads radiance: a magnified star is drawn larger at the same brightness, which is
// what a lens does to it.

/**
 * The largest angle between the directions of neighbouring lens texels, in lens pixels of the
 * unlensed view, that is still interpolated. Beyond it (the thin, squeezed images close to the
 * shadow, where the sky's directions swing by many pixels per pixel) the map is not smooth
 * enough to interpolate across a texel, and the lens stage's own colour is used.
 */
export const SKY_SPREAD_PIXELS = 8;
/** Neighbouring factors may differ by at most this ratio (the factor is g^4 of the camera, smooth everywhere it is defined). */
export const SKY_WEIGHT_RATIO = 2;
/** The highest mip level looked up. */
export const SKY_LOD_MAX = 12;

/** A lens texel of the sky attachment: direction (x, y, z) and factor (w). */
export type SkyTexel = readonly [number, number, number, number];

export interface SkyResolved {
  /** True when the pixel may be looked up at full size. */
  readonly ok: boolean;
  /** Unit direction in the cube's axes. */
  readonly dir: readonly [number, number, number];
  readonly weight: number;
  /** Mip level from the pixel's footprint on the sky. */
  readonly lod: number;
  /** The footprint itself: radians of sky across one full-size pixel, along the axis that changes most. */
  readonly footprint: number;
}

const chord = (p: SkyTexel, q: SkyTexel): number => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const NOT_OK: SkyResolved = { ok: false, dir: [0, 0, 1], weight: 0, lod: 0, footprint: 0 };

/** A texel that is sky alone, with a finite factor and a direction of about unit length (NaN fails). */
export function skyTexelOk(t: SkyTexel): boolean {
  const n2 = t[0] * t[0] + t[1] * t[1] + t[2] * t[2];
  return t[3] > 0 && t[3] < 1e30 && n2 > 0.81 && n2 < 1.21;
}

/**
 * The full-size sky lookup of one pixel from the four lens texels around it: `a` at (i, j), `b`
 * at (i + 1, j), `c` at (i, j + 1), `d` at (i + 1, j + 1). `fx`, `fy`: the pixel's place between
 * them (outside 0 to 1 at the picture's edge, which extrapolates). `scaleX`, `scaleY`: lens
 * texels per full-size pixel. `cubeTexels`: texels along an edge of the cube's finest level.
 * `maxSpread`: the largest chord between neighbouring directions that is interpolated.
 */
export function skyResolve(a: SkyTexel, b: SkyTexel, c: SkyTexel, d: SkyTexel, fx: number, fy: number, scaleX: number, scaleY: number, cubeTexels: number, maxSpread: number): SkyResolved {
  if (!skyTexelOk(a) || !skyTexelOk(b) || !skyTexelOk(c) || !skyTexelOk(d)) return NOT_OK;
  const wMin = Math.min(a[3], b[3], c[3], d[3]);
  const wMax = Math.max(a[3], b[3], c[3], d[3]);
  // Comparisons written so that a NaN fails each of them.
  if (!(wMin > 0) || !(wMax < 1e30) || !(wMax <= SKY_WEIGHT_RATIO * wMin)) return NOT_OK;
  const ax = Math.max(chord(a, b), chord(c, d));
  const ay = Math.max(chord(a, c), chord(b, d));
  if (!(Math.max(ax, ay) <= maxSpread)) return NOT_OK;
  const v = [0, 1, 2].map((k) => lerp(lerp(a[k]!, b[k]!, fx), lerp(c[k]!, d[k]!, fx), fy));
  const n2 = v[0]! * v[0]! + v[1]! * v[1]! + v[2]! * v[2]!;
  if (!(n2 > 0.25)) return NOT_OK;
  const inv = 1 / Math.sqrt(n2);
  const weight = Math.min(Math.max(lerp(lerp(a[3], b[3], fx), lerp(c[3], d[3], fx), fy), wMin), wMax);
  // The pixel's footprint on the sky, in radians: the direction's change across one full-size
  // pixel, taken along whichever screen axis changes it more. The cube's texel at the middle of
  // a face spans 2 / cubeTexels (the convention of the lens pass's skyLod).
  const footprint = Math.max(ax * scaleX, ay * scaleY);
  const lod = Math.min(Math.max(Math.log2(Math.max(footprint * cubeTexels * 0.5, 1)), 0), SKY_LOD_MAX);
  return { ok: true, dir: [v[0]! * inv, v[1]! * inv, v[2]! * inv], weight, lod, footprint };
}

/**
 * A star drawn as a point (the sky's lookup table, plan T05 rev 3) is a Gaussian on the sky of
 * this many footprints' standard deviation: about a pixel's own blur, so a star is a crisp point
 * that does not flicker as it moves between pixels (the sum of a Gaussian of 0.6 px sampled on
 * the pixel grid varies by about exp(-2 pi^2 0.36), 0.1 percent). A magnified star keeps this width
 * on the sky, so its image grows by the magnification, as a lens makes it.
 */
export const SKY_POINT_FOOTPRINTS = 0.6;
/** Floor of a point's width, radians, so that a footprint of 0 cannot divide by zero. */
export const SKY_POINT_SIGMA_MIN = 1e-6;
/** Points blend into the cube's mip levels as four standard deviations go from this fraction of the table's reach to all of it. */
export const SKY_POINT_BLEND_FROM = 0.75;

/** The width on the sky, radians, of a star drawn as a point in a pixel of this footprint. */
export function skyPointSigma(footprint: number): number {
  const s = SKY_POINT_FOOTPRINTS * (footprint > 0 ? footprint : 0);
  return Math.max(s, SKY_POINT_SIGMA_MIN);
}

/**
 * How much of the cube's mip level replaces the points: 0 while four standard deviations fit well
 * inside the reach of the point table, 1 from the reach on (smoothstep in between).
 */
export function skyPointBlend(sigma: number, reach: number): number {
  const x = (4 * sigma) / Math.max(reach, 1e-30);
  const t = Math.min(Math.max((x - SKY_POINT_BLEND_FROM) / (1 - SKY_POINT_BLEND_FROM), 0), 1);
  return t * t * (3 - 2 * t);
}

/** The largest chord `skyResolve` interpolates, from the camera's field of view and the lens target's height. */
export function skyMaxSpread(fovY: number, lensHeight: number): number {
  const fov = Number.isFinite(fovY) ? Math.min(Math.max(fovY, 1e-6), 3) : 1;
  const pixel = (2 * Math.tan(fov / 2)) / Math.max(1, lensHeight);
  return SKY_SPREAD_PIXELS * pixel;
}

/**
 * Where a full-size pixel falls among the lens texels: the lower-left texel (clamped so that it
 * and its right and upper neighbours exist) and the fraction past it. `jitter` is the sub-pixel
 * shift, in lens texels, of the frame whose directions are read (still-frame refinement): texel
 * i's ray left from lens position i + 0.5 + jitter.
 */
export function skyTexelPlace(pixel: number, fullSize: number, lensSize: number, jitter: number): { i0: number; f: number } {
  const t = ((pixel + 0.5) / Math.max(1, fullSize)) * lensSize - 0.5 - jitter;
  const i0 = Math.min(Math.max(Math.floor(t), 0), Math.max(lensSize - 2, 0));
  return { i0, f: t - i0 };
}

/**
 * The four weights of Catmull-Rom interpolation (Keys 1981, "Cubic convolution interpolation
 * for digital image processing", IEEE Trans. ASSP 29, 1153: the kernel with a = -0.5; quoted
 * from memory, the paper was not re-read, and the test checks the properties that define it)
 * at fraction `f` between the second and third of four samples.
 * They sum to 1, give the second sample exactly at f = 0, and dip below 0 at the ends.
 */
export function catmullRomWeights(f: number): [number, number, number, number] {
  const w0 = f * (-0.5 + f * (1 - 0.5 * f));
  const w1 = 1 + f * f * (-2.5 + 1.5 * f);
  const w2 = f * (0.5 + f * (2 - 1.5 * f));
  const w3 = f * f * (-0.5 + 0.5 * f);
  return [w0, w1, w2, w3];
}
