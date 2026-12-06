// GLSL shared by the scene's materials. All colour here is linear light; the final pass tone maps
// and converts to sRGB.
import { Color } from 'three';

const lin = (hex: string): string => {
  const c = new Color(hex);
  return `vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)})`;
};

export const NOISE = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), u.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), u.x), u.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), u.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), u.x), u.y),
    u.z);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return s;
}
`;

/** The sky's colour in a direction: indigo overhead, plum, rose and ember towards the sun. */
export const SKY = /* glsl */ `
uniform vec3 uSunDir;
vec3 skyColor(vec3 d) {
  vec2 hd = d.xz / max(length(d.xz), 1e-4);
  vec2 sd = uSunDir.xz / max(length(uSunDir.xz), 1e-4);
  float toward = clamp(dot(hd, sd) * 0.5 + 0.5, 0.0, 1.0);
  float west = pow(toward, 2.6);
  float e = max(d.y, 0.0);

  vec3 horizon = mix(${lin('#54406c')}, ${lin('#f4763c')}, west);
  vec3 low = mix(${lin('#77507a')}, ${lin('#c84c58')}, west);
  vec3 rose = mix(${lin('#47396a')}, ${lin('#813a66')}, west);
  vec3 plum = mix(${lin('#2b2754')}, ${lin('#422b5c')}, west);
  vec3 upper = ${lin('#191b45')};
  vec3 zenith = ${lin('#080a22')};

  vec3 col = horizon;
  col = mix(col, low, smoothstep(0.005, 0.065, e));
  col = mix(col, rose, smoothstep(0.045, 0.15, e));
  col = mix(col, plum, smoothstep(0.11, 0.27, e));
  col = mix(col, upper, smoothstep(0.22, 0.48, e));
  col = mix(col, zenith, smoothstep(0.4, 0.95, e));

  // the shadow of the Earth, low in the east, under its pink band
  float east = pow(1.0 - toward, 2.0);
  col = mix(col, ${lin('#3a3764')}, east * (1.0 - smoothstep(0.0, 0.07, e)) * 0.8);
  float bandAt = (e - 0.11) / 0.05;
  col += ${lin('#6a2c44')} * east * exp(-bandAt * bandAt) * 0.55;

  float mu = max(dot(d, uSunDir), 0.0);
  col += ${lin('#ff7a30')} * (pow(mu, 14.0) * 0.17 + pow(mu, 110.0) * 0.42) * (1.0 - smoothstep(0.1, 0.5, e));
  col += ${lin('#ffd08a')} * pow(mu, 1400.0) * 0.8;
  return col;
}
`;

/** Aerial perspective: distance turns a surface into the colour of the horizon behind it. */
export const HAZE = /* glsl */ `
uniform float uHaze;
vec3 applyHaze(vec3 col, vec3 world) {
  vec3 v = world - cameraPosition;
  float dist = length(v);
  vec3 d = v / max(dist, 1e-4);
  float f = 1.0 - exp(-pow(dist * uHaze, 1.35));
  vec3 air = skyColor(normalize(vec3(d.x, max(d.y, 0.0) * 0.4 + 0.012, d.z)));
  // the air over the sand is dustier and cooler than the glow behind it
  air = mix(air, ${lin('#5c3358')}, 0.34);
  return mix(col, air, clamp(f, 0.0, 1.0));
}
`;
