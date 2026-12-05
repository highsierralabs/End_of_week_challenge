// The pipeline's own shaders: two chunks other layers include (`scenedepth`, `hdrsafe`), the
// passes that carry the lens stage's picture into the scene stage, the still-frame average,
// the last-resort copy to the screen, and the self-test of the chunks.
//
// The one thing to know before changing anything: a NaN is taken out with a comparison, never
// with arithmetic. `max(x, 0.0)`, `clamp` and `x * 0.0` may all hand a NaN straight back,
// depending on the driver; `x > 0.0 ? x : 0.0` cannot, because every comparison with a NaN is
// false. The constants are written from depth.ts so that GLSL and TypeScript cannot drift.
import { HDR_MAX, LENS_SKY_DISTANCE, SCENE_DEPTH_NEAR, SCENE_DEPTH_OCTAVES } from './depth';
import { SKY_LOD_MAX, SKY_POINT_BLEND_FROM, SKY_POINT_FOOTPRINTS, SKY_POINT_SIGMA_MIN, SKY_WEIGHT_RATIO } from './resolve';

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

/**
 * Chunk <skyresolve>: `skyResolve`, the full-size sky lookup of one pixel from the four lens
 * texels of the sky attachment around it, `skyPointSigma` and `skyPointBlend` for the stars
 * drawn as points, and `catmullRomWeights`. Twins of the functions of the
 * same names in resolve.ts, which say what the arguments are.
 */
export const SKY_RESOLVE_CHUNK = `const float SKY_WEIGHT_RATIO = ${f(SKY_WEIGHT_RATIO)};
const float SKY_LOD_MAX = ${f(SKY_LOD_MAX)};
const float SKY_POINT_FOOTPRINTS = ${f(SKY_POINT_FOOTPRINTS)};
const float SKY_POINT_SIGMA_MIN = ${f(SKY_POINT_SIGMA_MIN)};
const float SKY_POINT_BLEND_FROM = ${f(SKY_POINT_BLEND_FROM)};

// 1 when the pixel may be looked up at full size, with the direction, the factor and the mip
// level; 0 otherwise. Comparisons are written so that a NaN fails each of them.
// A texel that is sky alone, with a finite factor and a direction of about unit length. Checked
// texel by texel because min and max may drop a NaN on some drivers.
bool skyTexelOk(vec4 t) {
  float n2 = dot(t.xyz, t.xyz);
  return t.w > 0.0 && t.w < 1.0e30 && n2 > 0.81 && n2 < 1.21;
}

float skyResolve(vec4 a, vec4 b, vec4 c, vec4 d, vec2 f, vec2 scale, float cubeTexels, float maxSpread, out vec3 dir, out float weight, out float lod, out float footprint) {
  dir = vec3(0.0, 0.0, 1.0);
  weight = 0.0;
  lod = 0.0;
  footprint = 0.0;
  if (!skyTexelOk(a) || !skyTexelOk(b) || !skyTexelOk(c) || !skyTexelOk(d)) return 0.0;
  float wMin = min(min(a.w, b.w), min(c.w, d.w));
  float wMax = max(max(a.w, b.w), max(c.w, d.w));
  if (!(wMin > 0.0) || !(wMax < 1.0e30) || !(wMax <= SKY_WEIGHT_RATIO * wMin)) return 0.0;
  float ax = max(length(b.xyz - a.xyz), length(d.xyz - c.xyz));
  float ay = max(length(c.xyz - a.xyz), length(d.xyz - b.xyz));
  if (!(max(ax, ay) <= maxSpread)) return 0.0;
  vec3 v = mix(mix(a.xyz, b.xyz, f.x), mix(c.xyz, d.xyz, f.x), f.y);
  float n2 = dot(v, v);
  if (!(n2 > 0.25)) return 0.0;
  dir = v * inversesqrt(n2);
  weight = clamp(mix(mix(a.w, b.w, f.x), mix(c.w, d.w, f.x), f.y), wMin, wMax);
  footprint = max(ax * scale.x, ay * scale.y);
  // The argument of log2 is at least 1.
  lod = clamp(log2(max(footprint * cubeTexels * 0.5, 1.0)), 0.0, SKY_LOD_MAX);
  return 1.0;
}

float skyPointSigma(float footprint) {
  return max(SKY_POINT_FOOTPRINTS * (footprint > 0.0 ? footprint : 0.0), SKY_POINT_SIGMA_MIN);
}

float skyPointBlend(float sigma, float reach) {
  float t = clamp((4.0 * sigma / max(reach, 1.0e-30) - SKY_POINT_BLEND_FROM) / (1.0 - SKY_POINT_BLEND_FROM), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

vec4 catmullRomWeights(float f) {
  return vec4(f * (-0.5 + f * (1.0 - 0.5 * f)), 1.0 + f * f * (-2.5 + 1.5 * f), f * (0.5 + f * (2.0 - 1.5 * f)), f * f * (-0.5 + 0.5 * f));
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
 * target and the depth buffer filled from the hit distance. Where the lens target is smaller
 * than the screen, two things keep the picture sharp (rev 6, resolve.ts): wherever four lens
 * texels around a pixel are sky alone and agree, the sky is looked up again at full size from
 * their interpolated directions; everywhere else the lens colour is upsampled by Catmull-Rom,
 * clamped to the four nearest texels so that it cannot ring round an edge.
 */
export const COMPOSE_FRAG = `${HEAD}
#include <scenedepth>
#include <hdrsafe>
#include <skyresolve>
#include <skystar>
#include <skypoints>

uniform highp sampler2D u_color;
// The full-size distance DISTANCE_FRAG wrote: one texel per fragment, 0 for sky, which
// lensDistanceSafe turns into LENS_SKY_DISTANCE.
uniform highp sampler2D u_distance;
// The lens target's sky attachment (direction in the cube's axes, factor), read texel by texel.
uniform highp sampler2D u_skyDir;
uniform highp samplerCube u_sky;
// x: 1 to look the sky up at full size; y: the largest chord between neighbouring directions
// that is interpolated; zw: the sub-pixel shift, in lens texels, of the frame the directions
// came from.
uniform vec4 u_skyResolve;
// 1: Catmull-Rom upsampling of the lens colour; 0: bilinear (the lens target is screen size).
uniform float u_sharp;
// The sky's stars as points (plan T05 rev 3), when it has them: u_points 1, and the lookup table.
uniform float u_points;
uniform highp sampler2D u_starIndex;
uniform highp sampler2D u_starEntries;
in vec2 v_uv;
out vec4 o_color;

vec3 lensTexel(ivec2 p) {
  return hdrSafe(texelFetch(u_color, p, 0).rgb);
}

// Catmull-Rom in nine bilinear taps: the two middle weights of each axis are merged into one
// tap placed between them (Sigg and Hadwiger 2005, GPU Gems 2 chapter 20, for the B-spline;
// the merge holds for any pair of weights of one sign, which the middle two always are).
vec3 lensColour(vec2 uv) {
  if (!(u_sharp > 0.5)) return hdrSafe(texture(u_color, uv).rgb);
  vec2 size = vec2(textureSize(u_color, 0));
  vec2 t = uv * size - 0.5;
  vec2 i = floor(t);
  vec2 f = t - i;
  vec4 wx = catmullRomWeights(f.x);
  vec4 wy = catmullRomWeights(f.y);
  // Each at least 1 for f in 0 to 1, so the divisions are safe.
  vec2 w12 = vec2(wx.y + wx.z, wy.y + wy.z);
  vec2 p0 = (i - 0.5) / size;
  vec2 p3 = (i + 2.5) / size;
  vec2 p12 = (i + 0.5 + vec2(wx.z, wy.z) / w12) / size;
  vec3 s = hdrSafe(texture(u_color, vec2(p0.x, p0.y)).rgb) * (wx.x * wy.x)
    + hdrSafe(texture(u_color, vec2(p12.x, p0.y)).rgb) * (w12.x * wy.x)
    + hdrSafe(texture(u_color, vec2(p3.x, p0.y)).rgb) * (wx.w * wy.x)
    + hdrSafe(texture(u_color, vec2(p0.x, p12.y)).rgb) * (wx.x * w12.y)
    + hdrSafe(texture(u_color, vec2(p12.x, p12.y)).rgb) * (w12.x * w12.y)
    + hdrSafe(texture(u_color, vec2(p3.x, p12.y)).rgb) * (wx.w * w12.y)
    + hdrSafe(texture(u_color, vec2(p0.x, p3.y)).rgb) * (wx.x * wy.w)
    + hdrSafe(texture(u_color, vec2(p12.x, p3.y)).rgb) * (w12.x * wy.w)
    + hdrSafe(texture(u_color, vec2(p3.x, p3.y)).rgb) * (wx.w * wy.w);
  // The negative lobes would ring round a bright edge (the photon ring, a star's face): keep the
  // result within the four texels it lies between.
  ivec2 hi = ivec2(size) - 1;
  ivec2 a = clamp(ivec2(i), ivec2(0), hi);
  ivec2 b = clamp(ivec2(i) + 1, ivec2(0), hi);
  vec3 c00 = lensTexel(a);
  vec3 c10 = lensTexel(ivec2(b.x, a.y));
  vec3 c01 = lensTexel(ivec2(a.x, b.y));
  vec3 c11 = lensTexel(b);
  return clamp(s, min(min(c00, c10), min(c01, c11)), max(max(c00, c10), max(c01, c11)));
}

void main() {
  vec3 colour = lensColour(v_uv);
  if (u_skyResolve.x > 0.5) {
    ivec2 ls = textureSize(u_skyDir, 0);
    vec2 full = vec2(textureSize(u_distance, 0));
    // Texel i's ray left from lens position i + 0.5 + shift (skyTexelPlace in resolve.ts).
    vec2 t = gl_FragCoord.xy / full * vec2(ls) - 0.5 - u_skyResolve.zw;
    ivec2 i0 = clamp(ivec2(floor(t)), ivec2(0), max(ls - 2, ivec2(0)));
    ivec2 i1 = min(i0 + 1, ls - 1);
    vec2 fr = t - vec2(i0);
    vec4 a = texelFetch(u_skyDir, i0, 0);
    vec4 b = texelFetch(u_skyDir, ivec2(i1.x, i0.y), 0);
    vec4 c = texelFetch(u_skyDir, ivec2(i0.x, i1.y), 0);
    vec4 d = texelFetch(u_skyDir, i1, 0);
    vec3 dir;
    float weight;
    float lod;
    float footprint;
    if (skyResolve(a, b, c, d, fr, vec2(ls) / full, float(textureSize(u_sky, 0).x), u_skyResolve.y, dir, weight, lod, footprint) > 0.5) {
      // Points where the table can draw a star as narrow as the pixel; the cube's mip levels where
      // the footprint is wider than the table reaches (the squeezed images near the shadow).
      float sigma = skyPointSigma(footprint);
      float toCube = u_points > 0.5 ? skyPointBlend(sigma, STAR_POINT_REACH) : 1.0;
      vec3 sky = vec3(0.0);
      if (toCube < 1.0) sky += (1.0 - toCube) * starPoints(u_starIndex, u_starEntries, dir, sigma);
      if (toCube > 0.0) sky += toCube * hdrSafe(textureLod(u_sky, dir, lod).rgb);
      colour = hdrSafe(hdrSafe(sky) * weight);
    }
  }
  o_color = vec4(colour, 1.0);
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

/**
 * Self-test of the `skyresolve` chunk (six texels in, three out per case). In: the four lens
 * texels; (f.x, f.y, scale.x, scale.y); (cube texels, largest chord, a Catmull-Rom fraction, a footprint).
 * Out: (direction, 1 when resolved); (factor, mip level, footprint, the point blend of a footprint
 * q.w against a reach of 6e-3); the four Catmull-Rom weights.
 */
export const SKY_RESOLVE_SELF_TEST = `${HEAD}
#include <selftest>
#include <skyresolve>

layout(location = 0) out vec4 o_dir;
layout(location = 1) out vec4 o_weight;
layout(location = 2) out vec4 o_cubic;

void main() {
  vec4 p = selfTestInput(4);
  vec4 q = selfTestInput(5);
  vec3 dir;
  float weight;
  float lod;
  float footprint;
  float ok = skyResolve(selfTestInput(0), selfTestInput(1), selfTestInput(2), selfTestInput(3), p.xy, p.zw, q.x, q.y, dir, weight, lod, footprint);
  o_dir = vec4(dir, ok);
  o_weight = vec4(weight, lod, footprint, skyPointBlend(skyPointSigma(q.w), 6.0e-3));
  o_cubic = catmullRomWeights(q.z);
}
`;

/**
 * Self-test of the sky's `starPoints` (plan T05 rev 3) as the compose pass uses it, against its
 * TypeScript twin. In: (direction, width). Out: the radiance.
 */
export const STAR_POINTS_SELF_TEST = `${HEAD}
#include <selftest>
#include <skystar>
#include <skypoints>

uniform highp sampler2D u_starIndex;
uniform highp sampler2D u_starEntries;
out vec4 o_result;

void main() {
  vec4 a = selfTestInput(0);
  o_result = vec4(starPoints(u_starIndex, u_starEntries, a.xyz, a.w), 0.0);
}
`;
