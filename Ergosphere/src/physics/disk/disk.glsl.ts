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
import { DISK_MODULATION_ANGULAR_CELLS, DISK_MODULATION_RADIAL_SCALE } from './modulation';
import { DISK_REDSHIFT_MAX } from './redshift';

/** A number as a GLSL float literal: always with a decimal point or an exponent. */
function glslFloat(value: number): string {
  const text = String(value);
  return /[.e]/.test(text) ? text : `${text}.0`;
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

// From here on: decoration. A faint pattern carried round with the gas so that the disk's
// rotation can be seen. The integer hash gives the same bits on every GPU and in TypeScript.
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

// Smooth value noise in [0, 1] that repeats every "cells" steps of v, so it has no seam
// round the disk. u does not repeat.
float diskNoise(float u, float v, float cells, uint seed) {
  float uc = clamp(u, -4000.0, 4000.0);
  float vw = v - cells * floor(v / cells);
  float iu = floor(uc);
  float iv = floor(vw);
  float fu = uc - iu;
  float fv = vw - iv;
  float su = fu * fu * (3.0 - 2.0 * fu);
  float sv = fv * fv * (3.0 - 2.0 * fv);
  uint n = uint(cells);
  uint i0 = uint(int(iu) + 4096);
  uint j0 = uint(iv) % n;
  uint j1 = (j0 + 1u) % n;
  float lo = mix(diskHash01(i0, j0, seed), diskHash01(i0 + 1u, j0, seed), su);
  float hi = mix(diskHash01(i0, j1, seed), diskHash01(i0 + 1u, j1, seed), su);
  return mix(lo, hi, sv);
}

// Two octaves at one place of the pattern's own (co-rotating) frame, in [-1, 1].
float diskPattern(float logRadius, float angle, uint seed) {
  float u = logRadius * ${glslFloat(DISK_MODULATION_RADIAL_SCALE)};
  float v = angle / DISK_TWO_PI * ${glslFloat(DISK_MODULATION_ANGULAR_CELLS)};
  float coarse = diskNoise(u, v, ${glslFloat(DISK_MODULATION_ANGULAR_CELLS)}, seed);
  float fine = diskNoise(2.0 * u + 17.5, 2.0 * v, ${glslFloat(2 * DISK_MODULATION_ANGULAR_CELLS)}, seed + 1u);
  return 2.0 * (0.65 * coarse + 0.35 * fine) - 1.0;
}

// Factor on the disk's flux at point p of its plane: 1 + amount * pattern. omega is the
// gas's angular velocity there; phase = (t1, w1, t2, w2) from diskModulationPhase on the CPU.
// amount 0 (true colour) returns exactly 1.
float diskModulation(vec2 p, float omega, vec4 phase, float amount) {
  float r2 = dot(p, p);
  if (!(abs(amount) > 0.0) || !(r2 > 0.0)) return 1.0;
  float logRadius = 0.5 * log(r2);
  float angle = atan(p.y, p.x);
  float p1 = diskPattern(logRadius, angle - omega * phase.x, 11u);
  float p2 = diskPattern(logRadius, angle - omega * phase.z, 29u);
  return 1.0 + amount * (phase.y * p1 + phase.w * p2);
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
 * Fragment shader for the kit's `runSelfTest` (src/gfx/selftest.ts): five input texels and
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
  vec4 phase = selfTestInput(4);
  float flux = pageThorneFluxNorm(orbit.x, orbit.y, roots, coef);
  float pattern = diskModulation(place.xy, diskOmega(orbit.x, orbit.y), phase, orbit.w);
  o_flux = vec4(flux, diskRedshift(orbit.x, orbit.y, orbit.z), pattern, diskTemperatureShown(flux, place.z));
  o_colour = blackbodyLookup(u_blackbodyTable, place.z);
  o_velocity = diskFourVelocity(vec3(place.xy, 0.0), orbit.y);
  o_radiance = vec4(blackbodyRadiance(u_blackbodyTable, place.z, place.w), diskUt(orbit.x, orbit.y));
}
`;
