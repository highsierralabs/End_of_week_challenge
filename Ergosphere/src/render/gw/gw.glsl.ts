// Shaders of the wave displays (plan T26): the `gwfield` chunk (the quadrupole field at a point
// at its retarded time, read from the history texture), the grid, the slice, the label, and the
// self-test shader that compares `gwField` with its TypeScript twin in field.ts.
//
// The one thing to know before changing anything: every function of the chunk has a twin of the
// same name in field.ts, and dev/gw.ts compares them on the GPU. Positions reaching these
// shaders are relative to the camera or to the source, in render units, subtracted in Float64 on
// the CPU; the retarded time is a sample index, `u_gwNow - r u_gwPerUnit`, both small numbers
// worked out in Float64 on the CPU, never an absolute time.
import { GW_COLS, GW_EDGE_SAMPLES } from './field';
import { RING_RADIUS } from './geometry';

/** Facing (|cos| of the angle between a plane's normal and the line of sight) over which a plane of the grid fades in: hidden edge on, whole from about 20 degrees off edge on. */
export const GRID_EDGE_ON_FADE: readonly [number, number] = [0.12, 0.34];
/** Distance from the camera, in spacings, over which grid lines fade in. */
export const GRID_NEAR_FADE: readonly [number, number] = [0.6, 2.5];
/**
 * Rev 4: the length of a whole line (or ring) of the grid on screen, as a fraction of the
 * picture's height, over which it fades out. A lattice seen from outside has short lines; a line
 * that would cross much of the screen is one the camera is inside the grid beside (in the
 * three-hole scene the scenario's camera sits inside the visible shell), or one passing beside and
 * behind the camera, which the near plane's clip throws across the whole picture.
 */
export const GRID_SPAN_FADE: readonly [number, number] = [1 / 14, 1 / 8];
/**
 * Rev 4: sine of the angle between a line and the line of sight to its middle, over which a line
 * seen nearly end on fades in: hidden within about 9 degrees of end on, whole from 20. Such a line
 * is short on screen, but a row of them along one lattice line, pointing at the camera, makes a
 * dashed streak across the picture (the three-hole scene's close view). Rings are not faded.
 */
export const GRID_END_ON_FADE: readonly [number, number] = [0.15, 0.35];
/**
 * Rev 4: the camera's distance from the source, in radii of the grid, over which the whole grid
 * fades in. From inside the lattice (the close view the merger scenarios open on: about 0.4 grid
 * radii in GW150914, 0.9 in the three-hole scene) its planes are seen grazing and nearly edge on
 * at once, and short lines line up into long skewed streaks however each line is faded; from
 * outside it is the calm lattice the visitor reads. The label still prints the scale; the note
 * says to zoom out.
 */
export const GRID_INSIDE_FADE: readonly [number, number] = [1.0, 1.4];
/** Brightness of a grid line where the wave is weak, as a fraction of its brightest. */
export const GRID_BASE_ALPHA = 0.2;

/** A number as a GLSL float literal. */
const f = (x: number): string => {
  const text = x.toExponential();
  return text.includes('.') ? text : text.replace('e', '.0e');
};

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** Chunk <gwfield>. Uniforms: the history texture, the samples it holds, now and samples per render unit. */
export const GW_FIELD_CHUNK = `uniform highp sampler2D u_gwHistory;
uniform int u_gwCount;
uniform float u_gwNow;
uniform float u_gwPerUnit;

const int GW_COLS = ${GW_COLS};
const float GW_EDGE_SAMPLES = ${f(GW_EDGE_SAMPLES)};

// Sample k of the history as a symmetric matrix (two texels: xx xy xz yy, then yz zz).
mat3 gwFetch(int k) {
  ivec2 at = ivec2(k % GW_COLS, 2 * (k / GW_COLS));
  vec4 a = texelFetch(u_gwHistory, at, 0);
  vec4 b = texelFetch(u_gwHistory, at + ivec2(0, 1), 0);
  return mat3(a.x, a.y, a.z, a.y, a.w, b.x, a.z, b.x, b.y);
}

// The history at fractional sample index x, held at the newest sample; the weight is 0 before
// the oldest and rises to 1 over the first GW_EDGE_SAMPLES.
float gwSample(float x, out mat3 q) {
  q = mat3(0.0);
  if (u_gwCount < 1 || !(x >= 0.0)) return 0.0;
  float last = float(u_gwCount - 1);
  float xc = min(x, last);
  int k = min(int(floor(xc)), max(u_gwCount - 2, 0));
  int k1 = min(k + 1, u_gwCount - 1);
  float t = u_gwCount > 1 ? xc - float(k) : 0.0;
  q = gwFetch(k) * (1.0 - t) + gwFetch(k1) * t;
  return clamp(x / GW_EDGE_SAMPLES, 0.0, 1.0);
}

// Transverse-traceless part of q for the unit direction n: P q P - P tr(P q) / 2.
mat3 gwTT(mat3 q, vec3 n) {
  mat3 p = mat3(1.0) - outerProduct(n, n);
  mat3 a = p * q * p;
  float tr = a[0][0] + a[1][1] + a[2][2];
  return a - (0.5 * tr) * p;
}

// r h_ij at the point c (render units from the source), normalised, times the history's
// weight, which is returned.
float gwField(vec3 c, out mat3 h) {
  h = mat3(0.0);
  float r = length(c);
  if (!(r > 0.0)) return 0.0;
  vec3 n = c / r;
  mat3 q;
  float w = gwSample(u_gwNow - r * u_gwPerUnit, q);
  h = (2.0 * w) * gwTT(q, n);
  return w;
}

// A unit vector perpendicular to n.
vec3 gwAnyPerp(vec3 n) {
  vec3 ref = abs(n.x) > 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 v = ref - dot(ref, n) * n;
  float l = length(v);
  return l > 0.0 ? v / l : vec3(0.0, 0.0, 1.0);
}

// The plus polarisation of h for direction n, axes fixed by axis: phi = axis x n, theta = phi x n.
float gwPlus(mat3 h, vec3 n, vec3 axis) {
  vec3 phi = cross(axis, n);
  float l = length(phi);
  phi = l > 1.0e-6 ? phi / l : gwAnyPerp(n);
  vec3 theta = cross(phi, n);
  return 0.5 * (dot(theta, h * theta) - dot(phi, h * phi));
}

float gwCross(mat3 h, vec3 n, vec3 axis) {
  vec3 phi = cross(axis, n);
  float l = length(phi);
  phi = l > 1.0e-6 ? phi / l : gwAnyPerp(n);
  vec3 theta = cross(phi, n);
  return dot(theta, h * phi);
}

float gwSquareNorm(mat3 a) {
  return dot(a[0], a[0]) + dot(a[1], a[1]) + dot(a[2], a[2]);
}

// r^2 hdot_ij hdot_ij at c, normalised (per sample squared), times the weight.
float gwFlux(vec3 c) {
  float r = length(c);
  if (!(r > 0.0)) return 0.0;
  float x = u_gwNow - r * u_gwPerUnit;
  mat3 q0;
  mat3 q1;
  float w0 = gwSample(x - 0.5, q0);
  float w1 = gwSample(x + 0.5, q1);
  mat3 tt = gwTT(q1 - q0, c / r);
  return 4.0 * min(w0, w1) * gwSquareNorm(tt);
}
`;

/** The fade both displays share: in from the far-field radius, out at the edge. */
const FADE = `float gwFade(float r) {
  return smoothstep(u_rStart, u_rFull, r) * (1.0 - smoothstep(0.85 * u_rOuter, u_rOuter, r));
}
`;

/**
 * The grid: GL lines. Defines GW_RINGS for the lattice of rings; without it, the lattice of short
 * lines in the orbit's planes. Each vertex is moved by half the exaggerated strain at its line's
 * centre times its offset from that centre. Rev 3: a plane seen edge on fades out (its lines
 * would pile into one bright bundle through the source), lines close to the camera fade (the
 * nearest cells would otherwise fill the screen with large parallelograms), and the near plane
 * clips a line that passes behind the camera rather than throwing it across the screen.
 */
export const GRID_VERT = `${HEAD}
#include <gwfield>

uniform vec3 u_src;
uniform vec3 u_e1;
uniform vec3 u_e2;
uniform vec3 u_e3;
uniform float u_spacing;
uniform float u_gain;
uniform float u_maxShift;
uniform float u_rStart;
uniform float u_rFull;
uniform float u_rOuter;
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_fwd;
uniform vec2 u_tan;

in vec3 a_cell;
in vec3 a_corner;
in vec3 a_normal;

out vec3 v_rel;
out float v_alpha;

${FADE}
void main() {
  vec3 c = (a_cell.x * u_e1 + a_cell.y * u_e2 + a_cell.z * u_e3) * u_spacing;
  float r = length(c);
  vec3 n = r > 0.0 ? c / r : u_e3;
#ifdef GW_RINGS
  vec3 a = cross(u_e3, n);
  float la = length(a);
  a = la > 1.0e-6 ? a / la : gwAnyPerp(n);
  vec3 b = cross(n, a);
  vec3 x = (a_corner.x * a + a_corner.y * b) * (${f(RING_RADIUS)} * u_spacing);
#else
  vec3 x = (a_corner.x * u_e1 + a_corner.y * u_e2 + a_corner.z * u_e3) * u_spacing;
#endif
  mat3 h;
  gwField(c, h);
  float inv = 1.0 / max(r, 1.0e-30);
  vec3 d = (0.5 * u_gain * inv) * (h * x);
  float dl = length(d);
  if (dl > u_maxShift) d *= u_maxShift / dl;
  // The relative stretch drawn here: half the exaggerated strain.
  float shown = 0.5 * u_gain * inv * sqrt(gwSquareNorm(h));
  vec3 p = u_src + c + x + d;
  float depth = dot(p, u_fwd);
  float dist = length(p);
  // Rev 4: how long the whole line (or ring) is on screen, as a fraction of the picture's height,
  // from both of its ends: a line's other end is displaced by -d (the displacement is linear in
  // the offset), so both vertices of a line get the same fade. A ring is bounded by its diameter
  // seen from its centre. An end near or behind the camera's plane would be clipped by the near
  // plane and thrown across the picture: such a line counts as endless.
#ifdef GW_RINGS
  vec3 pc = u_src + c;
  float rr = ${f(RING_RADIUS)} * u_spacing;
  float dc = dot(pc, u_fwd) - rr;
  float span = dc > 0.05 * length(pc) ? rr / (dc * max(u_tan.y, 1.0e-6)) : 1.0e3;
  float endFade = 1.0;
#else
  vec3 q = u_src + c - x - d;
  float dq = dot(q, u_fwd);
  float span = 1.0e3;
  if (min(depth, dq) > 0.05 * max(dist, length(q))) {
    vec2 sp = vec2(dot(p, u_right), dot(p, u_up)) / depth;
    vec2 sq = vec2(dot(q, u_right), dot(q, u_up)) / dq;
    span = length(sp - sq) / (2.0 * max(u_tan.y, 1.0e-6));
  }
  vec3 along = p - q;
  vec3 mid = p + q;
  float la2 = dot(along, along) * dot(mid, mid);
  float endOn = la2 > 0.0 ? length(cross(along, mid)) * inversesqrt(la2) : 0.0;
  float endFade = smoothstep(${f(GRID_END_ON_FADE[0])}, ${f(GRID_END_ON_FADE[1])}, endOn);
#endif
  float spanFade = 1.0 - smoothstep(${f(GRID_SPAN_FADE[0])}, ${f(GRID_SPAN_FADE[1])}, span);
  // How squarely the line's plane faces the camera: 0 edge on, 1 face on. Rings carry no normal.
  vec3 pn = a_normal.x * u_e1 + a_normal.y * u_e2 + a_normal.z * u_e3;
  float facing = dot(pn, pn) > 0.5 ? abs(dot(pn, p)) / max(dist, 1.0e-30) : 1.0;
  float edgeOn = smoothstep(${f(GRID_EDGE_ON_FADE[0])}, ${f(GRID_EDGE_ON_FADE[1])}, facing);
  float nearCam = smoothstep(${f(GRID_NEAR_FADE[0])} * u_spacing, ${f(GRID_NEAR_FADE[1])} * u_spacing, dist);
  float outside = smoothstep(${f(GRID_INSIDE_FADE[0])} * u_rOuter, ${f(GRID_INSIDE_FADE[1])} * u_rOuter, length(u_src));
  v_alpha = gwFade(r) * edgeOn * nearCam * spanFade * endFade * outside * (${f(GRID_BASE_ALPHA)} + ${f(1 - GRID_BASE_ALPHA)} * clamp(shown / 0.25, 0.0, 1.0));
  v_rel = p;
  // z = w - 2 near puts the near plane at w = near, a hundredth of a spacing in front of the
  // camera; the depth itself is written by the fragment shader.
  gl_Position = vec4(dot(p, u_right) / u_tan.x, dot(p, u_up) / u_tan.y, depth - 0.02 * u_spacing, depth);
}
`;

/** Additive, dim, depth tested against the lens picture, written by nobody. */
export const GRID_FRAG = `${HEAD}
#include <scenedepth>
#include <hdrsafe>

uniform vec3 u_colour;

in vec3 v_rel;
in float v_alpha;

out vec4 o_color;

void main() {
  float a = clamp(v_alpha, 0.0, 1.0);
  if (a < 0.002) discard;
  o_color = vec4(hdrSafe(u_colour * a), 0.0);
  gl_FragDepth = sceneDepth(length(v_rel));
}
`;

/** The slice: one quad through the source spanned by u_a and u_b, out to u_rOuter. */
export const SLICE_VERT = `${HEAD}
#include <quad>

uniform vec3 u_src;
uniform vec3 u_a;
uniform vec3 u_b;
uniform float u_rOuter;
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_fwd;
uniform vec2 u_tan;

// Unused per-instance input: the kit draws quads as instances of a geometry.
in float a_one;

out vec3 v_c;
out vec3 v_rel;

void main() {
  vec2 k = quadCorner() * a_one;
  vec3 c = (k.x * u_a + k.y * u_b) * u_rOuter;
  vec3 p = u_src + c;
  v_c = c;
  v_rel = p;
  gl_Position = vec4(dot(p, u_right) / u_tan.x, dot(p, u_up) / u_tan.y, 0.0, dot(p, u_fwd));
}
`;

/**
 * Plus mode: r h+ on a diverging map, orange for a stretch across the plane's axis direction,
 * blue for a squeeze (Okabe and Ito's orange and blue, told apart without colour vision by
 * lightness as well as hue). Power mode: r^2 times the energy flux on a dark-to-orange ramp.
 */
export const SLICE_FRAG = `${HEAD}
#include <gwfield>
#include <scenedepth>
#include <hdrsafe>

uniform int u_mode;
uniform vec3 u_axis;
uniform float u_plusNorm;
uniform float u_fluxNorm;
uniform float u_rStart;
uniform float u_rFull;
uniform float u_rOuter;
uniform highp sampler2D u_lensDistance;
uniform float u_frontFade;

in vec3 v_c;
in vec3 v_rel;

out vec4 o_color;

${FADE}
// Rev (visitor QA 3): the slice fades out over u_frontFade (render units) in front of whatever the
// lens pass hit, as the trails do (plan T16 Rev 7). A hole's shadow is a sphere to what is drawn
// flat (plan T04 Rev 9); a plane through the hole crosses its near surface along a line through
// the middle of the shadow, and cut there the shadow showed a hard, flat lower edge.
float gwFrontFade(float dist) {
  if (!(u_frontFade > 0.0)) return 1.0;
  // Polish rev (2026-12-05): the distance target is the size of the target drawn into (the
  // pipeline makes both width by height), so the fragment's own texel is read. Scaling by the
  // picture's size read the wrong texel in a tiled photo, where that is the whole photo's size and
  // gl_FragCoord the tile's.
  ivec2 size = textureSize(u_lensDistance, 0);
  ivec2 at = clamp(ivec2(gl_FragCoord.xy), ivec2(0), size - 1);
  // The full-size distance stores sky as 0; lensDistanceSafe (scenedepth chunk) reads it back.
  float surface = lensDistanceSafe(texelFetch(u_lensDistance, at, 0).x);
  // Written out, not smoothstep: for sky the surface is so far that the two edges are the same float.
  float t = clamp((surface - dist) / u_frontFade, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

const vec3 GW_ORANGE = vec3(0.79, 0.35, 0.0);
const vec3 GW_BLUE = vec3(0.0, 0.17, 0.45);
const vec3 GW_HOT = vec3(1.0, 0.75, 0.35);
const float SLICE_RADIANCE = 0.45;
const float SLICE_OPACITY = 0.35;

void main() {
  float r = length(v_c);
  float fade = gwFade(r);
  if (fade < 0.002) discard;
  vec3 colour;
  float a;
  if (u_mode == 1) {
    float s = clamp(gwFlux(v_c) * u_fluxNorm, 0.0, 1.0);
    a = SLICE_OPACITY * fade * s;
    colour = mix(GW_ORANGE, GW_HOT, s);
  } else {
    mat3 h;
    gwField(v_c, h);
    float v = clamp(gwPlus(h, v_c / max(r, 1.0e-30), u_axis) * u_plusNorm, -1.0, 1.0);
    a = SLICE_OPACITY * fade * abs(v);
    colour = v >= 0.0 ? GW_ORANGE : GW_BLUE;
  }
  // A faint rim marks the slice's edge, so an empty slice is still seen to be there.
  float rim = smoothstep(0.97 * u_rOuter, 0.985 * u_rOuter, r) * (1.0 - smoothstep(0.985 * u_rOuter, u_rOuter, r));
  a = clamp(a + 0.25 * rim, 0.0, 1.0) * gwFrontFade(length(v_rel));
  if (a < 0.002) discard;
  o_color = vec4(hdrSafe(colour * (SLICE_RADIANCE * a)), a);
  gl_FragDepth = sceneDepth(length(v_rel));
}
`;

/** The label: a texture of text on a quad at a rectangle given in device pixels. */
export const LABEL_VERT = `${HEAD}
#include <quad>

uniform vec4 u_rect;
uniform vec2 u_viewport;

in float a_one;

out vec2 v_uv;

void main() {
  vec2 k = quadCorner() * a_one * 0.5 + 0.5;
  v_uv = vec2(k.x, k.y);
  vec2 px = u_rect.xy + k * u_rect.zw;
  gl_Position = vec4(px / u_viewport * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const LABEL_FRAG = `${HEAD}
uniform highp sampler2D u_text;

in vec2 v_uv;

out vec4 o_color;

void main() {
  o_color = texture(u_text, v_uv);
}
`;

/**
 * Self-test: each case is a point c (render units from the source) and the uniforms of the
 * chunk; the outputs are r h_ij (xx, xy, xz, yy), (yz, zz, weight, 0), and the plus, cross and
 * flux for the axis +z.
 */
export const GW_SELF_TEST_FRAG = `${HEAD}
#include <selftest>
#include <gwfield>

layout(location = 0) out vec4 o_a;
layout(location = 1) out vec4 o_b;
layout(location = 2) out vec4 o_c;

void main() {
  vec3 c = selfTestInput(0).xyz;
  mat3 h;
  float w = gwField(c, h);
  float r = length(c);
  vec3 n = r > 0.0 ? c / r : vec3(0.0, 0.0, 1.0);
  o_a = vec4(h[0][0], h[0][1], h[0][2], h[1][1]);
  o_b = vec4(h[1][2], h[2][2], w, 0.0);
  o_c = vec4(gwPlus(h, n, vec3(0.0, 0.0, 1.0)), gwCross(h, n, vec3(0.0, 0.0, 1.0)), gwFlux(c), 0.0);
}
`;
