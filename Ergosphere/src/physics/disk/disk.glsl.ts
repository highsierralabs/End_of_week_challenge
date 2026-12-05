// The GLSL side of the disk and of blackbody colour: the chunks `disk` and `blackbody`
// (contracts/render.ts, GLSL_CHUNKS) and the self-test shader that compares them with the
// TypeScript in this folder on the real GPU (architecture.md section 10).
//
// The one thing to know before changing anything: every function here has a Float64 twin of
// the same name (params.ts, redshift.ts, modulation.ts, blackbody.ts) doing the same
// arithmetic in the same order, and selftest.ts holds the cases that compare the two. Change a
// function and its twin together. Lengths are in units of the hole's mass and temperatures in
// kelvin; nothing here knows a metre or a watt, and no simulation coordinate comes in.
import { BLACKBODY_MAX_KELVIN, BLACKBODY_MIN_KELVIN, BLACKBODY_TABLE_SIZE } from './blackbody';
import {
  DISK_FILAMENT_FADE_FROM,
  DISK_FILAMENT_FADE_TO,
  DISK_FILAMENT_LINEAR,
  DISK_FILAMENT_LINEAR_GAIN,
  DISK_FILAMENT_MODES,
  DISK_FILAMENT_TABLE,
  DISK_PATTERN_BASE_PERIOD,
  DISK_PATTERN_CYCLE_WRAP,
  DISK_PATTERN_LEVELS,
  DISK_PATTERN_LEVEL_RATIO,
  DISK_PATTERN_LIFE_ORBITS,
  type FilamentMode,
} from './modulation';
import { DISK_REDSHIFT_MAX } from './redshift';

/** A number as a GLSL float literal: always with a decimal point or an exponent. */
function glslFloat(value: number): string {
  const text = String(value);
  return /[.e]/.test(text) ? text : `${text}.0`;
}

/** One column of the filament table as a GLSL list of floats (the values are already Float32). */
function list(pick: (m: FilamentMode) => number): string {
  return DISK_FILAMENT_TABLE.map((m) => glslFloat(pick(m))).join(', ');
}

/**
 * Chunk <disk>: the Page-Thorne flux relative to its peak, the temperature shown, the angular
 * velocity and clock rate of the gas, the redshift factor, the gas's four-velocity, and the
 * decorative pattern. It includes nothing and declares no uniform: the lens pass hands every
 * function its arguments, taken from `diskShaderParams` (params.ts).
 *
 * `diskOmega` and `diskUt` are the two circular-orbit formulas of Bardeen, Press and Teukolsky
 * (1972, eq. 2.16 and 2.12/2.13) with M = 1. Their TypeScript twins call plan T02's
 * `circularOrbit`, so the self-test pins these lines to T02's reference.
 */
export const DISK_CHUNK = `// Chunk <disk> (plan T03). Units: the hole's mass M = 1; a is the spin a/M; kelvin.
const float DISK_REDSHIFT_MAX = ${glslFloat(DISK_REDSHIFT_MAX)};
const float DISK_TWO_PI = 6.283185307179586;

// Flux of the disk at radius r as a fraction of its peak, 0 to 1 (Page and Thorne 1974,
// eq. 11b, 15d, 15n). roots = (x0, x1, x2, x3); coef = (c1, c2, c3, 1 / peak), all worked out
// on the CPU in Float64. Zero inside the inner edge and for parameters that were never set.
float pageThorneFluxNorm(float r, float a, vec4 roots, vec4 coef) {
  float x = sqrt(max(r, 0.0));
  float x0 = roots.x;
  if (!(x0 > 0.0) || !(x > x0)) return 0.0;
  // Outside the inner edge x > x0 > x1 > x2 > x3, so every logarithm has an argument above 1;
  // the floors only keep a malformed set of roots from producing a NaN.
  float q = x - x0 - 1.5 * a * log(x / x0)
    - coef.x * log(max((x - roots.y) / max(x0 - roots.y, 1e-6), 1e-6))
    - coef.y * log(max((x - roots.z) / max(x0 - roots.z, 1e-6), 1e-6))
    - coef.z * log(max((x - roots.w) / max(x0 - roots.w, 1e-6), 1e-6));
  float x2 = x * x;
  float f = q * coef.w / max(x2 * x2 * (x2 * x - 3.0 * x + 2.0 * a), 1e-6);
  return f > 0.0 ? min(f, 1.0) : 0.0;
}

// Temperature a ring is drawn at: a blackbody surface radiating flux F has T proportional to
// the fourth root of F. shownPeakKelvin is the temperature of the hottest ring on screen.
float diskTemperatureShown(float fluxNorm, float shownPeakKelvin) {
  return shownPeakKelvin * sqrt(sqrt(fluxNorm > 0.0 ? min(fluxNorm, 4.0) : 0.0));
}

// Angular velocity of gas on the circular orbit of radius r: 1 / (r^(3/2) + a).
float diskOmega(float r, float a) {
  float rr = max(r, 0.0);
  float kepler = rr * sqrt(rr) + a;
  return kepler > 0.0 ? 1.0 / kepler : 0.0;
}

// u^t of that gas: (r^(3/2) + a) / (r^(3/4) sqrt(r^(3/2) - 3 sqrt(r) + 2a)). At and inside
// the photon orbit no such orbit exists and the result is a large finite number.
float diskUt(float r, float a) {
  float rr = max(r, 0.0);
  float s = sqrt(rr);
  float r32 = rr * s;
  float kepler = r32 + a;
  float den2 = r32 - 3.0 * s + 2.0 * a;
  if (!(den2 > 0.0) || !(kepler > 0.0)) return 1.0e12;
  return kepler / (sqrt(s * rr) * sqrt(den2));
}

// Redshift factor of the disk for one hole: photon energy at infinity over photon energy in
// the gas frame, 1 / (u^t (1 - Omega b)), with b = L_z / E of the photon in units of M.
// 0 for a photon that could not have left this gas; never above DISK_REDSHIFT_MAX.
float diskRedshift(float r, float a, float b) {
  float doppler = 1.0 - diskOmega(r, a) * b;
  if (!(doppler > 0.0)) return 0.0;
  float g = 1.0 / max(diskUt(r, a) * doppler, 1.0e-12);
  return min(g, DISK_REDSHIFT_MAX);
}

// Four-velocity of the gas at a point p of the disk in the hole's own Kerr-Schild frame
// (spin along +z), as (u^t, u^x, u^y, u^z): a rigid turn about z at the orbit's Omega.
// For several holes the lens pass forms g = (p . u_camera) / (p . u) with this u.
vec4 diskFourVelocity(vec3 p, float a) {
  float r = sqrt(max(p.x * p.x + p.y * p.y - a * a, 1.0e-12));
  float w = diskOmega(r, a);
  float ut = diskUt(r, a);
  return vec4(ut, -ut * w * p.y, ut * w * p.x, 0.0);
}

// From here on: the illustrative fine structure (modulation.ts says what it is and why its
// average round every ring is exactly zero). The integer hash gives the same bits on every GPU
// and in TypeScript.
uint diskHash(uint i, uint j, uint seed) {
  uint h = i * 0x9e3779b1u + j * 0x85ebca77u + seed * 0xc2b2ae3du;
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  h *= 0x297a2d39u;
  h ^= h >> 15;
  return h;
}

float diskHash01(uint i, uint j, uint seed) {
  return float(diskHash(i, j, seed) >> 8) / 16777216.0;
}

const int DISK_FILAMENT_MODES = ${String(DISK_FILAMENT_MODES)};
const float DISK_FIL_M[DISK_FILAMENT_MODES] = float[DISK_FILAMENT_MODES](${list((m) => m.m)});
const float DISK_FIL_K[DISK_FILAMENT_MODES] = float[DISK_FILAMENT_MODES](${list((m) => m.k)});
const float DISK_FIL_CHI[DISK_FILAMENT_MODES] = float[DISK_FILAMENT_MODES](${list((m) => m.chi)});
const float DISK_FIL_KAPPA[DISK_FILAMENT_MODES] = float[DISK_FILAMENT_MODES](${list((m) => m.kappa)});
const float DISK_FIL_ETA[DISK_FILAMENT_MODES] = float[DISK_FILAMENT_MODES](${list((m) => m.eta)});
const float DISK_FIL_AMP[DISK_FILAMENT_MODES] = float[DISK_FILAMENT_MODES](${list((m) => m.amp)});
const int DISK_PATTERN_LEVELS = ${String(DISK_PATTERN_LEVELS)};
const float DISK_PATTERN_BASE_PERIOD = ${glslFloat(DISK_PATTERN_BASE_PERIOD)};
const float DISK_PATTERN_LEVEL_RATIO = ${glslFloat(DISK_PATTERN_LEVEL_RATIO)};
const float DISK_PATTERN_LIFE_ORBITS = ${glslFloat(DISK_PATTERN_LIFE_ORBITS)};
const float DISK_PATTERN_RATIO_LOG2 = ${glslFloat(Math.log2(DISK_PATTERN_LEVEL_RATIO))};
const uint DISK_PATTERN_CYCLE_WRAP = ${String(DISK_PATTERN_CYCLE_WRAP)}u;

// One layer of filaments: mean zero round every circle, at least -1. view = (e2, f1, f2): a
// pixel covers f2 M along the unit vector e2 of the disk's plane and f1 M across it.
float diskFilamentLayer(float r, float lr, float cosPhi, float sinPhi, float phi, float omega, float shear, float age, uint cycle, uint seed, vec4 view) {
  float rot = DISK_TWO_PI * diskHash01(cycle, 11u, seed);
  float shift = DISK_TWO_PI * diskHash01(cycle, 12u, seed);
  float w = phi - omega * age + rot;
  w -= DISK_TWO_PI * floor(w / DISK_TWO_PI);
  float wind = shear * age;
  float ir = 1.0 / r;
  float n = 0.0;
  float sAtt = 0.0;
  float sRef = 0.0;
  float sAbs = 0.0;
  for (int i = 0; i < DISK_FILAMENT_MODES; i++) {
    float e = 0.55 + 0.45 * cos(DISK_FIL_KAPPA[i] * lr + DISK_FIL_ETA[i] + shift);
    float amp = DISK_FIL_AMP[i] * e;
    float kr = (DISK_FIL_K[i] + DISK_FIL_M[i] * wind) * ir;
    float kp = DISK_FIL_M[i] * ir;
    float kx = kr * cosPhi - kp * sinPhi;
    float ky = kr * sinPhi + kp * cosPhi;
    float a1 = (kx * -view.y + ky * view.x) * view.z;
    float a2 = (kx * view.x + ky * view.y) * view.w;
    float perPixel = sqrt(a1 * a1 + a2 * a2) / DISK_TWO_PI;
    float att = amp * (1.0 - smoothstep(${glslFloat(DISK_FILAMENT_FADE_FROM)}, ${glslFloat(DISK_FILAMENT_FADE_TO)}, perPixel));
    n += att * cos(DISK_FIL_M[i] * w + DISK_FIL_K[i] * lr + DISK_FIL_CHI[i] + shift);
    sAtt += att * att;
    sRef += amp * amp;
    sAbs += amp;
  }
  float ridges = (2.0 * n * n - sAtt) / max(sRef, 1.0e-12);
  float lanes = n / max(sAbs, 1.0e-12);
  return ${glslFloat(1 - DISK_FILAMENT_LINEAR)} * ridges + ${glslFloat(DISK_FILAMENT_LINEAR * DISK_FILAMENT_LINEAR_GAIN)} * lanes;
}

// Factor on the disk's flux at point p of its plane (radius r, spin a): 1 + amount * pattern,
// never below 0, its average round every circle exactly 1. phase: the rungs' (fraction, cycle)
// pairs from diskModulationPhase on the CPU. amount 0 (true colour) returns exactly 1.
float diskModulation(vec2 p, float r, float a, vec4 phase[DISK_PATTERN_LEVELS / 2], float amount, vec4 view) {
  float rho = length(p);
  if (!(abs(amount) > 0.0) || !(r > 0.0) || !(rho > 0.0)) return 1.0;
  float lr = log(r);
  float r15 = r * sqrt(r);
  float kepler = r15 + a;
  if (!(kepler > 0.0)) return 1.0;
  float omega = 1.0 / kepler;
  float shear = 1.5 * r15 * omega * omega;
  float cosPhi = p.x / rho;
  float sinPhi = p.y / rho;
  float phi = atan(p.y, p.x);
  float life = DISK_TWO_PI * kepler * DISK_PATTERN_LIFE_ORBITS;
  float s = clamp(log(life / DISK_PATTERN_BASE_PERIOD) / log(DISK_PATTERN_LEVEL_RATIO), 0.0, float(DISK_PATTERN_LEVELS) - 1.001);
  float fj = floor(s);
  float f = s - fj;
  int j0 = int(fj);
  float sum = 0.0;
  float norm = 0.0;
  // Four layers: two rungs, two layers each. One call site in one loop, so that the compiler
  // has one copy of the layer's code to build, not four.
  for (int l = 0; l < 4; l++) {
    int j = j0 + l / 2;
    float wl = l < 2 ? 1.0 - f : f;
    // Selected with constant indices only: indexing an array with a variable makes the Direct3D
    // compiler build an indexable copy, which was measured to slow the lens pass's build.
    vec4 pair = phase[0];
    for (int i = 1; i < DISK_PATTERN_LEVELS / 2; i++) if (i == j / 2) pair = phase[i];
    vec2 cn = (j % 2 == 0) ? pair.xy : pair.zw;
    float c1 = cn.x;
    uint n1 = uint(max(cn.y, 0.0));
    bool second = c1 >= 0.5;
    float w1 = wl * (1.0 - abs(2.0 * c1 - 1.0));
    bool late = l % 2 == 1;
    // The second layer of a rung started half a cycle after the first.
    float c = late ? (second ? c1 - 0.5 : c1 + 0.5) : c1;
    float w = late ? wl - w1 : w1;
    uint cycle = late ? 2u * ((n1 + (second ? 1u : 0u)) % DISK_PATTERN_CYCLE_WRAP) + 1u : 2u * n1;
    // The rung's period, DISK_PATTERN_BASE_PERIOD * DISK_PATTERN_LEVEL_RATIO^j, as a power of two.
    float period = DISK_PATTERN_BASE_PERIOD * exp2(DISK_PATTERN_RATIO_LOG2 * float(j));
    if (w > 0.0) sum += w * diskFilamentLayer(r, lr, cosPhi, sinPhi, phi, omega, shear, c * period, cycle, uint(101 + 2 * j), view);
    norm += w * w;
  }
  float pattern = sum / sqrt(max(norm, 1.0e-6));
  return max(1.0 + amount * pattern, 0.0);
}
`;

/**
 * Chunk <blackbody>: colour and brightness of a blackbody from the table in blackbody.ts,
 * uploaded as an RGBA32F texture `BLACKBODY_TABLE.size` wide and one texel high (nearest
 * filtering: the chunk interpolates by itself, because linear filtering of 32F textures is
 * not everywhere). The sampler is an argument, so the chunk declares no uniform.
 */
export const BLACKBODY_CHUNK = `// Chunk <blackbody> (plan T03). Temperatures in kelvin.
const float BLACKBODY_MIN_KELVIN = ${glslFloat(BLACKBODY_MIN_KELVIN)};
const float BLACKBODY_MAX_KELVIN = ${glslFloat(BLACKBODY_MAX_KELVIN)};
const int BLACKBODY_TABLE_SIZE = ${String(BLACKBODY_TABLE_SIZE)};

// rgb: linear sRGB of luminance 1, inside the gamut. a: natural log of the luminance in
// W m^-2 sr^-1. Linear in log temperature between table entries; outside the table the colour
// is that of the nearest end and the log luminance carries on along the last slope.
vec4 blackbodyLookup(highp sampler2D table, float kelvin) {
  float t = kelvin > 1.0 ? min(kelvin, 1.0e30) : 1.0;
  float last = float(BLACKBODY_TABLE_SIZE - 1);
  float u = log(t / BLACKBODY_MIN_KELVIN) / log(BLACKBODY_MAX_KELVIN / BLACKBODY_MIN_KELVIN) * last;
  float fi = clamp(floor(u), 0.0, last - 1.0);
  float f = u - fi;
  int i = int(fi);
  vec4 lo = texelFetch(table, ivec2(i, 0), 0);
  vec4 hi = texelFetch(table, ivec2(i + 1, 0), 0);
  return vec4(mix(lo.rgb, hi.rgb, clamp(f, 0.0, 1.0)), lo.a + (hi.a - lo.a) * f);
}

// Linear sRGB radiance of a blackbody, times exp(-logExposure). Choose logExposure so the
// result fits the target: at logExposure 0 a hot disk overflows a half-float target.
vec3 blackbodyRadiance(highp sampler2D table, float kelvin, float logExposure) {
  vec4 c = blackbodyLookup(table, kelvin);
  return c.rgb * exp(clamp(c.a - logExposure, -80.0, 80.0));
}
`;

/**
 * Fragment shader for the kit's `runSelfTest` (src/gfx/selftest.ts): nine input texels and
 * four outputs per case, laid out as selftest.ts says. Register the chunks `disk` and
 * `blackbody` first and pass the table texture as the uniform `u_blackbodyTable`.
 */
export const DISK_SELF_TEST = `#version 300 es
precision highp float;
precision highp int;
#include <selftest>
#include <disk>
#include <blackbody>

uniform highp sampler2D u_blackbodyTable;

layout(location = 0) out vec4 o_flux;
layout(location = 1) out vec4 o_colour;
layout(location = 2) out vec4 o_velocity;
layout(location = 3) out vec4 o_radiance;

void main() {
  vec4 orbit = selfTestInput(0);   // r, a, b, pattern amount
  vec4 roots = selfTestInput(1);
  vec4 coef = selfTestInput(2);
  vec4 place = selfTestInput(3);   // x, y of a point of the disk, kelvin, log exposure
  vec4 phase[DISK_PATTERN_LEVELS / 2] = vec4[DISK_PATTERN_LEVELS / 2](selfTestInput(4), selfTestInput(5), selfTestInput(6), selfTestInput(7));
  vec4 view = selfTestInput(8);
  float flux = pageThorneFluxNorm(orbit.x, orbit.y, roots, coef);
  float pattern = diskModulation(place.xy, orbit.x, orbit.y, phase, orbit.w, view);
  o_flux = vec4(flux, diskRedshift(orbit.x, orbit.y, orbit.z), pattern, diskTemperatureShown(flux, place.z));
  o_colour = blackbodyLookup(u_blackbodyTable, place.z);
  o_velocity = diskFourVelocity(vec3(place.xy, 0.0), orbit.y);
  o_radiance = vec4(blackbodyRadiance(u_blackbodyTable, place.z, place.w), diskUt(orbit.x, orbit.y));
}
`;
