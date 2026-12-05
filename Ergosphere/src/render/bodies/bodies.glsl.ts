// Shaders of the rasterized bodies and their trails (plan T16): a camera-facing quad per body
// with the sphere worked out in the fragment shader, and a screen-space quad per trail segment.
// Also the two chunks that say what a star's and a planet's surface look like, for the lens
// stage (T04) to include, so a body handed between the two layers does not change.
//
// The one thing to know before changing anything: every position a shader here sees is relative
// to the CAMERA, in render units, subtracted in Float64 on the CPU (view.ts). The sphere is
// intersected in the billboard's own plane coordinates and never as "b squared minus c" from
// the camera, because for a planet a million radii away that difference has no digits left in
// Float32. Constants are written from appearance.ts so GLSL and TypeScript cannot drift.
import { PLANET_AMBIENT, PLANET_LIT_RADIANCE, PLANET_MIN_PX, POINT_BLEND_HI_PX, POINT_BLEND_LO_PX, POINT_SIGMA_PX, PROBE_DOT_PX, STAR_DISC_MEAN, STAR_LIMB_U } from './appearance';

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
 * Chunk <starsurface>: how a star's disc darkens towards its limb and how a star smaller than
 * two pixels turns into a point with the same light. Twins of the functions of the same names
 * in appearance.ts.
 */
export const STAR_SURFACE_CHUNK = `const float STAR_LIMB_U = ${f(STAR_LIMB_U)};
const float STAR_DISC_MEAN = ${f(STAR_DISC_MEAN)};
const float POINT_SIGMA_PX = ${f(POINT_SIGMA_PX)};

// Intensity at the cosine mu of the angle between the line of sight and the surface normal,
// over the intensity at the centre of the disc.
float starLimb(float mu) {
  return 1.0 - STAR_LIMB_U * (1.0 - clamp(mu, 0.0, 1.0));
}

// Share of the star drawn as a resolved disc, for a disc of radius thetaPx pixels.
float starDiscShare(float thetaPx) {
  return smoothstep(${f(POINT_BLEND_LO_PX)}, ${f(POINT_BLEND_HI_PX)}, thetaPx);
}

// Peak of the point that replaces the disc, over the radiance at the disc's centre.
float starPointPeak(float thetaPx) {
  return STAR_DISC_MEAN * thetaPx * thetaPx / (2.0 * POINT_SIGMA_PX * POINT_SIGMA_PX);
}
`;

/**
 * Chunk <planetsurface>: the pattern on a planet (bands round an axis for a giant, a mottled
 * surface for a small one, both from an integer hash so every GPU draws the same planet) and
 * its shading by one distant light. `n` is the unit surface normal in the scene's axes.
 */
export const PLANET_SURFACE_CHUNK = `const float PLANET_LIT_RADIANCE = ${f(PLANET_LIT_RADIANCE)};
const float PLANET_AMBIENT = ${f(PLANET_AMBIENT)};

float planetHash(ivec3 p) {
  uint h = uint(p.x) * 0x8da6b343u ^ uint(p.y) * 0xd8163841u ^ uint(p.z) * 0xcb1ab31fu;
  h ^= h >> 13;
  h *= 0x5bd1e995u;
  h ^= h >> 15;
  return float(h & 0xffffu) / 65535.0;
}

// Smooth noise, 0 to 1, of a point within a few tens of units of the origin.
float planetNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 t = x - i;
  t = t * t * (3.0 - 2.0 * t);
  ivec3 p = ivec3(i);
  float a = mix(planetHash(p), planetHash(p + ivec3(1, 0, 0)), t.x);
  float b = mix(planetHash(p + ivec3(0, 1, 0)), planetHash(p + ivec3(1, 1, 0)), t.x);
  float c = mix(planetHash(p + ivec3(0, 0, 1)), planetHash(p + ivec3(1, 0, 1)), t.x);
  float d = mix(planetHash(p + ivec3(0, 1, 1)), planetHash(p + ivec3(1, 1, 1)), t.x);
  return mix(mix(a, b, t.y), mix(c, d, t.y), t.z);
}

// What the albedo colour is multiplied by at the normal n. seed is 0 to 1; banded is 0 or 1.
vec3 planetPattern(vec3 n, vec3 axis, float seed, float banded) {
  vec3 shift = vec3(seed * 37.0, seed * 91.0, seed * 53.0);
  if (banded > 0.5) {
    float lat = dot(n, axis);
    float wobble = planetNoise(n * 3.0 + shift) - 0.5;
    float band = 0.5 + 0.5 * sin(lat * (9.0 + 8.0 * seed) + 6.2831853 * seed + 1.6 * wobble);
    float fine = planetNoise(vec3(lat * 40.0, 0.0, 0.0) + shift);
    float level = mix(0.6, 1.08, smoothstep(0.15, 0.85, band)) * mix(0.93, 1.05, fine);
    return level * mix(vec3(1.0, 0.94, 0.86), vec3(1.0), band);
  }
  float m = 0.6 * planetNoise(n * 2.3 + shift) + 0.3 * planetNoise(n * 6.1 + shift) + 0.1 * planetNoise(n * 15.0 + shift);
  return vec3(mix(0.5, 1.12, smoothstep(0.25, 0.75, m)));
}

// Radiance of the surface: albedo under one distant light of the given colour from the unit
// direction toLight, with a little light left on the dark side. lit is 0 to 1.
vec3 planetShade(vec3 albedo, vec3 n, vec3 toLight, vec3 lightColour, float lit) {
  float lambert = max(dot(n, toLight), 0.0) * lit;
  return albedo * lightColour * (PLANET_LIT_RADIANCE * (PLANET_AMBIENT + (1.0 - PLANET_AMBIENT) * lambert));
}
`;

/** Kinds as the shader numbers them (the instance's a_look.x). */
export const BODY_KIND_CODE = { star: 0, planet: 1, probe: 2, cloud: 3 } as const;

/**
 * Vertex shader of the bodies, drawn as instanced quads. Each quad lies in the plane through
 * the body's centre that faces the camera and covers the cone of lines of sight that touch the
 * sphere, or a few pixels when the sphere is smaller than that.
 */
export const BODY_VERT = `${HEAD}
#include <quad>

// Centre relative to the camera (render units) and radius.
in vec4 a_center;
// kind (0 star, 1 planet, 2 probe, 3 cloud), pattern seed, banded, unused.
in vec4 a_look;
// Star: radiance at the disc's centre. Planet: albedo. Probe and cloud: radiance.
in vec4 a_color;
// Unit direction to the light in the scene's axes, and how much of it there is.
in vec4 a_light;
// Axis of a planet's bands.
in vec4 a_axis;
// Colour of the light.
in vec4 a_tint;

uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_fwd;
uniform vec2 u_tan;
// Device pixels per radian at the centre of the picture.
uniform float u_focal;

out vec2 v_q;
flat out vec4 v_center;
flat out vec3 v_e1;
flat out vec3 v_e2;
flat out vec4 v_look;
flat out vec4 v_color;
flat out vec4 v_light;
flat out vec4 v_axis;
flat out vec4 v_tint;
// Radius, in the quad's plane, of the cone of lines of sight that touch the sphere.
flat out float v_plane;

void main() {
  vec3 c = a_center.xyz;
  float radius = max(a_center.w, 0.0);
  float d = length(c);
  v_center = vec4(c, radius);
  v_look = a_look;
  v_color = a_color;
  v_light = a_light;
  v_axis = a_axis;
  v_tint = a_tint;
  v_q = vec2(0.0);
  v_e1 = vec3(1.0, 0.0, 0.0);
  v_e2 = vec3(0.0, 1.0, 0.0);
  v_plane = 0.0;
  // A camera inside the body, or a body at the camera: nothing to draw. The vertex goes
  // outside the clip volume.
  if (!(d > radius * 1.0005) || !(d > 0.0)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 n = c / d;
  float s = radius / d;
  // 1 - s * s is at least 1e-3 here; the cone is capped at 89 degrees for a camera skimming the surface.
  float plane = d * min(s * inversesqrt(max(1.0 - s * s, 1.0e-6)), 50.0);
  // One pixel at the centre of the picture, measured in the quad's plane. Away from the centre
  // a pixel covers less, so this is never too small.
  float pixel = d / max(u_focal, 1.0e-6);
  float least = a_look.x < 0.5 ? ${f(3.6 * POINT_SIGMA_PX)} : (a_look.x < 1.5 || a_look.x > 2.5 ? ${f(PLANET_MIN_PX)} : ${f(2.5 * PROBE_DOT_PX)});
  float size = max(plane, least * pixel) + 2.0 * pixel;

  vec3 e1 = cross(u_up, n);
  if (dot(e1, e1) < 1.0e-6) e1 = cross(n, u_right);
  e1 = normalize(e1);
  vec3 e2 = cross(n, e1);
  vec2 corner = quadCorner() * size;
  vec3 p = c + e1 * corner.x + e2 * corner.y;

  v_q = corner;
  v_e1 = e1;
  v_e2 = e2;
  v_plane = plane;
  // Depth comes from gl_FragDepth; z = 0 keeps every point in front of the camera inside the clip volume.
  gl_Position = vec4(dot(p, u_right) / u_tan.x, dot(p, u_up) / u_tan.y, 0.0, dot(p, u_fwd));
}
`;

/** Fragment shader of the bodies. Output is premultiplied; depth is the scene stage's logarithmic depth. */
export const BODY_FRAG = `${HEAD}
#include <scenedepth>
#include <hdrsafe>
#include <starsurface>
#include <planetsurface>

in vec2 v_q;
flat in vec4 v_center;
flat in vec3 v_e1;
flat in vec3 v_e2;
flat in vec4 v_look;
flat in vec4 v_color;
flat in vec4 v_light;
flat in vec4 v_axis;
flat in vec4 v_tint;
flat in float v_plane;

out vec4 o_color;

void main() {
  vec3 c = v_center.xyz;
  float radius = v_center.w;
  float d = length(c);
  float kind = v_look.x;
  float r = length(v_q);
  // Length, in the quad's plane, of one pixel here.
  vec2 dx = dFdx(v_q);
  vec2 dy = dFdy(v_q);
  float pix = max(sqrt(0.5 * (dot(dx, dx) + dot(dy, dy))), 1.0e-30);
  float thetaPx = v_plane / pix;
  float rpx = r / pix;

  vec3 rgb = vec3(0.0);
  float alpha = 0.0;
  float dist = d;

  if (kind > 1.5 && kind < 2.5) {
    // A probe: a dot of fixed size in pixels, added to the picture.
    float sigma = ${f(PROBE_DOT_PX / 2)};
    rgb = v_color.rgb * exp(-min(rpx * rpx / (2.0 * sigma * sigma), 60.0));
  } else {
    // The sphere, magnified where it would be smaller than the least size (never for a star).
    float least = kind < 0.5 ? 0.0 : ${f(PLANET_MIN_PX)} * pix;
    float drawn = max(v_plane, least);
    vec2 q = v_q * (v_plane / max(drawn, 1.0e-30));
    float rq = length(q);
    float inv = inversesqrt(max(d * d + rq * rq, 1.0e-30));
    // Distance from the centre to this fragment's line of sight, and its cosine at the surface.
    float h = rq * d * inv;
    float inside = max(radius * radius - h * h, 0.0);
    float mu = sqrt(inside) / max(radius, 1.0e-30);
    float cover = clamp((drawn - r) / pix + 0.5, 0.0, 1.0);
    // The point of the surface that is seen, relative to the centre, built from small terms only.
    vec3 off = v_e1 * q.x + v_e2 * q.y;
    vec3 dir = (c + off) * inv;
    vec3 normal = off * (d * d * inv * inv) - (c / d) * (rq * rq * d * inv * inv) - dir * sqrt(inside);
    normal = normal * inversesqrt(max(dot(normal, normal), 1.0e-30));
    dist = max(d * d * inv - sqrt(inside), 0.0);

    if (kind < 0.5) {
      float share = starDiscShare(thetaPx);
      float point = starPointPeak(thetaPx) * exp(-min(rpx * rpx / (2.0 * POINT_SIGMA_PX * POINT_SIGMA_PX), 60.0));
      rgb = v_color.rgb * (share * starLimb(mu) * cover + (1.0 - share) * point);
      alpha = share * cover;
    } else if (kind < 1.5) {
      vec3 albedo = v_color.rgb * planetPattern(normal, v_axis.xyz, v_look.y, v_look.z);
      rgb = planetShade(albedo, normal, v_light.xyz, v_tint.rgb, v_light.w) * cover;
      alpha = cover;
    } else {
      // A cloud that has not been turned into gas: a dim ball with a soft edge.
      float soft = cover * mu * sqrt(mu) * 0.85;
      rgb = v_color.rgb * soft;
      alpha = soft;
    }
  }

  if (alpha < 0.002 && max(rgb.r, max(rgb.g, rgb.b)) < 1.0e-5) discard;
  o_color = vec4(hdrSafe(rgb), clamp(alpha, 0.0, 1.0));
  gl_FragDepth = sceneDepth(dist);
}
`;

/**
 * Vertex shader of the trails, drawn as instanced quads: one per segment, a few pixels wide on
 * screen whatever its distance. A segment that crosses the plane of the camera is cut there.
 */
export const TRAIL_VERT = `${HEAD}
#include <quad>

// The two ends relative to the camera (render units), each with its opacity in w.
in vec4 a_p0;
in vec4 a_p1;
// Radiance of the line and half its width in pixels.
in vec4 a_tint;

uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_fwd;
uniform vec2 u_tan;
uniform vec2 u_viewport;

out float v_across;
out float v_alpha;
out float v_invDist;
flat out vec4 v_tint;

vec2 toPixels(vec3 p, float w) {
  return (vec2(dot(p, u_right) / u_tan.x, dot(p, u_up) / u_tan.y) / w * 0.5 + 0.5) * u_viewport;
}

void main() {
  vec3 p0 = a_p0.xyz;
  vec3 p1 = a_p1.xyz;
  float a0 = a_p0.w;
  float a1 = a_p1.w;
  float w0 = dot(p0, u_fwd);
  float w1 = dot(p1, u_fwd);
  float near = max(max(length(p0), length(p1)) * 1.0e-3, 1.0e-30);
  v_tint = a_tint;
  v_across = 0.0;
  v_alpha = 0.0;
  v_invDist = 1.0;
  if (!(w0 > near) && !(w1 > near)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // w0 and w1 lie on opposite sides of near in the two branches, so the divisions are safe.
  if (w0 < near) {
    float t = (near - w0) / (w1 - w0);
    p0 = mix(p0, p1, t);
    a0 = mix(a0, a1, t);
    w0 = near;
  } else if (w1 < near) {
    float t = (near - w1) / (w0 - w1);
    p1 = mix(p1, p0, t);
    a1 = mix(a1, a0, t);
    w1 = near;
  }
  vec2 s0 = toPixels(p0, w0);
  vec2 s1 = toPixels(p1, w1);
  vec2 along = s1 - s0;
  float len = length(along);
  vec2 dir = len > 1.0e-6 ? along / len : vec2(1.0, 0.0);
  vec2 side = vec2(-dir.y, dir.x);
  vec2 corner = quadCorner();
  float t = corner.x * 0.5 + 0.5;
  float reach = a_tint.w + 1.0;
  vec2 px = mix(s0, s1, t) + side * (corner.y * reach);
  v_across = corner.y * reach;
  v_alpha = mix(a0, a1, t);
  v_invDist = 1.0 / max(mix(length(p0), length(p1), t), 1.0e-30);
  gl_Position = vec4(px / u_viewport * 2.0 - 1.0, 0.0, 1.0);
}
`;

/**
 * Fragment shader of the trails: premultiplied, low radiance, depth tested but written by nobody.
 * Rev 7: against the lens pass's hit distance it fades out over `u_fade` (render units) either
 * side of the surface instead of being cut there: a hole's shadow is a sphere to what is drawn
 * flat (plan T04 Rev 9), and the nested rings of an inspiral cut sharply at it outlined the shadow
 * with stair-steps (visitor QA, GW150914). The depth written is moved nearer by the same amount, so
 * the depth test only removes what has already faded.
 */
export const TRAIL_FRAG = `${HEAD}
#include <scenedepth>
#include <hdrsafe>

in float v_across;
in float v_alpha;
in float v_invDist;
flat in vec4 v_tint;

uniform highp sampler2D u_lensDistance;
uniform vec2 u_viewport;
uniform float u_fade;

out vec4 o_color;

void main() {
  float cover = clamp(v_tint.w + 0.5 - abs(v_across), 0.0, 1.0);
  float a = clamp(cover * v_alpha, 0.0, 1.0);
  float dist = 1.0 / max(v_invDist, 1.0e-30);
  float fade = max(u_fade, 0.0);
  if (fade > 0.0) {
    // Polish rev (2026-12-05): the distance target is the size of the target drawn into, so the
    // fragment's own texel is read; scaling by u_viewport (a tiled photo's whole size) did not.
    ivec2 size = textureSize(u_lensDistance, 0);
    ivec2 at = clamp(ivec2(gl_FragCoord.xy), ivec2(0), size - 1);
    // The full-size distance stores sky as 0; lensDistanceSafe (scenedepth chunk) reads it back.
    float surface = lensDistanceSafe(texelFetch(u_lensDistance, at, 0).x);
    // Written out, not smoothstep: for sky the surface is so far that surface - fade and
    // surface + fade are the same float, and smoothstep is undefined for equal edges.
    float t = clamp((dist - surface + fade) / (2.0 * fade), 0.0, 1.0);
    a *= 1.0 - t * t * (3.0 - 2.0 * t);
  }
  if (a < 0.002) discard;
  o_color = vec4(hdrSafe(v_tint.rgb * a), a);
  gl_FragDepth = sceneDepth(max(dist - fade, 0.0));
}
`;
