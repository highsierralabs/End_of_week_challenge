// The numbers of the bloom: how many levels the chain has for a frame size, the taps of its
// two filters, and how strongly it is mixed in. Pure; post.glsl.ts writes its shaders from the
// tap lists here, so the filters exist once.
//
// The one thing to know before changing anything: the bloom has no threshold and adds no
// light. Each level is an average of the one above it and each step back up is a mix, not a
// sum, so the bloom image holds the same total light as the frame, and mixing it in moves
// light sideways without making any. That is what a lens does (it is glare, light scattered
// inside the optics), and it is why a dim scene does not glow and a bright disk does. The tap
// weights of each filter must therefore sum to exactly one.

/** Most levels the chain may have, and the shortest side a level may have. */
export const BLOOM_MAX_LEVELS = 8;
export const BLOOM_MIN_SIDE = 4;

// Since Rev 4 (2026-12-05) the bloom's two numbers come from the point-spread function of a
// camera, not from taste: the diffraction pattern of a circular aperture (Airy). Its light
// outside a radius v (in the pattern's own unit, first dark ring at v = 3.8317) is
// J0(v)^2 + J1(v)^2 (Rayleigh's formula for the encircled energy; Born and Wolf, Principles of
// Optics, section 8.5.2; quoted from memory, and checked against Bessel's integral in the tests),
// which far out tends to 2 / (pi v). So the wings hold light in proportion to 1/radius: each
// doubling of radius holds half the light of the one before (BLOOM_SPREAD = 0.5, an intensity
// falling as radius^-3), and the share beyond the chain's finest level, about two pixels out,
// is 2 / (pi v) there (BLOOM_WEIGHT). Until Rev 4 these were 0.05 and 0.65: wings falling as
// radius^-2.6 with two and a half times the light, which laid a grey haze over the shadow
// beside a disk's beamed spot (radiance 70 to 95 at spin 0.998 and 80 degrees, plan T04 Rev 2).

/** First dark ring of the camera's Airy pattern, in pixels of the picture: a lens a little sharper than its sensor, as a good camera's is. */
export const BLOOM_AIRY_RING_PX = 0.25;
/** The chain's finest level is a half-size picture, so the bloom image carries the light from about this many pixels out. */
export const BLOOM_INNER_PX = 2;
/** The first zero of the Bessel function J1: the first dark ring of the Airy pattern, in its own unit. */
export const AIRY_FIRST_ZERO = 3.8317;

/** The far-field approximation of an Airy pattern's light outside `radiusPx` (2 / (pi v)), for a pattern whose first dark ring is at `ringPx`. */
export function airyOutside(radiusPx: number, ringPx: number): number {
  const v = (AIRY_FIRST_ZERO * radiusPx) / ringPx;
  return v > 0 ? Math.min(1, 2 / (Math.PI * v)) : 1;
}

/** Share of the picture that is the bloom image: the camera's light outside its finest level, about 2 percent. */
export const BLOOM_WEIGHT = airyOutside(BLOOM_INNER_PX, BLOOM_AIRY_RING_PX);
/**
 * On the way back up, the share each level takes from the level below it. The wider levels
 * carry this much of the light, so it sets how far the glare reaches: at 0.5 each doubling of
 * radius holds half the light of the one before, as an Airy pattern's wings do.
 */
export const BLOOM_SPREAD = 0.5;

export interface Tap {
  /** Offset in texels of the texture being read. */
  readonly x: number;
  readonly y: number;
  readonly weight: number;
}

/**
 * The 13-tap downsample: with bilinear filtering each tap is the mean of four texels, so the
 * thirteen cover a 6 by 6 block in five overlapping 4 by 4 boxes. It does not flicker when a
 * bright point moves, which a plain 2 by 2 box does (Jimenez 2014, "Next generation post
 * processing in Call of Duty: Advanced Warfare", SIGGRAPH course Advances in Real-Time
 * Rendering; the tap positions and weights as given there and repeated in Christensen 2022,
 * "Physically based bloom", learnopengl.com, read 2026-12-04).
 */
export const BLOOM_DOWN_TAPS: readonly Tap[] = [
  { x: 0, y: 0, weight: 0.125 },
  { x: -1, y: 1, weight: 0.125 },
  { x: 1, y: 1, weight: 0.125 },
  { x: -1, y: -1, weight: 0.125 },
  { x: 1, y: -1, weight: 0.125 },
  { x: 0, y: 2, weight: 0.0625 },
  { x: -2, y: 0, weight: 0.0625 },
  { x: 2, y: 0, weight: 0.0625 },
  { x: 0, y: -2, weight: 0.0625 },
  { x: -2, y: 2, weight: 0.03125 },
  { x: 2, y: 2, weight: 0.03125 },
  { x: -2, y: -2, weight: 0.03125 },
  { x: 2, y: -2, weight: 0.03125 },
];

/** The 3 by 3 tent of the upsample: (1 2 1; 2 4 2; 1 2 1) / 16 (same source). */
export const BLOOM_UP_TAPS: readonly Tap[] = [
  { x: 0, y: 0, weight: 0.25 },
  { x: -1, y: 0, weight: 0.125 },
  { x: 1, y: 0, weight: 0.125 },
  { x: 0, y: -1, weight: 0.125 },
  { x: 0, y: 1, weight: 0.125 },
  { x: -1, y: -1, weight: 0.0625 },
  { x: 1, y: -1, weight: 0.0625 },
  { x: -1, y: 1, weight: 0.0625 },
  { x: 1, y: 1, weight: 0.0625 },
];

/**
 * In the display view, the glare of a surface is at most that of one this bright after exposure
 * (Rev 9, 2026-12-05): 64 times white, six stops. The display view draws a disk at a display
 * scale (its brightest ring face-on at 0.5, plan T04) but a star's surface at its own radiance
 * (plan T16), up to about 500 for a 31,000 K companion, so the star's glare at that radiance laid
 * a haze of 17 of 255 over Cygnus X-1's shadow once the exposure no longer closed down for it.
 * The disk's own brightest spot (70 to 95 at spin 0.998 seen at 80 degrees) covers a few pixels
 * and averages far below the ceiling at every bloom level, so its glare is unchanged. True colour
 * has no ceiling.
 */
export const BLOOM_DISPLAY_CEILING = 64;
/** The ceiling's value when there is none: the largest radiance `hdrSafe` lets through. */
export const BLOOM_NO_CEILING = 65000;

/**
 * The ceiling on a bloom level's radiance, in scene radiance (before exposure), for a view and
 * the exposure factor in use: `BLOOM_DISPLAY_CEILING / exposure` in the display view, none in
 * true colour.
 */
export function bloomCeiling(trueColour: boolean, exposure: number): number {
  if (trueColour || !(exposure > 0) || !Number.isFinite(exposure)) return BLOOM_NO_CEILING;
  return Math.min(BLOOM_NO_CEILING, BLOOM_DISPLAY_CEILING / exposure);
}

/**
 * A colour no brighter than `ceiling` in its largest channel, hue kept: the colour scaled down
 * if its peak is above the ceiling, unchanged otherwise. Twin of the GLSL `bloomLimit`.
 */
export function bloomLimit(color: readonly [number, number, number], ceiling: number): [number, number, number] {
  const limit = ceiling > 0 ? ceiling : 0;
  const peak = Math.max(color[0], color[1], color[2]);
  if (!(peak > limit)) return [color[0], color[1], color[2]];
  const k = limit / peak;
  return [color[0] * k, color[1] * k, color[2] * k];
}

/** One side of level `index` (0 is the largest, half the frame) for a frame side. */
export function bloomSide(frameSide: number, index: number): number {
  return Math.max(1, Math.floor(frameSide / 2 ** (index + 1)));
}

/**
 * Levels for a frame of this size: each half the one before, down to the last whose shorter
 * side is still at least `BLOOM_MIN_SIDE`, at most `BLOOM_MAX_LEVELS`, at least one.
 */
export function bloomLevelCount(width: number, height: number): number {
  let n = 1;
  while (n < BLOOM_MAX_LEVELS && Math.min(bloomSide(width, n), bloomSide(height, n)) >= BLOOM_MIN_SIDE) n++;
  return n;
}
