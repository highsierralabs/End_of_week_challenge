// How distance becomes a depth-buffer value in the scene stage, the number the lens stage
// writes for "nothing was hit", and the clean-up every HDR sample goes through. These are the
// TypeScript twins of the `scenedepth` and `hdrsafe` chunks in pipeline.glsl.ts: the same names
// and the same arithmetic, compared on the GPU by selftest.ts (architecture.md section 10).
//
// The one thing to know before changing anything: the scene stage's depth buffer is compared
// between layers of different plans. The pipeline fills it from the lens stage's hit distance,
// and a rasterized layer writes `gl_FragDepth = sceneDepth(d)` with `d` its fragment's
// coordinate distance from the camera in render units. If one side used another mapping,
// planets would show through the disk or vanish in front of it.

/** The distance the lens stage writes where a ray hit nothing opaque (sky). Render units. */
export const LENS_SKY_DISTANCE = 1e30;
/** Distances at or below this many render units share the nearest depth value. */
export const SCENE_DEPTH_NEAR = 1e-9;
/**
 * Doublings of distance the depth range covers: from `SCENE_DEPTH_NEAR` to about 1.3e21 render
 * units. A 24-bit buffer then resolves distance to about four parts in a million anywhere in
 * the range, from a centimetre beside a stellar-mass hole to a parsec.
 */
export const SCENE_DEPTH_OCTAVES = 100;
/** The largest radiance kept. The largest finite half float is 65504. */
export const HDR_MAX = 65000;

/**
 * The depth-buffer value, 0 to 1, of a point at coordinate distance `d` (render units) from
 * the camera: logarithmic, so that precision is relative. Monotonic; sky maps to 1.
 */
export function sceneDepth(d: number): number {
  const x = (Math.log2(Math.max(d, SCENE_DEPTH_NEAR)) - Math.log2(SCENE_DEPTH_NEAR)) / SCENE_DEPTH_OCTAVES;
  return Math.min(1, Math.max(0, x));
}

/** One channel of radiance with NaN, infinities and negatives taken out: 0 to `HDR_MAX`. */
export function hdrSafe(x: number): number {
  return x > 0 ? (x < HDR_MAX ? x : HDR_MAX) : 0;
}

/** A hit distance as the scene stage uses it: anything that is not a positive distance below the sky's is the sky. */
export function lensDistanceSafe(d: number): number {
  return d > 0 && d < LENS_SKY_DISTANCE ? d : LENS_SKY_DISTANCE;
}
