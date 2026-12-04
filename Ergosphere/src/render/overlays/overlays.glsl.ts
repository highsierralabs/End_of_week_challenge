// Shaders of the science overlays (plan T16): dashed lines of a fixed width in pixels, drawn as
// one quad per screen segment, and the translucent shell of the ergosphere.
//
// The one thing to know before changing anything: these draw after tone mapping, straight onto
// the finished 8-bit picture, so their colours are the theme's sRGB values as they are and no
// exposure, bloom or tone curve touches them. Nothing here may read or write HDR radiance. The
// line segments arrive already projected, in device pixels (lines.ts); the shell arrives as a
// shape in the hole's own frame with the hole's place relative to the camera as a uniform.
import { DASH_SLOTS } from './lines';

/** Dash styles the table has room for: solid, and one per entry of the kit's overlay palette. */
export const DASH_STYLES = 8;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** Vertex shader of the lines, drawn as instanced quads: one per screen segment. */
export const LINE_VERT = `${HEAD}
#include <quad>

// The two ends in device pixels from the bottom left.
in vec4 a_seg;
// Running length at the two ends (pixels) and opacity at the two ends.
in vec4 a_run;
// Colour and dash style.
in vec4 a_look;
// Half the width in pixels.
in float a_wide;

uniform vec2 u_viewport;

out float v_across;
out float v_run;
out float v_alpha;
flat out vec4 v_look;
flat out float v_half;

void main() {
  vec2 s0 = a_seg.xy;
  vec2 s1 = a_seg.zw;
  vec2 along = s1 - s0;
  float len = length(along);
  vec2 dir = len > 1.0e-6 ? along / len : vec2(1.0, 0.0);
  vec2 side = vec2(-dir.y, dir.x);
  vec2 corner = quadCorner();
  float t = corner.x * 0.5 + 0.5;
  // The quad ends exactly at the segment's ends, so that neighbours along a polyline neither
  // overlap (a dot of double opacity at every joint) nor leave a gap.
  float reach = a_wide + 1.0;
  vec2 px = mix(s0, s1, t) + side * (corner.y * reach);
  v_across = corner.y * reach;
  v_run = mix(a_run.x, a_run.y, t);
  v_alpha = mix(a_run.z, a_run.w, t);
  v_look = a_look;
  v_half = a_wide;
  gl_Position = vec4(px / max(u_viewport, vec2(1.0)) * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** Fragment shader of the lines: width and dashes softened over one pixel; plain alpha, not premultiplied. */
export const LINE_FRAG = `${HEAD}
// Per style: six running edges of the pattern in pixels, its period (0 for a solid line), one spare.
uniform float u_dash[${String(DASH_STYLES * DASH_SLOTS)}];

in float v_across;
in float v_run;
in float v_alpha;
flat in vec4 v_look;
flat in float v_half;

out vec4 o_color;

// 1 on a dash, 0 in a gap, softened over a pixel at each end. Twin of dashCover in lines.ts.
float dashCover(float run, int style) {
  int o = style * ${String(DASH_SLOTS)};
  float period = u_dash[o + 6];
  if (!(period > 0.0)) return 1.0;
  float m = run - period * floor(run / period);
  float cover = 0.0;
  for (int i = 0; i < 3; i++) {
    float start = 0.0;
    if (i > 0) start = u_dash[o + 2 * i - 1];
    float end = u_dash[o + 2 * i];
    if (!(end > start)) continue;
    cover = max(cover, clamp(min(m - start, end - m) + 0.5, 0.0, 1.0));
    cover = max(cover, clamp(min(m - period - start, end - (m - period)) + 0.5, 0.0, 1.0));
  }
  return cover;
}

void main() {
  int style = clamp(int(v_look.w + 0.5), 0, ${String(DASH_STYLES - 1)});
  float cover = clamp(v_half + 0.5 - abs(v_across), 0.0, 1.0) * dashCover(v_run, style);
  float a = clamp(cover * v_alpha, 0.0, 1.0);
  if (a < 0.003) discard;
  o_color = vec4(v_look.rgb, a);
}
`;

/**
 * Vertex shader of a translucent shell: a shape in the hole's own frame and in units of its
 * mass, placed by the hole's position relative to the camera, its axes and its mass (all in
 * render units, worked out in Float64 on the CPU).
 */
export const SHELL_VERT = `${HEAD}
in vec3 a_pos;
in vec3 a_nrm;

// The hole relative to the camera, render units.
uniform vec3 u_center;
// The hole's own axes in the scene's axes, and its mass in render units.
uniform vec3 u_ex;
uniform vec3 u_ey;
uniform vec3 u_ez;
uniform float u_scale;
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_fwd;
uniform vec2 u_tan;

out vec3 v_rel;
out vec3 v_nrm;

void main() {
  vec3 local = a_pos * u_scale;
  vec3 p = u_center + u_ex * local.x + u_ey * local.y + u_ez * local.z;
  v_rel = p;
  v_nrm = u_ex * a_nrm.x + u_ey * a_nrm.y + u_ez * a_nrm.z;
  gl_Position = vec4(dot(p, u_right) / u_tan.x, dot(p, u_up) / u_tan.y, 0.0, dot(p, u_fwd));
}
`;

/** Fragment shader of a translucent shell: faint face-on, stronger where the surface turns away, so the shape reads. */
export const SHELL_FRAG = `${HEAD}
uniform vec3 u_colour;
uniform float u_opacity;

in vec3 v_rel;
in vec3 v_nrm;

out vec4 o_color;

void main() {
  float d2 = max(dot(v_rel, v_rel), 1.0e-30);
  float n2 = max(dot(v_nrm, v_nrm), 1.0e-30);
  float facing = abs(dot(v_rel, v_nrm)) * inversesqrt(d2 * n2);
  float rim = 1.0 - clamp(facing, 0.0, 1.0);
  o_color = vec4(u_colour, u_opacity * (0.35 + 1.4 * rim * rim));
}
`;
