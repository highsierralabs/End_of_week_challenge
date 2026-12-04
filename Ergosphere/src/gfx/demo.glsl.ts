// Shaders of the kit's dev page (dev/gfx.html) and nothing else: small passes whose results the
// page can predict on the CPU, so that it can read them back and say pass or fail.
//
// The one thing to know before changing anything: each of these is mirrored by a few lines of
// TypeScript in dev/gfx.ts that compute the expected values. Change one side and the page
// reports a failure until the other follows. Nothing in the app imports this file.

/** Chunk <demo_hash>: a cheap repeatable pattern value in 0..1 for a cell. */
export const DEMO_HASH_CHUNK = `// A repeatable value in 0..1 from a 2D cell; fract keeps the argument of sin small.
float demoHash(vec2 cell) {
  vec2 q = fract(cell * vec2(0.1031, 0.1030));
  return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453);
}
`;

/** Chunk <demo_palette>: includes <demo_hash>, to show a chunk that needs another. */
export const DEMO_PALETTE_CHUNK = `#include <demo_hash>

// A warm-to-cool ramp, with a little per-cell variation from the hash chunk.
vec3 demoPalette(float t, vec2 cell) {
  float k = clamp(t, 0.0, 1.0);
  vec3 warm = vec3(1.0, 0.62, 0.25);
  vec3 cool = vec3(0.25, 0.55, 1.0);
  return mix(warm, cool, k) * (0.75 + 0.25 * demoHash(cell));
}
`;

/** The chunk-include example: asks for the palette, and for the hash a second time on purpose. */
export const DEMO_INCLUDE_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <demo_palette>
#include <demo_hash>

uniform float u_time;
in vec2 v_uv;
out vec4 o_color;

void main() {
  vec2 cell = floor(v_uv * vec2(24.0, 12.0));
  float wave = 0.5 + 0.5 * sin(v_uv.x * 6.2832 + u_time);
  o_color = vec4(demoPalette(wave, cell) * (0.4 + 0.6 * demoHash(cell + 7.0)), 1.0);
}
`;

/** Chunk <demo_broken>: its third line uses a name nobody declared. The page expects the error to say "demo_broken:3". */
export const DEMO_BROKEN_CHUNK = `float demoBroken(float x) {
  float y = x * 2.0;
  return y + notDeclaredAnywhere;
}
`;

export const DEMO_BROKEN_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <demo_hash>
#include <demo_broken>

out vec4 o_color;

void main() {
  o_color = vec4(demoBroken(1.0));
}
`;

/** Ping-pong step: the previous frame faded and drifted, plus a moving spot far brighter than 1. */
export const DEMO_FEEDBACK_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D u_previous;
uniform vec2 u_spot;
uniform float u_gain;
in vec2 v_uv;
out vec4 o_color;

void main() {
  vec3 before = texture(u_previous, v_uv + vec2(0.002, 0.001)).rgb * 0.97;
  vec2 d = v_uv - u_spot;
  float glow = u_gain * exp(-dot(d, d) * 900.0);
  o_color = vec4(before + glow * vec3(1.0, 0.7, 0.35), 1.0);
}
`;

/** Show an HDR texture on the canvas: x / (1 + x), which cannot divide by zero for x >= 0. */
export const DEMO_SHOW_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D u_source;
in vec2 v_uv;
out vec4 o_color;

void main() {
  vec3 hdr = max(texture(u_source, v_uv).rgb, vec3(0.0));
  o_color = vec4(hdr / (1.0 + hdr), 1.0);
}
`;

/**
 * Known values per texel for the format round trip, into OUTPUTS attachments. With u_bytes the
 * values are whole 255ths; otherwise they span signs and sizes an 8-bit target could not hold.
 */
export const DEMO_PATTERN_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform bool u_bytes;

layout(location = 0) out vec4 o_0;
#if OUTPUTS > 1
layout(location = 1) out vec4 o_1;
#endif
#if OUTPUTS > 2
layout(location = 2) out vec4 o_2;
#endif
#if OUTPUTS > 3
layout(location = 3) out vec4 o_3;
#endif

vec4 pattern(float k) {
  vec2 p = floor(gl_FragCoord.xy);
  if (u_bytes) return vec4(p.x, p.y, mod(p.x + p.y * 3.0 + k, 256.0), 255.0) / 255.0;
  return vec4(p.x + 0.5, -p.y * 1000.25, p.x * p.y * 0.125 + k, 10000.0 + p.x);
}

void main() {
  o_0 = pattern(0.0);
#if OUTPUTS > 1
  o_1 = pattern(1.0);
#endif
#if OUTPUTS > 2
  o_2 = pattern(2.0);
#endif
#if OUTPUTS > 3
  o_3 = pattern(3.0);
#endif
}
`;

/** Self-test example: two input texels per case, two outputs. */
export const DEMO_SELFTEST_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <selftest>

layout(location = 0) out vec4 o_0;
layout(location = 1) out vec4 o_1;

void main() {
  vec4 a = selfTestInput(0);
  vec4 b = selfTestInput(1);
  o_0 = vec4(sqrt(max(a.x, 0.0)), a.y * a.z, a.w - b.x, float(selfTestCase()));
  o_1 = b * 2.0;
}
`;

/** Tiled-draw check: each texel records where it is and which band drew it. */
export const DEMO_TILE_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform float u_band;
out vec4 o_color;

void main() {
  o_color = vec4(floor(gl_FragCoord.xy), u_band, 1.0);
}
`;

/** Points: one texel each, carrying a value. */
export const DEMO_POINTS_VERT = `#version 300 es
precision highp float;
precision highp int;

in vec2 a_position;
in float a_value;
out float v_value;

void main() {
  v_value = a_value;
  gl_Position = vec4(a_position, 0.0, 1.0);
  gl_PointSize = 1.0;
}
`;

export const DEMO_POINTS_FRAG = `#version 300 es
precision highp float;
precision highp int;

in float v_value;
out vec4 o_color;

void main() {
  o_color = vec4(v_value, 0.0, 0.0, 1.0);
}
`;

/** Instanced quads: a centre, a half size and a colour per quad; corners from the <quad> chunk. */
export const DEMO_QUADS_VERT = `#version 300 es
precision highp float;
precision highp int;

#include <quad>

uniform float u_depth;
in vec2 a_center;
in float a_half;
in vec3 a_color;
out vec3 v_color;

void main() {
  v_color = a_color;
  gl_Position = vec4(a_center + quadCorner() * a_half, u_depth, 1.0);
}
`;

export const DEMO_QUADS_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec3 v_color;
out vec4 o_color;

void main() {
  o_color = vec4(v_color, 1.0);
}
`;

/** Uniform check: an array of vectors, an array of floats, a matrix and an index. */
export const DEMO_UNIFORM_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform vec3 u_list[4];
uniform float u_weights[3];
uniform mat3 u_matrix;
uniform int u_pick;
uniform bool u_flip;
out vec4 o_color;

void main() {
  vec3 chosen = u_list[0];
  for (int i = 0; i < 4; i++) {
    if (i == u_pick) { chosen = u_list[i]; break; }
  }
  vec3 turned = u_matrix * chosen;
  float sum = u_weights[0] + 10.0 * u_weights[1] + 100.0 * u_weights[2];
  o_color = vec4(turned, u_flip ? -sum : sum);
}
`;

/**
 * A fragment shader that is slow to compile on purpose, for measuring whether compiling blocks
 * the page: `functions` small functions called in turn inside a loop. `salt` goes into a
 * constant so that every call makes text the browser's shader cache has not seen.
 */
export function demoHeavyFrag(functions: number, salt: number): string {
  const defs: string[] = [];
  const calls: string[] = [];
  for (let i = 0; i < functions; i++) {
    const scale = (1.1 + i * 0.013).toFixed(4);
    const shift = `vec3(${salt.toFixed(6)}, ${(i * 0.37).toFixed(4)}, 0.5)`;
    defs.push(`vec3 heavy${i}(vec3 p) {
  vec3 q = abs(fract(p * ${scale} + ${shift}) - 0.5);
  float d = dot(q, q) + 0.1;
  return q.yzx / d + sin(q.zxy * 3.0);
}`);
    calls.push(`    p = heavy${i}(p);`);
  }
  return `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 o_color;

${defs.join('\n')}

void main() {
  vec3 p = vec3(v_uv, 0.3);
  for (int i = 0; i < 24; i++) {
${calls.join('\n')}
    if (dot(p, p) > 1.0e6) break;
  }
  o_color = vec4(fract(p), 1.0);
}
`;
}
