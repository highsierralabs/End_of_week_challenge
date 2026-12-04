// A stand-in for the lens stage, used only by dev/bodies.html (plan T16): a black ball the size
// of a hole's shadow, a flat glowing ring for its disk and a dark speckled sky, all seen along
// straight lines, written with the distance of whatever was hit. It lets the bodies, trails and
// overlays be checked against a depth buffer before the real lens layer (T04) exists.
//
// The one thing to know before changing anything: nothing here is physics and nothing in the
// app imports it. It lives in this folder because shader text must be in a *.glsl.ts file and
// plan T16 owns no such path under dev/. Its second output follows the lens stage's contract:
// the coordinate distance of the first opaque hit in render units, or the sky's distance.
import { LENS_SKY_DISTANCE } from '../pipeline/index';

const f = (x: number): string => {
  const text = x.toExponential();
  return text.includes('.') ? text : text.replace('e', '.0e');
};

export const DEV_LENS_FRAG = `#version 300 es
precision highp float;
precision highp int;

// The camera relative to the hole, render units, and the camera's directions.
uniform vec3 u_camera;
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_fwd;
uniform vec2 u_tan;
// The disk's normal; its inner and outer radius and whether it is there (z).
uniform vec3 u_axis;
uniform vec3 u_disk;
// Radius of the black ball; 0 for none.
uniform float u_shadow;
// Brightness of the speckled sky; 0 for a black one.
uniform float u_sky;

in vec2 v_uv;
layout(location = 0) out vec4 o_color;
layout(location = 1) out vec4 o_distance;

float speckle(vec3 d) {
  ivec3 p = ivec3(floor(d * 90.0));
  uint h = uint(p.x) * 0x8da6b343u ^ uint(p.y) * 0xd8163841u ^ uint(p.z) * 0xcb1ab31fu;
  h ^= h >> 13;
  h *= 0x5bd1e995u;
  h ^= h >> 15;
  return (h & 1023u) == 0u ? 0.6 : 0.0;
}

void main() {
  vec2 ndc = v_uv * 2.0 - 1.0;
  vec3 dir = normalize(u_fwd + ndc.x * u_tan.x * u_right + ndc.y * u_tan.y * u_up);
  float best = ${f(LENS_SKY_DISTANCE)};
  vec3 colour = vec3(0.004, 0.005, 0.009) * u_sky + vec3(speckle(dir)) * u_sky;

  if (u_shadow > 0.0) {
    float b = dot(dir, u_camera);
    float disc = b * b - (dot(u_camera, u_camera) - u_shadow * u_shadow);
    if (disc > 0.0) {
      float t = -b - sqrt(disc);
      if (t > 0.0) {
        best = t;
        colour = vec3(0.0);
      }
    }
  }
  float fall = dot(dir, u_axis);
  if (u_disk.z > 0.5 && abs(fall) > 1.0e-6) {
    float t = -dot(u_camera, u_axis) / fall;
    if (t > 0.0 && t < best) {
      float r = length(u_camera + dir * t);
      if (r > u_disk.x && r < u_disk.y) {
        best = t;
        float glow = pow(u_disk.x / r, 2.0);
        colour = vec3(2.4, 1.5, 0.8) * (0.15 + glow);
      }
    }
  }
  o_color = vec4(colour, 1.0);
  o_distance = vec4(best, 0.0, 0.0, 1.0);
}
`;
