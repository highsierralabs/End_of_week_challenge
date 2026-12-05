// The post stage's shaders: the `tonemap` chunk (tone curve, sRGB transfer, dither), the two
// bloom filters, the pass that writes the finished picture, and the chunk's self-test.
//
// The one thing to know before changing anything: every function in the `tonemap` chunk has a
// twin of the same name in tonemap.ts with the same arithmetic in the same order, and
// selftest.ts compares the two on the GPU. Change one and change the other; the constants are
// written from tonemap.ts and the filter taps from bloom.ts so that those cannot drift.
import { BLOOM_DOWN_TAPS, BLOOM_UP_TAPS, type Tap } from './bloom';
import { TONEMAP_DESATURATION, TONEMAP_MAX_IN, TONEMAP_START } from './tonemap';

/** A number as a GLSL float literal. */
const f = (x: number): string => {
  const text = x.toExponential();
  return text.includes('.') ? text : text.replace('e', '.0e');
};

const taps = (list: readonly Tap[]): string => list.map((t) => `  c += ${f(t.weight)} * tap(vec2(${f(t.x)}, ${f(t.y)}));`).join('\n');

/**
 * Chunk <tonemap>: exposed linear radiance to a displayable colour. `tonemap(c, curve)` keeps
 * hue and takes very bright colours to white; `linearToSrgb` is the display's transfer
 * function; `ditherTriangle` and `ditherAmplitude` hide the steps of an 8-bit output. Sources
 * for every formula are beside the twins in tonemap.ts.
 */
export const TONEMAP_CHUNK = `const float TONEMAP_START = ${f(TONEMAP_START)};
const float TONEMAP_DESATURATION = ${f(TONEMAP_DESATURATION)};
const float TONEMAP_MAX_IN = ${f(TONEMAP_MAX_IN)};

// The neutral curve: the identity up to TONEMAP_START, then a hyperbola towards 1. The
// denominator is at least 1 - TONEMAP_START there, so the division is safe.
float tonemapCurveNeutral(float x) {
  if (!(x > TONEMAP_START)) return (x > 0.0) ? x : 0.0;
  float d = 1.0 - TONEMAP_START;
  return 1.0 - (d * d) / (x + d - TONEMAP_START);
}

// The filmic curve: a rational fit, limited to 1. The denominator is at least 0.14.
float tonemapCurveFilmic(float x) {
  if (!(x > 0.0)) return 0.0;
  return min(1.0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
}

// curve: 0 neutral, 1 filmic.
float tonemapCurve(float x, int curve) {
  return (curve == 1) ? tonemapCurveFilmic(x) : tonemapCurveNeutral(x);
}

// Exposed linear radiance to linear colour in 0 to 1, hue kept: compress the peak channel,
// scale the colour with it, mix towards a white of the same peak by how much was compressed.
// Each channel is made zero or more by a comparison first, so a NaN becomes black.
vec3 tonemap(vec3 color, int curve) {
  vec3 c = vec3((color.r > 0.0) ? color.r : 0.0, (color.g > 0.0) ? color.g : 0.0, (color.b > 0.0) ? color.b : 0.0);
  c = min(c, vec3(TONEMAP_MAX_IN));
  float peak = max(c.r, max(c.g, c.b));
  if (!(peak > 0.0)) return vec3(0.0);
  float newPeak = tonemapCurve(peak, curve);
  float k = newPeak / peak;
  float white = 1.0 - 1.0 / (TONEMAP_DESATURATION * max(peak - newPeak, 0.0) + 1.0);
  vec3 scaled = c * k;
  return scaled + (vec3(newPeak) - scaled) * white;
}

// The sRGB transfer function, per channel: linear light in 0 to 1 to the encoded value. The
// base of the power is at least 0.0031308, so it is in its domain.
vec3 linearToSrgb(vec3 c) {
  vec3 x = clamp(c, 0.0, 1.0);
  vec3 low = 12.92 * x;
  vec3 high = 1.055 * pow(max(x, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055;
  return mix(high, low, lessThanEqual(x, vec3(0.0031308)));
}

// A 32-bit integer hash: two rounds of xor-shift and multiply.
uint hash32(uint value) {
  uint x = value;
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}

// Noise with a triangular distribution on [-1, 1) for one channel of one pixel of one frame.
float ditherTriangle(uint x, uint y, uint seed, uint channel) {
  uint inner = hash32(y + 0x85ebca6bu * (seed * 4u + channel));
  uint n = hash32(x + 0x9e3779b9u * inner);
  return float((n & 0xffffu) + (n >> 16)) / 65536.0 - 1.0;
}

// The share of the dither an encoded value v (in code values, 0 to 255) is given: all of it,
// except within half a code value of black or white.
float ditherAmplitude(float v) {
  return clamp(2.0 * v, 0.0, 1.0) * clamp(2.0 * (255.0 - v), 0.0, 1.0);
}
`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/**
 * One level of the bloom chain from the one above it (or from the scene): the 13-tap filter of
 * bloom.ts. `u_texel` is one texel of the texture being read. Every sample is cleaned, so a
 * bad texel in the scene is left out of the glare instead of spreading through it.
 */
export const BLOOM_DOWN_FRAG = `${HEAD}
#include <hdrsafe>

uniform highp sampler2D u_source;
uniform vec2 u_texel;
in vec2 v_uv;
out vec4 o_color;

vec3 tap(vec2 offset) {
  return hdrSafe(texture(u_source, v_uv + offset * u_texel).rgb);
}

void main() {
  vec3 c = vec3(0.0);
${taps(BLOOM_DOWN_TAPS)}
  o_color = vec4(c, 1.0);
}
`;

/**
 * Chunk <bloomlimit>: `bloomLimit(c, ceiling)`, the colour scaled down, hue kept, so that its
 * largest channel is at most `ceiling`. Twin of `bloomLimit` in bloom.ts. The division happens
 * only where the peak is above a ceiling of zero or more, so it is by a positive number.
 */
export const BLOOM_LIMIT_CHUNK = `vec3 bloomLimit(vec3 c, float ceiling) {
  float limit = (ceiling > 0.0) ? ceiling : 0.0;
  float peak = max(c.r, max(c.g, c.b));
  if (!(peak > limit)) return c;
  return c * (limit / peak);
}`;

/**
 * A level of the bloom chain spread into the one above it: the 3 by 3 tent of bloom.ts, drawn
 * with alpha blending so that the target becomes `old * (1 - u_weight) + this * u_weight`. Each
 * texel read is first held under `u_ceiling` (bloom.ts, `bloomCeiling`: the display view's
 * limit on a star surface's glare; 65000, no limit, in true colour). Every level but the finest
 * is read here on the way up, so the limit holds for the glare beyond the finest level's reach.
 */
export const BLOOM_UP_FRAG = `${HEAD}
#include <hdrsafe>
#include <bloomlimit>

uniform highp sampler2D u_source;
uniform vec2 u_texel;
uniform float u_weight;
uniform float u_ceiling;
in vec2 v_uv;
out vec4 o_color;

vec3 tap(vec2 offset) {
  return bloomLimit(hdrSafe(texture(u_source, v_uv + offset * u_texel).rgb), u_ceiling);
}

void main() {
  vec3 c = vec3(0.0);
${taps(BLOOM_UP_TAPS)}
  o_color = vec4(c, u_weight);
}
`;

/**
 * The finished picture: scene and bloom mixed, exposed, tone mapped, encoded for the display
 * and dithered. Drawn into whatever target the pipeline has bound for the post stage.
 */
export const OUTPUT_FRAG = `${HEAD}
#include <hdrsafe>
#include <tonemap>

uniform highp sampler2D u_scene;
uniform highp sampler2D u_bloom;
// Share of the picture taken from the bloom image; 0 when bloom is off.
uniform float u_bloomWeight;
uniform float u_exposure;
uniform int u_curve;
// 1 to dither, 0 not to; and what makes this frame's noise differ from the last one's.
uniform float u_dither;
uniform int u_seed;
in vec2 v_uv;
out vec4 o_color;

void main() {
  vec3 scene = hdrSafe(texture(u_scene, v_uv).rgb);
  vec3 bloom = hdrSafe(texture(u_bloom, v_uv).rgb);
  vec3 mapped = tonemap(mix(scene, bloom, u_bloomWeight) * u_exposure, u_curve);
  vec3 code = linearToSrgb(mapped) * 255.0;
  uvec2 p = uvec2(gl_FragCoord.xy);
  uint seed = uint(u_seed);
  vec3 noise = vec3(ditherTriangle(p.x, p.y, seed, 0u), ditherTriangle(p.x, p.y, seed, 1u), ditherTriangle(p.x, p.y, seed, 2u));
  vec3 amplitude = vec3(ditherAmplitude(code.r), ditherAmplitude(code.g), ditherAmplitude(code.b));
  o_color = vec4((code + u_dither * amplitude * noise) / 255.0, 1.0);
}
`;

/**
 * Self-test of the chunk (gfx.runSelfTest; two texels in, three out per case). In: a colour and
 * the curve (texel 0: r, g, b, curve), and a pixel, seed, channel and code value (texel 1).
 * Out 0: tonemap(colour), tonemapCurve(peak). Out 1: linearToSrgb(colour limited to 0..1) and
 * ditherAmplitude. Out 2: ditherTriangle, and the hash as two 16-bit halves. Out 3 (Rev 9):
 * bloomLimit(colour, ceiling = code value of texel 1).
 */
export const POST_SELF_TEST = `${HEAD}
#include <selftest>
#include <tonemap>
#include <bloomlimit>

layout(location = 0) out vec4 o_tone;
layout(location = 1) out vec4 o_srgb;
layout(location = 2) out vec4 o_noise;
layout(location = 3) out vec4 o_limit;

void main() {
  vec4 a = selfTestInput(0);
  vec4 b = selfTestInput(1);
  int curve = int(a.w);
  o_tone = vec4(tonemap(a.rgb, curve), tonemapCurve(max(a.r, max(a.g, a.b)), curve));
  o_srgb = vec4(linearToSrgb(a.rgb), ditherAmplitude(b.w));
  uint h = hash32(uint(b.x));
  o_noise = vec4(ditherTriangle(uint(b.x), uint(b.y), uint(b.z), uint(a.w)), float(h & 0xffffu), float(h >> 16), 0.0);
  o_limit = vec4(bloomLimit(a.rgb, b.w), 0.0);
}
`;
