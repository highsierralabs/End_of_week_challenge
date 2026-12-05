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
import { LENSMAP_MIN_RADIUS_M, LENSMAP_SIGMA_MAX } from './lensmap';
import { SWEEP_CRITICAL_B, SWEEP_GAUSS_NODES, SWEEP_GAUSS_WEIGHTS, SWEEP_PHOTON_U } from './sweep';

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

// Carter's constant Q of the geodesic through x with covariant momentum p and squared rest mass
// mu2 (0 for light), in a hole's own frame (Bardeen, Press and Teukolsky 1972, eq 2.8, in the
// form without a pole on the axis derived beside the TypeScript constantsOfMotion).
float carterConstant(vec3 x, vec4 p, float mu2, float mass, float a) {
  float r = max(ksRadius(x, a), KERR_R_FLOOR * mass);
  float energy = -p.x;
  float c = r > 0.0 ? clamp(x.z / r, -1.0, 1.0) : 0.0;
  float pp = p.y * p.y + p.z * p.z;
  return c * c * (r * r + a * a) * pp - 2.0 * x.z * (x.x * p.y + x.y * p.z) * p.w + (r * r - x.z * x.z) * p.w * p.w + c * c * a * a * (mu2 - energy * energy);
}

// The radial potential R(r) = [E (r^2 + a^2) - a L]^2 - Delta [mu^2 r^2 + (L - a E)^2 + Q]
// (Bardeen, Press and Teukolsky 1972, eq 2.9): a geodesic moves where R >= 0, turns where R = 0.
float radialPotential(float r, float energy, float lz, float carter, float mu2, float mass, float a) {
  float w = energy * (r * r + a * a) - a * lz;
  float k = lz - a * energy;
  return w * w - (r * r - 2.0 * mass * r + a * a) * (mu2 * r * r + k * k + carter);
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

// 4 M/b + (15 pi/4)(M/b)^2 + (128/3)(M/b)^3 (Keeton and Petters 2005, arXiv:gr-qc/0511019,
// eqs 24 and 25). Radians.
float weakDeflection(float b, float mass) {
  float u = min(1.0, max(mass, 0.0) / max(abs(b), 1.0e-30));
  return u * (4.0 + u * (11.780972450961723 + u * 42.666666666666667));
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
// Beloborodov 2002 (ApJ 566, L85, arXiv:astro-ph/0201117), eqs 1 and 10, and since Rev 2 the
// exact sweep of sweep.ts for lensmapApparent. No spin, first image only, radii of at least 4 M.
// See lensmap.ts.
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

// The exact sweep of a ray round a hole without spin, in units of the mass (sweep.ts). The
// tolerances of the loops are Float32's; the algorithms are the TypeScript ones.
const float SWEEP_CRITICAL_B = ${glslFloat(SWEEP_CRITICAL_B)};
const float SWEEP_PHOTON_U = ${glslFloat(SWEEP_PHOTON_U)};
const float LENSMAP_SIGMA_MAX = ${glslFloat(LENSMAP_SIGMA_MAX)};
const float SWEEP_GAUSS_NODES[8] = float[8](${SWEEP_GAUSS_NODES.map(glslFloat).join(', ')});
const float SWEEP_GAUSS_WEIGHTS[8] = float[8](${SWEEP_GAUSS_WEIGHTS.map(glslFloat).join(', ')});

// Carlson's R_F by duplication and the fifth-order series (Carlson 1995, arXiv:math/9409227).
float carlsonRF(float x0, float y0, float z0) {
  float x = max(x0, 0.0);
  float y = max(y0, 0.0);
  float z = max(z0, 0.0);
  float A = (x + y + z) / 3.0;
  for (int i = 0; i < 40; i++) {
    if (!(A > 0.0)) return 1.0e30;
    float dev = max(max(abs(A - x), abs(A - y)), abs(A - z));
    if (dev < 2.5e-3 * A) break;
    float sx = sqrt(max(x, 0.0));
    float sy = sqrt(max(y, 0.0));
    float sz = sqrt(max(z, 0.0));
    float lam = sx * sy + sy * sz + sz * sx;
    x = 0.25 * (x + lam);
    y = 0.25 * (y + lam);
    z = 0.25 * (z + lam);
    A = (x + y + z) / 3.0;
  }
  float X = 1.0 - x / A;
  float Y = 1.0 - y / A;
  float Z = -(X + Y);
  float E2 = X * Y - Z * Z;
  float E3 = X * Y * Z;
  return (1.0 - E2 / 10.0 + E3 / 14.0 + E2 * E2 / 24.0 - 3.0 * E2 * E3 / 44.0) * inversesqrt(A);
}

void sweepRoots(float u2, out float u1, out float u3) {
  float p = u2 - 0.5;
  u3 = 0.5 * (-p + sqrt(max(p * p - 4.0 * p * u2, 0.0)));
  u1 = u3 > 0.0 ? p * u2 / u3 : 0.0;
}

float sweepCarlson(float y, float x, float u2) {
  float d = x - y;
  if (!(d > 0.0)) return 0.0;
  float u1;
  float u3;
  sweepRoots(u2, u1, u3);
  float X1 = sqrt(max(x - u1, 0.0));
  float X2 = sqrt(max(u2 - x, 0.0));
  float X3 = sqrt(max(u3 - x, 0.0));
  float Y1 = sqrt(max(y - u1, 0.0));
  float Y2 = sqrt(max(u2 - y, 0.0));
  float Y3 = sqrt(max(u3 - y, 0.0));
  float U12 = (X1 * X2 * Y3 + Y1 * Y2 * X3) / d;
  float U13 = (X1 * X3 * Y2 + Y1 * Y3 * X2) / d;
  float U23 = (X2 * X3 * Y1 + Y2 * Y3 * X1) / d;
  return 2.0 * carlsonRF(2.0 * U12 * U12, 2.0 * U13 * U13, 2.0 * U23 * U23);
}

float sweepQuadrature(float y, float x, float b) {
  float hw = 0.5 * (x - y);
  if (!(hw > 0.0)) return 0.0;
  float mid = 0.5 * (x + y);
  float sum = 0.0;
  for (int i = 0; i < 8; i++) {
    float t = hw * SWEEP_GAUSS_NODES[i];
    float ua = mid + t;
    float ub = mid - t;
    sum += SWEEP_GAUSS_WEIGHTS[i] * (inversesqrt(max(1.0 - b * b * ua * ua * (1.0 - 2.0 * ua), 1.0e-30)) + inversesqrt(max(1.0 - b * b * ub * ub * (1.0 - 2.0 * ub), 1.0e-30)));
  }
  return b * hw * sum;
}

float lensmapSweep(float sigma, float uLo, float uHi) {
  if (sigma <= 1.0) return sweepQuadrature(uLo, uHi, max(sigma, 0.0) * SWEEP_CRITICAL_B);
  if (sigma <= 2.0) return sweepCarlson(uLo, uHi, SWEEP_PHOTON_U + (sigma - 1.0) * (uHi - SWEEP_PHOTON_U));
  float u2 = uHi + (min(sigma, LENSMAP_SIGMA_MAX) - 2.0) * (SWEEP_PHOTON_U - uHi);
  return sweepCarlson(uLo, u2, u2) + sweepCarlson(uHi, u2, u2);
}

float lensmapSweepImpact(float sigma, float uHi) {
  if (sigma <= 1.0) return max(sigma, 0.0) * SWEEP_CRITICAL_B;
  float u2 = sigma <= 2.0 ? SWEEP_PHOTON_U + (sigma - 1.0) * (uHi - SWEEP_PHOTON_U) : uHi + (min(sigma, LENSMAP_SIGMA_MAX) - 2.0) * (SWEEP_PHOTON_U - uHi);
  return inversesqrt(max(u2 * u2 * (1.0 - 2.0 * u2), 1.0e-30));
}

float lensmapSolveSweep(float phi, float uLo, float uHi) {
  float lo = 0.0;
  float hi = LENSMAP_SIGMA_MAX;
  float flo = -phi;
  float fhi = lensmapSweep(hi, uLo, uHi) - phi;
  if (!(flo < 0.0)) return 0.0;
  if (!(fhi > 0.0)) return hi;
  float side = 0.0;
  float s = 0.5 * (lo + hi);
  for (int i = 0; i < 64; i++) {
    float den = fhi - flo;
    s = den > 0.0 ? (lo * fhi - hi * flo) / den : 0.5 * (lo + hi);
    if (!(s > lo && s < hi)) s = 0.5 * (lo + hi);
    float fs = lensmapSweep(s, uLo, uHi) - phi;
    if (fs < 0.0) {
      lo = s;
      flo = fs;
      if (side < 0.0) fhi *= 0.5;
      side = -1.0;
    } else {
      hi = s;
      fhi = fs;
      if (side > 0.0) flo *= 0.5;
      side = 1.0;
    }
    if (!(abs(fs) > 1.0e-6) || hi - lo < 1.0e-6) break;
  }
  return s;
}

// Where to draw a point so that straight-line perspective puts it where its first lensed image
// is. point and camera are relative to the hole; so is the result. See lensmapApparentInto.
vec3 lensmapApparent(vec3 point, vec3 camera, float mass) {
  float R = length(point);
  float D = length(camera);
  if (!(R > 0.0) || !(D > 0.0) || !(mass > 0.0)) return point;
  vec3 nc = camera / D;
  float cosPsi = clamp(dot(point, nc) / R, -1.0, 1.0);
  vec3 side = point / R - nc * cosPsi;
  float pn = length(side);
  if (pn > 1.0e-12) {
    side /= pn;
  } else if (cosPsi > 0.0) {
    return point;
  } else {
    vec3 an = abs(nc);
    vec3 axis = an.x <= an.y && an.x <= an.z ? vec3(1.0, 0.0, 0.0) : (an.y <= an.z ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0));
    side = normalize(cross(nc, axis));
  }
  float phi = atan(pn, cosPsi);
  float rh = max(R / mass, LENSMAP_MIN_RADIUS_M);
  float dh = max(D / mass, LENSMAP_MIN_RADIUS_M);
  float uLo = 1.0 / max(rh, dh);
  float uHi = 1.0 / min(rh, dh);
  float sigma = lensmapSolveSweep(phi, uLo, uHi);
  float b = lensmapSweepImpact(sigma, uHi);
  float sA = min(1.0, (b / dh) * sqrt(max(1.0 - 2.0 / dh, 0.0)));
  float cA = (sigma <= 2.0 && dh < rh ? -1.0 : 1.0) * sqrt(max(1.0 - sA * sA, 0.0));
  return camera + (sA * side - cA * nc) * length(point - camera);
}
// ---- end of chunk lensmap ----
`;

/** RGBA texels of input per case of the self-test. */
export const KERR_SELF_TEST_INPUT_WIDTH = 4;
/** RGBA texels of output per case, over all parts. */
export const KERR_SELF_TEST_OUTPUT_WIDTH = 12;
/**
 * The self-test runs as three programs from the one source, because a draw has at most four
 * outputs: the define KERR_SELF_TEST_PART selects the part, and each part writes this many
 * outputs. Part 2 is the only one that reads the hole uniforms.
 */
export const KERR_SELF_TEST_PARTS: readonly number[] = [4, 4, 4];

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
layout(location = 2) out vec4 o_2;
layout(location = 3) out vec4 o_3;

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
  // Carter's constant and the radial potential of the case's own hole, for a body (mu2 = 0.5,
  // so that the r^4 terms of R do not cancel at E = 1) and for light, at the point's radius.
  float lz = x.x * p.z - x.y * p.y;
  float qBody = carterConstant(x, p, 0.5, mass, a);
  float qLight = carterConstant(x, p, 0.0, mass, a);
  float rr = max(ksRadius(x, a), KERR_R_FLOOR * mass);
  o_2 = vec4(qBody, qLight, lz, -p.x);
  o_3 = vec4(radialPotential(rr, -p.x, lz, qBody, 0.5, mass, a), radialPotential(rr, -p.x, lz, qLight, 0.0, mass, a), 0.0, 0.0);
#endif
}
`;
