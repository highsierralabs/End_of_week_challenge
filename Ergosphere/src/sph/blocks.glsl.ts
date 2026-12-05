// The fragment shaders of the per-particle time steps (plan T22, Rev 4; the scheme is described
// in blocks.ts). One substep of the block scheme is nine passes:
//   1 drift      every particle moves to the end of the substep on its own half-step velocity
//   2 count      active particles per texture row (active: alive and its step ends now)
//   3 prefix     where each row's active particles start in the list, and how many there are
//   4 list       the active particles' indices, packed; each particle's place in that list
//   5 density*   each active particle's density sums, split over 2^s fragments of a chunk each
//   6 density    gathered and finished for the active particles; the others keep theirs
//   7 force*     the force sums, split as the density's
//   8 kick       gathered, finished and kicked for the active ones; the others carry on
//   9 step       each active particle's next step; those with a neighbour on a much longer step flagged
//  10 wake       the flagged ones listed (passes 2 to 4 again, mode 1); particles on long steps
//                near them woken early
// so that the heavy work (5 and 7) is proportional to the number of active particles times the
// pool, and spread over the whole GPU even when only a few hundred particles are active.
//
// The one thing to know before changing anything: the physics is not here. Every pair sum and
// every finishing formula is the global passes' own function (passes.glsl.ts: sphDensitySum,
// sphDensityFinish, sphForceSum, sphForceFinish, sphDriftEnd), so the global step and the block
// steps cannot drift apart; what is here is only who is active, where their sums are put and how
// long their steps are. Times are block times (blocks.ts), compared for exact equality in Float32.
import { BLOCK_LIMIT, BLOCK_ORBIT_SCALE, BLOCK_SAFETY, BLOCK_SPLIT_LOG2_MAX, BLOCK_SPLIT_SPREAD } from './blocks';
import { DEAD_EMPTY, SPH_BODIES, SPH_COMMON, SPH_DENSITY_SUM, SPH_DRIFT_HEAD, SPH_FORCE_SUM } from './passes.glsl';

const f = (x: number): string => (Number.isInteger(x) ? `${x}.0` : `${x}`);

/** The kick state's w of a particle just kicked that must wake its neighbours (step pass), and of one that need not. */
const WAKER = -2;
const NOT_WOKEN = -1;

/** The block functions shared by the passes; `blockStep` and `blockWakeEnd` are the GLSL twins of blocks.ts. */
export const BLOCK_FUNCTIONS = `
const float BLOCK_BIG = 1.0e30;
const int BLOCK_SPLIT_MAX = ${2 ** BLOCK_SPLIT_LOG2_MAX};

// True when t is a whole multiple of the power of two step (both dyadic: exact in Float32).
bool blockOnGrid(float t, float step) {
  return step > 0.0 && floor(t / step) * step == t;
}

// A kicked particle's next step (blocks.ts, blockStep).
float blockStep(float dtCrit, float previous, float at, float floorStep, float top, float limit) {
  float want = ${f(BLOCK_SAFETY)} * dtCrit;
  float step = floorStep;
  for (int k = 0; k < 40; k++) {
    float next = 2.0 * step;
    if (!(next <= want && next <= top && next <= limit && next <= 2.0 * previous && blockOnGrid(at, next))) break;
    step = next;
  }
  return step;
}

// The end a particle's step must be cut to when a neighbour kicked at 'at' takes neighbourStep (blocks.ts, blockWakeEnd).
float blockWakeEnd(float start, float step, float at, float neighbourStep) {
  float end = start + step;
  float bound = ${f(BLOCK_LIMIT)} * neighbourStep;
  if (!(step > bound)) return end;
  float wake = (floor(at / bound) + 1.0) * bound;
  return wake < end ? wake : end;
}

// Fragments sharing one particle's sum, as a power of two (blocks.ts, blockSplitLog2).
int blockSplitLog2(int kicked) {
  int s = 0;
  for (int k = 0; k < ${BLOCK_SPLIT_LOG2_MAX}; k++) {
    if (kicked * (2 << s) > ${BLOCK_SPLIT_SPREAD} * SPH_N) break;
    s++;
  }
  return s;
}
`;

/**
 * The test the count, list and rank use. Mode 0, the active list: alive after the drift, and its
 * step ends at u_end. Mode 1, the wakers: kicked at this tick (its new step starts at u_kicked)
 * and flagged by the step pass as having a neighbour on a step more than BLOCK_LIMIT times longer.
 */
const ACTIVE = `
uniform highp sampler2D u_pos;
uniform highp sampler2D u_kick1;
uniform float u_end;
uniform float u_kicked;
uniform int u_mode;

bool blockActive(int i) {
  ivec2 t = sphTexel(i);
  vec4 k = texelFetch(u_kick1, t, 0);
  if (!(texelFetch(u_pos, t, 0).w > 0.0)) return false;
  return u_mode == 0 ? k.x + k.y == u_end : (k.w == ${f(WAKER)} && k.x == u_kicked);
}
`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** 1. The drift of the block scheme: every particle drifts on v0 + a dt_i / 2 (its step's half kick); the predicted velocity is v0 + a (t - t0). */
export const BLOCK_DRIFT_FRAG = `${SPH_DRIFT_HEAD}
uniform highp sampler2D u_pos;
uniform highp sampler2D u_vel;
uniform highp sampler2D u_acc;
uniform highp sampler2D u_aux;
// The kick state: (v0, u0) at the start of the particle's step; (start, step, the step its drift
// has used so far, the block time it was woken or -1).
uniform highp sampler2D u_kick0;
uniform highp sampler2D u_kick1;
// Block time at the start of this substep.
uniform float u_start;

void main() {
  ivec2 tc = ivec2(gl_FragCoord.xy);
  vec4 p = texelFetch(u_pos, tc, 0);
  vec4 v = texelFetch(u_vel, tc, 0);
  if (!(p.w > 0.0) || sphPoolOf(tc.y * SPH_W + tc.x) < 0) {
    o_pos = vec4(p.xyz - u_shift, p.w > 0.0 ? float(${DEAD_EMPTY}) : p.w);
    o_vstar = v;
    o_vhalf = v;
    return;
  }
  vec4 a = texelFetch(u_acc, tc, 0);
  vec4 aux = texelFetch(u_aux, tc, 0);
  vec4 k0 = texelFetch(u_kick0, tc, 0);
  vec4 k1 = texelFetch(u_kick1, tc, 0);
  vec3 x0 = p.xyz - u_shift;
  // Woken at the start of this substep: its drifts so far used the half kick of the old step;
  // move it to where the shortened step's leapfrog has it (Rev 4, the wake of Saitoh and Makino 2009).
  if (u_start == k1.w) x0 -= a.xyz * (0.5 * (k1.z - k1.y) * (u_start - k1.x));
  float halfStep = 0.5 * k1.y;
  vec3 vh = k0.xyz + halfStep * a.xyz;
  float uh = k0.w + halfStep * a.w;
  vec3 x1 = x0 + u_dt * vh;
  float tau = u_start + u_dt - k1.x;
  vec3 vs = k0.xyz + tau * a.xyz;
  float us = max(0.0, k0.w + tau * a.w);
  sphDriftEnd(tc, p.w, aux.z, x0, x1, v, vh, uh, vs, us, o_pos, o_vstar, o_vhalf);
}
`;

/** 2. Active particles per row: fragment x of an SPH_H by 1 target is row x. */
export const BLOCK_COUNT_FRAG = `${HEAD}
${SPH_COMMON}
${ACTIVE}
out vec4 o_count;

void main() {
  int row = int(gl_FragCoord.x);
  float n = 0.0;
  for (int x = 0; x < SPH_W; x++) if (blockActive(row * SPH_W + x)) n += 1.0;
  o_count = vec4(n, 0.0, 0.0, 0.0);
}
`;

/** 3. Each row's first place in the list (x), the total (y) and the row's own count (z). */
export const BLOCK_PREFIX_FRAG = `${HEAD}
uniform highp sampler2D u_count;
out vec4 o_prefix;

void main() {
  int row = int(gl_FragCoord.x);
  float before = 0.0;
  float total = 0.0;
  for (int r = 0; r < SPH_H; r++) {
    float n = texelFetch(u_count, ivec2(r, 0), 0).x;
    if (r < row) before += n;
    total += n;
  }
  o_prefix = vec4(before, total, texelFetch(u_count, ivec2(row, 0), 0).x, 0.0);
}
`;

/**
 * 4. Texel q holds (x) the index of the q-th active particle or -1, (y) particle q's place in the
 * list or -1, (z) the number of active particles, (w) log2 of the fragments per particle's sum.
 */
export const BLOCK_LIST_FRAG = `${HEAD}
${SPH_COMMON}
${ACTIVE}
uniform highp sampler2D u_prefix;
out vec4 o_list;
${BLOCK_FUNCTIONS}
float prefixOf(int row) {
  return texelFetch(u_prefix, ivec2(row, 0), 0).x;
}

void main() {
  int q = sphIndex();
  int total = int(texelFetch(u_prefix, ivec2(0, 0), 0).y);
  // The q-th active particle: the last row that starts at or before q, then the row's (q - start)-th.
  float index = -1.0;
  if (q < total) {
    int lo = 0;
    int hi = SPH_H - 1;
    for (int k = 0; k < 32; k++) {
      if (lo >= hi) break;
      int mid = (lo + hi + 1) / 2;
      if (prefixOf(mid) <= float(q)) lo = mid; else hi = mid - 1;
    }
    int left = q - int(prefixOf(lo));
    for (int x = 0; x < SPH_W; x++) {
      int i = lo * SPH_W + x;
      if (blockActive(i)) {
        if (left == 0) {
          index = float(i);
          break;
        }
        left--;
      }
    }
  }
  // Particle q's own place: its row's start plus the active particles to its left.
  float rank = -1.0;
  if (blockActive(q)) {
    int row = q >> SPH_LOG2W;
    float n = prefixOf(row);
    for (int x = 0; x < SPH_W; x++) {
      int i = row * SPH_W + x;
      if (i >= q) break;
      if (blockActive(i)) n += 1.0;
    }
    rank = n;
  }
  o_list = vec4(index, rank, float(total), float(blockSplitLog2(total)));
}
`;

/** Where fragment q of a split pass works: the active particle (-1: none) and its chunk of texels. */
const SPLIT = `
uniform highp sampler2D u_list;
// Texels in use: one past the last texel of any pool.
uniform int u_used;

int blockSplitWork(out int lo, out int hi) {
  int q = sphIndex();
  // The split grid is BLOCK_SPLIT_SPREAD times the list's size: the count and split are in every list texel.
  vec4 own = texelFetch(u_list, ivec2(0, 0), 0);
  int total = int(own.z);
  int s = int(own.w);
  int j = q >> s;
  lo = 0;
  hi = 0;
  if (j >= total) return -1;
  int part = q & ((1 << s) - 1);
  int chunk = (u_used + (1 << s) - 1) >> s;
  lo = part * chunk;
  hi = min(lo + chunk, u_used);
  return int(texelFetch(u_list, sphTexel(j), 0).x);
}
`;

/** 5. One fragment's share of an active particle's density sums: (sums) and (curl, 0). */
export const BLOCK_DENSITY_PART_FRAG = `${HEAD}
#include <sphkernel>
${SPH_COMMON}
uniform highp sampler2D u_pos;
uniform highp sampler2D u_vstar;
layout(location = 0) out vec4 o_sums;
layout(location = 1) out vec4 o_curl;
${SPH_DENSITY_SUM}
${SPLIT}
void main() {
  int lo;
  int hi;
  int a = blockSplitWork(lo, hi);
  vec4 sums = vec4(0.0);
  vec3 curl = vec3(0.0);
  if (a >= 0) {
    ivec2 ta = sphTexel(a);
    vec4 pa = texelFetch(u_pos, ta, 0);
    vec4 va = texelFetch(u_vstar, ta, 0);
    sphDensitySum(pa.xyz, pa.w, va.xyz, lo, hi, sums, curl);
  }
  o_sums = sums;
  o_curl = vec4(curl, 0.0);
}
`;

/** 6. The density targets: the active particles' sums gathered and finished, the others' carried. */
export const BLOCK_DENSITY_GATHER_FRAG = `${HEAD}
#include <sphkernel>
${SPH_COMMON}
uniform highp sampler2D u_pos;
uniform highp sampler2D u_vstar;
uniform highp sampler2D u_info;
uniform highp sampler2D u_list;
uniform highp sampler2D u_sums;
uniform highp sampler2D u_curl;
// The density targets as they were.
uniform highp sampler2D u_state0;
uniform highp sampler2D u_coef0;
uniform highp sampler2D u_dens0;
layout(location = 0) out vec4 o_state;
layout(location = 1) out vec4 o_coef;
layout(location = 2) out vec4 o_dens;
${SPH_DENSITY_SUM}
${BLOCK_FUNCTIONS}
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
  vec4 own = texelFetch(u_list, tc, 0);
  if (own.y < 0.0) {
    o_state = texelFetch(u_state0, tc, 0);
    o_coef = texelFetch(u_coef0, tc, 0);
    o_dens = texelFetch(u_dens0, tc, 0);
    return;
  }
  int s = int(own.w);
  int base = int(own.y) << s;
  vec4 sums = vec4(0.0);
  vec3 curl = vec3(0.0);
  for (int k = 0; k < BLOCK_SPLIT_MAX; k++) {
    if (k >= (1 << s)) break;
    ivec2 tq = sphTexel(base + k);
    sums += texelFetch(u_sums, tq, 0);
    curl += texelFetch(u_curl, tq, 0).xyz;
  }
  sphDensityFinish(pa.w, u_poolMass[poolA], info, sums, curl, o_state, o_coef, o_dens);
}
`;

/** The force passes' common head: chunks, the bodies, the force functions with the limiter's read of the neighbours' steps. */
const FORCE_HEAD = `${HEAD}
#define SPH_BLOCK 1
#include <sphkernel>
#include <kerr>
${SPH_COMMON}
${SPH_BODIES}
uniform highp sampler2D u_pos;
uniform highp sampler2D u_vstar;
uniform highp sampler2D u_coef;
uniform highp sampler2D u_kick1;
// The time-to-contact bound of sphForceSum (passes.glsl.ts, SPH_BLOCK): how far out it looks (a
// light-crossing of four of the particle's present steps: no particle closes faster than light
// twice over, and the next step is at most twice this one) and the bound found.
float blockHorizon = 0.0;
float blockContact = 1.0e30;
`;

/** 7. One fragment's share of an active particle's force sums: (hydro), (grav), (extra). */
export const BLOCK_FORCE_PART_FRAG = `${FORCE_HEAD}
layout(location = 0) out vec4 o_hydro;
layout(location = 1) out vec4 o_grav;
layout(location = 2) out vec4 o_extra;
layout(location = 3) out vec4 o_contact;
${SPH_FORCE_SUM}
${SPLIT}
void main() {
  int lo;
  int hi;
  int a = blockSplitWork(lo, hi);
  vec4 hydro = vec4(0.0);
  vec4 grav = vec4(0.0);
  vec4 extra = vec4(0.0, 0.0, BIG, 0.0);
  blockContact = BIG;
  if (a >= 0) {
    ivec2 ta = sphTexel(a);
    blockHorizon = 4.0 * texelFetch(u_kick1, ta, 0).y;
    sphForceSum(texelFetch(u_pos, ta, 0), texelFetch(u_vstar, ta, 0), texelFetch(u_coef, ta, 0), lo, hi, hydro, grav, extra);
  }
  o_hydro = hydro;
  o_grav = grav;
  o_extra = extra;
  o_contact = vec4(blockContact, 0.0, 0.0, 0.0);
}
`;

/** 8. The particle state at the end of the substep: the active particles kicked with their own step, the others carried on. */
export const BLOCK_KICK_FRAG = `${FORCE_HEAD}
uniform highp sampler2D u_vhalf;
uniform highp sampler2D u_dens;
uniform highp sampler2D u_acc;
uniform highp sampler2D u_aux;
uniform highp sampler2D u_list;
uniform highp sampler2D u_hydro;
uniform highp sampler2D u_grav;
uniform highp sampler2D u_extra;
uniform highp sampler2D u_contact;
layout(location = 0) out vec4 o_pos;
layout(location = 1) out vec4 o_vel;
layout(location = 2) out vec4 o_acc;
layout(location = 3) out vec4 o_aux;
${SPH_FORCE_SUM}
${BLOCK_FUNCTIONS}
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
  vec4 own = texelFetch(u_list, tc, 0);
  if (own.y < 0.0) {
    // Not kicked: where the drift put it, moving as predicted, with the forces of its last kick.
    o_pos = pa;
    o_vel = va;
    o_acc = texelFetch(u_acc, tc, 0);
    o_aux = texelFetch(u_aux, tc, 0);
    return;
  }
  int s = int(own.w);
  int base = int(own.y) << s;
  vec4 hydro = vec4(0.0);
  vec4 grav = vec4(0.0);
  vec4 extra = vec4(0.0, sphOwnSignal(va), BIG, 0.0);
  float contact = BIG;
  for (int k = 0; k < BLOCK_SPLIT_MAX; k++) {
    if (k >= (1 << s)) break;
    ivec2 tq = sphTexel(base + k);
    hydro += texelFetch(u_hydro, tq, 0);
    grav += texelFetch(u_grav, tq, 0);
    vec4 e = texelFetch(u_extra, tq, 0);
    extra.x += e.x;
    extra.y = max(extra.y, e.y);
    contact = min(contact, texelFetch(u_contact, tq, 0).x);
  }
  grav.w += u_poolMass[poolA] * sphGravPotential(0.0, pa.w);
  sphOrbitScale = ${f(BLOCK_ORBIT_SCALE)};
  sphOrbitFloor = 1.0;
  float stepNow = texelFetch(u_kick1, tc, 0).y;
  sphForceFinish(poolA, pa, va, vh, texelFetch(u_dens, tc, 0), hydro, grav, extra, 0.5 * stepNow, o_pos, o_vel, o_acc, o_aux);
  // The stable step also waits for particles closing in from outside the kernels (sphForceSum).
  if (o_pos.w > 0.0) o_aux.x = min(o_aux.x, contact);
}
`;

/**
 * 9. The kick state for the next substep: an active particle starts a new step at u_end with the
 * velocity just kicked, its length by blockStep, at most BLOCK_LIMIT times its neighbours' present
 * steps (Saitoh and Makino 2009, condition 1; Price et al. 2018, section 2.3.4). It is flagged a
 * waker (w = WAKER) when a neighbour's step is more than BLOCK_LIMIT times its new one, or when its
 * own step fell (Rev 5: a neighbour kicked with it was limited by its old step and may take up to
 * BLOCK_LIMIT times that): pass 10 wakes those neighbours. The rest carry on. blocks.ts's
 * `blockSelect` is the TypeScript twin of passes 9 and 10.
 */
export const BLOCK_STEP_FRAG = `${HEAD}
${SPH_COMMON}
// The particle state just written by the kick, and the kick state as it was.
uniform highp sampler2D u_pos;
uniform highp sampler2D u_vel;
uniform highp sampler2D u_aux;
uniform highp sampler2D u_kick0;
uniform highp sampler2D u_kick1;
uniform highp sampler2D u_list;
uniform highp sampler2D u_extra;
uniform float u_end;
uniform float u_floorNext;
uniform float u_top;
// Block time taken off every new start: the block's length when it ends with this substep, else 0.
uniform float u_rebase;
// For checks only (the self-test, the dev page): x > 0 replaces the stable step by x for even
// texels and y for odd ones; z > 0 makes every particle kicked a waker. Zero in the app.
uniform vec3 u_test;
layout(location = 0) out vec4 o_kick0;
layout(location = 1) out vec4 o_kick1;
${BLOCK_FUNCTIONS}
void main() {
  ivec2 tc = ivec2(gl_FragCoord.xy);
  vec4 pa = texelFetch(u_pos, tc, 0);
  vec4 k0 = texelFetch(u_kick0, tc, 0);
  vec4 k1 = texelFetch(u_kick1, tc, 0);
  vec4 own = texelFetch(u_list, tc, 0);
  if (!(pa.w > 0.0) || own.y < 0.0) {
    o_kick0 = k0;
    o_kick1 = k1;
    return;
  }
  int s = int(own.w);
  int base = int(own.y) << s;
  float shortest = BLOCK_BIG;
  float longest = 0.0;
  for (int k = 0; k < BLOCK_SPLIT_MAX; k++) {
    if (k >= (1 << s)) break;
    vec4 e = texelFetch(u_extra, sphTexel(base + k), 0);
    shortest = min(shortest, e.z);
    longest = max(longest, e.w);
  }
  float stable = texelFetch(u_aux, tc, 0).x;
  if (u_test.x > 0.0) stable = (sphIndex() & 1) == 0 ? u_test.x : u_test.y;
  float step = blockStep(stable, k1.y, u_end, u_floorNext, u_top, ${f(BLOCK_LIMIT)} * shortest);
  bool wakes = longest > ${f(BLOCK_LIMIT)} * step || step < k1.y || u_test.z > 0.0;
  o_kick0 = texelFetch(u_vel, tc, 0);
  o_kick1 = vec4(u_end - u_rebase, step, step, wakes ? ${f(WAKER)} : ${f(NOT_WOKEN)});
}
`;

/**
 * 10. The wake (Saitoh and Makino 2009, section 2: a particle, when integrated, sends its new step
 * to its neighbours, and one whose step is more than BLOCK_LIMIT times longer shortens it): each
 * particle looks at the wakers (the list of pass 4 made again in mode 1) and, when one inside
 * either kernel has a step more than BLOCK_LIMIT times shorter than its own, cuts its step to end
 * at blockWakeEnd. A particle not kicked at this tick has its drift corrected at the start of the
 * next substep (w = u_end; z keeps the step its drift used, also when an earlier round woke it).
 * Rev 5 (review finding 5): a particle kicked at this tick is cut too (its new step starts now, so
 * it stays a power of two) and becomes a waker for the next round; the pass runs BLOCK_WAKE_ROUNDS
 * times, also at the end of a block (u_end and u_kicked are then 0, the rebased start).
 */
export const BLOCK_WAKE_FRAG = `${HEAD}
${SPH_COMMON}
uniform highp sampler2D u_pos;
uniform highp sampler2D u_kick0;
uniform highp sampler2D u_kick1;
uniform highp sampler2D u_wakers;
uniform float u_end;
uniform float u_kicked;
layout(location = 0) out vec4 o_kick0;
layout(location = 1) out vec4 o_kick1;
${BLOCK_FUNCTIONS}
void main() {
  ivec2 tc = ivec2(gl_FragCoord.xy);
  int ia = sphIndex();
  vec4 pa = texelFetch(u_pos, tc, 0);
  vec4 k1 = texelFetch(u_kick1, tc, 0);
  o_kick0 = texelFetch(u_kick0, tc, 0);
  o_kick1 = k1;
  if (!(pa.w > 0.0)) return;
  int total = int(texelFetch(u_wakers, ivec2(0, 0), 0).z);
  float nearest = BLOCK_BIG;
  for (int j = 0; j < SPH_N; j++) {
    if (j >= total) break;
    int i = int(texelFetch(u_wakers, sphTexel(j), 0).x);
    if (i == ia) continue;
    ivec2 tb = sphTexel(i);
    vec4 pb = texelFetch(u_pos, tb, 0);
    vec3 d = pa.xyz - pb.xyz;
    float reach = 2.0 * max(pa.w, pb.w);
    if (dot(d, d) < reach * reach) nearest = min(nearest, texelFetch(u_kick1, tb, 0).y);
  }
  if (!(nearest < BLOCK_BIG)) return;
  float wake = blockWakeEnd(k1.x, k1.y, u_end, nearest);
  if (!(wake < k1.x + k1.y)) return;
  if (k1.x == u_kicked) o_kick1 = vec4(k1.x, wake - k1.x, wake - k1.x, ${f(WAKER)});
  else o_kick1 = vec4(k1.x, wake - k1.x, k1.w == u_end ? k1.z : k1.y, u_end);
}
`;

/** The kick state of a block that starts now: every live particle starts a step of u_floorNext with its present velocity and energy. */
export const BLOCK_INIT_FRAG = `${HEAD}
uniform highp sampler2D u_vel;
uniform float u_floorNext;
layout(location = 0) out vec4 o_kick0;
layout(location = 1) out vec4 o_kick1;

void main() {
  ivec2 tc = ivec2(gl_FragCoord.xy);
  o_kick0 = texelFetch(u_vel, tc, 0);
  o_kick1 = vec4(0.0, u_floorNext, u_floorNext, -1.0);
}
`;

/** The self-test of blockStep and blockWakeEnd against blocks.ts: one case per texel of inputs (dtCrit, previous, at, floor), (top, limit, start, step), (neighbourStep). */
export const BLOCK_SELF_TEST = `#version 300 es
precision highp float;
precision highp int;
#include <selftest>
#define SPH_N 16384
out vec4 o_result;
${BLOCK_FUNCTIONS}
void main() {
  vec4 a = selfTestInput(0);
  vec4 b = selfTestInput(1);
  vec4 c = selfTestInput(2);
  o_result = vec4(blockStep(a.x, a.y, a.z, a.w, b.x, b.y), blockWakeEnd(b.z, b.w, a.z, c.x), float(blockSplitLog2(int(c.y))), 0.0);
}
`;
