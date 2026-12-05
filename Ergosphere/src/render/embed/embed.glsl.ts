// Shaders of the embedding diagram (plan T36): the `embedzeta` chunk (the table look-up and the
// depth below a rim, twins of `zetaAt` and `wellDepth` in src/physics/embed/embedding.ts and of
// `surfaceDepth` in frame.ts), the funnel's wireframe and its special rings, the markers and
// their drop lines, and the faint second pass that shows what lies under the disk.
//
// The one thing to know before changing anything: positions reaching these shaders are relative
// to the camera, in render units, subtracted in Float64 on the CPU; the table holds Z/M against
// the circumferential radius in units of each hole's mass, so nothing absolute or large is ever
// formed here. Every `sqrt`, `log2` and division is guarded: a NaN in the scene target would
// spread through the bloom.
import { EMBED_DOUBLINGS, EMBED_SAMPLES_PER_DOUBLING, EMBED_TABLE_LENGTH } from '../../physics/embed/embedding';
import { EMBED_HOLES, EMBED_RIM_FADE_FROM } from './frame';

/** Strength of the parts drawn through the disk, against the parts in plain view. */
export const EMBED_GHOST_STRENGTH = 0.35;
/** Screen spacing of neighbouring lines, CSS pixels, over which the inner rings fade in. */
export const EMBED_PIXEL_FADE: readonly [number, number] = [1.5, 5];
/** Spacing of neighbouring spokes as a fraction of the radius (48 spokes: 2 pi / 48). */
export const EMBED_SPOKE_SPACING = (2 * Math.PI) / 48;

/** A number as a GLSL float literal. */
const f = (x: number): string => {
  const text = x.toExponential();
  return text.includes('.') ? text : text.replace('e', '.0e');
};

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/**
 * Chunk <embedzeta>. Uniforms: the table (one row per hole, R32F), and per hole its centre
 * (camera-relative), mass, rim and Z/M at the rim, all in render units.
 */
export const EMBED_ZETA_CHUNK = `uniform highp sampler2D u_embedTable;
uniform vec3 u_centre[${EMBED_HOLES}];
uniform float u_mass[${EMBED_HOLES}];
uniform float u_rim[${EMBED_HOLES}];
uniform float u_rimZeta[${EMBED_HOLES}];
uniform int u_count;

const int EMBED_LEN = ${EMBED_TABLE_LENGTH};
const float EMBED_SPD = ${f(EMBED_SAMPLES_PER_DOUBLING)};
const float EMBED_X_LAST = ${f(2 * Math.pow(2, EMBED_DOUBLINGS))};

float embedTexel(int row, int i) {
  return texelFetch(u_embedTable, ivec2(clamp(i, 0, EMBED_LEN - 1), row), 0).r;
}

// Z/M at circumferential radius R/M = x: linear in the sample index, 0 inside the horizon, and
// Flamm's form past the table's end. Twin of zetaAt in embedding.ts.
float zetaAt(int row, float x) {
  if (!(x > 2.0)) return 0.0;
  float fi = EMBED_SPD * log2(x * 0.5);
  float last = float(EMBED_LEN - 1);
  if (fi >= last) {
    return embedTexel(row, EMBED_LEN - 1) + sqrt(max(8.0 * (x - 2.0), 0.0)) - sqrt(8.0 * (EMBED_X_LAST - 2.0));
  }
  int i = int(floor(fi));
  float t = fi - float(i);
  return mix(embedTexel(row, i), embedTexel(row, i + 1), t);
}

// Depth below hole k's rim at circumferential radius R (render units). Twin of wellDepth.
float wellDepth(int k, float R) {
  float m = u_mass[k];
  if (!(m > 0.0) || !(R < u_rim[k])) return 0.0;
  return m * max(u_rimZeta[k] - zetaAt(k, R / m), 0.0);
}
`;

/**
 * The funnel's lines (default) or its special rings (EMBED_RINGS). Each vertex lies on hole
 * u_self's surface at circumferential radius R and angle (cos, sin) in the plane (u_e1, u_e2);
 * its depth adds every drawn hole's depth below its rim (illustrative for several holes).
 */
export const EMBED_LINE_VERT = `${HEAD}
#include <embedzeta>

uniform int u_self;
uniform vec3 u_n;
uniform vec3 u_e1;
uniform vec3 u_e2;
uniform float u_exag;
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_fwd;
uniform vec2 u_tan;
uniform float u_focal;
uniform float u_pixelScale;
uniform float u_near;
#ifdef EMBED_RINGS
uniform float u_ringR[5];
uniform vec3 u_ringColour[5];
uniform float u_ringAlpha[5];
uniform float u_ringDash[5];
uniform float u_ringDuty[5];
// Which ring (0 horizon, 1 and 2 photon orbits, 3 and 4 innermost stable orbits), fraction round.
in vec2 a_ring;
#else
uniform vec3 u_colour;
// Sample index along the spoke, line kind (0 spoke, 1 ring, 2 ring at a doubling of R).
in vec2 a_mesh;
#endif
in vec2 a_cs;

out vec3 v_rel;
out vec3 v_colour;
out float v_alpha;
out float v_dash;
out float v_duty;

void main() {
  float m = u_mass[u_self];
#ifdef EMBED_RINGS
  int which = int(a_ring.x + 0.5);
  float R = m * u_ringR[which];
  float own = wellDepth(u_self, R);
  v_colour = u_ringColour[which];
  v_dash = a_ring.y * u_ringDash[which];
  v_duty = u_ringDuty[which];
  float base = u_ringAlpha[which];
#else
  float j = a_mesh.x;
  float R = m * 2.0 * exp2(j / EMBED_SPD);
  // The vertex is a sample of the table: read it exactly rather than through the logarithm.
  float own = (m > 0.0 && R < u_rim[u_self]) ? m * max(u_rimZeta[u_self] - embedTexel(u_self, int(j + 0.5)), 0.0) : 0.0;
  v_colour = u_colour;
  v_dash = 0.0;
  v_duty = 1.0;
  float base = a_mesh.y > 1.5 ? 1.0 : 0.55;
#endif
  vec3 h = u_centre[u_self] + R * (a_cs.x * u_e1 + a_cs.y * u_e2);
  float sum = own;
  float other = 0.0;
  for (int k = 0; k < ${EMBED_HOLES}; k++) {
    if (k >= u_count) break;
    if (k == u_self) continue;
    vec3 d = h - u_centre[k];
    d -= dot(d, u_n) * u_n;
    float w = wellDepth(k, length(d));
    sum += w;
    other = max(other, w);
  }
  vec3 p = h - (u_exag * sum) * u_n;
  float dist = length(p);
  float rim = u_rim[u_self];
  float alpha = base * (1.0 - smoothstep(${f(EMBED_RIM_FADE_FROM)} * rim, rim, R));
  // Where another hole's funnel is deeper, that hole's mesh draws the surface.
  if (other > 0.0) alpha *= smoothstep(0.8, 1.0, own / other);
  float px = u_focal / max(dist, 1.0e-30) / max(u_pixelScale, 1.0e-3);
#ifdef EMBED_RINGS
  alpha *= smoothstep(2.0, 8.0, R * px);
#else
  alpha *= smoothstep(${f(EMBED_PIXEL_FADE[0])}, ${f(EMBED_PIXEL_FADE[1])}, ${f(EMBED_SPOKE_SPACING)} * R * px);
#endif
  alpha *= smoothstep(0.002, 0.02, dist / max(rim, 1.0e-30));
  v_alpha = alpha;
  v_rel = p;
  float depth = dot(p, u_fwd);
  // z = w - near puts the near plane at w = near / 2; the depth is written by the fragment shader.
  gl_Position = vec4(dot(p, u_right) / u_tan.x, dot(p, u_up) / u_tan.y, depth - u_near, depth);
}
`;

/**
 * Chunk-free ghost test, shared by the line and marker fragments: how strongly a fragment hidden
 * behind the lens picture is drawn. Nothing behind the shadow (dark), a little behind the disk.
 */
const GHOST = `uniform highp sampler2D u_lensColour;
uniform highp sampler2D u_lensDistance;
uniform vec2 u_invViewport;
uniform vec2 u_ghostLevels;

float embedGhost(float dist) {
  float hit = lensDistanceSafe(texelFetch(u_lensDistance, ivec2(gl_FragCoord.xy), 0).x);
  if (!(dist > hit)) return 0.0;
  vec3 c = hdrSafe(texture(u_lensColour, gl_FragCoord.xy * u_invViewport).rgb);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return ${f(EMBED_GHOST_STRENGTH)} * smoothstep(u_ghostLevels.x, u_ghostLevels.y, l);
}
`;

/**
 * Additive, written to no depth, tested against the pipeline's (EMBED_GHOST: the hidden parts).
 * `u_gain` undoes the automatic exposure, so the lines keep one brightness on screen whether a
 * bright star or an empty sky sets the exposure.
 */
export const EMBED_LINE_FRAG = `${HEAD}
#include <scenedepth>
#include <hdrsafe>

uniform float u_gain;

in vec3 v_rel;
in vec3 v_colour;
in float v_alpha;
in float v_dash;
in float v_duty;

out vec4 o_color;

#ifdef EMBED_GHOST
${GHOST}
#endif

void main() {
  float a = clamp(v_alpha, 0.0, 1.0);
  if (v_duty < 1.0 && fract(v_dash) > v_duty) discard;
  float dist = length(v_rel);
#ifdef EMBED_GHOST
  a *= embedGhost(dist);
#endif
  if (a < 0.002) discard;
  o_color = vec4(hdrSafe(v_colour * (a * u_gain)), 0.0);
  gl_FragDepth = sceneDepth(dist);
}
`;

/** Markers (points, EMBED_POINTS) and drop lines: positions already on the surface, camera-relative. */
export const EMBED_MARK_VERT = `${HEAD}
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_fwd;
uniform vec2 u_tan;
uniform float u_near;

in vec3 a_pos;
in vec4 a_colour;

out vec3 v_rel;
out vec4 v_colour;

void main() {
  v_rel = a_pos;
  v_colour = a_colour;
  float depth = dot(a_pos, u_fwd);
#ifdef EMBED_POINTS
  // Size in device pixels rides in the colour's fourth component.
  gl_PointSize = clamp(a_colour.w, 1.0, 64.0);
#endif
  gl_Position = vec4(dot(a_pos, u_right) / u_tan.x, dot(a_pos, u_up) / u_tan.y, depth - u_near, depth);
}
`;

export const EMBED_MARK_FRAG = `${HEAD}
#include <scenedepth>
#include <hdrsafe>

uniform float u_gain;

in vec3 v_rel;
in vec4 v_colour;

out vec4 o_color;

#ifdef EMBED_GHOST
${GHOST}
#endif

void main() {
  float a = 1.0;
#ifdef EMBED_POINTS
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  // A bright rim and a dimmer middle: a marker, not a star.
  a = 0.55 + 0.45 * smoothstep(0.35, 0.75, r2);
  vec3 c = v_colour.rgb;
#else
  vec3 c = v_colour.rgb;
  a = v_colour.w;
#endif
  float dist = length(v_rel);
#ifdef EMBED_GHOST
  a *= embedGhost(dist);
#endif
  if (a < 0.002) discard;
  o_color = vec4(hdrSafe(c * (a * u_gain)), 0.0);
  gl_FragDepth = sceneDepth(dist);
}
`;

/**
 * Self-test: each case is (table row, x = R/M, R in render units, 0); the outputs are
 * (zetaAt(row, x), wellDepth(row, R), 0, 0), compared with the TypeScript twins in selftest.ts.
 */
export const EMBED_SELF_TEST_FRAG = `${HEAD}
#include <selftest>
#include <embedzeta>

out vec4 o_out;

void main() {
  vec4 c = selfTestInput(0);
  int row = int(c.x + 0.5);
  o_out = vec4(zetaAt(row, c.y), wellDepth(row, c.z), 0.0, 0.0);
}
`;
