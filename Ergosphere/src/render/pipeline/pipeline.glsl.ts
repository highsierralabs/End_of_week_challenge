// The pipeline's own shaders: two chunks other layers include (`scenedepth`, `hdrsafe`), the
// passes that carry the lens stage's picture into the scene stage, the still-frame average,
// the last-resort copy to the screen, and the self-test of the chunks.
//
// The one thing to know before changing anything: a NaN is taken out with a comparison, never
// with arithmetic. `max(x, 0.0)`, `clamp` and `x * 0.0` may all hand a NaN straight back,
// depending on the driver; `x > 0.0 ? x : 0.0` cannot, because every comparison with a NaN is
// false. The constants are written from depth.ts so that GLSL and TypeScript cannot drift.
import { HDR_MAX, LENS_SKY_DISTANCE, SCENE_DEPTH_NEAR, SCENE_DEPTH_OCTAVES } from './depth';

/** A number as a GLSL float literal. */
const f = (x: number): string => {
  const text = x.toExponential();
  return text.includes('.') ? text : text.replace('e', '.0e');
};

/**
 * Chunk <scenedepth>: `sceneDepth(d)`, the depth-buffer value of a point at coordinate distance
 * `d` (render units) from the camera. A layer of the scene stage writes
 * `gl_FragDepth = sceneDepth(d);` and draws with the depth test on. Twin of `sceneDepth` in
 * depth.ts.
 */
export const SCENE_DEPTH_CHUNK = `const float LENS_SKY_DISTANCE = ${f(LENS_SKY_DISTANCE)};
const float SCENE_DEPTH_NEAR = ${f(SCENE_DEPTH_NEAR)};
const float SCENE_DEPTH_LOG2_NEAR = ${f(Math.log2(SCENE_DEPTH_NEAR))};
const float SCENE_DEPTH_OCTAVES = ${f(SCENE_DEPTH_OCTAVES)};

// Depth-buffer value, 0 to 1, of a point at coordinate distance d from the camera, in render
// units. Logarithmic, so the precision is relative. The argument of log2 is at least
// SCENE_DEPTH_NEAR, so it is never zero or negative.
float sceneDepth(float d) {
  float x = (log2(max(d, SCENE_DEPTH_NEAR)) - SCENE_DEPTH_LOG2_NEAR) / SCENE_DEPTH_OCTAVES;
  return clamp(x, 0.0, 1.0);
}

// A hit distance as the scene stage uses it: anything that is not a positive distance below
// the sky's (a NaN, an infinity from a half-float target, zero) is the sky. Read
// targets.lensDistance through it: the pipeline stores sky there as 0, which every target
// format, the 8-bit fallback included, can hold.
float lensDistanceSafe(float d) {
  return (d > 0.0 && d < LENS_SKY_DISTANCE) ? d : LENS_SKY_DISTANCE;
}
`;

/**
 * Chunk <hdrsafe>: `hdrSafe(x)` takes NaN, infinities and negatives out of radiance. Every
 * pass that reads an HDR target another plan drew into runs its samples through it, so one bad
 * texel stays one bad texel and cannot spread through the bloom. Twin of `hdrSafe` in depth.ts.
 */
export const HDR_SAFE_CHUNK = `const float HDR_MAX = ${f(HDR_MAX)};

// One channel with NaN, infinities and negatives taken out. Comparisons only: see the file's
// first comment.
float hdrSafe(float x) {
  return (x > 0.0) ? ((x < HDR_MAX) ? x : HDR_MAX) : 0.0;
}

vec3 hdrSafe(vec3 c) {
  return vec3(hdrSafe(c.r), hdrSafe(c.g), hdrSafe(c.b));
}
`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/**
 * The lens stage's hit distance, taken to full size texel for texel (nearest: a distance may
 * not be blended across an edge) and cleaned. Sky is stored as 0, not as LENS_SKY_DISTANCE:
 * every target format holds 0, and `lensDistanceSafe(0)` is the sky, whereas a normalized 8-bit
 * fallback target stores 1e30 as 1, a hit one render unit away. Twin of `encodeLensDistance`.
 */
export const DISTANCE_FRAG = `${HEAD}
uniform highp sampler2D u_lensDistance;
// A stored distance at or above this is the sky (distanceSkyFrom in depth.ts): 1e30 with
// 32-bit floats, 65504 with half floats, 0 when the lens target cannot hold a distance at all.
uniform float u_skyFrom;
in vec2 v_uv;
out vec4 o_distance;

void main() {
  ivec2 size = textureSize(u_lensDistance, 0);
  ivec2 p = clamp(ivec2(v_uv * vec2(size)), ivec2(0), size - ivec2(1));
  float d = texelFetch(u_lensDistance, p, 0).r;
  // Comparisons only, so a NaN or an infinity becomes 0, the sky.
  o_distance = vec4((d > 0.0 && d < u_skyFrom) ? d : 0.0, 0.0, 0.0, 1.0);
}
`;

/**
 * Start of the scene stage: the lens picture (or its still-frame average) drawn into the scene
 * target, smoothed when it is smaller, and the depth buffer filled from the hit distance.
 */
export const COMPOSE_FRAG = `${HEAD}
#include <scenedepth>
#include <hdrsafe>

uniform highp sampler2D u_color;
// The full-size distance DISTANCE_FRAG wrote: one texel per fragment, 0 for sky, which
// lensDistanceSafe turns into LENS_SKY_DISTANCE.
uniform highp sampler2D u_distance;
in vec2 v_uv;
out vec4 o_color;

void main() {
  o_color = vec4(hdrSafe(texture(u_color, v_uv).rgb), 1.0);
  float d = texelFetch(u_distance, ivec2(gl_FragCoord.xy), 0).r;
  gl_FragDepth = sceneDepth(lensDistanceSafe(d));
}
`;

/**
 * One frame into the still-frame average. Drawn with alpha blending, so the target becomes
 * `old * (1 - u_weight) + new * u_weight`; the first frame is drawn without blending.
 */
export const ACCUMULATE_FRAG = `${HEAD}
#include <hdrsafe>

uniform highp sampler2D u_color;
uniform float u_weight;
out vec4 o_color;

void main() {
  o_color = vec4(hdrSafe(texelFetch(u_color, ivec2(gl_FragCoord.xy), 0).rgb), u_weight);
}
`;

/**
 * What reaches the screen when no layer of the post stage is working: the scene clipped to the
 * displayable range with a square-root transfer. Wrong in exposure and colour, but a picture.
 */
export const FALLBACK_FRAG = `${HEAD}
#include <hdrsafe>

uniform highp sampler2D u_scene;
in vec2 v_uv;
out vec4 o_color;

void main() {
  vec3 c = min(hdrSafe(texture(u_scene, v_uv).rgb), vec3(1.0));
  // hdrSafe has made every channel zero or more, so the square root is in its domain.
  o_color = vec4(sqrt(c), 1.0);
}
`;

/**
 * Self-test of the two chunks (gfx.runSelfTest; one texel in, one out per case). In: a distance
 * (x) and a radiance (y), which may be NaN or infinite. Out: sceneDepth(x), hdrSafe(y),
 * lensDistanceSafe(x), and hdrSafe of a filtered sample that a NaN would poison (y * 0.5 + 0.5).
 */
export const PIPELINE_SELF_TEST = `${HEAD}
#include <selftest>
#include <scenedepth>
#include <hdrsafe>

out vec4 o_result;

void main() {
  vec4 a = selfTestInput(0);
  o_result = vec4(sceneDepth(lensDistanceSafe(a.x)), hdrSafe(a.y), lensDistanceSafe(a.x), hdrSafe(a.y * 0.5 + 0.5));
}
`;
