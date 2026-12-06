// The 3D picture: the reconstruction's density differences raymarched inside the analysis box,
// with an optional horizontal cut. Cyan is emptier than the drawings, magenta denser (and
// hatched). Voxels the detectors hardly saw fade out.
import {
  BackSide,
  BoxGeometry,
  Color,
  CustomBlending,
  Data3DTexture,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  RGFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector3,
} from 'three';
import { COLORS, type ReconResult, type ReconView } from '../contracts';
import type { FatLine, LineKit } from './lines';

const vertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const common = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uVolume;
uniform vec3 uMin;
uniform vec3 uSize;
uniform vec3 uDims;
uniform float uThreshold;
uniform vec3 uVoid;
uniform vec3 uDense;
varying vec3 vWorld;
vec2 voxel(vec3 p) {
  vec2 t = texture(uVolume, (p - uMin) / uSize).rg;
  return vec2((t.r * 255.0 - 128.0) / 127.0, t.g);
}
`;

const volumeFragment = /* glsl */ `
${common}
uniform float uTop;
uniform float uStep;
void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorld - ro);
  vec3 hi = vec3(uMin.x + uSize.x, uTop, uMin.z + uSize.z);
  vec3 inv = 1.0 / (rd + vec3(equal(rd, vec3(0.0))) * 1e-6);
  vec3 a = (uMin - ro) * inv;
  vec3 b = (hi - ro) * inv;
  vec3 lo3 = min(a, b);
  vec3 hi3 = max(a, b);
  float t0 = max(max(lo3.x, max(lo3.y, lo3.z)), 0.0);
  float t1 = min(hi3.x, min(hi3.y, hi3.z));
  if (t1 <= t0) discard;
  int steps = int(clamp((t1 - t0) / uStep, 4.0, float(STEPS)));
  float dt = (t1 - t0) / float(steps);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float cell = uSize.x / uDims.x;
  float shell = mix(uThreshold, 1.0, 0.34);
  vec4 acc = vec4(0.0);
  float before = 0.0;
  for (int i = 0; i < STEPS; i++) {
    if (i >= steps || acc.a > 0.96) break;
    vec3 p = ro + rd * (t0 + (float(i) + jitter) * dt);
    vec2 v = voxel(p);
    float strength = abs(v.x);
    float seen = smoothstep(0.03, 0.28, v.y);
    float here = strength * seen;
    float s = clamp((strength - uThreshold) / max(1.0 - uThreshold, 0.02), 0.0, 1.0);
    if (s > 0.0 && seen > 0.0) {
      vec3 colour = v.x > 0.0 ? uVoid : uDense;
      // screen hatching marks the denser side
      float hatch = v.x > 0.0 ? 1.0 : 0.35 + 0.95 * step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 8.0));
      float alpha = (1.0 - exp(-(0.03 + 0.42 * s * s) * seen * dt / (cell * 2.2))) * hatch;
      vec3 light = colour * (0.3 + 0.7 * s);
      if (here >= shell && before < shell) {
        // a lit skin on the strongest part gives the shape a form
        float e = cell * 0.9;
        vec3 g = vec3(
          abs(voxel(p + vec3(e, 0.0, 0.0)).x) - abs(voxel(p - vec3(e, 0.0, 0.0)).x),
          abs(voxel(p + vec3(0.0, e, 0.0)).x) - abs(voxel(p - vec3(0.0, e, 0.0)).x),
          abs(voxel(p + vec3(0.0, 0.0, e)).x) - abs(voxel(p - vec3(0.0, 0.0, e)).x));
        vec3 n = -g / max(length(g), 1e-4);
        float key = max(dot(n, normalize(vec3(-0.5, 0.75, 0.4))), 0.0);
        float rim = pow(clamp(1.0 - abs(dot(n, rd)), 0.0, 1.0), 2.0);
        light = colour * (0.12 + 0.75 * key + 1.25 * rim) + vec3(pow(key, 14.0) * 0.45);
        alpha = max(alpha, (0.24 + 0.4 * rim) * hatch);
      }
      acc.rgb += (1.0 - acc.a) * alpha * light;
      acc.a += (1.0 - acc.a) * alpha;
    }
    before = here;
  }
  gl_FragColor = vec4(acc.rgb * 1.2, acc.a * 0.92);
}
`;

const sliceFragment = /* glsl */ `
${common}
void main() {
  vec3 p = vWorld;
  vec2 v = voxel(vec3(p.x, p.y - 0.001, p.z));
  float strength = abs(v.x);
  float seen = smoothstep(0.03, 0.28, v.y);
  float s = smoothstep(uThreshold * 0.35, 1.0, strength) * seen;
  vec3 colour = v.x > 0.0 ? uVoid : uDense;
  float hatch = v.x > 0.0 ? 1.0 : 0.45 + 0.75 * step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 8.0));
  vec3 col = vec3(0.020, 0.012, 0.035) + colour * s * hatch * 1.05;
  float a = 0.44 + 0.5 * s;
  // contour lines every quarter of the strongest difference
  float c = strength * seen * 4.0;
  float line = (1.0 - smoothstep(0.0, fwidth(c) * 1.4, abs(fract(c + 0.5) - 0.5))) * step(0.6, c);
  col += colour * line * 0.7;
  // voxel grid
  vec2 g = (p.xz - uMin.xz) / uSize.xz * uDims.xz;
  vec2 w = fwidth(g);
  vec2 d = abs(fract(g + 0.5) - 0.5) / max(w, vec2(1e-4));
  float grid = (1.0 - smoothstep(0.0, 1.2, min(d.x, d.y))) * (1.0 - smoothstep(0.12, 0.35, max(w.x, w.y)));
  col += vec3(1.0, 0.8, 0.55) * grid * 0.055;
  // unseen parts are only shaded
  a *= mix(0.55, 1.0, seen);
  gl_FragColor = vec4(col * a, a);
}
`;

export interface Recon {
  group: Group;
  set(recon: ReconResult | null, view: ReconView): void;
  dispose(): void;
}

export function createRecon(kit: LineKit, quality: 'high' | 'low'): Recon {
  const group = new Group();
  const box = new BoxGeometry(1, 1, 1);
  box.translate(0.5, 0.5, 0.5);
  const plane = new PlaneGeometry(1, 1);
  plane.rotateX(-Math.PI / 2);
  plane.translate(0.5, 0, 0.5);

  let texture: Data3DTexture | null = null;
  let source: ReconResult | null = null;
  let frame: FatLine | null = null;
  let cutEdge: FatLine | null = null;
  let hull: FatLine | null = null;

  const uniforms = {
    uVolume: { value: null as Data3DTexture | null },
    uMin: { value: new Vector3() },
    uSize: { value: new Vector3(1, 1, 1) },
    uDims: { value: new Vector3(1, 1, 1) },
    uThreshold: { value: 0.3 },
    uTop: { value: 1 },
    uStep: { value: 1 },
    uVoid: { value: new Color(COLORS.void) },
    uDense: { value: new Color(COLORS.dense) },
  };
  const blend = {
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  } as const;
  const volumeMaterial = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: volumeFragment,
    uniforms,
    defines: { STEPS: quality === 'high' ? 180 : 72 },
    side: BackSide,
    ...blend,
  });
  const sliceMaterial = new ShaderMaterial({ vertexShader: vertex, fragmentShader: sliceFragment, uniforms, side: DoubleSide, ...blend });
  const volume = new Mesh(box, volumeMaterial);
  const slice = new Mesh(plane, sliceMaterial);
  volume.renderOrder = 20;
  slice.renderOrder = 21;
  volume.frustumCulled = false;
  slice.frustumCulled = false;
  group.add(volume, slice);
  group.visible = false;

  function upload(recon: ReconResult): void {
    const [nx, ny, nz] = recon.dims;
    const n = nx * ny * nz;
    let strongest = 0;
    for (let i = 0; i < n; i++) {
      if (recon.coverage[i]! > 0.15) strongest = Math.max(strongest, Math.abs(recon.delta[i]!));
    }
    // an empty or flat picture must not be stretched into a bright one
    const norm = Math.max(strongest, 0.05);
    const data = new Uint8Array(n * 2);
    for (let i = 0; i < n; i++) {
      const v = Math.max(-1, Math.min(1, recon.delta[i]! / norm));
      data[i * 2] = Math.round(128 + v * 127);
      data[i * 2 + 1] = Math.round(Math.max(0, Math.min(1, recon.coverage[i]!)) * 255);
    }
    texture?.dispose();
    texture = new Data3DTexture(data, nx, ny, nz);
    texture.format = RGFormat;
    texture.type = UnsignedByteType;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
    uniforms.uVolume.value = texture;
    uniforms.uMin.value.set(...recon.min);
    uniforms.uDims.value.set(nx, ny, nz);
    uniforms.uSize.value.set(nx, ny, nz).multiplyScalar(recon.voxelM);
    uniforms.uStep.value = recon.voxelM * (quality === 'high' ? 0.45 : 0.9);
    volume.position.set(...recon.min);
    volume.scale.copy(uniforms.uSize.value);

    // corner brackets round the box the picture covers
    frame?.dispose();
    const min = new Vector3(...recon.min);
    const size = uniforms.uSize.value;
    const segments: number[] = [];
    for (let i = 0; i < 8; i++) {
      const c = new Vector3(i & 1 ? size.x : 0, i & 2 ? size.y : 0, i & 4 ? size.z : 0);
      for (const k of ['x', 'y', 'z'] as const) {
        const d = c.clone();
        d[k] += (d[k] > 0 ? -1 : 1) * size[k] * 0.13;
        segments.push(c.x + min.x, c.y + min.y, c.z + min.z, d.x + min.x, d.y + min.y, d.z + min.z);
      }
    }
    frame = kit.make(segments, COLORS.ivory, 0.9, 1.4, 0.6);
    frame.material.depthTest = false;
    frame.mesh.renderOrder = 22;
    group.add(frame.mesh);
    // and faint full edges, so the corners read as one box
    const edges: number[] = [];
    for (let i = 0; i < 8; i++) {
      for (const bit of [1, 2, 4]) {
        if (i & bit) continue;
        for (const k of [i, i | bit]) edges.push(min.x + (k & 1 ? size.x : 0), min.y + (k & 2 ? size.y : 0), min.z + (k & 4 ? size.z : 0));
      }
    }
    hull?.dispose();
    hull = kit.make(edges, COLORS.ivory, 0.8, 1, 0.14);
    hull.material.depthTest = false;
    hull.mesh.renderOrder = 22;
    group.add(hull.mesh);
    source = recon;
  }

  return {
    group,
    set(recon, view) {
      if (!recon || !view.visible) {
        group.visible = false;
        return;
      }
      if (recon !== source) upload(recon);
      group.visible = true;
      uniforms.uThreshold.value = Math.max(0.02, Math.min(0.97, view.threshold));
      const min = uniforms.uMin.value;
      const size = uniforms.uSize.value;
      cutEdge?.dispose();
      cutEdge = null;
      if (view.slice === null) {
        slice.visible = false;
        uniforms.uTop.value = min.y + size.y;
      } else {
        const y = min.y + Math.max(0.001, Math.min(1, view.slice)) * size.y;
        uniforms.uTop.value = y;
        slice.visible = true;
        slice.position.set(min.x, y, min.z);
        slice.scale.set(size.x, 1, size.z);
        const x1 = min.x + size.x;
        const z1 = min.z + size.z;
        cutEdge = kit.make(
          [min.x, y, min.z, x1, y, min.z, x1, y, min.z, x1, y, z1, x1, y, z1, min.x, y, z1, min.x, y, z1, min.x, y, min.z],
          COLORS.brass,
          1.4,
          1.6,
          0.95,
        );
        cutEdge.material.depthTest = false;
        cutEdge.mesh.renderOrder = 23;
        group.add(cutEdge.mesh);
      }
    },
    dispose() {
      frame?.dispose();
      cutEdge?.dispose();
      hull?.dispose();
      texture?.dispose();
      box.dispose();
      plane.dispose();
      volumeMaterial.dispose();
      sliceMaterial.dispose();
    },
  };
}
