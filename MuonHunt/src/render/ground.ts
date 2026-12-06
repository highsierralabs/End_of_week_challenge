// The desert floor: a dune field flattened around the site, rippled sand lit by the low sun, long
// shadows (dunes shade themselves on the grid; the structure casts through a depth map taken from
// the sun), and a pit where the site goes below ground.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DepthTexture,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  UnsignedIntType,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import type { Environment } from './environment';
import { HAZE, NOISE, SKY } from './glsl';

/** A circle on the ground that dunes keep out of. */
export interface FlatSpot {
  x: number;
  z: number;
  r: number;
}

/** A rectangular opening in the ground, down to `bottom` (negative). */
export interface Pit {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  bottom: number;
}

const WIND = { x: Math.cos(0.62), z: Math.sin(0.62) };
/** ground radius in site scales; the mountain ranges start beyond it */
const RADIUS = 27;

function lattice(ix: number, iz: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = lattice(ix, iz);
  const b = lattice(ix + 1, iz);
  const c = lattice(ix, iz + 1);
  const d = lattice(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Dune height before flattening, in site scales, at a position given in site scales. */
function dunes(x: number, z: number): number {
  const along = x * WIND.x + z * WIND.z;
  const across = -x * WIND.z + z * WIND.x;
  const wavelength = 1.35;
  const warp = vnoise(across * 0.85, along * 0.35) * 1.25 + vnoise(across * 2.3 + 17, along * 0.9) * 0.28;
  const phase = along / wavelength + warp;
  const k = Math.floor(phase);
  const f = phase - k;
  // a long windward slope, a sharp crest, a short steep slip face
  const crest = 0.72;
  const profile = f < crest ? Math.pow(f / crest, 1.7) : Math.pow(1 - (f - crest) / (1 - crest), 1.15);
  const size = smooth(0.2, 0.85, vnoise(across * 0.75 + k * 7.31, k * 3.17));
  let h = profile * (0.025 + 0.11 * size);
  h += (vnoise(x * 0.3 + 5, z * 0.3 + 9) - 0.45) * 0.09;
  h += (vnoise(x * 2.1, z * 2.1) - 0.5) * 0.012;
  return h;
}

export function groundHeightAt(x: number, z: number, scale: number, flats: FlatSpot[]): number {
  let mask = 1;
  for (const f of flats) {
    const d = Math.hypot(x - f.x, z - f.z);
    mask = Math.min(mask, smooth(f.r, f.r + 1.5 * scale, d));
    if (mask === 0) return 0;
  }
  const r = Math.hypot(x, z) / scale;
  // bigger dunes in the middle distance; none far out, where the grid is too coarse for them
  const far = (1 + 0.9 * smooth(3, 7, r)) * (1 - smooth(9, 15, r));
  return dunes(x / scale, z / scale) * far * mask * scale;
}

const vertex = /* glsl */ `
attribute float aShade;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vShade;
void main() {
  vWorld = position;
  vNormal = normal;
  vShade = aShade;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

const fragment = /* glsl */ `
${NOISE}
${SKY}
${HAZE}
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uBounce;
uniform vec3 uSand;
uniform vec3 uSandDark;
uniform float uScale;
uniform vec4 uCut;
uniform float uCutOn;
uniform sampler2D uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowTexel;
uniform float uShadowOn;
uniform float uFootprint;
uniform float uShadowStrength;
uniform vec4 uLamp;
uniform vec4 uPlan;
uniform float uPlanRound;
uniform float uGlass;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vShade;

float structureLight(vec3 p) {
  if (uShadowOn < 0.5) return 1.0;
  vec4 s = uShadowMatrix * vec4(p, 1.0);
  vec3 c = s.xyz / s.w * 0.5 + 0.5;
  if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0 || c.z >= 1.0) return 1.0;
  // the further from the structure, the softer the edge
  float spread = uShadowTexel * (1.4 + 2.2 * length(p.xz) / uScale);
  float lit = 0.0;
  float a = hash12(gl_FragCoord.xy) * 6.2831;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0) * spread;
    float t = a + float(i) * 2.39996;
    float depth = textureLod(uShadowMap, c.xy + vec2(cos(t), sin(t)) * r, 0.0).r;
    lit += step(c.z - 0.0006, depth);
  }
  return lit / 12.0;
}

void main() {
  vec2 p = vWorld.xz;
  if (uCutOn > 0.5 && p.x > uCut.x && p.y > uCut.y && p.x < uCut.z && p.y < uCut.w) discard;

  vec2 wind = vec2(${WIND.x.toFixed(5)}, ${WIND.z.toFixed(5)});
  vec2 cross_ = vec2(-wind.y, wind.x);
  float s = uScale;
  vec2 q = p / s;
  float broad = fbm(q * 1.7 + 4.0);
  float streak = fbm(vec2(dot(q, wind) * 1.3, dot(q, cross_) * 7.0));
  vec3 albedo = mix(uSandDark, uSand, smoothstep(0.22, 0.72, broad * 0.65 + streak * 0.45));
  albedo *= 0.9 + 0.22 * fbm(q * 23.0);

  // wind ripples, fading out before they alias
  float len = s * 0.0135;
  float warp = fbm(p / (len * 4.5)) * 9.0 + fbm(p / (len * 1.7)) * 2.2;
  float phase = dot(p, wind) / len * 6.2831 + warp;
  float fade = 1.0 - smoothstep(0.6, 2.4, fwidth(phase));
  fade *= smoothstep(0.2, 0.7, fbm(q * 4.3 + 11.0));
  vec3 n = normalize(vNormal);
  float slope = cos(phase) + 0.45 * cos(phase * 2.0 + 0.8);
  n = normalize(n + vec3(wind.x, 0.0, wind.y) * slope * 0.17 * fade);

  vec3 v = normalize(cameraPosition - vWorld);
  float ndl = dot(n, uSunDir);
  float wrap = clamp((ndl + 0.17) / 1.17, 0.0, 1.0);
  float shadow = mix(1.0, min(vShade, structureLight(vWorld)), uShadowStrength);
  // under a structure drawn as glass, let the light through to show the plan
  vec2 rel = abs(p - uPlan.xy) / max(uPlan.zw, vec2(0.01));
  float reach = uPlanRound > 0.5 ? length(rel) : max(rel.x, rel.y);
  float under = uGlass * (1.0 - smoothstep(0.985, 1.0, reach));
  shadow = mix(shadow, 0.62, under);
  vec3 sun = uSunColor * pow(wrap, 1.3) * 1.25 * shadow;
  vec3 amb = mix(uBounce, uSkyAmbient, 0.5 + 0.5 * n.y);
  vec3 col = albedo * (sun + amb);

  // sand glints back at a low sun
  vec3 h = normalize(uSunDir + v);
  float sheen = pow(max(dot(n, h), 0.0), 18.0) * smoothstep(0.0, 0.2, ndl);
  col += uSunColor * albedo * sheen * 0.16 * shadow;
  float graze = pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 4.0);
  col += uSkyAmbient * graze * 0.16 + uSunColor * graze * pow(max(dot(-v, uSunDir), 0.0), 3.0) * 0.045 * shadow;

  // contact shading where the structure meets the sand
  float near = length(p) / max(uFootprint, 1.0);
  col *= 1.0 - 0.28 * (1.0 - smoothstep(0.55, 1.15, near)) * step(0.5, uShadowOn) * (1.0 - under);

  // the camp's lamp pools warm light on the sand
  vec2 fromLamp = vWorld.xz - uLamp.xy;
  col += albedo * vec3(1.7, 0.8, 0.28) * uLamp.w * exp(-dot(fromLamp, fromLamp) / (uLamp.z * uLamp.z));

  col = applyHaze(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const pitFragment = /* glsl */ `
${NOISE}
uniform float uBottom;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  float depth = clamp(vWorld.y / min(uBottom, -0.001), 0.0, 1.0);
  float t = vWorld.x * abs(vNormal.z) + vWorld.z * abs(vNormal.x);
  float layer = vWorld.y * (14.0 / max(-uBottom, 1.0)) + fbm(vec2(t, vWorld.y) * 3.0 / max(-uBottom, 1.0)) * 2.2;
  float band = vnoise(vec2(floor(layer), 3.0));
  vec3 col = mix(vec3(0.052, 0.022, 0.012), vec3(0.16, 0.074, 0.032), band);
  col *= 0.88 + 0.28 * smoothstep(0.0, 0.14, fract(layer));
  col *= mix(1.25, 0.28, depth);
  if (vNormal.y > 0.5) {
    col = vec3(0.035, 0.019, 0.016) * (0.8 + 0.4 * fbm(vWorld.xz * 2.0));
    float g = max(abs(fract(vWorld.x / 5.0) - 0.5), abs(fract(vWorld.z / 5.0) - 0.5));
    col += vec3(0.05, 0.03, 0.012) * smoothstep(0.5 - fwidth(vWorld.x / 5.0) * 1.5, 0.5, g);
  }
  // lamplight on the lip
  col += vec3(0.55, 0.24, 0.07) * exp(-abs(vWorld.y) / (max(-uBottom, 1.0) * 0.018)) * 0.6;
  gl_FragColor = vec4(col, 1.0);
}
`;

const pitVertex = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export interface Ground {
  group: Group;
  /** the camp lamp: x, z, reach, strength */
  setLamp(lamp: Vector4): void;
  /** the host's outline on the ground (middle x, z, half widths), round or square */
  setPlan(x: number, z: number, halfX: number, halfZ: number, round: boolean): void;
  /** 0 the structure is solid, 1 glass */
  setGlass(value: number): void;
  /** rebuild for a site */
  build(scale: number, flats: FlatSpot[], footprint: number, pit: Pit | null): void;
  heightAt(x: number, z: number): number;
  /** take the structure's shadow from the sun's side */
  bakeShadow(renderer: WebGLRenderer, casters: Scene, centre: Vector3, radius: number): void;
  dispose(): void;
}

export function createGround(env: Environment, quality: 'high' | 'low'): Ground {
  const group = new Group();
  const rings = quality === 'high' ? 250 : 150;
  const segments = quality === 'high' ? 512 : 256;
  const shadowSize = quality === 'high' ? 2048 : 1024;

  const target = new WebGLRenderTarget(shadowSize, shadowSize, { depthTexture: new DepthTexture(shadowSize, shadowSize, UnsignedIntType) });
  target.depthTexture!.minFilter = NearestFilter;
  target.depthTexture!.magFilter = NearestFilter;

  const uniforms = {
    uSunDir: env.uSunDir,
    uSunColor: env.uSunColor,
    uSkyAmbient: env.uSkyAmbient,
    uBounce: env.uBounce,
    uHaze: env.uHaze,
    uSand: { value: new Color('#c8985f') },
    uSandDark: { value: new Color('#8c5c45') },
    uScale: { value: 50 },
    uCut: { value: new Vector4() },
    uCutOn: { value: 0 },
    uShadowMap: { value: target.depthTexture },
    uShadowMatrix: { value: new Matrix4() },
    uShadowTexel: { value: 1 / shadowSize },
    uShadowOn: { value: 0 },
    uShadowStrength: { value: 0.92 },
    uFootprint: { value: 50 },
    uLamp: { value: new Vector4(0, 0, 1, 0) },
    uPlan: { value: new Vector4(0, 0, 0, 0) },
    uPlanRound: { value: 0 },
    uGlass: { value: 1 },
  };
  const material = new ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms });

  let mesh: Mesh | null = null;
  let pitParts: (Mesh | LineSegments)[] = [];
  let scale = 50;
  let flats: FlatSpot[] = [];

  const clearPit = () => {
    for (const m of pitParts) {
      group.remove(m);
      m.geometry.dispose();
      (m.material as ShaderMaterial).dispose();
    }
    pitParts = [];
  };

  function geometry(): BufferGeometry {
    const r0 = scale * 0.025;
    const rMax = scale * RADIUS;
    const radius: number[] = [0];
    for (let i = 1; i < rings; i++) radius.push(r0 * Math.pow(rMax / r0, (i - 1) / (rings - 2)));
    const cols = segments + 1;
    const count = rings * cols;
    const pos = new Float32Array(count * 3);
    const height = new Float32Array(count);
    const cos = new Float32Array(cols);
    const sin = new Float32Array(cols);
    for (let j = 0; j < cols; j++) {
      const a = ((j % segments) / segments) * Math.PI * 2;
      cos[j] = Math.cos(a);
      sin[j] = Math.sin(a);
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < cols; j++) {
        const k = i * cols + j;
        const x = radius[i]! * cos[j]!;
        const z = radius[i]! * sin[j]!;
        const y = j === segments ? height[i * cols]! : groundHeightAt(x, z, scale, flats);
        height[k] = y;
        pos[k * 3] = x;
        pos[k * 3 + 1] = y;
        pos[k * 3 + 2] = z;
      }
    }
    // normals from neighbours
    const nor = new Float32Array(count * 3);
    const a = new Vector3();
    const b = new Vector3();
    const at = (i: number, j: number, out: Vector3) => {
      const k = i * cols + j;
      return out.set(pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!);
    };
    const t0 = new Vector3();
    const t1 = new Vector3();
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < cols; j++) {
        const k = i * cols + j;
        if (i === 0) {
          nor[k * 3 + 1] = 1;
          continue;
        }
        const jj = j % segments;
        at(Math.min(rings - 1, i + 1), jj, a).sub(at(i - 1, jj, t0));
        at(i, (jj + 1) % segments, b).sub(at(i, (jj + segments - 1) % segments, t1));
        const n = b.cross(a).normalize();
        if (n.y < 0) n.negate();
        nor[k * 3] = n.x;
        nor[k * 3 + 1] = n.y;
        nor[k * 3 + 2] = n.z;
      }
    }
    // dune self-shadow: walk towards the sun across the grid
    const shade = new Float32Array(count);
    const sun = env.uSunDir.value;
    const flatSun = Math.hypot(sun.x, sun.z);
    const dx = sun.x / flatSun;
    const dz = sun.z / flatSun;
    const rise = sun.y / flatSun;
    const logStep = Math.log(rMax / r0) / (rings - 2);
    const lookup = (x: number, z: number) => {
      const r = Math.hypot(x, z);
      const fi = r < r0 ? r / r0 : 1 + Math.log(r / r0) / logStep;
      const i = Math.min(rings - 2, Math.floor(fi));
      let t = (Math.atan2(z, x) / (Math.PI * 2)) * segments;
      if (t < 0) t += segments;
      const j = Math.min(segments - 1, Math.floor(t));
      const u = Math.min(1, fi - i);
      const v = t - j;
      const h00 = height[i * cols + j]!;
      const h01 = height[i * cols + j + 1]!;
      const h10 = height[(i + 1) * cols + j]!;
      const h11 = height[(i + 1) * cols + j + 1]!;
      return (h00 + (h01 - h00) * v) * (1 - u) + (h10 + (h11 - h10) * v) * u;
    };
    for (let k = 0; k < count; k++) {
      const x = pos[k * 3]!;
      const y = pos[k * 3 + 1]!;
      const z = pos[k * 3 + 2]!;
      let lit = 1;
      let d = scale * 0.035;
      for (let s = 0; s < 16 && lit > 0; s++) {
        const over = y + d * rise + scale * 0.002 - lookup(x + dx * d, z + dz * d);
        lit = Math.min(lit, Math.max(0, 0.5 + over / (d * 0.035)));
        d *= 1.3;
      }
      shade[k] = lit;
    }
    const idx: number[] = [];
    for (let i = 0; i + 1 < rings; i++) {
      for (let j = 0; j < segments; j++) {
        const k = i * cols + j;
        idx.push(k, k + 1, k + cols, k + 1, k + cols + 1, k + cols);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setAttribute('aShade', new BufferAttribute(shade, 1));
    g.setIndex(idx);
    return g;
  }

  function buildPit(pit: Pit): void {
    const w = pit.maxX - pit.minX;
    const d = pit.maxZ - pit.minZ;
    const depth = -pit.bottom;
    const cx = (pit.minX + pit.maxX) / 2;
    const cz = (pit.minZ + pit.maxZ) / 2;
    const make = (width: number, heightPx: number, position: [number, number, number], rotation: [number, number, number]) => {
      const m = new Mesh(
        new PlaneGeometry(width, heightPx),
        new ShaderMaterial({ vertexShader: pitVertex, fragmentShader: pitFragment, uniforms: { uBottom: { value: pit.bottom } } }),
      );
      m.position.set(...position);
      m.rotation.set(...rotation);
      group.add(m);
      pitParts.push(m);
    };
    make(w, depth, [cx, -depth / 2, pit.minZ], [0, 0, 0]);
    make(w, depth, [cx, -depth / 2, pit.maxZ], [0, Math.PI, 0]);
    make(d, depth, [pit.minX, -depth / 2, cz], [0, Math.PI / 2, 0]);
    make(d, depth, [pit.maxX, -depth / 2, cz], [0, -Math.PI / 2, 0]);
    make(w, d, [cx, -depth, cz], [-Math.PI / 2, 0, 0]);
    const rim = new BufferGeometry();
    const y = scale * 0.0015;
    const c = [
      [pit.minX, pit.minZ],
      [pit.maxX, pit.minZ],
      [pit.maxX, pit.maxZ],
      [pit.minX, pit.maxZ],
    ] as const;
    const pts: number[] = [];
    for (let i = 0; i < 4; i++) pts.push(c[i]![0], y, c[i]![1], c[(i + 1) % 4]![0], y, c[(i + 1) % 4]![1]);
    rim.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
    const line = new LineSegments(rim, new LineBasicMaterial({ color: new Color('#ffb36a').multiplyScalar(1.1) }));
    group.add(line);
    pitParts.push(line);
  }

  return {
    group,
    setLamp(lamp) {
      uniforms.uLamp.value.copy(lamp);
    },
    setPlan(x, z, halfX, halfZ, round) {
      uniforms.uPlan.value.set(x, z, halfX, halfZ);
      uniforms.uPlanRound.value = round ? 1 : 0;
    },
    setGlass(value) {
      uniforms.uGlass.value = value;
    },
    build(nextScale, nextFlats, footprint, pit) {
      scale = nextScale;
      flats = nextFlats;
      if (mesh) {
        group.remove(mesh);
        mesh.geometry.dispose();
      }
      clearPit();
      uniforms.uScale.value = scale;
      uniforms.uFootprint.value = footprint;
      uniforms.uCutOn.value = pit ? 1 : 0;
      if (pit) {
        uniforms.uCut.value.set(pit.minX, pit.minZ, pit.maxX, pit.maxZ);
        buildPit(pit);
      }
      mesh = new Mesh(geometry(), material);
      mesh.frustumCulled = false;
      mesh.renderOrder = -5;
      group.add(mesh);
    },
    heightAt: (x, z) => groundHeightAt(x, z, scale, flats),
    bakeShadow(renderer, casters, centre, radius) {
      const sun = env.uSunDir.value;
      const cam = new OrthographicCamera(-radius, radius, radius, -radius, radius * 0.5, radius * 80);
      cam.position.copy(centre).addScaledVector(sun, radius * 20);
      cam.lookAt(centre);
      cam.updateMatrixWorld();
      uniforms.uShadowMatrix.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      uniforms.uShadowOn.value = 1;
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(casters, cam);
      renderer.setRenderTarget(previous);
    },
    dispose() {
      clearPit();
      mesh?.geometry.dispose();
      material.dispose();
      target.dispose();
      target.depthTexture?.dispose();
    },
  };
}

/** the material used when drawing casters into the shadow depth map */
export const shadowCasterMaterial = new MeshBasicMaterial({ colorWrite: false });
