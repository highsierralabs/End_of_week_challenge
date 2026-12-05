// Shaders of the gas (plan T23): one camera-facing splat per particle of the fluid, read
// straight from the particle textures (plan T22, contract `FluidTextures`), moved to its first
// lensed image by T02's `lensmap` chunk, coloured by its shifted temperature and added into the
// gas's own target; the pass that finds the display stretch's key; the pass that lays the gas
// over the scene. Also the chunk `gas`, GLSL twins of functions in physics.ts and of T16's
// `lensWeight`.
//
// The one thing to know before changing anything: positions in this shader are relative to the
// fluid's anchor in the textures' length unit (the first resolved star's radius), never scene
// coordinates; the camera and the holes come in the same frame, subtracted in Float64 on the
// CPU (pack.ts). The functions in the chunk have the names of their TypeScript twins and the
// same arithmetic; the constants are written from those files so that the two cannot drift.
import { LENSMAP_MIN_RADIUS_M } from '../../physics/kerr/lensmap';
// From the file, not the sph barrel (Rev 5): the barrel would bring the whole fluid into the first load.
import { SPH_MAX_POOLS } from '../../sph/passes.glsl';
import { LENS_FULL_RADIUS_M, LENS_REACH_M } from '../bodies/apparent';
import { GAS_ACCUM_SCALE, GAS_DECADES, GAS_DISPLAY_POWER, GAS_GAMMA, GAS_SHOULDER, GAS_KEY_BLEND, GAS_KEY_GRID, GAS_KEY_MAX, GAS_KEY_MIN, GAS_TOP, SPLAT_AREA, SPLAT_MIN_RADIUS_PX, SPLAT_PROFILE_POWER, SPLAT_SUPPORT_H } from './physics';

// The fragment shader squares twice: the profile's power is written into it as 4.
if (SPLAT_PROFILE_POWER !== 4) throw new Error('gas.glsl.ts: the splat profile is written for the power 4');

/** f^GAMMA of physics.ts gasTone: the tone curve's floor. */
const TONE_FLOOR = Math.pow(10, -GAS_DECADES * GAS_GAMMA);

/** A number as a GLSL float literal. */
const f = (x: number): string => {
  const text = x.toExponential();
  return text.includes('.') ? text : text.replace('e', '.0e');
};

/** Holes the layer moves splats for: the contract's MAX_HOLES. */
export const GAS_MAX_HOLES = 4;
/** Pools the layer has uniforms for: the fluid's own limit. */
export const GAS_MAX_POOLS = SPH_MAX_POOLS;

/** Chunk <gas>: the twins of physics.ts and of T16's `lensWeight`. */
export const GAS_CHUNK = `// ---- chunk gas (plan T23): lens blend, shift and emissivity of a particle ----
const float GAS_LENS_MIN_M = ${f(LENSMAP_MIN_RADIUS_M)};
const float GAS_LENS_FULL_M = ${f(LENS_FULL_RADIUS_M)};
const float GAS_LENS_REACH_M = ${f(LENS_REACH_M)};
// T16's lensWeight (src/render/bodies/apparent.ts): how much of a hole's displacement applies.
// p and c relative to the hole.
float lensWeight(vec3 p, vec3 c, float mass) {
  if (!(mass > 0.0)) return 0.0;
  float inner = smoothstep(GAS_LENS_MIN_M * mass, GAS_LENS_FULL_M * mass, length(p));
  if (inner == 0.0) return 0.0;
  vec3 d = p - c;
  float len = length(d);
  if (!(len > 0.0)) return 0.0;
  float b = length(cross(p, d)) / len;
  return inner * (1.0 - smoothstep(0.5 * GAS_LENS_REACH_M * mass, GAS_LENS_REACH_M * mass, b));
}

float gasPow(float x, float p) {
  return x > 0.0 ? pow(x, p) : 0.0;
}

float gasEmissivity(float rho, float u, float rhoRef, float uRef, vec2 law) {
  return gasPow(rho / rhoRef, law.x) * gasPow(u / uRef, law.y);
}

float gasDoppler(vec3 v, vec3 n) {
  float v2 = dot(v, v);
  float s = 1.0;
  if (v2 > 0.998) {
    s = sqrt(0.998 / v2);
    v2 = 0.998;
  }
  float gamma = inversesqrt(1.0 - v2);
  return 1.0 / (gamma * max(1.0 - s * dot(v, n), 1.0e-3));
}

float gasGravityShift(float r, float mass) {
  if (!(mass > 0.0) || !(r > 0.0)) return 1.0;
  return sqrt(max(1.0 - 2.0 * mass / r, 0.0025));
}
// ---- end of chunk gas ----
`;

/**
 * Vertex shader of the splats, drawn as instanced quads with no attribute but the instance
 * index: instance i is texel (i mod width, i div width) of the particle textures.
 */
export const GAS_VERT = `#version 300 es
precision highp float;
precision highp int;

#include <quad>
#include <scenedepth>
#include <blackbody>
#include <lensmap>
#include <gas>

uniform highp sampler2D u_pos;
uniform highp sampler2D u_vel;
uniform highp sampler2D u_state;
uniform highp sampler2D u_blackbodyTable;
uniform int u_texWidth;
// The camera relative to the anchor, and render units per texture length.
uniform vec3 u_cam;
uniform float u_toRender;
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_fwd;
uniform vec2 u_tan;
uniform float u_focal;
// Holes relative to the anchor (xyz) and their mass as a length (w), texture units.
uniform int u_holeCount;
uniform vec4 u_hole[${GAS_MAX_HOLES}];
// Per pool: reference density, reference energy (c^2), flux factor K, display temperature scale.
uniform vec4 u_poolRef[${GAS_MAX_POOLS}];
// Per pool: g of the centre over f of the centre, how much of the splats is shown (the
// cross-fade), the pool's mass, how much of its light the display stretch acts on (0 for a
// star still whole, 1 for debris).
uniform vec4 u_poolShift[${GAS_MAX_POOLS}];
uniform vec2 u_law;
uniform float u_kelvinPerC2;
uniform float u_trueColour;

out vec2 v_q;
out vec3 v_colour;
flat out float v_dist;
flat out float v_stretch;

void cull() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  v_q = vec2(0.0);
  v_colour = vec3(0.0);
  v_dist = 0.0;
  v_stretch = 0.0;
}

void main() {
  int id = gl_InstanceID;
  ivec2 tc = ivec2(id % u_texWidth, id / u_texWidth);
  vec4 p = texelFetch(u_pos, tc, 0);
  if (!(p.w > 0.0)) {
    cull();
    return;
  }
  vec4 v = texelFetch(u_vel, tc, 0);
  vec4 st = texelFetch(u_state, tc, 0);
  int pool = clamp(int(st.z + 0.5), 0, ${GAS_MAX_POOLS - 1});
  vec4 ref = u_poolRef[pool];
  vec4 shift = u_poolShift[pool];
  if (!(shift.y > 0.0) || !(ref.z > 0.0)) {
    cull();
    return;
  }

  // The first image, summed over the holes as T16 does for bodies.
  vec3 x = p.xyz;
  vec3 img = x;
  float potential = 0.0;
  for (int k = 0; k < ${GAS_MAX_HOLES}; k++) {
    if (k >= u_holeCount) break;
    vec3 hp = u_hole[k].xyz;
    float m = u_hole[k].w;
    vec3 rel = x - hp;
    vec3 cam = u_cam - hp;
    potential += m / max(length(rel), 1.0e-30);
    float w = lensWeight(rel, cam, m);
    if (w > 0.0) {
      vec3 moved = lensmapApparent(rel, cam, m) - rel;
      if (!isnan(moved.x + moved.y + moved.z) && !isinf(moved.x + moved.y + moved.z)) img += w * moved;
    }
  }
  vec3 c = (img - u_cam) * u_toRender;
  float d = length(c);
  float depthAlong = dot(c, u_fwd);
  if (!(d > 0.0) || !(depthAlong > 0.0)) {
    cull();
    return;
  }
  vec3 n = c / d;

  // Shift: the centre's full g (CPU, T04's bodyRedshift) times this particle's own factor over the centre's.
  // sqrt(1 - 2 sum M / r): the holes' potentials added, the weak-field way to join several.
  float own = gasGravityShift(1.0, potential) * gasDoppler(v.xyz, -n);
  float g = clamp(shift.x * own, 0.02, 50.0);

  float u = max(v.w, 0.0);
  float kelvin = u * u_kelvinPerC2;
  // Display view: physics.ts gasDisplayKelvin, ref.w times the fourth root of the temperature.
  float shown = g * (u_trueColour > 0.5 ? kelvin : ref.w * gasPow(kelvin, ${f(GAS_DISPLAY_POWER)}));
  vec3 colour = blackbodyLookup(u_blackbodyTable, max(shown, 1.0)).rgb;

  // Flux: radiance times steradians, with the distance in texture lengths.
  float dTex = d / max(u_toRender, 1.0e-30);
  float g2 = g * g;
  float flux = ref.z * st.y * gasEmissivity(st.x, u, ref.x, ref.y, u_law) * g2 * g2 / (dTex * dTex) * shift.y;

  // Size: the kernel's reach (SPLAT_SUPPORT_H smoothing lengths) as an angle, never under
  // SPLAT_MIN_RADIUS_PX pixels, and never so wide that the quad reaches behind the camera.
  float reach = max(${f(SPLAT_SUPPORT_H)} * p.w * u_toRender / d, ${f(SPLAT_MIN_RADIUS_PX)} / max(u_focal, 1.0e-6));
  // A corner is sqrt 2 reaches from the centre: at half the depth it stays in front. A particle
  // whose own reach is larger than that wraps round the camera: its light is spread over the
  // whole sky, not over a disc, so it is faded out rather than drawn as a disc of the capped
  // size (concentric rings were seen otherwise, 2026-12-04).
  float cap = 0.5 * depthAlong / d;
  float wrap = clamp(2.0 - 2.0 * reach / cap, 0.0, 1.0);
  reach = min(reach, cap);
  float peak = wrap * flux / (${f(SPLAT_AREA)} * reach * reach);
  v_colour = colour * peak;
  if (isnan(peak) || isinf(peak)) v_colour = vec3(0.0);

  vec3 e1 = cross(u_up, n);
  if (dot(e1, e1) < 1.0e-6) e1 = cross(n, u_right);
  e1 = normalize(e1);
  vec3 e2 = cross(n, e1);
  vec2 corner = quadCorner();
  v_q = corner;
  // The quad lies in the plane through the centre facing the camera; its half size is the reach in angle times the distance.
  vec3 q = c + (e1 * corner.x + e2 * corner.y) * (reach * d);
  float w = max(dot(q, u_fwd), 1.0e-6 * d);
  // The whole splat is tested against the lens stage's hit distance as one point at its distance.
  v_dist = d;
  v_stretch = clamp(shift.w, 0.0, 1.0);
  gl_Position = vec4(dot(q, u_right) / u_tan.x, dot(q, u_up) / u_tan.y, 0.0, w);
}
`;

/**
 * Fragment shader of the splats: a Gaussian in units of its standard deviation, added into the
 * gas's own target times GAS_ACCUM_SCALE. A splat farther than what the lens stage hit at this
 * pixel (the shadow, the disk, a body it drew) adds nothing.
 */
export const GAS_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <scenedepth>
#include <hdrsafe>

uniform highp sampler2D u_lensDistance;

in vec2 v_q;
in vec3 v_colour;
flat in float v_dist;
flat in float v_stretch;
out vec4 o_colour;

void main() {
  float hit = lensDistanceSafe(texelFetch(u_lensDistance, ivec2(gl_FragCoord.xy), 0).x);
  // physics.ts splatProfile: (1 - x^2)^p inside the reach, nothing outside.
  float t = max(1.0 - dot(v_q, v_q), 0.0);
  float t2 = t * t;
  float shown = v_dist < hit ? t2 * t2 : 0.0;
  vec3 c = hdrSafe(v_colour * (shown * ${f(GAS_ACCUM_SCALE)}));
  // Alpha carries the part of the light that is not to be stretched: a star still whole.
  o_colour = vec4(c, dot(c, vec3(0.2126, 0.7152, 0.0722)) * (1.0 - v_stretch));
}
`;

/**
 * The key of the gas picture: the natural logarithm of the brightest debris (largest channel, times
 * GAS_ACCUM_SCALE) over a grid of GAS_KEY_GRID samples, written to a 1 by 1
 * target with alpha GAS_KEY_BLEND under alpha blending, so the key follows the picture over a
 * few dozen frames instead of jumping. Where no gas is seen the key is left as it was.
 */
export const GAS_KEY_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <hdrsafe>

uniform highp sampler2D u_gas;
uniform vec2 u_size;
out vec4 o_key;

void main() {
  float sum = 0.0;
  float n = 0.0;
  for (int j = 0; j < ${GAS_KEY_GRID[1]}; j++) {
    for (int i = 0; i < ${GAS_KEY_GRID[0]}; i++) {
      vec2 uv = (vec2(float(i), float(j)) + 0.5) / vec2(${f(GAS_KEY_GRID[0])}, ${f(GAS_KEY_GRID[1])});
      vec4 raw = texelFetch(u_gas, ivec2(uv * u_size), 0);
      vec3 rgb = hdrSafe(raw.rgb);
      float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
      // Brightness as the largest channel (physics.ts gasStretch), less the share of stars still whole.
      float share = lum > 0.0 ? clamp(hdrSafe(raw.a) / lum, 0.0, 1.0) : 0.0;
      float debris = max(rgb.r, max(rgb.g, rgb.b)) * (1.0 - share);
      if (debris > ${f(GAS_ACCUM_SCALE * GAS_KEY_MIN)}) {
        sum = n > 0.0 ? max(sum, log(debris)) : log(debris);
        n += 1.0;
      }
    }
  }
  o_key = n > 0.0 ? vec4(sum, 0.0, 0.0, ${f(GAS_KEY_BLEND)}) : vec4(0.0);
}
`;

/**
 * The pass that lays the gas's own target over the scene with the display stretch of
 * physics.ts (`gasStretch`): the light of stars still whole as it is, and for the debris the
 * larger of its brightness and a tone curve set by the key. Illustrative; the notes say so.
 */
export const GAS_COMPOSITE_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <hdrsafe>

uniform highp sampler2D u_gas;
uniform highp sampler2D u_key;
in vec2 v_uv;
out vec4 o_colour;

void main() {
  vec4 raw = texelFetch(u_gas, ivec2(gl_FragCoord.xy), 0);
  vec3 c = hdrSafe(raw.rgb) * ${f(1 / GAS_ACCUM_SCALE)};
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Brightness is the largest channel (physics.ts gasStretch). The light of stars still whole
  // (alpha, as a share of the luminance) is kept as it is; the stretch acts on the rest.
  float val = max(c.r, max(c.g, c.b));
  float share = lum > 1.0e-30 ? clamp(hdrSafe(raw.a) * ${f(1 / GAS_ACCUM_SCALE)} / lum, 0.0, 1.0) : 0.0;
  float plain = val * share;
  float debris = val - plain;
  // physics.ts gasStretch and gasTone: an optically thin tone curve of the debris over the key.
  float logKey = clamp(texelFetch(u_key, ivec2(0), 0).r - ${f(Math.log(GAS_ACCUM_SCALE))}, ${f(Math.log(GAS_KEY_MIN))}, ${f(Math.log(GAS_KEY_MAX))});
  float x = debris > 0.0 ? debris * exp(-logKey) : 0.0;
  float xg = x > 0.0 ? pow(x, ${f(GAS_GAMMA)}) : 0.0;
  float s = max((xg - ${f(TONE_FLOOR)}) * ${f(1 / (1 - TONE_FLOOR))}, 0.0);
  float tone = ${f(GAS_TOP)} * s * inversesqrt(1.0 + s * s * ${f(1 / (GAS_SHOULDER * GAS_SHOULDER))});
  float shown = plain + max(debris, tone);
  vec3 outc = val > 1.0e-30 ? c * (shown / val) : vec3(0.0);
  o_colour = vec4(hdrSafe(outc), 0.0);
}
`;

