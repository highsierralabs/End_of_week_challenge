// The lens pass's fragment shader (plan T04, architecture.md section 5.2): for every pixel a
// photon followed backwards through the Kerr-Schild metric until it is lost to a hole, meets a
// disk or a nearby body, or leaves for the sky.
//
// The one thing to know before changing anything: the ray logic here (lensRayBase, lensFarSky,
// lensMarchWeight, lensMomentum, lensEntry, lensStep and the march in main) has a Float64 twin
// of the same names in march.ts, which the Node tests compare with the Kerr module's reference
// tracer. Change both or neither. Everything is in lens coordinates (setup.ts): lengths in
// units of the holes' total mass, origin at their centre. Nothing may produce a NaN: every
// sqrt, division and pow is guarded, and the colour goes through hdrSafe before it is written.
import { MAX_SPHERES } from '../../contracts/physics';
import { STAR_LIMB_U } from '../bodies/appearance';
import { LENS, LENS_DEBUG_VIEWS, LENS_OUTCOME } from './constants';
import { LENS_UNIFORMS } from './setup';

/** A number as a GLSL float literal. */
const f = (x: number): string => {
  const text = x.toExponential();
  return text.includes('.') ? text : text.replace('e', '.0e');
};

const view = (name: (typeof LENS_DEBUG_VIEWS)[number]): number => LENS_DEBUG_VIEWS.indexOf(name);

/** Names of the uniforms the layer fills beyond the set-up ones (setup.ts) and the Kerr chunk's. */
export const LENS_SCENE_UNIFORMS = {
  /** vec2: size of the lens target in texels. */
  resolution: 'u_resolution',
  /** vec2: sub-pixel shift of the sample position, in texels. */
  jitter: 'u_jitter',
  /** int: the step cap of this frame. */
  maxSteps: 'u_maxSteps',
  /** vec4 x 4 per hole: the disk's 16 floats (`diskParamsInto`), with float 13 the display view's brightness scale (0 for true colour); all zero for no disk. */
  disk: 'u_disk',
  /** vec4 x DISK_PATTERN_LEVELS / 2 per hole: the fine structure's phases (`diskModulationPhase`, plan T03). */
  diskPhase: 'u_diskPhase',
  /** int and arrays: the nearby bodies drawn as spheres. */
  sphereCount: 'u_sphereCount',
  /** vec4: centre (lens units) and radius. */
  sphere: 'u_sphere',
  /** vec4: kind (0 star, 1 planet), temperature in kelvin, u^t of the body, the planet's pattern seed. */
  sphereKind: 'u_sphereKind',
  /** vec4: velocity in units of c (lens axes), and 1 for a banded planet. */
  sphereVel: 'u_sphereVel',
  /** vec4: for a planet, the unit direction to its lamp in the scene's axes, and 1 when it has one. */
  sphereLight: 'u_sphereLight',
  /** vec4: for a planet, its albedo colour. */
  sphereColour: 'u_sphereColour',
  /** vec4: for a planet, the colour of its lamp's light. */
  sphereTint: 'u_sphereTint',
  /** vec4: for a planet, the axis its bands circle, in the scene's axes. */
  sphereAxis: 'u_sphereAxis',
  /** mat3: lens axes to the scene's axes, for the planets' patterns. */
  sceneFromLens: 'u_sceneFromLens',
  /** float: the exposure of stars' surfaces (the bodies layer's scale). */
  logExposureStar: 'u_logExposureStar',
  sky: 'u_sky',
  /** mat3: lens axes to the sky cube's axes. */
  skyFromLens: 'u_skyFromLens',
  /** vec2: 1 when there is a sky, and the mip level to sample. */
  skyParams: 'u_skyParams',
  blackbody: 'u_blackbody',
  /** float: natural log of the exposure the blackbody radiance is divided by. */
  logExposure: 'u_logExposure',
  /** float: render units per lens unit, for the hit distance. */
  distanceScale: 'u_distanceScale',
  /** int: index into LENS_DEBUG_VIEWS. */
  debugView: 'u_debugView',
} as const;

const U = LENS_UNIFORMS;
const S = LENS_SCENE_UNIFORMS;

/**
 * The fragment shader. Defines: `LENS_SINGLE` for exactly one hole (the lens axes are then that
 * hole's own frame and no rotation is done per step). Chunks: kerr, disk, blackbody, hdrsafe,
 * scenedepth (for LENS_SKY_DISTANCE).
 */
export const LENS_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <kerr>
#include <disk>
#include <blackbody>
#include <hdrsafe>
#include <scenedepth>
#include <planetsurface>

#define LENS_MAX_SPHERES ${MAX_SPHERES}
#ifdef LENS_SINGLE
#define LENS_HOLES 1
#else
#define LENS_HOLES KERR_MAX_HOLES
#endif

const int LENS_STEP_BOUND = ${LENS.maxStepsBound};
const float LENS_STEP_K = ${f(LENS.stepK)};
const float LENS_STEP_POWER = ${f(LENS.stepPower)};
const float LENS_STEP_K_OUT = ${f(LENS.stepKOut)};
const float LENS_STEP_POWER_OUT = ${f(LENS.stepPowerOut)};
const float LENS_STEP_FAR_MAX = ${f(LENS.stepFarMax)};
const float LENS_STEP_MIN_M = ${f(LENS.stepMinM)};
const float LENS_STEP_INSIDE = ${f(LENS.stepInside)};
const float LENS_MOMENTUM_CAP = ${f(LENS.momentumCap)};
const float LENS_BLEND_BAND = ${f(LENS.blendBand)};
const float LENS_BEND_THIRD = ${f(LENS.bendThird)};
const float LENS_SPHERE_PAD = ${f(LENS.spherePadM)};
const float LENS_DISK_EDGE_FADE = ${f(LENS.diskEdgeFade)};
const float LENS_IMAGE_DEMAG = ${f(LENS.imageDemagnification)};
const float LENS_LIMB = ${f(STAR_LIMB_U)};

const int LENS_SKY = ${LENS_OUTCOME.sky};
const int LENS_CAPTURED = ${LENS_OUTCOME.captured};
const int LENS_DISK = ${LENS_OUTCOME.disk};
const int LENS_SPHERE = ${LENS_OUTCOME.sphere};
const int LENS_EXHAUSTED = ${LENS_OUTCOME.exhausted};

uniform vec4 ${U.holeAux}[KERR_MAX_HOLES];
uniform vec3 ${U.camPos};
uniform mat4 ${U.tetradLower};
uniform vec3 ${U.perp}[4];
uniform vec4 ${U.par};
uniform vec3 ${U.toCentre};
uniform vec2 ${U.tanFov};
uniform vec4 ${U.zone};

uniform vec2 ${S.resolution};
uniform vec2 ${S.jitter};
uniform int ${S.maxSteps};
uniform vec4 ${S.disk}[4 * KERR_MAX_HOLES];
uniform vec4 ${S.diskPhase}[(DISK_PATTERN_LEVELS / 2) * KERR_MAX_HOLES];
uniform int ${S.sphereCount};
uniform vec4 ${S.sphere}[LENS_MAX_SPHERES];
uniform vec4 ${S.sphereKind}[LENS_MAX_SPHERES];
uniform vec4 ${S.sphereVel}[LENS_MAX_SPHERES];
uniform vec4 ${S.sphereLight}[LENS_MAX_SPHERES];
uniform vec4 ${S.sphereColour}[LENS_MAX_SPHERES];
uniform vec4 ${S.sphereTint}[LENS_MAX_SPHERES];
uniform vec4 ${S.sphereAxis}[LENS_MAX_SPHERES];
uniform mat3 ${S.sceneFromLens};
uniform float ${S.logExposureStar};
uniform highp samplerCube ${S.sky};
uniform mat3 ${S.skyFromLens};
uniform vec2 ${S.skyParams};
uniform highp sampler2D ${S.blackbody};
uniform float ${S.logExposure};
uniform float ${S.distanceScale};
uniform int ${S.debugView};

layout(location = 0) out vec4 o_color;
layout(location = 1) out vec4 o_distance;
// The sky this ray sees, for the pipeline to look up again at full resolution (plan T04 rev 6,
// T06 rev 6): xyz the direction in the sky cube's axes, w the factor its radiance is multiplied
// by, which is above 0 only where the pixel is sky and nothing else (no disk, body or debug
// picture in front of it). A target without a third attachment drops it.
layout(location = 2) out vec4 o_sky;

// ---- the holes, in lens coordinates ----
#ifdef LENS_SINGLE
vec3 holePos(int k) { return vec3(0.0); }
vec3 holeAxis(int k) { return vec3(0.0, 0.0, 1.0); }
vec3 holeLocal(int k, vec3 x) { return x; }
vec3 holeVec(int k, vec3 v) { return v; }
vec3 holeToLens(int k, vec3 v) { return v; }
void lensRhs(vec3 x, vec3 q, out vec3 dx, out vec3 dq) {
  vec4 d4;
  geodesicRhs(x, vec4(-1.0, q), uKerrHoleMassSpin[0].x, uKerrHoleMassSpin[0].y, d4, dq);
  dx = d4.yzw;
}
#else
vec3 holePos(int k) { return uKerrHolePos[k]; }
// Row 2 of the rotation into the hole's frame is its spin axis in lens axes.
vec3 holeAxis(int k) { return vec3(uKerrHoleRot[k][0][2], uKerrHoleRot[k][1][2], uKerrHoleRot[k][2][2]); }
vec3 holeLocal(int k, vec3 x) { return uKerrHoleRot[k] * (x - uKerrHolePos[k]); }
vec3 holeVec(int k, vec3 v) { return uKerrHoleRot[k] * v; }
vec3 holeToLens(int k, vec3 v) { return v * uKerrHoleRot[k]; }
void lensRhs(vec3 x, vec3 q, out vec3 dx, out vec3 dq) {
  vec4 d4;
  geodesicRhsHoles(x, vec4(-1.0, q), d4, dq);
  dx = d4.yzw;
}
#endif

vec3 lensUnit(vec3 a) {
  float n = length(a);
  return n > 0.0 ? a / n : vec3(0.0, 0.0, 1.0);
}

// Sine and cosine of a small angle by their series: the GPU's own are good to 1e-4 only.
vec2 lensSinCos(float h) {
  float x = clamp(h, -1.0, 1.0);
  float x2 = x * x;
  return vec2(x * (1.0 - (x2 / 6.0) * (1.0 - (x2 / 20.0) * (1.0 - x2 / 42.0))), 1.0 - (x2 / 2.0) * (1.0 - (x2 / 12.0) * (1.0 - (x2 / 30.0) * (1.0 - x2 / 56.0))));
}

// How a straight line passes hole k. point is any point of the line, back the distance from
// the ray's present position forward to it along v. The spinning lens is the same mass moved
// sideways by a (v x s) (see march.ts).
struct LensPass {
  vec3 impact;
  float b;
  float z;
  float R;
};

LensPass lensPass(int k, vec3 point, float back, vec3 v) {
  vec3 c = point - holePos(k) - uKerrHoleMassSpin[k].y * cross(v, holeAxis(k));
  float zc = dot(c, v);
  LensPass p;
  p.impact = c - zc * v;
  p.b = length(p.impact);
  p.z = zc - back;
  p.R = sqrt(p.b * p.b + p.z * p.z);
  return p;
}

// Where on the sky a ray comes from, without marching (see march.ts for the formulas).
vec3 lensFarSky(vec3 point, float back, vec3 v) {
  vec3 sum = vec3(0.0);
  for (int k = 0; k < LENS_HOLES; k++) {
    if (k >= uKerrHoleCount) break;
    float mass = uKerrHoleMassSpin[k].x;
    LensPass p = lensPass(k, point, back, v);
    if (!(mass > 0.0) || !(p.R > 1.0e-9 * mass)) continue;
    vec3 n = (p.impact + p.z * v) / p.R;
    if (p.z >= 0.0) {
      float c = p.z / p.R;
      float g = (mass / p.R) * (1.0 - c) * (2.0 + c) / (1.0 + c);
      sum += g * (c * v - n);
    } else {
      float b = max(p.b, 1.0e-9 * mass);
      float sinB = p.b / p.R;
      float cos2B = clamp(1.0 - sinB * sinB, 0.0, 1.0);
      float grow = 1.0 + (mass / p.R) * sinB * sinB;
      float halfBend = 0.5 * min(weakDeflection(b * grow, mass), 1.0);
      float ss = clamp(sinB * grow - 0.5 * halfBend * (1.0 + cos2B), -1.0, 1.0);
      float cs = sqrt(max(1.0 - ss * ss, 0.0));
      vec2 sc = lensSinCos(halfBend);
      float cosPsi = -(cs * sc.y + ss * sc.x);
      float sinPsi = ss * sc.y - cs * sc.x;
      vec3 e = (b * v - (p.z / b) * p.impact) / p.R;
      sum += cosPsi * n + sinPsi * e - v;
    }
  }
  return lensUnit(v + sum);
}

// x: 1 when some hole asks for a march. y: the share of the closed form in a marched ray's result.
vec2 lensMarchWeight(vec3 point, float back, vec3 v) {
  float ratio = 1.0e30;
  for (int k = 0; k < LENS_HOLES; k++) {
    if (k >= uKerrHoleCount) break;
    float reach = ${U.holeAux}[k].z;
    if (!(reach > 0.0)) continue;
    LensPass p = lensPass(k, point, back, v);
    if (p.R < reach) ratio = 0.0;
    else if (p.z < 0.0) ratio = min(ratio, p.b / reach);
  }
  // A ray whose line passes a nearby body is marched whatever its distance from the holes: the
  // closed form gives where a ray ends, not the bent path that decides whether it meets the body.
  for (int i = 0; i < LENS_MAX_SPHERES; i++) {
    if (i >= ${S.sphereCount}) break;
    vec3 o = point - ${S.sphere}[i].xyz;
    float s = -dot(o, v);
    float reach = ${S.sphere}[i].w + LENS_SPHERE_PAD;
    if (s > -back - reach && dot(o, o) - s * s < reach * reach) ratio = 0.0;
  }
  float lo = 1.0 - LENS_BLEND_BAND;
  float t = clamp((ratio - lo) / (1.0 - lo), 0.0, 1.0);
  return vec2(ratio < 1.0 ? 1.0 : 0.0, t * t * (3.0 - 2.0 * t));
}

// The covariant momentum, at unit energy at infinity, of the photon whose path traced backwards
// has the unit coordinate direction v at x.
vec3 lensMomentum(vec3 x, vec3 v) {
  float Hs[LENS_HOLES];
  vec3 ls[LENS_HOLES];
  float cs[LENS_HOLES];
  float bend = 0.0;
  for (int k = 0; k < LENS_HOLES; k++) {
    Hs[k] = 0.0;
    ls[k] = vec3(0.0);
    cs[k] = 0.0;
    if (k >= uKerrHoleCount) continue;
    float H;
    vec3 l;
    vec3 gH;
    mat3 gL;
    kerrField(holeLocal(k, x), uKerrHoleMassSpin[k].x, uKerrHoleMassSpin[k].y, H, l, gH, gL);
    l = holeToLens(k, l);
    H = min(H, 0.45);
    float c = dot(l, v);
    Hs[k] = H;
    ls[k] = l;
    cs[k] = c;
    bend += 2.0 * H * (1.0 - c * c);
  }
  float s = inversesqrt(max(1.0 - bend, 0.05));
  vec3 q = -s * v;
  for (int k = 0; k < LENS_HOLES; k++) {
    q += (2.0 * Hs[k] * (1.0 - s * cs[k]) / (1.0 - 2.0 * Hs[k])) * ls[k];
  }
  return q;
}

// Where a far camera's ray really is when its straight line reaches the zone (frame dragging
// moves and turns it on the way in; see march.ts).
void lensEntry(vec3 point, vec3 v, float lead, out vec3 pos, out vec3 dir) {
  pos = point;
  dir = v;
  for (int k = 0; k < LENS_HOLES; k++) {
    if (k >= uKerrHoleCount) break;
    vec2 ms = uKerrHoleMassSpin[k];
    vec3 rel = point - holePos(k);
    float R = length(rel);
    if (!(R > 0.0) || !(ms.x > 0.0)) continue;
    float D = R + max(lead, 0.0);
    vec3 side = cross(rel, holeAxis(k)) * (2.0 * ms.x * ms.y / R);
    float span = 1.0 - R / D;
    pos += side * (span * span / R);
    dir += side * (1.0 / (R * R) - 1.0 / (D * D));
  }
  dir = lensUnit(dir);
}

float lensStep(float r, float mass, bool inward) {
  float m = max(mass, 1.0e-30);
  float x = max(r / m, 1.0e-6);
  float k = inward ? LENS_STEP_K * pow(x, LENS_STEP_POWER) : LENS_STEP_K_OUT * pow(x, LENS_STEP_POWER_OUT);
  return m * max(min(k, LENS_STEP_FAR_MAX * x), LENS_STEP_MIN_M);
}

// Whether a ray of the one hole that is moving inwards at x, with covariant momentum q at unit
// energy, can never turn round (see march.ts): its radial potential has no zero outside the
// horizon below it. Carter's constant and the radial potential are the Kerr chunk's
// (carterConstant, radialPotential; Bardeen, Press and Teukolsky 1972, eq 2.8 and 2.9).
bool lensDoomed(vec3 x, vec3 q, float M, float a, float horizon) {
  float r = max(ksRadius(x, a), KERR_R_FLOOR * M);
  float lz = x.x * q.y - x.y * q.x;
  float carter = carterConstant(x, vec4(-1.0, q), 0.0, M, a);
  float K = max(carter + (lz - a) * (lz - a), 0.0);
  float p = a * a - a * lz - 0.5 * K;
  float d = 0.5 * M * K;
  if (!(4.0 * p * p * p + 27.0 * d * d < 0.0)) return true;
  float s = sqrt(max(-p / 3.0, 0.0));
  float t = 2.0 * s * cos(acos(clamp(1.5 * d / (p * s), -1.0, 1.0)) / 3.0);
  float slope = 3.0 * t * t + p;
  if (slope > 0.0) t -= (t * t * t + p * t + d) / slope;
  if (!(t > horizon)) return true;
  if (r < t) return true;
  return radialPotential(t, 1.0, lz, carter, 0.0, M, a) > 0.0;
}

// Where within a step a ray passes through a plane, on the parabola through the step's start,
// its starting velocity and its end (see march.ts).
float lensCrossing(float z0, float z1, float vz) {
  float linear = z0 / (z0 - z1);
  float a = z1 - z0 - vz;
  float disc = vz * vz - 4.0 * a * z0;
  if (!(abs(a) > 1.0e-6 * (abs(z0) + abs(z1))) || !(disc >= 0.0)) return linear;
  float q = -0.5 * (vz + (vz >= 0.0 ? 1.0 : -1.0) * sqrt(disc));
  float t1 = q / a;
  float t2 = abs(q) > 0.0 ? z0 / q : linear;
  bool ok1 = t1 >= 0.0 && t1 <= 1.0;
  bool ok2 = t2 >= 0.0 && t2 <= 1.0;
  if (ok1 && ok2) return abs(t1 - linear) < abs(t2 - linear) ? t1 : t2;
  return ok1 ? t1 : (ok2 ? t2 : linear);
}

// ---- what a ray can meet ----

// Colour of hole k's disk where a ray crosses it. xh: the point in the hole's frame (lens
// units). lz: the photon's angular momentum about the hole's axis per unit energy at infinity
// (lens units). gCam: energy at the camera over energy at infinity. dh: the ray's direction
// there, in the hole's frame; pixel: the width a pixel covers across the ray there, in lens
// units (for fading the fine structure where it is finer than a pixel). w: the disk's opacity
// there (the outer edge fades), 0 where there is no disk. g: the whole redshift factor.
vec3 lensDisk(int k, vec3 xh, float lz, float gCam, vec3 dh, float pixel, out float w, out float g) {
  vec4 d0 = ${S.disk}[4 * k];
  vec2 ms = uKerrHoleMassSpin[k];
  w = 0.0;
  g = 0.0;
  if (!(d0.z > d0.y) || !(ms.x > 0.0)) return vec3(0.0);
  float im = 1.0 / ms.x;
  float r = sqrt(max(xh.x * xh.x + xh.y * xh.y - ms.y * ms.y, 0.0)) * im;
  if (!(r >= d0.y) || !(r <= d0.z)) return vec3(0.0);
  w = 1.0 - smoothstep(d0.z * (1.0 - LENS_DISK_EDGE_FADE), d0.z, r);
  float spin = d0.x;
  float b = lz * im;
  // The pixel's footprint on the disk: as wide as the pixel across the ray's own direction in the
  // plane, stretched along it by the slant (one over the cosine of the angle to the axis).
  float dl = length(dh);
  float cosI = dl > 0.0 ? abs(dh.z) / dl : 1.0;
  float pl = length(dh.xy);
  vec2 e2 = pl > 0.0 ? dh.xy / pl : vec2(1.0, 0.0);
  float across = pixel * im;
  vec4 view = vec4(e2, across, across / max(cosI, 0.02));
  vec4 phase[DISK_PATTERN_LEVELS / 2];
  for (int i = 0; i < DISK_PATTERN_LEVELS / 2; i++) phase[i] = ${S.diskPhase}[(DISK_PATTERN_LEVELS / 2) * k + i];
  float flux = pageThorneFluxNorm(r, spin, ${S.disk}[4 * k + 1], ${S.disk}[4 * k + 2]) * diskModulation(xh.xy * im, r, spin, phase, ${S.disk}[4 * k + 3].x, view);
  g = diskRedshift(r, spin, b) * gCam;
  float kelvin = g * diskTemperatureShown(flux, d0.w);
  float displayScale = ${S.disk}[4 * k + 3].y;
  if (displayScale > 0.0) {
    // The display view: the colour of the display temperature shifted by g, at the disk's
    // total brightness over all wavelengths, g^4 times the flux it sends out (the law of
    // Luminet's 1979 picture), on the disk's own scale (scene.ts, diskDisplayScale). The
    // visible band of a surface this cool would swing far more steeply with g than any real
    // disk's does, and drown the picture in its bright side.
    float g2 = g * g;
    return blackbodyLookup(${S.blackbody}, kelvin).rgb * (displayScale * flux * g2 * g2);
  }
  // True colour: what the eye's band receives from a blackbody at g T.
  return blackbodyRadiance(${S.blackbody}, kelvin, ${S.logExposure});
}

// The nearest sphere the segment from x0 to x1 enters: its index or -1, and where along the segment.
int lensSphereHit(vec3 x0, vec3 x1, out float t) {
  int best = -1;
  t = 2.0;
  vec3 d = x1 - x0;
  float a = dot(d, d);
  if (!(a > 0.0)) return -1;
  for (int i = 0; i < LENS_MAX_SPHERES; i++) {
    if (i >= ${S.sphereCount}) break;
    vec3 o = x0 - ${S.sphere}[i].xyz;
    float rad = ${S.sphere}[i].w;
    float b = dot(o, d);
    float disc = b * b - a * (dot(o, o) - rad * rad);
    if (!(disc > 0.0)) continue;
    float ti = (-b - sqrt(disc)) / a;
    if (ti >= 0.0 && ti <= 1.0 && ti < t) {
      t = ti;
      best = i;
    }
  }
  return best;
}

// Colour of sphere i at point x, seen along the unit direction d (backwards along the ray) by
// a photon of covariant momentum q. Stars and planets look as the bodies layer (plan T16) draws
// them far from a hole, so that a body handed from one to the other does not change; here the
// light is also shifted by the body's motion and by the hole.
vec3 lensSphere(int i, vec3 x, vec3 d, vec3 q, float gCam, out float g) {
  vec4 kind = ${S.sphereKind}[i];
  vec3 n = lensUnit(x - ${S.sphere}[i].xyz);
  // Energy in the body's frame over energy at infinity: u^t (1 - q.v) for a body moving at v.
  float seen = max(kind.z, 1.0) * max(1.0 - dot(q, ${S.sphereVel}[i].xyz), 0.05);
  g = gCam / seen;
  if (kind.x < 0.5) {
    float mu = clamp(-dot(n, d), 0.0, 1.0);
    return blackbodyRadiance(${S.blackbody}, g * kind.y, ${S.logExposureStar}) * (1.0 - LENS_LIMB * (1.0 - mu));
  }
  vec3 ns = ${S.sceneFromLens} * n;
  vec4 light = ${S.sphereLight}[i];
  vec3 albedo = ${S.sphereColour}[i].rgb * planetPattern(ns, ${S.sphereAxis}[i].xyz, kind.w, ${S.sphereVel}[i].w);
  float g2 = min(g * g, 100.0);
  return planetShade(albedo, ns, light.xyz, ${S.sphereTint}[i].rgb, light.w) * g2 * g2;
}

// A lattice of lines every 15 degrees on the sky, for the grid debug view.
vec3 lensGrid(vec3 dir) {
  vec3 s = ${S.skyFromLens} * dir;
  float lon = atan(s.y, s.x);
  float lat = asin(clamp(s.z, -1.0, 1.0));
  vec2 cell = vec2(lon, lat) * (12.0 / 3.141592653589793);
  vec2 d = abs(fract(cell + 0.5) - 0.5);
  float line = 1.0 - smoothstep(0.02, 0.05, min(d.x * max(cos(lat), 0.05), d.y));
  vec3 tint = 0.5 + 0.5 * vec3(s.x, s.y, s.z);
  return mix(0.04 * tint, 0.9 * tint + 0.1, line);
}

// The factor on the sky's radiance for the camera's own motion and potential (the sky is at
// rest far away): g^4, capped.
float lensSkyFactor(float gCam) {
  float g2 = min(gCam * gCam, 100.0);
  return g2 * g2;
}

vec3 lensSkyColour(vec3 dir, float gCam) {
  float g4 = lensSkyFactor(gCam);
  if (${S.debugView} == ${view('grid')}) return lensGrid(dir) * g4;
  if (${S.skyParams}.x < 0.5) return vec3(0.0);
  return hdrSafe(textureLod(${S.sky}, ${S.skyFromLens} * dir, ${S.skyParams}.y).rgb) * g4;
}

vec3 lensRamp(float t) {
  float x = clamp(t, 0.0, 1.0);
  return clamp(vec3(1.5 - abs(4.0 * x - 3.0), 1.5 - abs(4.0 * x - 2.0), 1.5 - abs(4.0 * x - 1.0)), 0.0, 1.0);
}

void main() {
  vec2 ndc = (gl_FragCoord.xy + ${S.jitter}) / max(${S.resolution}, vec2(1.0)) * 2.0 - 1.0;
  vec3 dd = vec3(ndc * ${U.tanFov}, 1.0);
  float nd = length(dd);

  // The photon the camera sees arriving from this pixel, at unit energy in the camera's frame.
  vec4 p0 = photonMomentum(${U.tetradLower}, dd);
  float energy = -p0.x;

  vec3 acc = vec3(0.0);
  float trans = 1.0;
  float hit = LENS_SKY_DISTANCE;
  float gSeen = 0.0;
  int outcome = LENS_SKY;
  int steps = 0;
  bool marched = false;
  vec3 skyDir = vec3(0.0, 0.0, 1.0);
  float path = 0.0;
  float skyOnly = 0.0;

  if (!(energy > 1.0e-6)) {
    // No photon with this momentum can have come in from far away: only inside an ergosphere.
    outcome = LENS_CAPTURED;
    hit = 0.0;
    trans = 0.0;
  } else {
    float gCam = 1.0 / energy;
    vec3 q = p0.yzw * gCam;

    // The ray's line, built from the parts of the camera's legs at right angles to the line to
    // the centre, so that a far camera's impact parameter keeps its digits.
    vec3 wPerp = ndc.x * ${U.perp}[0] + ndc.y * ${U.perp}[1] + ${U.perp}[2] - nd * ${U.perp}[3];
    float wPar = ndc.x * ${U.par}.x + ndc.y * ${U.par}.y + ${U.par}.z - nd * ${U.par}.w;
    float perp2 = dot(wPerp, wPerp);
    float w2 = max(perp2 + wPar * wPar, 1.0e-30);
    float wl = sqrt(w2);
    vec3 v = (wPerp + wPar * ${U.toCentre}) / wl;
    float camDist = ${U.zone}.x;
    float zone = ${U.zone}.y;
    vec3 closest = (camDist / w2) * (wPar * wPerp - perp2 * ${U.toCentre});
    float along = camDist * wPar / wl;

    vec3 shortcut = lensFarSky(closest, along, v);
    vec2 mw = lensMarchWeight(closest, along, v);
    bool inside = ${U.zone}.z > 0.5;
    float b2 = dot(closest, closest);
    bool march = mw.x > 0.5 && (inside || (b2 < zone * zone && along > 0.0));
    skyDir = shortcut;

    // The body a marched ray meets, shaded once the march is over.
    int sphereIdx = -1;
    vec3 sphereX = vec3(0.0);
    vec3 sphereD = v;
    vec3 sphereQ = q;
    float sphereDist = 0.0;

    if (march) {
      marched = true;
      vec3 x = ${U.camPos};
      if (!inside) {
        float chord = sqrt(max(zone * zone - b2, 0.0));
        path = along - chord;
        vec3 dir;
        lensEntry(closest - chord * v, v, path, x, dir);
        q = lensMomentum(x, dir);
      }

      float guard[LENS_HOLES];
      float radius[LENS_HOLES];
      float zPrev[LENS_HOLES];
      for (int k = 0; k < LENS_HOLES; k++) {
        vec3 xl = holeLocal(k, x);
        float r0 = ksRadius(xl, uKerrHoleMassSpin[k].y);
        vec4 aux = ${U.holeAux}[k];
        guard[k] = r0 > aux.x ? aux.x : 0.0;
        radius[k] = r0;
        zPrev[k] = xl.z;
      }

      float zone2 = zone * zone;
      // For fading the disk's fine structure: the angle one lens pixel spans, and how many times
      // the ray has already passed through a hole's equatorial plane (each pass a smaller image).
      float pixelAngle = 2.0 * ${U.tanFov}.y / max(${S.resolution}.y, 1.0);
      float crossings = 0.0;
      bool escaped = false;
      bool stopped = false;
      vec3 dx1;
      vec3 dq1;
      outcome = LENS_EXHAUSTED;
#ifdef LENS_SINGLE
      // With one hole the fate of a ray that starts inwards is known before a step is taken. A
      // ray that will end on the hole is followed only as far as something could still be in
      // its way: to the inner edge of the disk, or not at all. Nearby bodies switch this off.
      if (${S.sphereCount} == 0 && radius[0] > ${U.holeAux}[0].y * 1.001) {
        lensRhs(x, q, dx1, dq1);
        if (dot(x, dx1) > 0.0 && lensDoomed(x, q, uKerrHoleMassSpin[0].x, uKerrHoleMassSpin[0].y, ${U.holeAux}[0].y)) {
          vec4 d0 = ${S.disk}[0];
          if (d0.z > d0.y) {
            guard[0] = max(guard[0], d0.y * uKerrHoleMassSpin[0].x);
          } else {
            outcome = LENS_CAPTURED;
            if (hit >= LENS_SKY_DISTANCE) hit = path + radius[0];
            stopped = true;
          }
        }
      }
#endif
      for (int i = 0; i < LENS_STEP_BOUND; i++) {
        if (stopped || i >= ${S.maxSteps}) break;
        lensRhs(x, q, dx1, dq1);
        if (dot(x, x) > zone2 && dot(x, dx1) < 0.0) {
          escaped = true;
          break;
        }
        float ds = 1.0e30;
        for (int k = 0; k < LENS_HOLES; k++) {
          if (k >= uKerrHoleCount) break;
          // Inside a horizon the rays that decide the edge of the visible sky hover just under it.
          ds = min(ds, lensStep(radius[k], uKerrHoleMassSpin[k].x, dot(x - holePos(k), dx1) > 0.0) * (guard[k] <= 0.0 ? LENS_STEP_INSIDE : 1.0));
        }
        float h = -ds / max(length(dx1), 1.0e-20);
        vec3 dx2;
        vec3 dq2;
        vec3 dx3;
        vec3 dq3;
        vec3 dx4;
        vec3 dq4;
        lensRhs(x + 0.5 * h * dx1, q + 0.5 * h * dq1, dx2, dq2);
        lensRhs(x + 0.5 * h * dx2, q + 0.5 * h * dq2, dx3, dq3);
        lensRhs(x + h * dx3, q + h * dq3, dx4, dq4);
        vec3 xn = x + (h / 6.0) * (dx1 + 2.0 * dx2 + 2.0 * dx3 + dx4);
        vec3 qn = q + (h / 6.0) * (dq1 + 2.0 * dq2 + 2.0 * dq3 + dq4);
        float chord = length(xn - x);
        steps = i + 1;

        // A body in the way of this step: nothing behind it on the step counts.
        float tS = 2.0;
        int sphere = ${S.sphereCount} > 0 ? lensSphereHit(x, xn, tS) : -1;

        for (int k = 0; k < LENS_HOLES; k++) {
          if (k >= uKerrHoleCount) break;
          vec3 xl = holeLocal(k, xn);
          float r = ksRadius(xl, uKerrHoleMassSpin[k].y);
          vec4 aux = ${U.holeAux}[k];
          float z0 = zPrev[k];
          float z1 = xl.z;
          if ((z0 < 0.0 && z1 >= 0.0) || (z0 > 0.0 && z1 <= 0.0)) {
            vec3 a = holeLocal(k, x);
            vec3 vl = holeVec(k, h * dx1);
            float t = lensCrossing(z0, z1, vl.z);
            if (t < tS) {
              float w;
              float g;
              // L_z / E at the two ends of the step (the hole's axis is z in its own frame); round
              // one hole it is conserved, so the mix is exact however long the step.
              vec3 q0 = holeVec(k, q);
              vec3 q1 = holeVec(k, qn);
              float lz = mix(a.x * q0.y - a.y * q0.x, xl.x * q1.y - xl.y * q1.x, t);
              float pixel = (path + t * chord) * pixelAngle * pow(LENS_IMAGE_DEMAG, min(crossings, 4.0));
              vec3 c = lensDisk(k, vec3(a.xy + t * vl.xy + t * t * (xl.xy - a.xy - vl.xy), 0.0), lz, gCam, vl, pixel, w, g);
              if (w > 0.0) {
                acc += trans * w * c;
                if (w > 0.5 && hit >= LENS_SKY_DISTANCE) {
                  hit = path + t * chord;
                  gSeen = g;
                }
                trans *= 1.0 - w;
                if (trans < 0.01) {
                  outcome = LENS_DISK;
                  stopped = true;
                  break;
                }
              }
            }
            // Only a pass close to the hole makes the next image a thin, squeezed one; a ray that
            // crossed the plane far out (the big image under the shadow seen edge-on, whose ray
            // first passes beyond the disk's outer edge) is hardly squeezed.
            crossings += 1.0 - smoothstep(4.0, 10.0, r / uKerrHoleMassSpin[k].x);
          }
          // Below the smallest photon orbit a ray traced backwards that is moving inwards never
          // turns round, and inside a horizon its radius can only grow (see march.ts).
          if (sphere < 0 && (r < guard[k] || (r < aux.x && r < radius[k] - 1.0e-4 * uKerrHoleMassSpin[k].x))) {
            outcome = LENS_CAPTURED;
            if (hit >= LENS_SKY_DISTANCE) hit = path + chord;
            stopped = true;
            break;
          }
          if (r > aux.x * 1.02) guard[k] = max(guard[k], aux.x);
          radius[k] = r;
          zPrev[k] = z1;
        }
        if (stopped) break;
        if (sphere >= 0) {
          sphereIdx = sphere;
          sphereX = mix(x, xn, tS);
          sphereD = lensUnit(xn - x);
          sphereQ = mix(q, qn, tS);
          sphereDist = path + tS * chord;
          stopped = true;
          break;
        }
        path += chord;
        x = xn;
        q = qn;
        // Written so that a NaN counts as too large.
        if (!(dot(q, q) < LENS_MOMENTUM_CAP * LENS_MOMENTUM_CAP)) {
          outcome = LENS_CAPTURED;
          if (hit >= LENS_SKY_DISTANCE) hit = path;
          stopped = true;
          break;
        }
      }
      if (!stopped && !escaped) {
        // The cap may have fallen on the very step that left the zone.
        lensRhs(x, q, dx1, dq1);
        escaped = dot(x, x) > zone2 && dot(x, dx1) < 0.0;
      }
      if (escaped) {
        outcome = LENS_SKY;
        vec3 d = lensUnit(-dx1);
        skyDir = lensUnit(mix(lensFarSky(x, 0.0, d), shortcut, mw.y));
      } else if (sphereIdx < 0) {
        trans = 0.0;
      }
    }

    if (sphereIdx >= 0) {
      float g;
      acc += trans * lensSphere(sphereIdx, sphereX, sphereD, sphereQ, gCam, g);
      if (hit >= LENS_SKY_DISTANCE) {
        hit = sphereDist;
        gSeen = g;
      }
      outcome = LENS_SPHERE;
      trans = 0.0;
    }

    if (outcome == LENS_SKY && trans > 0.0) {
      // Nothing but sky in this pixel: the pipeline may look it up again at full resolution.
      // An equality, so that a NaN in acc counts as something in front.
      if (trans >= 1.0 && dot(acc, acc) == 0.0 &&${S.skyParams}.x > 0.5 && ${S.debugView} == ${view('off')}) skyOnly = lensSkyFactor(gCam);
      acc += trans * lensSkyColour(skyDir, gCam);
      if (gSeen <= 0.0) gSeen = gCam;
    }
  }

  // A NaN or an infinity anywhere shows up here, before the clean-up hides it.
  bool bad = !(acc.r >= 0.0 && acc.r < 1.0e30) || !(acc.g >= 0.0 && acc.g < 1.0e30) || !(acc.b >= 0.0 && acc.b < 1.0e30) || !(hit >= 0.0);
  vec3 colour = hdrSafe(acc);
  float branch = float(outcome) + (marched ? 0.5 : 0.0);

  if (${S.debugView} == ${view('steps')}) colour = lensRamp(float(steps) / float(max(${S.maxSteps}, 1)));
  else if (${S.debugView} == ${view('redshift')}) colour = gSeen > 0.0 ? lensRamp(0.5 + 0.5 * log2(max(gSeen, 1.0e-6))) : vec3(0.0);
  else if (${S.debugView} == ${view('distance')}) colour = hit < LENS_SKY_DISTANCE ? vec3(clamp(1.0 - log2(max(hit, 1.0e-6)) / 12.0, 0.0, 1.0)) : vec3(0.0, 0.0, 0.1);
  else if (${S.debugView} == ${view('branch')}) colour = outcome == LENS_SKY ? (marched ? vec3(0.1, 0.5, 0.2) : vec3(0.05, 0.1, 0.4)) : outcome == LENS_CAPTURED ? vec3(0.0) : outcome == LENS_DISK ? vec3(0.9, 0.6, 0.1) : outcome == LENS_SPHERE ? vec3(0.8, 0.8, 0.8) : vec3(0.9, 0.0, 0.6);
  else if (${S.debugView} == ${view('nan')}) colour = bad ? vec3(1.0, 0.0, 0.0) : 0.25 * colour / (1.0 + colour);
  else if (${S.debugView} == ${view('direction')}) colour = skyDir;

  o_color = vec4(colour, ${S.debugView} == ${view('direction')} ? branch : 1.0);
  float d = hit * ${S.distanceScale};
  o_distance = vec4((d >= 0.0 && d < LENS_SKY_DISTANCE) ? d : LENS_SKY_DISTANCE, 0.0, 0.0, 1.0);
  vec3 skyAxes = ${S.skyFromLens} * skyDir;
  bool skyClean = skyOnly > 0.0 && !bad && dot(skyAxes, skyAxes) > 0.25;
  o_sky = skyClean ? vec4(skyAxes, skyOnly) : vec4(0.0);
}
`;
