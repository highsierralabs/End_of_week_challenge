// A synthetic HDR test card and two small helpers, for dev/post.html only: the things the
// pipeline and the post stage must get right, drawn where a measurement can find them. Nothing
// in the app imports this file, so it is not in the published build.
//
// The one thing to know before changing anything: dev/post.ts measures this picture by
// position. The layout constants below are written once, here, and exported as numbers for the
// measurements; the shader text is built from the same numbers.

/** The card's layout, in fractions of the picture (x right, y up) unless a name says pixels. */
export const CARD = {
  /** Dark ramp, linear 0 to `gradientMax` from `x0` to `x1`: banding shows here first. */
  gradient: { x0: 0.05, x1: 0.95, y0: 0.82, y1: 0.94, max: 0.02 },
  /** Three rows of 17 patches, one stop apart from -8 to +8: white, orange, blue. */
  ramp: { x0: 0.05, x1: 0.95, y0: 0.5, y1: 0.77, patches: 17, firstStop: -8 },
  /** A ring bright on one side, like a disk seen nearly edge-on. Centre in fractions; radius in fractions of the height. */
  disk: { cx: 0.275, cy: 0.275, radius: 0.15, inner: 0.35, distance: 10 },
  /** Small, very bright dots on black, for the bloom. Positions in fractions; radius in picture pixels. */
  dots: { y: 0.3, x: [0.7, 0.8, 0.9], radius: 2.5, value: [400, 200, 100] },
  /** Where the bad texels go when asked for. */
  bad: { x0: 0.6, x1: 0.64, y0: 0.14, y1: 0.18 },
  /** Corner markers: squares of `size` picture pixels, `inset` pixels in from each corner. Top left is red, the rest green. */
  marker: { size: 16, inset: 8, value: 0.5 },
  /** Bars drawn by the scene-stage helper, in disk radii from the disk's centre: one in front of the ring, one behind it. */
  bars: { nearX0: -0.75, nearX1: -0.6, farX0: 0.6, farX1: 0.75, halfHeight: 1.4, nearDistance: 5, farDistance: 20 },
  /** The overlay helper's square: an exact colour that exposure must not touch. */
  overlay: { x0: 0.47, x1: 0.53, y0: 0.02, y1: 0.07, color: [64, 128, 191] },
} as const;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const n = (x: number): string => {
  const text = x.toExponential();
  return text.includes('.') ? text : text.replace('e', '.0e');
};

/**
 * The card, as a lens-stage layer draws it: colour at location 0, hit distance at location 1.
 * `u_canvas` is the picture's size in pixels and `u_lens` the lens target's, which is smaller
 * when the lens scale is below one; `u_jitter` is the pipeline's sub-pixel shift. `u_cost`
 * burns GPU time in proportion, to give the adaptive controller something to react to.
 * `u_bad` 1 puts NaN, minus infinity and a negative in a small patch; 2 adds plus infinity.
 */
export const TEST_CARD_FRAG = `${HEAD}
#include <scenedepth>

uniform vec2 u_canvas;
uniform vec2 u_lens;
uniform vec2 u_jitter;
uniform int u_cost;
uniform int u_bad;
uniform highp sampler2D u_badTexels;

layout(location = 0) out vec4 o_color;
layout(location = 1) out vec4 o_distance;

bool inside(vec2 p, vec2 lo, vec2 hi) {
  return p.x >= lo.x && p.x < hi.x && p.y >= lo.y && p.y < hi.y;
}

void main() {
  vec2 uv = (gl_FragCoord.xy + u_jitter) / u_lens;
  vec2 px = uv * u_canvas;
  vec3 c = vec3(0.0);
  float dist = LENS_SKY_DISTANCE;

  // Dark ramp.
  if (inside(uv, vec2(${n(CARD.gradient.x0)}, ${n(CARD.gradient.y0)}), vec2(${n(CARD.gradient.x1)}, ${n(CARD.gradient.y1)}))) {
    c = vec3(${n(CARD.gradient.max)} * (uv.x - ${n(CARD.gradient.x0)}) / ${n(CARD.gradient.x1 - CARD.gradient.x0)});
  }

  // Exposure ramps, one stop per patch.
  if (inside(uv, vec2(${n(CARD.ramp.x0)}, ${n(CARD.ramp.y0)}), vec2(${n(CARD.ramp.x1)}, ${n(CARD.ramp.y1)}))) {
    float fx = (uv.x - ${n(CARD.ramp.x0)}) / ${n(CARD.ramp.x1 - CARD.ramp.x0)} * ${n(CARD.ramp.patches)};
    float fy = (uv.y - ${n(CARD.ramp.y0)}) / ${n(CARD.ramp.y1 - CARD.ramp.y0)} * 3.0;
    float stop = floor(fx) + ${n(CARD.ramp.firstStop)};
    vec3 hue = (fy < 1.0) ? vec3(0.25, 0.45, 1.0) : ((fy < 2.0) ? vec3(1.0, 0.45, 0.1) : vec3(1.0));
    // A thin black line between patches, so that each can be told from its neighbour.
    c = (fract(fx) > 0.06 && fract(fy) > 0.08) ? hue * exp2(stop) : vec3(0.0);
  }

  // The ring: brightness falls outward and is strongly lopsided, colour runs from orange to blue-white.
  vec2 centre = vec2(${n(CARD.disk.cx)}, ${n(CARD.disk.cy)}) * u_canvas;
  float radius = ${n(CARD.disk.radius)} * u_canvas.y;
  vec2 d = px - centre;
  float t = length(d) / radius;
  if (t > ${n(CARD.disk.inner)} && t < 1.0) {
    float cosPhi = d.x / max(length(d), 1.0e-6);
    float g = 1.0 / (1.0 - 0.5 * cosPhi);
    float fall = ${n(CARD.disk.inner)} / t;
    float heat = clamp(g * sqrt(fall) - 0.3, 0.0, 2.0);
    vec3 hue = (heat < 1.0) ? mix(vec3(1.0, 0.3, 0.05), vec3(1.0, 0.85, 0.7), heat) : mix(vec3(1.0, 0.85, 0.7), vec3(0.7, 0.8, 1.0), heat - 1.0);
    c = hue * 0.6 * fall * fall * fall * g * g * g * g;
    dist = ${n(CARD.disk.distance)};
  }

  // Dots for the bloom.
  ${CARD.dots.x.map((x, i) => `if (length(px - vec2(${n(x)}, ${n(CARD.dots.y)}) * u_canvas) < ${n(CARD.dots.radius)}) c = vec3(${n(CARD.dots.value[i]!)});`).join('\n  ')}

  // Fine rings that alias when undersampled: the still-frame average should calm them.
  vec2 z = px - vec2(0.9, 0.12) * u_canvas;
  if (length(z) < 0.06 * u_canvas.y) c = vec3(0.25 + 0.25 * cos(dot(z, z) * 0.35));

  // Corner markers.
  vec2 lo = vec2(${n(CARD.marker.inset)});
  vec2 hi = vec2(${n(CARD.marker.inset + CARD.marker.size)});
  vec2 fromRight = vec2(u_canvas.x - px.x, px.y);
  vec2 fromTop = vec2(px.x, u_canvas.y - px.y);
  vec2 fromBoth = u_canvas - px;
  if (inside(px, lo, hi) || inside(fromRight, lo, hi) || inside(fromBoth, lo, hi)) c = vec3(0.0, ${n(CARD.marker.value)}, 0.0);
  if (inside(fromTop, lo, hi)) c = vec3(${n(CARD.marker.value)}, 0.0, 0.0);

  // Texels that are not numbers, when asked for: straight from a float texture, so that they
  // are what they claim to be on every driver.
  if (u_bad > 0 && inside(uv, vec2(${n(CARD.bad.x0)}, ${n(CARD.bad.y0)}), vec2(${n(CARD.bad.x1)}, ${n(CARD.bad.y1)}))) {
    int k = int(mod(gl_FragCoord.x, 4.0));
    if (k == 1 && u_bad < 2) k = 0;
    c = texelFetch(u_badTexels, ivec2(k, 0), 0).rgb;
  }

  // Work that changes nothing visible, in proportion to u_cost.
  float burn = 0.0;
  for (int i = 0; i < 65536; i++) {
    if (i >= u_cost) break;
    burn += sin(float(i) * 0.37 + burn + uv.x) * 1.0e-3;
    burn += sin(float(i) * 0.11 + burn + uv.y) * 1.0e-3;
    burn += cos(float(i) * 0.23 + burn + uv.x) * 1.0e-3;
    burn += cos(float(i) * 0.31 + burn + uv.y) * 1.0e-3;
  }
  c += vec3(abs(burn) * 1.0e-12);

  o_color = vec4(c, 1.0);
  o_distance = vec4(dist, 0.0, 0.0, 1.0);
}
`;

/**
 * Two bars for the scene stage, one nearer than the ring and one farther: the depth buffer the
 * pipeline filled from the hit distance must hide the far one behind the ring and nothing else.
 */
export const TEST_BARS_FRAG = `${HEAD}
#include <scenedepth>

uniform vec2 u_canvas;
out vec4 o_color;

void main() {
  vec2 centre = vec2(${n(CARD.disk.cx)}, ${n(CARD.disk.cy)}) * u_canvas;
  float radius = ${n(CARD.disk.radius)} * u_canvas.y;
  vec2 d = (gl_FragCoord.xy - centre) / radius;
  if (abs(d.y) > ${n(CARD.bars.halfHeight)}) discard;
  if (d.x >= ${n(CARD.bars.nearX0)} && d.x < ${n(CARD.bars.nearX1)}) {
    o_color = vec4(0.5, 0.0, 0.5, 1.0);
    gl_FragDepth = sceneDepth(${n(CARD.bars.nearDistance)});
  } else if (d.x >= ${n(CARD.bars.farX0)} && d.x < ${n(CARD.bars.farX1)}) {
    o_color = vec4(0.0, 0.5, 0.5, 1.0);
    gl_FragDepth = sceneDepth(${n(CARD.bars.farDistance)});
  } else {
    discard;
  }
}
`;

/** A square of one exact colour for the overlay stage, which is drawn after tone mapping. */
export const TEST_OVERLAY_FRAG = `${HEAD}

in vec2 v_uv;
out vec4 o_color;

void main() {
  if (v_uv.x < ${n(CARD.overlay.x0)} || v_uv.x >= ${n(CARD.overlay.x1)} || v_uv.y < ${n(CARD.overlay.y0)} || v_uv.y >= ${n(CARD.overlay.y1)}) discard;
  o_color = vec4(${CARD.overlay.color.map((v) => n(v / 255)).join(', ')}, 1.0);
}
`;
