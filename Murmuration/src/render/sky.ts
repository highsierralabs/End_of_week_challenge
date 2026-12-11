// The dusk sky: one full-screen triangle. Gradient, sun and glow, cloud bands lit from below, two hill
// ridges, water that mirrors the sky, swaying reeds, grain and a vignette. No textures.
import { createProgram } from './gl';

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uHorizon;
out vec4 outColor;

float hash11(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + 17.3;
    a *= 0.5;
  }
  return s / 0.875;
}

// h: 0 at the horizon, 1 at the top of the picture.
vec3 skyGradient(float h) {
  vec3 gold = vec3(1.0, 0.80, 0.50);
  vec3 orange = vec3(0.97, 0.54, 0.28);
  vec3 rose = vec3(0.80, 0.37, 0.42);
  vec3 mauve = vec3(0.46, 0.30, 0.53);
  vec3 indigo = vec3(0.15, 0.15, 0.35);
  vec3 c = mix(gold, orange, smoothstep(0.0, 0.15, h));
  c = mix(c, rose, smoothstep(0.09, 0.36, h));
  c = mix(c, mauve, smoothstep(0.27, 0.62, h));
  c = mix(c, indigo, smoothstep(0.52, 1.08, h));
  return c;
}

float cloudDensity(float x, float h) {
  float n = fbm(vec2(x * 1.25 + uTime * 0.006, h * 9.0) + 3.7);
  float n2 = fbm(vec2(x * 3.4 - uTime * 0.004, h * 24.0) + 11.0);
  float b1 = exp(-pow((h - 0.21) / 0.055, 2.0));
  float b2 = exp(-pow((h - 0.43) / 0.075, 2.0)) * 0.85;
  float b3 = exp(-pow((h - 0.70) / 0.10, 2.0)) * 0.7;
  float band = b1 + b2 + b3;
  return smoothstep(0.50, 0.86, n * 0.72 + n2 * 0.28 + band * 0.30 - 0.06) * min(band * 1.5, 1.0);
}

// One layer of reed blades. p.x is in units of the picture height, p.y is the height above the bottom edge.
float reeds(vec2 p, float n, float hMin, float hMax, float seed, float px) {
  float cover = 0.0;
  float cell = floor(p.x * n);
  for (int k = -2; k <= 2; k++) {
    float id = cell + float(k);
    float r1 = hash11(id + seed);
    float r2 = hash11(id * 1.7 + seed + 9.1);
    float r3 = hash11(id * 2.3 + seed + 4.7);
    float height = mix(hMin, hMax, r1);
    float t = clamp(p.y / height, 0.0, 1.0);
    float baseX = (id + 0.5 + (r2 - 0.5) * 0.9) / n;
    float lean = (r3 - 0.5) * 0.07;
    float gust = sin(uTime * 0.45 + baseX * 2.6) * 0.5 + 0.5;
    float sway = sin(uTime * (0.9 + r3 * 0.7) + id * 0.37 + seed) * 0.006 + gust * 0.022;
    float bend = (lean + sway) * t * t;
    float halfW = mix(0.0024, 0.0005, t);
    float d = abs(p.x - baseX - bend) - halfW;
    float blade = (1.0 - smoothstep(-px, px, d)) * step(p.y, height);
    if (r2 > 0.5) {
      vec2 hc = vec2(baseX + (lean + sway) * 0.78, height * 0.88);
      vec2 q = (p - hc) / vec2(0.0042, height * 0.11);
      blade = max(blade, 1.0 - smoothstep(0.7, 1.0, dot(q, q)));
    }
    cover = max(cover, blade);
  }
  return cover;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  float x = (uv.x - 0.5) * aspect;
  float px = 1.0 / uRes.y;
  float brush = fbm(vec2(x * 5.0, uv.y * 26.0) + 2.0) - 0.5;
  float h = (uv.y - uHorizon) / (1.0 - uHorizon);

  vec2 sun = vec2(-0.21 * aspect, uHorizon + 0.036);
  float sd = length(vec2(x, uv.y) - sun);
  vec3 warm = vec3(1.0, 0.62, 0.30);
  float nearSun = exp(-sd * 2.4);

  // Sky
  float hs = max(h + brush * 0.045, 0.0);
  vec3 col = skyGradient(hs);
  col += warm * nearSun * 0.42 + vec3(1.0, 0.86, 0.58) * exp(-sd * 10.0) * 0.5;

  // Cloud bands, lit from below
  float cd = cloudDensity(x, hs);
  float below = cloudDensity(x, hs - 0.02);
  float lit = clamp((cd - below) * 3.0 + 0.32, 0.0, 1.0);
  vec3 cloudLit = mix(vec3(0.99, 0.56, 0.40), vec3(1.0, 0.83, 0.56), nearSun);
  vec3 cloudShade = mix(col, vec3(0.38, 0.25, 0.44), 0.62);
  col = mix(col, mix(cloudShade, cloudLit, lit), cd * 0.85 * smoothstep(0.0, 0.06, h));

  // Sun disc
  float disc = 1.0 - smoothstep(0.036, 0.041, sd);
  col = mix(col, vec3(1.0, 0.95, 0.76), disc);

  // Hills
  float ridgeFar = uHorizon + 0.008 + 0.075 * fbm(vec2(x * 2.3 + 5.0, 1.0));
  float ridgeNear = uHorizon - 0.012 + 0.045 * fbm(vec2(x * 2.9 + 40.0, 7.0)) + 0.004 * vnoise(vec2(x * 70.0, 3.0));
  vec3 hillFar = mix(vec3(0.50, 0.27, 0.38), warm, nearSun * 0.55);
  vec3 hillNear = mix(vec3(0.20, 0.10, 0.18), vec3(0.45, 0.20, 0.20), nearSun * 0.6);
  col = mix(col, hillFar, 1.0 - smoothstep(-px, px, uv.y - ridgeFar));
  col = mix(col, hillNear, 1.0 - smoothstep(-px, px, uv.y - ridgeNear));

  // Water below the shore line: a darker, rippled mirror of the sky with the sun's path on it.
  float shore = uHorizon - 0.006;
  if (uv.y < shore) {
    float w = (shore - uv.y) / shore;
    float ripple = vnoise(vec2(x * 9.0, w * 150.0 - uTime * 0.35));
    float streak = vnoise(vec2(x * 3.0 + uTime * 0.05, w * 60.0 + uTime * 0.2));
    vec3 mirror = skyGradient(w * 0.75 + (ripple - 0.5) * 0.07 + brush * 0.03);
    float hillShadow = (1.0 - smoothstep(0.0, 0.10 + 0.05 * streak, w)) * 0.75;
    mirror = mix(mirror, hillNear, hillShadow);
    float dx = abs(x - sun.x);
    float path = exp(-dx * dx / (0.0015 + w * 0.02)) * smoothstep(0.25, 0.8, ripple * 0.6 + streak * 0.6);
    vec3 water = mirror * mix(0.80, 0.36, w) + vec3(1.0, 0.80, 0.50) * path * 0.75 * smoothstep(0.0, 0.05, w);
    col = mix(water, col, smoothstep(-px, px, uv.y - shore));
  }

  // Reed bed along the bottom edge, three layers from pale and far to dark and near.
  if (uv.y < 0.24) {
    vec2 p = vec2(x, uv.y);
    float bank = 0.018 + 0.016 * fbm(vec2(x * 4.0, 9.0));
    float r0 = max(reeds(p, 120.0, 0.085, 0.165, 3.0, px), 1.0 - smoothstep(-px, px, uv.y - bank - 0.02));
    float r1 = max(reeds(p, 75.0, 0.07, 0.185, 21.0, px), 1.0 - smoothstep(-px, px, uv.y - bank - 0.008));
    float r2 = max(reeds(p, 40.0, 0.05, 0.20, 47.0, px), 1.0 - smoothstep(-px, px, uv.y - bank));
    col = mix(col, vec3(0.30, 0.15, 0.17), r0 * 0.92);
    col = mix(col, vec3(0.15, 0.075, 0.10), r1);
    col = mix(col, vec3(0.045, 0.022, 0.04), r2);
  }

  // Paint texture, vignette, grain
  col *= 1.0 + brush * 0.05;
  vec2 v = uv - vec2(0.5, 0.45);
  col *= 1.0 - dot(v, v) * 0.42;
  col += (hash21(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.028;
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export interface Sky {
  draw(width: number, height: number, time: number, horizon: number): void;
}

export function createSky(gl: WebGL2RenderingContext): Sky {
  const program = createProgram(gl, VERTEX, FRAGMENT);
  const vao = gl.createVertexArray();
  const uRes = gl.getUniformLocation(program, 'uRes');
  const uTime = gl.getUniformLocation(program, 'uTime');
  const uHorizon = gl.getUniformLocation(program, 'uHorizon');
  return {
    draw(width, height, time, horizon) {
      gl.disable(gl.BLEND);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uTime, time);
      gl.uniform1f(uHorizon, horizon);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    },
  };
}
