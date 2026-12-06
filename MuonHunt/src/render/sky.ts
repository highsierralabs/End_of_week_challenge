// The dome: sunset gradient, a low sun, thin lit clouds, first stars, and far ranges on the horizon.
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import type { Environment } from './environment';
import { NOISE, SKY } from './glsl';

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}
`;

const skyFragment = /* glsl */ `
${NOISE}
${SKY}
uniform float uTime;
uniform float uStars;
varying vec3 vDir;

float stars(vec3 d, float scale, float cut) {
  vec3 a = abs(d);
  vec2 uv; float face;
  if (a.y >= a.x && a.y >= a.z) { uv = d.xz / a.y; face = 1.0; }
  else if (a.x >= a.z) { uv = d.zy / a.x; face = d.x > 0.0 ? 2.0 : 3.0; }
  else { uv = d.xy / a.z; face = d.z > 0.0 ? 4.0 : 5.0; }
  vec2 g = uv * scale;
  vec2 cell = floor(g);
  float r = hash13(vec3(cell, face));
  if (r < cut) return 0.0;
  vec2 pos = cell + 0.25 + 0.5 * vec2(hash13(vec3(cell, face + 11.0)), hash13(vec3(cell, face + 23.0)));
  float px = length(fwidth(g)) * 0.75;
  float dist = length(g - pos);
  float m = (r - cut) / (1.0 - cut);
  float core = 1.0 - smoothstep(0.0, max(px * (0.9 + m), 1e-4), dist);
  float twinkle = 0.82 + 0.18 * sin(uTime * (0.8 + 2.0 * m) + r * 600.0);
  return core * (0.18 + 2.2 * m * m * m) * twinkle;
}

void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyColor(d);
  vec2 sd = normalize(uSunDir.xz);
  float toward = clamp(dot(d.xz / max(length(d.xz), 1e-4), sd) * 0.5 + 0.5, 0.0, 1.0);
  float west = pow(toward, 3.0);

  // a faint band of the galaxy, high up
  vec3 pole = normalize(vec3(0.55, 0.5, 0.67));
  float offPole = dot(d, pole) / 0.17;
  float band = exp(-offPole * offPole);
  float dust = fbm(d.xz * 5.0 / (abs(d.y) + 0.5)) * fbm(d.zy * 9.0);
  col += vec3(0.020, 0.022, 0.040) * band * smoothstep(0.1, 0.55, d.y) * (0.3 + 2.4 * dust) * uStars;

  float starFade = smoothstep(0.07, 0.42, d.y) * (1.0 - 0.75 * west * (1.0 - smoothstep(0.2, 0.55, d.y)));
  float s = stars(d, 110.0, 0.988) + stars(d, 260.0, 0.988) * 0.45;
  col += vec3(0.82, 0.86, 1.0) * s * starFade * uStars * 0.8;

  // the sun, a little flattened by the air
  vec3 right = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, uSunDir);
  vec2 q = vec2(dot(d, right), dot(d, up) * 1.18);
  float rad = length(q);
  float disc = dot(d, uSunDir) > 0.0 ? 1.0 - smoothstep(0.0126, 0.0140, rad) : 0.0;
  // redder at the lower limb, a little darker at the edge
  vec3 sunCol = mix(vec3(1.0, 0.30, 0.06), vec3(1.0, 0.74, 0.32), smoothstep(-0.013, 0.013, dot(d, up)));
  float limb = 0.82 + 0.18 * sqrt(max(1.0 - (rad * rad) / (0.0133 * 0.0133), 0.0));
  col = mix(col, sunCol * 3.1 * limb, disc);

  // long thin clouds, lit from underneath near the sun
  float y = d.y;
  if (y > 0.004 && y < 0.42) {
    vec2 p = d.xz / (y + 0.085);
    vec2 along = vec2(sd.y, -sd.x);
    vec2 uv = vec2(dot(p, along) * 0.42, dot(p, sd) * 1.55);
    float warp = fbm(uv * 1.7 + 3.1);
    float n = fbm(uv + vec2(warp * 0.9, warp * 0.35));
    float cover = smoothstep(0.50, 0.80, n) * smoothstep(0.012, 0.055, y) * (1.0 - smoothstep(0.17, 0.40, y));
    float thin = smoothstep(0.50, 0.62, n) * (1.0 - smoothstep(0.62, 0.84, n));
    float mu = max(dot(d, uSunDir), 0.0);
    vec3 dim = mix(vec3(0.035, 0.028, 0.080), vec3(0.15, 0.042, 0.080), west);
    vec3 lit = mix(vec3(0.20, 0.095, 0.19), vec3(1.30, 0.40, 0.17), west) * (1.0 + 1.1 * pow(mu, 24.0));
    vec3 cloud = mix(dim, lit, clamp(thin * 1.25 + 0.12, 0.0, 1.0));
    col = mix(col, cloud, cover * 0.88 * (1.0 - disc * 0.6));
  }

  // below the horizon, darker (smoothstep wants its edges in order)
  col = mix(col, col * 0.55, 1.0 - smoothstep(-0.15, 0.0, d.y));
  gl_FragColor = vec4(col, 1.0);
}
`;

const rangeVertex = /* glsl */ `
attribute float aTop;
uniform float uScale;
varying vec3 vWorld;
varying float vHeight;
varying float vTop;
void main() {
  // built once in site scales; the mesh is scaled to the site
  vec3 w = (modelMatrix * vec4(position, 1.0)).xyz;
  vWorld = w;
  vHeight = w.y;
  vTop = aTop * uScale;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const rangeFragment = /* glsl */ `
${NOISE}
${SKY}
uniform float uFade;
uniform float uScale;
varying vec3 vWorld;
varying float vHeight;
varying float vTop;
void main() {
  vec3 d = normalize(vWorld - cameraPosition);
  vec3 air = skyColor(normalize(vec3(d.x, 0.022, d.z)));
  vec2 sd = normalize(uSunDir.xz);
  float toward = clamp(dot(normalize(d.xz), sd) * 0.5 + 0.5, 0.0, 1.0);
  vec3 rock = vec3(0.020, 0.009, 0.026);
  float ridges = fbm(vec2(atan(vWorld.z, vWorld.x) * 46.0 + vHeight / uScale * 1.3, vHeight / uScale * 2.6));
  rock *= 0.7 + 0.8 * ridges;
  vec3 col = mix(rock, mix(air, vec3(0.10, 0.034, 0.105), 0.3), uFade);
  // mist pools at the foot of each range
  float foot = 1.0 - smoothstep(0.0, max(vTop * 0.62, 1.0), vHeight);
  col = mix(col, mix(air, vec3(0.16, 0.05, 0.10), 0.25), foot * 0.55);
  // a thread of light along ridges seen against the sun
  float rim = 1.0 - smoothstep(0.0, uScale * 0.045, vTop - vHeight);
  col += vec3(0.80, 0.26, 0.09) * rim * pow(toward, 14.0) * (1.0 - uFade * 0.8);
  gl_FragColor = vec4(col, 1.0);
}
`;

function ridgeNoise(x: number, seed: number): number {
  const h = (i: number) => {
    const s = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

/** One ring of mountains. Periodic: noise is looked up at points on a circle. */
function rangeGeometry(radius: number, height: number, scale: number, seed: number): BufferGeometry {
  const n = 1024;
  const pos = new Float32Array((n + 1) * 2 * 3);
  const top = new Float32Array((n + 1) * 2);
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i % n) / n;
    const a = t * Math.PI * 2;
    let h = 0;
    let amp = 1;
    let norm = 0;
    // whole numbers of cycles keep the ring seamless
    for (const cycles of [7, 17, 41, 97, 211]) {
      const x = t * cycles;
      const i0 = Math.floor(x) % cycles;
      const f = x - Math.floor(x);
      const va = ridgeNoise(i0, seed + cycles);
      const vb = ridgeNoise((i0 + 1) % cycles, seed + cycles);
      const v = va + (vb - va) * (f * f * (3 - 2 * f));
      h += amp * v;
      norm += amp;
      amp *= 0.5;
    }
    h /= norm;
    // flat-topped mesas and sharp peaks
    h = Math.pow(Math.max(0, h - 0.22) / 0.6, 1.5);
    const y = height * (0.15 + h);
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    pos.set([x, -scale * 0.6, z, x, y, z], i * 6);
    top[i * 2] = y;
    top[i * 2 + 1] = y;
    if (i < n) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aTop', new BufferAttribute(top, 1));
  g.setIndex(idx);
  return g;
}

export interface Sky {
  group: Group;
  /** place the far ranges for a site of scale S */
  setScale(scale: number): void;
  dispose(): void;
}

export function createSky(env: Environment): Sky {
  const group = new Group();
  const domeGeo = new SphereGeometry(1, 32, 16);
  const domeMat = new ShaderMaterial({
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    uniforms: { uSunDir: env.uSunDir, uTime: env.uTime, uStars: { value: 1 }, uNoise: env.uNoise },
    side: BackSide,
    depthWrite: false,
  });
  const dome = new Mesh(domeGeo, domeMat);
  dome.frustumCulled = false;
  dome.renderOrder = -20;
  group.add(dome);

  // The ranges are the same for every site (they lie in site scales), so they are built once and
  // only scaled when the site changes.
  const scale = { value: 1 };
  const ranges: Mesh[] = [];
  const layers: [number, number, number, number][] = [
    // radius, height, haze, seed (in units of S)
    [25, 1.3, 0.34, 3],
    [31, 2.2, 0.55, 11],
    [38, 3.3, 0.73, 29],
  ];
  layers.forEach(([r, h, fade, seed], i) => {
    const mat = new ShaderMaterial({
      vertexShader: rangeVertex,
      fragmentShader: rangeFragment,
      uniforms: { uSunDir: env.uSunDir, uFade: { value: fade }, uScale: scale, uNoise: env.uNoise },
      side: DoubleSide,
    });
    const m = new Mesh(rangeGeometry(r, h, 1, seed), mat);
    m.frustumCulled = false;
    m.renderOrder = -12 + i * -1;
    ranges.push(m);
    group.add(m);
  });

  return {
    group,
    setScale(next) {
      scale.value = next;
      for (const m of ranges) m.scale.setScalar(next);
    },
    dispose() {
      for (const m of ranges) {
        m.geometry.dispose();
        (m.material as ShaderMaterial).dispose();
      }
      domeGeo.dispose();
      domeMat.dispose();
    },
  };
}
