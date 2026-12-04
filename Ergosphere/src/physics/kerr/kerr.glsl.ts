// The GLSL port of the Kerr module: the chunks `kerr` and `lensmap` (names fixed in
// src/contracts/render.ts) and the fragment shader of the GPU self-test. A shader pulls a chunk
// in with `#include <kerr>`; the graphics kit (plan T01) expands it.
//
// The one thing to know before changing anything: every function here that shares a name with a
// TypeScript function in this folder is that function's port, line for line, and selftest.ts
// compares the two on the GPU. Change both or neither. Vectors of four keep the TypeScript
// order (t, x, y, z), so the time component is `.x` and the spatial part `.yzw`. A mat3 named
// gradL holds d l / d x_j in column j, so `gradL * v` is (v.grad) l and `p * gradL` is
// p_i d_j l_i. Nothing here may produce NaN: every sqrt, acos, asin, pow and division is fed
// a guarded argument, because one NaN texel spreads through bloom to the whole screen.
import { MAX_HOLES } from '../../contracts/physics';
import { KERR_R_FLOOR } from './field';
import { LENSMAP_MIN_RADIUS_M } from './lensmap';

/** A number as a GLSL float literal. */
const glslFloat = (x: number): string => {
  const s = x.toExponential();
  return s.includes('.') ? s : s.replace('e', '.0e');
};

/** The uniforms the `kerr` chunk declares. Fill them with `packKerrUniforms` (uniforms.ts). */
export const KERR_UNIFORMS = {
  /** int: how many of the array entries are holes. */
  count: 'uKerrHoleCount',
  /** vec3[MAX_HOLES]: hole positions relative to the frame's origin, in render units. */
  pos: 'uKerrHolePos',
  /** vec2[MAX_HOLES]: mass and spin length a = chi M, both in render units. */
  massSpin: 'uKerrHoleMassSpin',
  /** mat3[MAX_HOLES]: the rotation from the scene's axes into each hole's spin frame. */
  rot: 'uKerrHoleRot',
} as const;

export const KERR_CHUNK = `
// ---- chunk kerr: the Kerr metric in Kerr-Schild Cartesian coordinates (plan T02) ----
// Lengths are in render units with G = c = 1, so a hole's mass is its gravitational radius in
// the same units as positions. Functions that take (mass, a) work in that hole's own frame:
// hole at the origin, spin along +z, a = chi * mass.
#define KERR_MAX_HOLES ${MAX_HOLES}
const float KERR_R_FLOOR = ${glslFloat(KERR_R_FLOOR)};

uniform int ${KERR_UNIFORMS.count};
uniform vec3 ${KERR_UNIFORMS.pos}[KERR_MAX_HOLES];
uniform vec2 ${KERR_UNIFORMS.massSpin}[KERR_MAX_HOLES];
uniform mat3 ${KERR_UNIFORMS.rot}[KERR_MAX_HOLES];

// r^2 of Visser 2007 (arXiv:0706.0622) eq 47, in the form that does not cancel inside the
// ring's disc and does not overflow far away. See field.ts.
float ksRadiusSquared(vec3 x, float a) {
  float w = dot(x, x) - a * a;
  float p = 2.0 * abs(a * x.z);
  float hi = max(abs(w), p);
  float lo = min(abs(w), p);
  if (!(hi > 0.0)) return 0.0;
  float q = lo / hi;
  float s = hi * sqrt(1.0 + q * q);
  return w >= 0.0 ? 0.5 * (w + s) : (0.5 * p * p) / (s - w);
}

// The Kerr-Schild radius: the positive root of (x^2 + y^2)/(r^2 + a^2) + z^2/r^2 = 1.
float ksRadius(vec3 x, float a) {
  return sqrt(max(ksRadiusSquared(x, a), 0.0));
}

// H, l and their gradients for g = eta + 2 H l l (Visser 2007 eqs 43 and 44).
// gradL[j] is the derivative of l along axis j.
void kerrField(vec3 x, float mass, float a, out float H, out vec3 l, out vec3 gradH, out mat3 gradL) {
  if (!(mass > 0.0)) {
    H = 0.0;
    l = vec3(0.0);
    gradH = vec3(0.0);
    gradL = mat3(0.0);
    return;
  }
  float inv = 1.0 / mass;
  vec3 X = x * inv;
  float A = a * inv;

  float r2raw = ksRadiusSquared(X, A);
  bool floored = !(r2raw >= KERR_R_FLOOR * KERR_R_FLOOR);
  float r = floored ? KERR_R_FLOOR : sqrt(r2raw);
  float ir = 1.0 / r;
  float ar = A * ir;
  float c = X.z * ir;
  float k = ar * c;
  float d = 1.0 / (1.0 + k * k);
  H = ir * d;

  float g = floored ? 0.0 : ir * d;
  vec3 dr = vec3(X.x, X.y, (1.0 + ar * ar) * X.z) * g;

  float hd = ir * ir * d * d;
  float hr = (3.0 * k * k - 1.0) * hd;
  float hz = -2.0 * ar * ar * c * hd;
  gradH = vec3(hr * dr.x, hr * dr.y, hr * dr.z + hz) * inv;

  float q = 1.0 / (r * r + A * A);
  float lx = (r * X.x + A * X.y) * q;
  float ly = (r * X.y - A * X.x) * q;
  l = vec3(lx, ly, clamp(c, -1.0, 1.0));
  float cx = (X.x - 2.0 * r * lx) * q;
  float cy = (X.y - 2.0 * r * ly) * q;
  float cz = -c * ir;
  gradL[0] = vec3(cx * dr.x + r * q, cy * dr.x - A * q, cz * dr.x) * inv;
  gradL[1] = vec3(cx * dr.y + A * q, cy * dr.y + r * q, cz * dr.y) * inv;
  gradL[2] = vec3(cx * dr.z, cy * dr.z, cz * dr.z + ir) * inv;
}

// One hole's terms of Hamilton's equations, in its own frame: what it adds to dt/dlambda, to
// dx/dlambda and to dp/dlambda. pt is p_t, q the spatial covariant momentum.
void kerrHoleTerms(vec3 X, float pt, vec3 q, float mass, float a, out float st, out vec3 sx, out vec3 fp) {
  float H;
  vec3 l;
  vec3 gH;
  mat3 gL;
  kerrField(X, mass, a, H, l, gH, gL);
  float P = -pt + dot(l, q);
  float c = 2.0 * H * P;
  st = c;
  sx = -c * l;
  fp = P * P * gH + c * (q * gL);
}

// Hamilton's equations for Hm = (1/2) g^{mu nu} p_mu p_nu round one hole, own frame.
// p = (p_t, p_x, p_y, p_z); dx = d(t, x, y, z)/dlambda; dp = d(p_x, p_y, p_z)/dlambda.
// A camera ray is the arriving photon's momentum stepped with a NEGATIVE affine step.
void geodesicRhs(vec3 x, vec4 p, float mass, float a, out vec4 dx, out vec3 dp) {
  float st;
  vec3 sx;
  vec3 fp;
  kerrHoleTerms(x, p.x, p.yzw, mass, a, st, sx, fp);
  dx = vec4(-p.x + st, p.yzw + sx);
  dp = fp;
}

// The same for the holes in the uniforms, superposed (architecture.md section 5.4):
// g^{mu nu} = eta^{mu nu} - sum 2 H l^mu l^nu, each term in its own position and spin frame.
// x is in render units relative to the frame's origin.
void geodesicRhsHoles(vec3 x, vec4 p, out vec4 dx, out vec3 dp) {
  float st = 0.0;
  vec3 sx = vec3(0.0);
  vec3 fp = vec3(0.0);
  for (int k = 0; k < KERR_MAX_HOLES; k++) {
    if (k >= ${KERR_UNIFORMS.count}) break;
    mat3 R = ${KERR_UNIFORMS.rot}[k];
    float t;
    vec3 a;
    vec3 b;
    kerrHoleTerms(R * (x - ${KERR_UNIFORMS.pos}[k]), p.x, R * p.yzw, ${KERR_UNIFORMS.massSpin}[k].x, ${KERR_UNIFORMS.massSpin}[k].y, t, a, b);
    st += t;
    // A vector times a rotation matrix is the transpose applied: back to the scene's axes.
    sx += a * R;
    fp += b * R;
  }
  dx = vec4(-p.x + st, p.yzw + sx);
  dp = fp;
}

// Hm for the holes in the uniforms: 0 for light. A marcher can use it to watch its error.
float hamiltonianHoles(vec3 x, vec4 p) {
  float hm = 0.5 * (-p.x * p.x + dot(p.yzw, p.yzw));
  for (int k = 0; k < KERR_MAX_HOLES; k++) {
    if (k >= ${KERR_UNIFORMS.count}) break;
    mat3 R = ${KERR_UNIFORMS.rot}[k];
    float H;
    vec3 l;
    vec3 gH;
    mat3 gL;
    kerrField(R * (x - ${KERR_UNIFORMS.pos}[k]), ${KERR_UNIFORMS.massSpin}[k].x, ${KERR_UNIFORMS.massSpin}[k].y, H, l, gH, gL);
    float P = -p.x + dot(l, R * p.yzw);
    hm -= H * P * P;
  }
  return hm;
}

// The coordinate acceleration d^2 x/dt^2 of a freely falling body with coordinate velocity v,
// in a hole's own frame, with c = 1 (architecture.md section 5.5, law 2). The derivation is
// beside the TypeScript geodesicAccelInto.
vec3 geodesicAccel(vec3 x, vec3 v, float mass, float a) {
  float H;
  vec3 l;
  vec3 gH;
  mat3 gL;
  kerrField(x, mass, a, H, l, gH, gL);
  float L = 1.0 + dot(l, v);
  float DH = dot(gH, v);
  vec3 Dl = gL * v;
  vec3 B = v * gL;
  float A = dot(v, Dl);
  float W0 = 2.0 * L * DH + 2.0 * H * A;
  vec3 W = 2.0 * L * (DH * l + H * Dl) + 2.0 * H * A * l - L * L * gH - 2.0 * H * L * B;
  float C = -W0 + dot(l, W);
  float G0 = -W0 + 2.0 * H * C;
  return -(W - 2.0 * H * C * l) + G0 * v;
}

// dtau/dt of a body with coordinate velocity v; 0 where v is not slower than light.
float properTimeRate(vec3 x, vec3 v, float mass, float a) {
  float H;
  vec3 l;
  vec3 gH;
  mat3 gL;
  kerrField(x, mass, a, H, l, gH, gL);
  float L = 1.0 + dot(l, v);
  return sqrt(max(1.0 - dot(v, v) - 2.0 * H * L * L, 0.0));
}

// The radii below are Bardeen, Press and Teukolsky 1972 (ApJ 178, 347), eqs 2.6, 2.7, 2.18,
// 2.21 and 2.16. sense is +1.0 for an orbit turning anticlockwise seen from +z, -1.0 clockwise.
float horizonRadius(float mass, float a) {
  return mass + sqrt(max(mass * mass - a * a, 0.0));
}

float ergosphereRadius(float mass, float a, float cosTheta) {
  float c = clamp(cosTheta, -1.0, 1.0);
  return mass + sqrt(max(mass * mass - a * a * c * c, 0.0));
}

float kerrChi(float mass, float a, float sense) {
  return mass > 0.0 ? clamp(a * sense / mass, -1.0, 1.0) : 0.0;
}

float kerrCbrt(float x) {
  return pow(max(x, 0.0), 1.0 / 3.0);
}

float photonOrbitRadius(float mass, float a, float sense) {
  return 2.0 * mass * (1.0 + cos((2.0 / 3.0) * acos(-kerrChi(mass, a, sense))));
}

float iscoRadius(float mass, float a, float sense) {
  float chi = kerrChi(mass, a, sense);
  float z1 = 1.0 + kerrCbrt(1.0 - chi * chi) * (kerrCbrt(1.0 + chi) + kerrCbrt(1.0 - chi));
  float z2 = sqrt(3.0 * chi * chi + z1 * z1);
  float root = sqrt(max((3.0 - z1) * (3.0 + z1 + 2.0 * z2), 0.0));
  return mass * (3.0 + z2 - sign(chi) * root);
}

float circularOmega(float r, float mass, float a, float sense) {
  float rr = max(r, 0.0);
  float m = sqrt(max(mass, 0.0));
  float kepler = rr * sqrt(rr) + a * sense * m;
  return kepler > 0.0 ? sense * m / kepler : 0.0;
}

// 4 M/b + (15 pi/4)(M/b)^2 (Keeton and Petters 2005, arXiv:gr-qc/0511019, eq 25). Radians.
float weakDeflection(float b, float mass) {
  float u = min(1.0, max(mass, 0.0) / max(abs(b), 1.0e-30));
  return 4.0 * u + 11.780972450961723 * u * u;
}

// The covariant momentum of the photon an observer sees arriving from the given direction
// (components along the frame's right, up and forward legs). The columns of the matrix are the
// frame's four legs as covectors, built in Float64 by the TypeScript side (observers.ts).
vec4 photonMomentum(mat4 lower, vec3 direction) {
  float n = length(direction);
  vec3 d = n > 0.0 ? direction / n : vec3(0.0, 0.0, 1.0);
  return lower[0] - d.x * lower[1] - d.y * lower[2] - d.z * lower[3];
}
// ---- end of chunk kerr ----
`;

export const LENSMAP_CHUNK = `
// ---- chunk lensmap: where the first image of a point near a hole appears (plan T02) ----
// Beloborodov 2002 (ApJ 566, L85, arXiv:astro-ph/0201117), eqs 1 and 10. No spin, first image
// only, radii of at least 4 M. See lensmap.ts.
const float LENSMAP_MIN_RADIUS_M = ${glslFloat(LENSMAP_MIN_RADIUS_M)};

float lensmapEmissionAngle(float radius, float psi, float mass) {
  float R = max(max(radius, LENSMAP_MIN_RADIUS_M * mass), 1.0e-30);
  return 2.0 * asin(clamp(sin(0.5 * psi) * sqrt(max(1.0 - 2.0 * mass / R, 0.0)), -1.0, 1.0));
}

// lensmapImpact with the angle given as sin(psi/2) and cos(psi/2): no inverse trigonometry and
// no cancellation (see lensmap.ts).
float lensmapImpactHalf(float radius, float sinHalfPsi, float cosHalfPsi, float mass) {
  float R = max(max(radius, LENSMAP_MIN_RADIUS_M * mass), 1.0e-30);
  float s = clamp(sinHalfPsi, 0.0, 1.0);
  return 2.0 * R * s * sqrt(max(cosHalfPsi * cosHalfPsi + (2.0 * mass / R) * s * s, 0.0));
}

float lensmapImpact(float radius, float psi, float mass) {
  return lensmapImpactHalf(radius, abs(sin(0.5 * psi)), cos(0.5 * psi), mass);
}

bool lensmapValid(float radius, float mass) {
  return radius >= LENSMAP_MIN_RADIUS_M * mass;
}

// Where to draw a point so that straight-line perspective puts it where its first lensed image
// is. point and camera are relative to the hole; so is the result.
vec3 lensmapApparent(vec3 point, vec3 camera, float mass) {
  float R = length(point);
  float D = length(camera);
  if (!(R > 0.0) || !(D > 0.0) || !(mass > 0.0)) return point;
  vec3 np = point / R;
  vec3 nc = camera / D;
  float cosPsi = clamp(dot(np, nc), -1.0, 1.0);
  vec3 perp = np - nc * cosPsi;
  float pn = length(perp);
  if (!(pn > 1.0e-6)) return point;
  vec3 side = perp / pn;
  float sinHalf = cosPsi > -0.5 ? pn / sqrt(max(2.0 * (1.0 + cosPsi), 1.0e-30)) : sqrt(max(0.5 * (1.0 - cosPsi), 0.0));
  float cosHalf = sqrt(max(0.5 * (1.0 + cosPsi), 0.0));

  float Dc = max(D, LENSMAP_MIN_RADIUS_M * mass);
  float sD = sqrt(max(1.0 - 2.0 * mass / Dc, 1.0e-30));
  float sA = 0.0;
  float sHalfD = 0.0;
  for (int i = 0; i < 6; i++) {
    float cHalfD = sqrt(max(1.0 - sHalfD * sHalfD, 0.0));
    float cSum = max(0.0, cosHalf * cHalfD - sinHalf * sHalfD);
    float sSum = cSum > 0.0 ? min(1.0, sinHalf * cHalfD + cosHalf * sHalfD) : 1.0;
    float b = lensmapImpactHalf(R, sSum, cSum, mass);
    sA = min(1.0, (b / Dc) * sD);
    float cA = sqrt(max(1.0 - sA * sA, 0.0));
    sHalfD = min(1.0, sA / sqrt(max(2.0 * (1.0 + cA), 1.0e-30)) / sD);
  }
  vec3 dir = -sqrt(max(1.0 - sA * sA, 0.0)) * nc + sA * side;
  return camera + dir * length(point - camera);
}
// ---- end of chunk lensmap ----
`;

/** RGBA texels of input per case of the self-test. */
export const KERR_SELF_TEST_INPUT_WIDTH = 4;
/** RGBA texels of output per case, over all parts. */
export const KERR_SELF_TEST_OUTPUT_WIDTH = 10;
/**
 * The self-test runs as three programs from the one source, because a draw has at most four
 * outputs: the define KERR_SELF_TEST_PART selects the part, and each part writes this many
 * outputs. Part 2 is the only one that reads the hole uniforms.
 */
export const KERR_SELF_TEST_PARTS: readonly number[] = [4, 4, 2];

/**
 * The fragment shader of the GPU self-test (architecture.md section 10), written for the
 * graphics kit's harness (`gfx.runSelfTest`, plan T01): one fragment is one case, its inputs
 * come from `selfTestInput(j)`, and it writes one RGBA float per output. What each output
 * holds, and the values the Float64 reference gives, are in selftest.ts. It never discards and
 * writes every output.
 */
export const KERR_SELF_TEST = `#version 300 es
precision highp float;
precision highp int;

#include <selftest>
#include <kerr>
#include <lensmap>

layout(location = 0) out vec4 o_0;
layout(location = 1) out vec4 o_1;
#if KERR_SELF_TEST_PART < 2
layout(location = 2) out vec4 o_2;
layout(location = 3) out vec4 o_3;
#endif

void main() {
  vec4 i0 = selfTestInput(0);
  vec4 i1 = selfTestInput(1);
  vec4 i2 = selfTestInput(2);
  vec4 i3 = selfTestInput(3);
  vec3 x = i0.xyz;
  float mass = i0.w;
  vec4 p = i1;
  vec3 v = i2.xyz;
  float a = i2.w;
  vec3 cam = i3.xyz;
  float psi = i3.w;

#if KERR_SELF_TEST_PART == 0
  vec4 dx;
  vec3 dp;
  geodesicRhs(x, p, mass, a, dx, dp);
  float H;
  vec3 l;
  vec3 gH;
  mat3 gL;
  kerrField(x, mass, a, H, l, gH, gL);
  float r = ksRadius(x, a);
  o_0 = dx;
  o_1 = vec4(dp, H);
  o_2 = vec4(geodesicAccel(x, v, mass, a), properTimeRate(x, v, mass, a));
  o_3 = vec4(r, horizonRadius(mass, a), ergosphereRadius(mass, a, x.z / max(r, 1.0e-30)), weakDeflection(length(cam), mass));
#elif KERR_SELF_TEST_PART == 1
  float R = length(cam);
  o_0 = vec4(photonOrbitRadius(mass, a, 1.0), photonOrbitRadius(mass, a, -1.0), iscoRadius(mass, a, 1.0), iscoRadius(mass, a, -1.0));
  o_1 = vec4(circularOmega(R, mass, a, 1.0), circularOmega(R, mass, a, -1.0), lensmapEmissionAngle(R, psi, mass), lensmapImpact(R, psi, mass));
  o_2 = vec4(lensmapApparent(x, cam, mass), lensmapValid(length(x), mass) ? 1.0 : 0.0);
  // The frame is the identity here, so this is (1, -direction): it checks the sign and
  // ordering conventions of photonMomentum.
  o_3 = photonMomentum(mat4(1.0), v);
#else
  // The superposed holes of the uniforms, at the same points and momenta.
  vec4 dx;
  vec3 dp;
  geodesicRhsHoles(x, p, dx, dp);
  o_0 = dx;
  o_1 = vec4(dp, hamiltonianHoles(x, p));
#endif
}
`;
