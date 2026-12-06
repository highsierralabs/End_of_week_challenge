// GLSL shared by the scene's materials. All colour here is linear light; the final pass tone maps
// and converts to sRGB.
import { Color, DataTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';

const lin = (hex: string): string => {
  const c = new Color(hex);
  return `vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)})`;
};

// Value noise read from a small tiling texture instead of hashed in the shader: the same look at a
// fraction of the shader size, which is what a cold start (an empty shader cache) pays for. The
// texture holds random bytes in R and the same bytes shifted by (37, 17) texels in G, so a 3D lookup
// is one fetch (the next layer in z is the same field shifted).
export const NOISE = /* glsl */ `
uniform sampler2D uNoise;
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
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r;
}
float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec2 t = textureLod(uNoise, (i.xy + i.z * vec2(37.0, 17.0) + f.xy + 0.5) / 256.0, 0.0).rg;
  return mix(t.r, t.g, f.z);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return s;
}
`;

/** The 256 x 256 noise the shaders read: random bytes, from a fixed seed so every visit looks the same. */
export function createNoiseTexture(): DataTexture {
  const n = 256;
  const bytes = new Uint8Array(n * n);
  let a = 0x6d756f6e;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    bytes[i] = ((t ^ (t >>> 14)) >>> 0) & 255;
  }
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4;
      data[k] = bytes[y * n + x]!;
      data[k + 1] = bytes[((y + 17) % n) * n + ((x + 37) % n)]!;
      data[k + 2] = 0;
      data[k + 3] = 255;
    }
  }
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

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
