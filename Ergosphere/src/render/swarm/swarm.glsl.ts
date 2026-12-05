// Shaders of the swarm (plan T33): the pass that carries every test particle through one frame,
// and the points that draw them. The step's functions `swarmBodyAt`, `swarmAccel` and
// `swarmStepSize` are the GLSL twins of the functions of the same names in
// src/swarm/integrate.ts, the same arithmetic in Float32; the dev page (dev/swarm.ts) compares
// the two on the GPU.
//
// The one thing to know before changing anything: positions here are relative to the swarm's
// anchor where it is at the END of the frame, in the swarm's unit L, never scene coordinates;
// times run from -span to 0 in units of L / c. A hole's and a body's velocities at the two
// snapshots arrive already multiplied by the span, and the difference of their two positions
// arrives already formed, both in Float64 on the CPU (pack.ts), so the Hermite path loses no
// digits to cancellation. A GPGPU pass writes every output and never discards.
import { LENSMAP_MIN_RADIUS_M } from '../../physics/kerr/lensmap';
import { SWARM_ETA, SWARM_MAX_BODIES, SWARM_MAX_HOLES, SWARM_SUBSTEP_BOUND } from '../../swarm/integrate';
import { LENS_FULL_RADIUS_M, LENS_REACH_M } from '../bodies/apparent';

/** Particles per texture row. */
export const SWARM_TEX_WIDTH = 256;
/** Populations a swarm may have (looks in the uniform array). */
export const SWARM_MAX_POPULATIONS = 8;

const f = (x: number): string => {
  const text = x.toExponential();
  return text.includes('.') ? text : text.replace('e', '.0e');
};

/**
 * The step pass. Attachment 0: position (L) and the population code (0 = swallowed, 1 + the
 * population's index otherwise). Attachment 1: velocity (c) and the particle's lag behind the
 * frame's end (L / c, at most 0).
 */
export const SWARM_STEP_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <kerr>

#define SWARM_MAX_HOLES ${SWARM_MAX_HOLES}
#define SWARM_MAX_BODIES ${SWARM_MAX_BODIES}
#define SWARM_SUBSTEP_BOUND ${SWARM_SUBSTEP_BOUND}

uniform highp sampler2D u_pos;
uniform highp sampler2D u_vel;
// How far the anchor moved since the particles were written (L).
uniform vec3 u_shift;
// The frame's length and its inverse (L / c); a frame of no length is never stepped.
uniform float u_span;
uniform float u_invSpan;
uniform int u_maxSub;
uniform float u_eta;

uniform int u_holeCount;
uniform vec3 u_hP0[SWARM_MAX_HOLES];
uniform vec3 u_hD[SWARM_MAX_HOLES];
uniform vec3 u_hV0[SWARM_MAX_HOLES];
uniform vec3 u_hV1[SWARM_MAX_HOLES];
// Mass, spin length and horizon radius (L).
uniform vec3 u_hMass[SWARM_MAX_HOLES];
uniform mat3 u_hRot[SWARM_MAX_HOLES];

uniform int u_bodyCount;
uniform vec3 u_bP0[SWARM_MAX_BODIES];
uniform vec3 u_bD[SWARM_MAX_BODIES];
uniform vec3 u_bV0[SWARM_MAX_BODIES];
uniform vec3 u_bV1[SWARM_MAX_BODIES];
// Mass and radius (L).
uniform vec2 u_bMass[SWARM_MAX_BODIES];

layout(location = 0) out vec4 o_pos;
layout(location = 1) out vec4 o_vel;

// Twin of integrate.ts swarmBodyAt, with v0s = span v0 and v1s = span v1.
void swarmBodyAt(vec3 p0, vec3 d, vec3 v0s, vec3 v1s, float tau, out vec3 pos, out vec3 vel) {
  float s = (tau + u_span) * u_invSpan;
  if (s <= 0.0) {
    pos = p0 + v0s * s;
    vel = v0s * u_invSpan;
    return;
  }
  float t = min(s, 1.0);
  float t2 = t * t;
  float t3 = t2 * t;
  float h01 = -2.0 * t3 + 3.0 * t2;
  float h10 = t3 - 2.0 * t2 + t;
  float h11 = t3 - t2;
  pos = p0 + h01 * d + h10 * v0s + h11 * v1s;
  vel = (6.0 * t * (1.0 - t) * d + (3.0 * t2 - 4.0 * t + 1.0) * v0s + (3.0 * t2 - 2.0 * t) * v1s) * u_invSpan;
}

// Twin of integrate.ts swarmAccel. False: swallowed by a hole or a body.
bool swarmAccel(vec3 x, vec3 v, float tau, out vec3 acc) {
  acc = vec3(0.0);
  for (int k = 0; k < SWARM_MAX_HOLES; k++) {
    if (k >= u_holeCount) break;
    vec3 m = u_hMass[k];
    if (!(m.x > 0.0)) continue;
    vec3 bp;
    vec3 bv;
    swarmBodyAt(u_hP0[k], u_hD[k], u_hV0[k], u_hV1[k], tau, bp, bv);
    mat3 R = u_hRot[k];
    vec3 rel = R * (x - bp);
    if (!(ksRadius(rel, m.y) > m.z)) return false;
    // A vector times a matrix is the transpose applied: back to the scene's axes.
    acc += geodesicAccel(rel, R * (v - bv), m.x, m.y) * R;
  }
  for (int k = 0; k < SWARM_MAX_BODIES; k++) {
    if (k >= u_bodyCount) break;
    vec2 m = u_bMass[k];
    if (!(m.x > 0.0)) continue;
    vec3 bp;
    vec3 bv;
    swarmBodyAt(u_bP0[k], u_bD[k], u_bV0[k], u_bV1[k], tau, bp, bv);
    vec3 dx = x - bp;
    float d = length(dx);
    if (!(d > m.y)) return false;
    acc -= (m.x / (d * d * d)) * dx;
  }
  return !(isnan(acc.x + acc.y + acc.z) || isinf(acc.x + acc.y + acc.z));
}

// Twin of integrate.ts swarmStepSize.
float swarmStepSize(vec3 x, vec3 v, float tau) {
  float h = 3.0e38;
  for (int k = 0; k < SWARM_MAX_HOLES; k++) {
    if (k >= u_holeCount) break;
    vec3 m = u_hMass[k];
    if (!(m.x > 0.0)) continue;
    vec3 bp;
    vec3 bv;
    swarmBodyAt(u_hP0[k], u_hD[k], u_hV0[k], u_hV1[k], tau, bp, bv);
    float r = max(length(x - bp), 2.0 * m.z);
    float w = length(v - bv);
    float t = sqrt(r * r * r / m.x);
    if (w > 0.0) t = min(t, r / w);
    h = min(h, t);
  }
  for (int k = 0; k < SWARM_MAX_BODIES; k++) {
    if (k >= u_bodyCount) break;
    vec2 m = u_bMass[k];
    if (!(m.x > 0.0)) continue;
    vec3 bp;
    vec3 bv;
    swarmBodyAt(u_bP0[k], u_bD[k], u_bV0[k], u_bV1[k], tau, bp, bv);
    float r = max(length(x - bp), m.y);
    float w = length(v - bv);
    float t = sqrt(r * r * r / m.x);
    if (w > 0.0) t = min(t, r / w);
    h = min(h, t);
  }
  return u_eta * h;
}

void main() {
  ivec2 tc = ivec2(gl_FragCoord.xy);
  vec4 p = texelFetch(u_pos, tc, 0);
  vec4 q = texelFetch(u_vel, tc, 0);
  vec3 x = p.xyz - u_shift;
  vec3 v = q.xyz;
  float code = p.w;
  // The particle's own time, relative to the frame's end; a compensated sum keeps small steps
  // from vanishing against a long frame.
  float tau = q.w - u_span;
  float comp = 0.0;
  if (code > 0.5 && tau < 0.0) {
    vec3 acc;
    bool alive = swarmAccel(x, v, tau, acc);
    for (int it = 0; it < SWARM_SUBSTEP_BOUND; it++) {
      if (it >= u_maxSub || !alive || !(tau < 0.0)) break;
      float h = swarmStepSize(x, v, tau);
      if (!(h > 0.0)) h = -tau;
      bool last = h >= -tau * 0.999 || -tau - h < 0.1 * h;
      if (last) h = -tau;
      float hh = 0.5 * h;
      v += hh * acc;
      x += h * v;
      if (last) {
        tau = 0.0;
      } else {
        float y = h - comp;
        float next = tau + y;
        comp = (next - tau) - y;
        tau = next;
      }
      // Twin of integrate.ts swarmAdvance (Rev 3): the closing kick's force is taken at the
      // predicted velocity v0 + h a0, which keeps the step second order where a hole's pull
      // depends on the velocity.
      vec3 vp = v + hh * acc;
      alive = swarmAccel(x, vp, tau, acc);
      v += hh * acc;
    }
    if (!alive || isnan(x.x + x.y + x.z + v.x + v.y + v.z) || isinf(x.x + x.y + x.z + v.x + v.y + v.z)) code = 0.0;
  } else if (code > 0.5) {
    tau = 0.0;
  }
  if (code < 0.5) {
    o_pos = vec4(0.0);
    o_vel = vec4(0.0);
    return;
  }
  o_pos = vec4(x, code);
  o_vel = vec4(v, min(tau, 0.0));
}
`;

/**
 * A copy of the position texture (Rev 3): the engine pins the particles as they are at the
 * instant a photo holds, so that every tile draws them there while the screen steps on.
 */
export const SWARM_COPY_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D u_src;
out vec4 o_copy;

void main() {
  o_copy = texelFetch(u_src, ivec2(gl_FragCoord.xy), 0);
}
`;

/**
 * Chunk <swarmlens>: T16's `lensWeight` (src/render/bodies/apparent.ts), how much of a hole's
 * displacement applies to a point. T23's `gas` chunk holds the same function, but its module
 * imports the fluid's barrel and would pull the fluid into the first load (reported).
 */
export const SWARM_LENS_CHUNK = `// ---- chunk swarmlens (plan T33): twin of T16's lensWeight ----
float lensWeight(vec3 p, vec3 c, float mass) {
  if (!(mass > 0.0)) return 0.0;
  float inner = smoothstep(${f(LENSMAP_MIN_RADIUS_M)} * mass, ${f(LENS_FULL_RADIUS_M)} * mass, length(p));
  if (inner == 0.0) return 0.0;
  vec3 d = p - c;
  float len = length(d);
  if (!(len > 0.0)) return 0.0;
  float b = length(cross(p, d)) / len;
  return inner * (1.0 - smoothstep(${f(0.5 * LENS_REACH_M)} * mass, ${f(LENS_REACH_M)} * mass, b));
}
`;

/** Default step factor as a GLSL literal, for checks. */
export const SWARM_ETA_GLSL = f(SWARM_ETA);

/**
 * The points. Instance i is texel (i mod width, i div width) of the position texture. Each is
 * moved to its first lensed image (T02's `lensmap`, blended in and out by T16's `lensWeight`),
 * placed by the flat camera, and depth-tested at its distance.
 */
export const SWARM_POINT_VERT = `#version 300 es
precision highp float;
precision highp int;

#include <lensmap>
#include <swarmlens>

#define SWARM_MAX_POPULATIONS ${SWARM_MAX_POPULATIONS}

in float a_index;
uniform highp sampler2D u_pos;
uniform int u_texWidth;
// The camera relative to the anchor (L), and render units per L.
uniform vec3 u_cam;
uniform float u_toRender;
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_fwd;
uniform vec2 u_tan;
uniform int u_holeCount;
// Holes relative to the anchor and their masses (L).
uniform vec4 u_hole[4];
// Per population: linear radiance and the point's radius in device pixels.
uniform vec4 u_look[SWARM_MAX_POPULATIONS];

out vec3 v_colour;
flat out float v_dist;

void main() {
  int id = int(a_index + 0.5);
  vec4 p = texelFetch(u_pos, ivec2(id % u_texWidth, id / u_texWidth), 0);
  v_colour = vec3(0.0);
  v_dist = 0.0;
  gl_PointSize = 1.0;
  if (!(p.w > 0.5)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 x = p.xyz;
  vec3 img = x;
  for (int k = 0; k < 4; k++) {
    if (k >= u_holeCount) break;
    vec3 hp = u_hole[k].xyz;
    float m = u_hole[k].w;
    vec3 rel = x - hp;
    vec3 cam = u_cam - hp;
    float w = lensWeight(rel, cam, m);
    if (w > 0.0) {
      vec3 moved = lensmapApparent(rel, cam, m) - rel;
      if (!isnan(moved.x + moved.y + moved.z) && !isinf(moved.x + moved.y + moved.z)) img += w * moved;
    }
  }
  vec3 c = (img - u_cam) * u_toRender;
  float d = length(c);
  float along = dot(c, u_fwd);
  if (!(d > 0.0) || !(along > 1.0e-6 * d)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  int pop = clamp(int(p.w + 0.5) - 1, 0, SWARM_MAX_POPULATIONS - 1);
  vec4 look = u_look[pop];
  // A steady brightness between 0.6 and 1.4 of the population's, from the particle's index, so a
  // swarm is not a uniform haze.
  uint h = uint(id) * 2654435761u;
  h ^= h >> 15;
  float jitter = 0.6 + 0.8 * float(h & 1023u) / 1023.0;
  v_colour = look.rgb * jitter;
  v_dist = d;
  gl_PointSize = max(2.0 * look.w, 1.0);
  gl_Position = vec4(dot(c, u_right) / u_tan.x, dot(c, u_up) / u_tan.y, 0.0, along);
}
`;

/** A soft round point, added into the scene, depth-tested at the particle's distance. */
export const SWARM_POINT_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <scenedepth>
#include <hdrsafe>

in vec3 v_colour;
flat in float v_dist;
out vec4 o_colour;

void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float t = 1.0 - r2;
  o_colour = vec4(hdrSafe(v_colour * (t * t)), 0.0);
  gl_FragDepth = sceneDepth(v_dist);
}
`;
