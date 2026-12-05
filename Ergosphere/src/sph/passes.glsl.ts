// The fragment shaders of the GPU fluid (plan T22, architecture.md section 5.7): one texel is
// one gas particle, and each pass is one stage of a kick-drift-kick step. The two heavy passes,
// density and force, loop over every other particle inside the fragment shader.
//
// The one thing to know before changing anything: these are the equations of the Float64
// reference in src/physics/tidal/sph.ts, term for term, and src/sph/selftest.ts compares the
// two particle by particle on the GPU. A term changed here and not there (or the other way)
// shows up as an energy drift long before it shows up as a wrong picture. Three things differ
// from the reference on purpose: Newton's constant is a uniform (the textures hold lengths in
// units of the first star's radius, speeds in units of c and masses in units of the first
// star's mass, so G is not 1); every particle of a pool has the same mass, which is a uniform
// per pool and not a texel; and the smoothing length is corrected by one Newton step per time
// step instead of being iterated to convergence. A GPGPU pass never discards and writes every
// output; a dead particle (smoothing length not above zero) is written back unchanged.
import { GAMMA, SPH_C_COURANT, SPH_C_FORCE, SPH_ETA, SPH_VISCOSITY_EPSILON } from '../physics/tidal/index';

/** Stars and clouds that can be gas at the same time. */
export const SPH_MAX_POOLS = 8;
/** Massive bodies other than holes whose gravity the gas feels and which swallow what touches them. */
export const SPH_MAX_BODIES = 8;

/** What the smoothing length of a dead particle says about how it died: -(1 + k) for hole k of the uniforms. */
export const DEAD_BY_HOLE = -1;
/** -(1 + SPH_DEAD_BODY_BASE + j) for body j of the uniforms. */
export const SPH_DEAD_BODY_BASE = 16;
/** The particle's numbers stopped being finite. */
export const DEAD_NOT_FINITE = -64;
/** It left to beyond the far radius. */
export const DEAD_ESCAPED = -65;
/** It was taken out by the CPU: its pool was retired, or it was part of a core that became a star again. */
export const DEAD_REMOVED = -66;
/** The texel has never held a particle. */
export const DEAD_EMPTY = -67;

/** The orbital time-step factor: a step is at most this times sqrt(r^3 / M) of the nearest heavy body. See the force pass. */
export const SPH_C_ORBIT = 0.05;

const f = (x: number): string => (Number.isInteger(x) ? `${x}.0` : `${x}`);

/** Uniforms and helpers every pass shares: where a particle's texel is and which pool it belongs to. */
const COMMON = `
uniform int u_poolCount;
// First texel index of each pool and one past its last.
uniform ivec2 u_poolRange[SPH_MAX_POOLS];
// Mass of one particle of each pool, in fluid mass units.
uniform float u_poolMass[SPH_MAX_POOLS];

ivec2 sphTexel(int i) {
  return ivec2(i & (SPH_W - 1), i >> SPH_LOG2W);
}

int sphIndex() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  return p.y * SPH_W + p.x;
}

// The pool a texel index belongs to, or -1.
int sphPoolOf(int i) {
  int pool = -1;
  for (int k = 0; k < SPH_MAX_POOLS; k++) {
    if (k >= u_poolCount) break;
    if (i >= u_poolRange[k].x && i < u_poolRange[k].y) pool = k;
  }
  return pool;
}

bool sphFinite(vec3 v) {
  return !(isnan(v.x) || isnan(v.y) || isnan(v.z) || isinf(v.x) || isinf(v.y) || isinf(v.z));
}
`;

/** The heavy bodies of the scene as the drift and force passes see them. Hole k of these arrays is hole k of the kerr chunk's uniforms. */
const BODIES = `
// Holes: the kerr chunk's uniforms give position (relative to the anchor), mass and spin length
// (in the fluid's length unit) and the rotation into the spin frame. These add the velocity.
uniform vec3 u_holeVel[KERR_MAX_HOLES];
uniform int u_bodyCount;
// xyz: position relative to the anchor; w: radius. Fluid length units.
uniform vec4 u_bodyPos[SPH_MAX_BODIES];
// Mass as a length (G M / c^2 in fluid length units).
uniform float u_bodyMass[SPH_MAX_BODIES];
`;

/** COMMON and BODIES for the per-particle-step passes (blocks.glsl.ts, Rev 4). */
export const SPH_COMMON = COMMON;
export const SPH_BODIES = BODIES;

/** What every drift reads besides the particle state: the step, the move of the origin, who dies where. */
const DRIFT_UNIFORMS = `
uniform highp sampler2D u_mask;
uniform float u_dt;
// Subtracted from every position: how far the origin (the anchor) moved during this step,
// including a change of anchor.
uniform vec3 u_shift;
uniform float u_farRadius;
uniform vec2 u_hLimits;
uniform int u_useMask;
`;

/**
 * The end of every drift, global or per-particle step (Rev 4): the smoothing length follows the
 * density, and whoever died on the way is buried. Shared by SPH_DRIFT_FRAG and the block drift
 * (blocks.glsl.ts) so that the two cannot disagree on who dies. `v` is what a particle whose
 * numbers stopped being finite keeps; `vh`, `uh` the half-step velocity and energy; `vs`, `us`
 * the predicted ones at the end of the drift.
 */
export const SPH_DRIFT_END = `
// The point of the segment from p to q nearest to c.
vec3 nearestOnSegment(vec3 p, vec3 q, vec3 c) {
  vec3 d = q - p;
  float len2 = dot(d, d);
  float t = len2 > 0.0 ? clamp(dot(c - p, d) / len2, 0.0, 1.0) : 0.0;
  return p + t * d;
}

void sphDriftEnd(ivec2 tc, float h0, float divv, vec3 x0, vec3 x1, vec4 v, vec3 vh, float uh, vec3 vs, float us, out vec4 o_pos, out vec4 o_vstar, out vec4 o_vhalf) {
  // The smoothing length follows the density: dh/dt = (h / 3) div v (Price 2012, eq. 31).
  float h1 = clamp(h0 * exp(clamp(u_dt * divv / 3.0, -0.25, 0.25)), u_hLimits.x, u_hLimits.y);

  float code = 0.0;
  for (int k = 0; k < KERR_MAX_HOLES; k++) {
    if (k >= uKerrHoleCount) break;
    float mass = uKerrHoleMassSpin[k].x;
    float spin = uKerrHoleMassSpin[k].y;
    vec3 c = nearestOnSegment(x0, x1, uKerrHolePos[k]) - uKerrHolePos[k];
    if (mass > 0.0 && ksRadius(uKerrHoleRot[k] * c, spin) < horizonRadius(mass, spin)) code = -(1.0 + float(k));
  }
  for (int j = 0; j < SPH_MAX_BODIES; j++) {
    if (j >= u_bodyCount) break;
    vec3 c = nearestOnSegment(x0, x1, u_bodyPos[j].xyz) - u_bodyPos[j].xyz;
    if (dot(c, c) < u_bodyPos[j].w * u_bodyPos[j].w) code = -(1.0 + float(SPH_DEAD_BODY_BASE + j));
  }
  if (code == 0.0 && dot(x1, x1) > u_farRadius * u_farRadius) code = float(${DEAD_ESCAPED});
  if (u_useMask == 1 && texelFetch(u_mask, tc, 0).x > 0.5) code = float(${DEAD_REMOVED});
  if (!sphFinite(x1) || !sphFinite(vs) || isnan(us) || isinf(us) || isnan(h1) || isinf(h1)) {
    // Nothing that is not a number may be written: keep the last good state and bury it.
    o_pos = vec4(x0, float(${DEAD_NOT_FINITE}));
    o_vstar = v;
    o_vhalf = v;
    return;
  }
  if (code != 0.0) {
    o_pos = vec4(x1, code);
    o_vstar = vec4(vh, uh);
    o_vhalf = vec4(vh, uh);
    return;
  }
  o_pos = vec4(x1, h1);
  o_vstar = vec4(vs, us);
  o_vhalf = vec4(vh, uh);
}
`;

/** The common head of the drift shaders: chunks, uniforms, outputs and the shared end. */
export const SPH_DRIFT_HEAD = `#version 300 es
precision highp float;
precision highp int;

#include <kerr>
${COMMON}
${BODIES}
${DRIFT_UNIFORMS}
layout(location = 0) out vec4 o_pos;
layout(location = 1) out vec4 o_vstar;
layout(location = 2) out vec4 o_vhalf;
${SPH_DRIFT_END}
`;

/**
 * The drift: the first kick, the move, and the predicted velocity the force pass will use
 * (the leapfrog of `referenceStep` in src/physics/tidal/sph.ts, first half). It also decides
 * who dies: a particle whose path this step touched a horizon or a body, one that left to
 * beyond the far radius, one the CPU marked. Outputs: position and smoothing length, predicted
 * velocity and energy, half-step velocity and energy.
 */
export const SPH_DRIFT_FRAG = `${SPH_DRIFT_HEAD}
uniform highp sampler2D u_pos;
uniform highp sampler2D u_vel;
uniform highp sampler2D u_acc;
uniform highp sampler2D u_aux;

void main() {
  ivec2 tc = ivec2(gl_FragCoord.xy);
  vec4 p = texelFetch(u_pos, tc, 0);
  vec4 v = texelFetch(u_vel, tc, 0);
  if (!(p.w > 0.0) || sphPoolOf(tc.y * SPH_W + tc.x) < 0) {
    // Dead: frozen where it died, apart from following a move of the origin. A texel that
    // belongs to no pool any more (its pool was retired) is emptied.
    o_pos = vec4(p.xyz - u_shift, p.w > 0.0 ? float(${DEAD_EMPTY}) : p.w);
    o_vstar = v;
    o_vhalf = v;
    return;
  }
  vec4 a = texelFetch(u_acc, tc, 0);
  vec4 aux = texelFetch(u_aux, tc, 0);
  float half_dt = 0.5 * u_dt;
  vec3 vh = v.xyz + half_dt * a.xyz;
  float uh = v.w + half_dt * a.w;
  vec3 x0 = p.xyz - u_shift;
  vec3 x1 = x0 + u_dt * vh;
  vec3 vs = vh + half_dt * a.xyz;
  float us = max(0.0, uh + half_dt * a.w);
  sphDriftEnd(tc, p.w, aux.z, x0, x1, v, vh, uh, vs, us, o_pos, o_vstar, o_vhalf);
}
`;

/**
 * The density sums and what follows from them, as functions over a range of texels (Rev 4), so
 * that the global density pass and the per-particle-step passes (blocks.glsl.ts), which split one
 * particle's sum over several fragments, run the same arithmetic. Needs COMMON, the sphkernel
 * chunk and the samplers u_pos and u_vstar (positions and predicted velocities of every particle).
 */
export const SPH_DENSITY_SUM = `
// sums: (sum m W, sum m dW/dh, sum m dphi/dh, -sum m (va - vb).grad W); curl: sum of the curl terms.
// Over the particles of every pool whose texel index lies in [lo, hi).
void sphDensitySum(vec3 xa, float ha, vec3 va, int lo, int hi, inout vec4 sums, inout vec3 curl) {
  float reach2 = 4.0 * ha * ha;
  for (int k = 0; k < SPH_MAX_POOLS; k++) {
    if (k >= u_poolCount) break;
    int first = max(u_poolRange[k].x, lo);
    int last = min(u_poolRange[k].y, hi);
    float mb = u_poolMass[k];
    for (int n = 0; n < SPH_N; n++) {
      int i = first + n;
      if (i >= last) break;
      ivec2 tb = sphTexel(i);
      vec4 pb = texelFetch(u_pos, tb, 0);
      vec3 d = xa - pb.xyz;
      float r2 = dot(d, d);
      if (pb.w > 0.0 && r2 < reach2) {
        float r = sqrt(r2);
        sums.x += mb * sphKernel(r, ha);
        sums.y += mb * sphKernelDh(r, ha);
        sums.z += mb * sphGravDh(r, ha);
        if (r2 > 0.0) {
          vec3 vab = va - texelFetch(u_vstar, tb, 0).xyz;
          float w = mb * sphKernelDeriv(r, ha) / r;
          sums.w -= w * dot(vab, d);
          curl += w * cross(vab, d);
        }
      }
    }
  }
}

// One Newton step of h towards h = eta (m / rho)^(1/3): the port of smoothingLengthStep (sph.ts).
float smoothingLengthStep(float h, float mass, float rhoSum, float dWdhSum, float eta) {
  if (!(h > 0.0) || !(mass > 0.0)) return h;
  float e = eta / h;
  float rhoH = mass * e * e * e;
  float omega = 1.0 + (h / (3.0 * rhoH)) * dWdhSum;
  float slope = (-3.0 * rhoH * omega) / h;
  float next = slope < 0.0 ? h - (rhoH - rhoSum) / slope : (rhoH > rhoSum ? 2.0 * h : 0.5 * h);
  if (isnan(next) || isinf(next)) return h;
  return min(2.0 * h, max(0.5 * h, next));
}

// The density pass's outputs from the sums of a live particle of mass ma, smoothing length ha;
// info is its row of the info texture.
void sphDensityFinish(float ha, float ma, vec4 info, vec4 sums, vec3 curl, out vec4 o_state, out vec4 o_coef, out vec4 o_dens) {
  // The particle itself is always in its own sum, so the density cannot be zero.
  float rho = max(sums.x, 1.0e-30);
  float dhdrho = -ha / (3.0 * rho);
  float omega = max(1.0e-3, 1.0 - dhdrho * sums.y);
  float zeta = dhdrho * sums.z;
  float scale = omega * rho;
  float dv = sums.w / scale;
  float cv = length(curl) / scale;
  float sum = abs(dv) + cv;
  float balsara = sum > 0.0 ? abs(dv) / sum : 1.0;
  o_state = vec4(rho, info.x, info.y, 1.0);
  // Rev 4: (gamma - 1) / (Omega rho) without the energy, which the force pass takes from the
  // predicted state: a particle on a long step keeps these numbers while its energy moves on.
  o_coef = vec4(${f(GAMMA - 1)} / scale, zeta / omega, rho, balsara);
  o_dens = vec4(omega, zeta, smoothingLengthStep(ha, ma, sums.x, sums.y, ${f(SPH_ETA)}), dv);
}

// What a dead texel, or one of no pool, holds in the density targets.
void sphDensityDead(float h, vec4 info, out vec4 o_state, out vec4 o_coef, out vec4 o_dens) {
  o_state = vec4(0.0, info.x, info.y, 0.0);
  o_coef = vec4(0.0, 0.0, 0.0, 1.0);
  o_dens = vec4(1.0, 0.0, h, 0.0);
}
`;

/**
 * The density pass: `sphDensity` and `sphVelocityGradients` of the reference for one particle,
 * with one Newton step of the smoothing length in place of the iteration. Outputs:
 *   0 state: density, particle mass in sim units, pool index, alive (the contract's layout)
 *   1 coef:  (gamma - 1) / (Omega rho) (times u, P / (Omega rho^2)), zeta / Omega, density, Balsara factor: what a neighbour's force needs
 *   2 dens:  Omega, zeta, the corrected smoothing length, div v
 */
export const SPH_DENSITY_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <sphkernel>
${COMMON}
uniform highp sampler2D u_pos;
uniform highp sampler2D u_vstar;
// Per particle, fixed while its pool lives: mass in sim units, pool index.
uniform highp sampler2D u_info;

layout(location = 0) out vec4 o_state;
layout(location = 1) out vec4 o_coef;
layout(location = 2) out vec4 o_dens;
${SPH_DENSITY_SUM}
void main() {
  ivec2 tc = ivec2(gl_FragCoord.xy);
  int ia = sphIndex();
  vec4 pa = texelFetch(u_pos, tc, 0);
  vec4 info = texelFetch(u_info, tc, 0);
  int poolA = sphPoolOf(ia);
  if (!(pa.w > 0.0) || poolA < 0) {
    sphDensityDead(pa.w, info, o_state, o_coef, o_dens);
    return;
  }
  vec4 va = texelFetch(u_vstar, tc, 0);
  vec4 sums = vec4(0.0);
  vec3 curl = vec3(0.0);
  sphDensitySum(pa.xyz, pa.w, va.xyz, 0, SPH_N, sums, curl);
  sphDensityFinish(pa.w, u_poolMass[poolA], info, sums, curl, o_state, o_coef, o_dens);
}
`;

/**
 * The uniforms, constants and functions of the force pass (Rev 4: functions over a range of
 * texels, shared by the global force pass and the per-particle-step passes of blocks.glsl.ts).
 * Needs COMMON, BODIES, the sphkernel and kerr chunks and the samplers u_pos, u_vstar and u_coef.
 * With SPH_BLOCK defined it also reads u_kick1 (y: each particle's step) for the time-step limiter.
 */
export const SPH_FORCE_SUM = `
// Newton's constant in the textures' units: the first star's mass over its radius, sim units.
uniform float u_G;
// Artificial viscosity strengths and the relaxation drag.
uniform vec3 u_viscosity;
// The share of the artificial viscosity's heating the gas keeps: 1 is adiabatic, 0 radiates all
// of it at once (Rev 2, the "efficient cooling" limit; sphViscosity's shockHeating option).
uniform float u_shockHeat;
// Bit k set: this pool is light enough to move on hole k's geodesics.
uniform int u_poolGeodesic[SPH_MAX_POOLS];
uniform float u_accMax;
uniform vec2 u_hLimits;

const float SOUND = ${f(GAMMA * (GAMMA - 1))};
const float BIG = 1.0e30;
const float SPH_C_ORBIT = ${f(SPH_C_ORBIT)};
// Rev 4: the per-particle steps' kick sets this below 1 (blocks.ts, BLOCK_ORBIT_SCALE); the global passes keep 1.
float sphOrbitScale = 1.0;
// ...and this to 1: under per-particle steps a particle plunging between one and two horizon radii
// keeps shortening its step, so that it reaches the horizon rather than light speed (Rev 4).
float sphOrbitFloor = 2.0;

// The pull of the scene's heavy bodies on a particle at x (relative to the anchor) moving at v
// (units of c): the port of sphExternalAccel (external.ts). Bit k of geodesic set means the
// particle's pool is light beside hole k and moves on that hole's Kerr geodesics at every
// distance (the contract's lawWeights after CCR-6); otherwise the hole pulls by Newton's law,
// as every other body does. dtOrbit is the largest step that still resolves an orbit there.
vec3 sphExternalAccel(vec3 xa, vec3 v, int geodesic, out float dtOrbit) {
  vec3 ext = vec3(0.0);
  dtOrbit = BIG;
  for (int k = 0; k < KERR_MAX_HOLES; k++) {
    if (k >= uKerrHoleCount) break;
    float mass = uKerrHoleMassSpin[k].x;
    if (!(mass > 0.0)) continue;
    float spin = uKerrHoleMassSpin[k].y;
    vec3 x = xa - uKerrHolePos[k];
    float dist = max(length(x), 1.0e-6 * mass);
    if (((geodesic >> k) & 1) == 1) {
      mat3 rot = uKerrHoleRot[k];
      ext += geodesicAccel(rot * x, rot * (v - u_holeVel[k]), mass, spin) * rot;
    } else {
      ext -= (mass / (dist * dist * dist)) * x;
    }
    // An orbit needs steps much shorter than its period; inside two horizon radii everything is
    // falling in and a finer step would buy nothing.
    float rr = max(dist, sphOrbitFloor * horizonRadius(mass, spin));
    dtOrbit = min(dtOrbit, sphOrbitScale * SPH_C_ORBIT * sqrt(rr * rr * rr / mass));
  }
  for (int j = 0; j < SPH_MAX_BODIES; j++) {
    if (j >= u_bodyCount) break;
    float mass = u_bodyMass[j];
    if (!(mass > 0.0)) continue;
    vec3 x = xa - u_bodyPos[j].xyz;
    float dist = max(length(x), max(u_bodyPos[j].w, 1.0e-6 * mass));
    ext -= (mass / (dist * dist * dist)) * x;
    dtOrbit = min(dtOrbit, sphOrbitScale * SPH_C_ORBIT * sqrt(dist * dist * dist / mass));
  }
  return ext;
}

// The fluid's pair sums for particle a (position and smoothing length pa, predicted velocity and
// energy va, its coef row) over the particles of every pool whose texel lies in [lo, hi):
//   hydro: pressure and viscous acceleration (xyz), reversible heating (w);
//   grav:  gravitational acceleration and potential over G (self term not included);
//   extra: shock heating (x), signal speed (y, the largest), the smallest and the largest step of
//          a neighbour inside either kernel (z and w, only with SPH_BLOCK; left as given otherwise).
void sphForceSum(vec4 pa, vec4 va, vec4 coefA, int lo, int hi, inout vec4 hydro, inout vec4 grav, inout vec4 extra) {
  float ha = pa.w;
  float ua = max(0.0, va.w);
  float ca = sqrt(SOUND * ua);
  float alpha = u_viscosity.x;
  float beta = u_viscosity.y;
  float alphaSignal = max(1.0, alpha);
  for (int k = 0; k < SPH_MAX_POOLS; k++) {
    if (k >= u_poolCount) break;
    int first = max(u_poolRange[k].x, lo);
    int last = min(u_poolRange[k].y, hi);
    float mb = u_poolMass[k];
    for (int n = 0; n < SPH_N; n++) {
      int i = first + n;
      if (i >= last) break;
      ivec2 tb = sphTexel(i);
      vec4 pb = texelFetch(u_pos, tb, 0);
      if (pb.w > 0.0) {
        vec3 d = pa.xyz - pb.xyz;
        float r2 = dot(d, d);
        float reach = 2.0 * max(ha, pb.w);
        if (r2 >= reach * reach) {
          // Beyond both kernels: Newton's law exactly.
          float ir = inversesqrt(r2);
          grav.xyz -= (mb * ir * ir * ir) * d;
          grav.w -= mb * ir;
#ifdef SPH_BLOCK
          // Rev 4, per-particle steps: a particle closing in from outside the kernels must not
          // reach them unseen within a step. Within blockHorizon of the kernels, the time it
          // takes to come in plus a Courant time at its closing speed bounds the step
          // (blockContact). The global step needs no such bound: it is the smallest of all.
          float watch = reach + blockHorizon;
          if (r2 < watch * watch) {
            float vdotr = dot(va.xyz - texelFetch(u_vstar, tb, 0).xyz, d);
            if (vdotr < 0.0) {
              float r = r2 * ir;
              blockContact = min(blockContact, (r - reach + ${f(SPH_C_COURANT)} * ha) * r / -vdotr);
            }
          }
#endif
        } else if (r2 > 0.0) {
          float hb = pb.w;
          float r = sqrt(r2);
          float ir = 1.0 / r;
          vec4 vb = texelFetch(u_vstar, tb, 0);
          vec4 coefB = texelFetch(u_coef, tb, 0);
#ifdef SPH_BLOCK
          float stepB = texelFetch(u_kick1, tb, 0).y;
          extra.z = min(extra.z, stepB);
          extra.w = max(extra.w, stepB);
#endif
          float dWa = sphKernelDeriv(r, ha);
          float dWb = sphKernelDeriv(r, hb);
          vec3 vab = va.xyz - vb.xyz;
          float vdotr = dot(vab, d);
          float vr = vdotr * ir;
          // Pressure, symmetric form with the grad-h factors (Price 2012, eqs. 44 and 45);
          // coef.x times u is P / (Omega rho^2) (Rev 4: u from the predicted state).
          float fa = coefA.x * ua * dWa;
          float fb = coefB.x * max(0.0, vb.w) * dWb;
          float pair = -(fa + fb) * ir;
          hydro.w += mb * fa * vr;
          if (vdotr < 0.0) {
            // Artificial viscosity with the Balsara factor (Price 2012, eq. 98; Springel 2005, eqs. 9 to 12 and 17).
            float rhoMean = 0.5 * (coefA.z + coefB.z);
            float hMean = 0.5 * (ha + hb);
            float mu = (hMean * vdotr) / (r2 + ${f(SPH_VISCOSITY_EPSILON)} * hMean * hMean);
            float cb = sqrt(SOUND * max(0.0, vb.w));
            float visc = (-alpha * 0.5 * (ca + cb) * mu + beta * mu * mu) / max(rhoMean, 1.0e-30);
            visc *= 0.5 * (coefA.w + coefB.w);
            float grad = 0.5 * (dWa + dWb);
            pair -= visc * grad * ir;
            extra.x += mb * 0.5 * visc * grad * vdotr * ir;
            extra.y = max(extra.y, alphaSignal * ca - beta * vr);
          }
          hydro.xyz += (mb * pair) * d;
          // Gravity softened by the kernel, with the zeta term (Price and Monaghan 2007, eq. 27).
          float force = 0.5 * (sphGravForce(r, ha) + sphGravForce(r, hb));
          float soft = 0.5 * (coefA.y * dWa + coefB.y * dWb);
          grav.xyz -= (mb * (force + soft) * ir) * d;
          grav.w += mb * 0.5 * (sphGravPotential(r, ha) + sphGravPotential(r, hb));
        }
      }
    }
  }
}

// The signal speed a particle starts its sum with: its own sound speed (times max(1, alpha)).
float sphOwnSignal(vec4 va) {
  return max(1.0, u_viscosity.x) * sqrt(SOUND * max(0.0, va.w));
}

// What the force pass writes for a dead texel, or one of no pool: vh is what it keeps as velocity.
void sphForceDead(vec4 pa, vec4 vh, out vec4 o_pos, out vec4 o_vel, out vec4 o_acc, out vec4 o_aux) {
  o_pos = pa;
  o_vel = vh;
  o_acc = vec4(0.0);
  o_aux = vec4(BIG, 0.0, 0.0, 0.0);
}

// From the sums (the self potential already in grav.w) to the outputs: the external pull, the
// stable step and the closing half kick of length halfKick. pa: position and the smoothing length
// used; vh: half-step velocity and energy; densA: the density pass's dens row.
void sphForceFinish(int poolA, vec4 pa, vec4 va, vec4 vh, vec4 densA, vec4 hydro, vec4 grav, vec4 extra, float halfKick, out vec4 o_pos, out vec4 o_vel, out vec4 o_acc, out vec4 o_aux) {
  float ha = pa.w;
  float vsig = extra.y;
  // The reversible (p dV) heating always; the shock heating as far as the gas keeps it.
  float dudt = hydro.w + u_shockHeat * extra.x;
  vec3 accFluid = hydro.xyz + u_G * grav.xyz - u_viscosity.z * va.xyz;
  float phi = u_G * grav.w;

  // The largest stable step (Price et al. 2018, eqs. 72 and 73), from the gas's own forces: the
  // pull of a hole is the same across a particle's neighbourhood and has its own condition below.
  float aFluid = length(accFluid);
  float dtCrit = vsig > 0.0 ? ${f(SPH_C_COURANT)} * ha / vsig : BIG;
  if (aFluid > 0.0) dtCrit = min(dtCrit, ${f(SPH_C_FORCE)} * sqrt(ha / aFluid));

  float dtOrbit;
  vec3 ext = sphExternalAccel(pa.xyz, va.xyz, u_poolGeodesic[poolA], dtOrbit);
  dtCrit = min(dtCrit, dtOrbit);

  vec3 acc = accFluid + ext;
  float aLen = length(acc);
  if (aLen > u_accMax) acc *= u_accMax / aLen;
  vec3 vNew = vh.xyz + halfKick * acc;
  float uNew = max(0.0, vh.w + halfKick * dudt);
  float hNew = clamp(densA.z, u_hLimits.x, u_hLimits.y);
  // A particle pushed to light speed or past it (Rev 3): only the Newtonian pressure of very hot gas
  // can do that, no timelike geodesic outside the horizon has a Kerr-Schild coordinate speed of 1
  // or more, and T02's geodesic acceleration is not defined there. It is buried and counted as
  // lost, as a number that stopped being finite is; left alive it heated its neighbours past
  // light speed in turn (seen in tde-tight-orbit with the gas keeping its heat, 2026-12-05).
  bool superluminal = dot(vNew, vNew) >= 1.0;
  if (superluminal || !sphFinite(acc) || !sphFinite(vNew) || isnan(dudt) || isinf(dudt) || isnan(uNew) || isnan(hNew) || isnan(phi) || isinf(phi)) {
    o_pos = vec4(pa.xyz, float(${DEAD_NOT_FINITE}));
    o_vel = vh;
    o_acc = vec4(0.0);
    o_aux = vec4(BIG, 0.0, 0.0, 0.0);
    return;
  }
  o_pos = vec4(pa.xyz, hNew);
  o_vel = vec4(vNew, uNew);
  o_acc = vec4(acc, dudt);
  o_aux = vec4(dtCrit, phi, densA.w, vsig);
}
`;

/**
 * The force pass: `sphPressureForce`, `sphViscosity` and `sphGravity` of the reference for one
 * particle, then the pull of the scene's heavy bodies (the exact Kerr geodesic acceleration of
 * a hole, by the kerr chunk, for a pool the contract's law weights call light; Newton's law otherwise),
 * then the second kick. Outputs:
 *   0 position, with the corrected smoothing length
 *   1 velocity and specific internal energy at the end of the step
 *   2 acceleration and du/dt
 *   3 aux: the largest stable time step for this particle, its gravitational potential from the
 *     gas (self term included), div v, the signal speed
 * With u_fluidForces = 0 the pair loop is skipped: only the smoothing lengths are corrected.
 */
export const SPH_FORCE_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <sphkernel>
#include <kerr>
${COMMON}
${BODIES}
uniform highp sampler2D u_pos;
uniform highp sampler2D u_vstar;
uniform highp sampler2D u_vhalf;
uniform highp sampler2D u_coef;
uniform highp sampler2D u_dens;
uniform float u_dt;
uniform int u_fluidForces;

layout(location = 0) out vec4 o_pos;
layout(location = 1) out vec4 o_vel;
layout(location = 2) out vec4 o_acc;
layout(location = 3) out vec4 o_aux;
${SPH_FORCE_SUM}
void main() {
  ivec2 tc = ivec2(gl_FragCoord.xy);
  int ia = sphIndex();
  vec4 pa = texelFetch(u_pos, tc, 0);
  vec4 vh = texelFetch(u_vhalf, tc, 0);
  int poolA = sphPoolOf(ia);
  if (!(pa.w > 0.0) || poolA < 0) {
    sphForceDead(pa, vh, o_pos, o_vel, o_acc, o_aux);
    return;
  }
  vec4 va = texelFetch(u_vstar, tc, 0);
  vec4 coefA = texelFetch(u_coef, tc, 0);
  vec4 densA = texelFetch(u_dens, tc, 0);
  vec4 hydro = vec4(0.0);
  vec4 grav = vec4(0.0);
  vec4 extra = vec4(0.0, sphOwnSignal(va), BIG, 0.0);
  if (u_fluidForces == 1) {
    sphForceSum(pa, va, coefA, 0, SPH_N, hydro, grav, extra);
    grav.w += u_poolMass[poolA] * sphGravPotential(0.0, pa.w);
  }
  sphForceFinish(poolA, pa, va, vh, densA, hydro, grav, extra, 0.5 * u_dt, o_pos, o_vel, o_acc, o_aux);
}
`;

/**
 * The seed pass: put new particles into the texels of a pool that has just been resolved, and
 * leave every other texel as it is. Outputs are the four attachments of the particle state.
 */
export const SPH_SEED_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D u_pos;
uniform highp sampler2D u_vel;
uniform highp sampler2D u_acc;
uniform highp sampler2D u_aux;
uniform highp sampler2D u_seedPos;
uniform highp sampler2D u_seedVel;
// First texel index of the new pool and one past its last.
uniform ivec2 u_seedRange;
// 1: copy nothing, every texel outside the range becomes empty (the first pool, or a reset).
uniform int u_clear;

layout(location = 0) out vec4 o_pos;
layout(location = 1) out vec4 o_vel;
layout(location = 2) out vec4 o_acc;
layout(location = 3) out vec4 o_aux;

void main() {
  ivec2 tc = ivec2(gl_FragCoord.xy);
  int i = tc.y * SPH_W + tc.x;
  if (i >= u_seedRange.x && i < u_seedRange.y) {
    o_pos = texelFetch(u_seedPos, tc, 0);
    o_vel = texelFetch(u_seedVel, tc, 0);
    o_acc = vec4(0.0);
    o_aux = vec4(1.0e30, 0.0, 0.0, 0.0);
  } else if (u_clear == 1) {
    o_pos = vec4(0.0, 0.0, 0.0, float(${DEAD_EMPTY}));
    o_vel = vec4(0.0);
    o_acc = vec4(0.0);
    o_aux = vec4(1.0e30, 0.0, 0.0, 0.0);
  } else {
    o_pos = texelFetch(u_pos, tc, 0);
    o_vel = texelFetch(u_vel, tc, 0);
    o_acc = texelFetch(u_acc, tc, 0);
    o_aux = texelFetch(u_aux, tc, 0);
  }
}
`;

/** The dev page's look at the particles: one point each, placed by a view matrix, brighter where hotter. Not the gas renderer (plan T23). */
export const SPH_DEBUG_VERT = `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D u_pos;
uniform highp sampler2D u_vel;
uniform highp sampler2D u_state;
// Rows of the view: right, up, forward, each with the centre's offset folded in (x' = dot(row.xyz, x) + row.w).
uniform vec4 u_viewX;
uniform vec4 u_viewY;
uniform vec2 u_scale;
uniform float u_pointSize;
uniform float u_energyScale;
out vec3 v_color;

void main() {
  ivec2 tc = ivec2(gl_VertexID & (SPH_W - 1), gl_VertexID >> SPH_LOG2W);
  vec4 p = texelFetch(u_pos, tc, 0);
  vec4 v = texelFetch(u_vel, tc, 0);
  vec4 s = texelFetch(u_state, tc, 0);
  if (!(p.w > 0.0)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 1.0;
    v_color = vec3(0.0);
    return;
  }
  float x = dot(u_viewX.xyz, p.xyz) + u_viewX.w;
  float y = dot(u_viewY.xyz, p.xyz) + u_viewY.w;
  gl_Position = vec4(x * u_scale.x, y * u_scale.y, 0.0, 1.0);
  gl_PointSize = u_pointSize;
  float heat = clamp(v.w * u_energyScale, 0.0, 1.0);
  float pool = mod(s.z, 3.0);
  vec3 cool = pool < 0.5 ? vec3(0.25, 0.45, 1.0) : pool < 1.5 ? vec3(0.3, 1.0, 0.5) : vec3(1.0, 0.4, 0.9);
  v_color = mix(cool, vec3(1.0, 0.85, 0.5), heat) * 0.6;
}
`;

export const SPH_DEBUG_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec3 v_color;
out vec4 o_color;

void main() {
  o_color = vec4(v_color, 1.0);
}
`;
