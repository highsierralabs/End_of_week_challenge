// The 3D picture: the reconstruction's density differences raymarched inside the analysis box,
// with an optional horizontal cut. Cyan is emptier than the drawings, magenta denser (and
// hatched). Voxels the detectors hardly saw fade out.
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  CanvasTexture,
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
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
  type PerspectiveCamera,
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
uniform float uPerPx;
uniform float uBoost;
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
    float along = t0 + (float(i) + jitter) * dt;
    vec3 p = ro + rd * along;
    vec2 v = voxel(p);
    // seen from far away a voxel is a few pixels: thicken and brighten the strong parts so the
    // picture stays readable at the opening view (never more than five times)
    float pxPerCell = cell / max(along * uPerPx, 1e-4);
    float lift = clamp(7.0 / pxPerCell, 1.0, 5.0);
    float strength = abs(v.x);
    float seen = smoothstep(0.03, 0.28, v.y);
    float here = strength * seen;
    float s = clamp((strength - uThreshold) / max(1.0 - uThreshold, 0.02), 0.0, 1.0);
    if (s > 0.0 && seen > 0.0) {
      vec3 colour = v.x > 0.0 ? uVoid : uDense;
      // screen hatching marks the denser side
      float hatch = v.x > 0.0 ? 1.0 : 0.35 + 0.95 * step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 8.0));
      float alpha = (1.0 - exp(-(0.03 + 0.42 * s * s) * lift * seen * dt / (cell * 2.2))) * hatch;
      vec3 light = colour * (0.55 + 1.35 * s) * uBoost;
      // a glow of its own, strongest where the difference is strongest
      acc.rgb += (1.0 - acc.a) * colour * (s * s * 0.5 * lift * seen * dt / (cell * 2.0)) * hatch * uBoost;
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
        light = (colour * (0.12 + 0.75 * key + 1.25 * rim) + vec3(pow(key, 14.0) * 0.45)) * uBoost;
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
  // the transition is never zero wide: where c is locally constant fwidth is 0, and smoothstep with equal edges is undefined
  float line = (1.0 - smoothstep(0.0, max(fwidth(c) * 1.4, 1e-4), abs(fract(c + 0.5) - 0.5))) * step(0.6, c);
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

/** the spot the picture is strongest at, for a marker that stays visible when the cloud is small */
export interface ReconMarker {
  pos: Vector3;
  /** +1 emptier, -1 denser */
  sign: 1 | -1;
  /** about how far the strong part reaches, m */
  radius: number;
}

export interface Recon {
  group: Group;
  set(recon: ReconResult | null, view: ReconView): void;
  /** keep the marker a readable size and run the pulse when a picture appears; true while it runs */
  update(dt: number, camera: PerspectiveCamera, viewHeight: number, quiet: boolean): boolean;
  /** where the strongest parts are, empty when nothing is shown */
  markers(): ReconMarker[];
  /** how coarse the march is: 1 as built, 2 takes half the steps (the picture keeps its brightness) */
  setStepScale(scale: number): void;
  dispose(): void;
}

function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** a thin ring; the dense (magenta) one is dashed, so colour is not the only sign */
function ringTexture(dashed: boolean): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  if (dashed) g.setLineDash([9, 7]);
  g.beginPath();
  g.arc(64, 64, 56, 0, Math.PI * 2);
  g.stroke();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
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
  let found: ReconMarker[] = [];
  let showing = false;
  let stepScale = 1;
  let voxelM = 1;
  let cutY: number | null = null;
  /** seconds since a picture appeared; the pulse runs for PULSE_S */
  let pulse = Infinity;
  const PULSE_S = 1.6;
  const glow = glowTexture();
  const ringSolid = ringTexture(false);
  const ringDashed = ringTexture(true);
  const sprites: { core: Sprite; halo: Sprite; ring: Sprite; wave: Sprite }[] = [];
  const spriteMaterial = (map: CanvasTexture) =>
    new SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, toneMapped: false });

  const uniforms = {
    uPerPx: { value: 0.001 },
    uBoost: { value: 1 },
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
    // where it is strongest, for the marker; its size from how much is near the top strength
    found = [];
    {
      let at = -1;
      let top = 0;
      let strong = 0;
      for (let i = 0; i < n; i++) {
        const cov = recon.coverage[i]!;
        if (cov < 0.25) continue;
        const a = Math.abs(recon.delta[i]!);
        if (a > top) {
          top = a;
          at = i;
        }
        if (a >= 0.6 * norm) strong++;
      }
      const radius = Math.max(recon.voxelM * 1.5, Math.cbrt((3 * strong) / (4 * Math.PI)) * recon.voxelM);
      const at3 = (i: number) => {
        const ix = i % nx;
        const iy = Math.floor(i / nx) % ny;
        const iz = Math.floor(i / (nx * ny));
        return new Vector3(recon.min[0] + (ix + 0.5) * recon.voxelM, recon.min[1] + (iy + 0.5) * recon.voxelM, recon.min[2] + (iz + 0.5) * recon.voxelM);
      };
      if (recon.voidPeak) found.push({ pos: new Vector3(...recon.voidPeak.center), sign: 1, radius });
      if (recon.densePeak) found.push({ pos: new Vector3(...recon.densePeak.center), sign: -1, radius });
      if (!found.length && at >= 0 && top > 0.05) found.push({ pos: at3(at), sign: recon.delta[at]! >= 0 ? 1 : -1, radius });
    }
    for (const sp of sprites) {
      for (const k of ['core', 'halo', 'ring', 'wave'] as const) {
        group.remove(sp[k]);
        sp[k].material.dispose();
      }
    }
    sprites.length = 0;
    for (const m of found) {
      const color = new Color(m.sign > 0 ? COLORS.void : COLORS.dense);
      const make = (map: CanvasTexture, order: number, gain: number) => {
        const sprite = new Sprite(spriteMaterial(map));
        sprite.material.color.copy(color).multiplyScalar(gain);
        sprite.position.copy(m.pos);
        sprite.renderOrder = order;
        group.add(sprite);
        return sprite;
      };
      const ringMap = m.sign > 0 ? ringSolid : ringDashed;
      sprites.push({ core: make(glow, 26, 2.2), halo: make(glow, 25, 0.5), ring: make(ringMap, 25, 1.3), wave: make(ringMap, 25, 1.6) });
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
    voxelM = recon.voxelM;
    uniforms.uStep.value = voxelM * (quality === 'high' ? 0.45 : 0.9) * stepScale;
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
        showing = false;
        return;
      }
      const isNew = recon !== source;
      if (isNew) upload(recon);
      // a picture appearing, new or shown again, gets one small pulse
      if (isNew || !showing) pulse = 0;
      showing = true;
      group.visible = true;
      uniforms.uThreshold.value = Math.max(0.02, Math.min(0.97, view.threshold));
      const min = uniforms.uMin.value;
      const size = uniforms.uSize.value;
      cutEdge?.dispose();
      cutEdge = null;
      if (view.slice === null) {
        slice.visible = false;
        cutY = null;
        uniforms.uTop.value = min.y + size.y;
      } else {
        const y = min.y + Math.max(0.001, Math.min(1, view.slice)) * size.y;
        cutY = y;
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
    update(dt, camera, viewHeight, quiet) {
      if (!showing) return false;
      if (pulse < PULSE_S + 0.2) pulse += quiet ? PULSE_S : dt;
      const t = Math.min(1, pulse / PULSE_S);
      // brightens and settles once
      uniforms.uBoost.value = 1 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.25)) ** 2;
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      uniforms.uPerPx.value = (2 * tan) / viewHeight;
      found.forEach((m, i) => {
        const sp = sprites[i]!;
        const perPx = (2 * camera.position.distanceTo(m.pos) * tan) / viewHeight;
        // at least a 24 pixel orb however far away, and as big as the strong part really is
        const radiusPx = Math.max(12, (m.radius * 0.7) / perPx);
        const hidden = cutY !== null && m.pos.y > cutY;
        for (const k of ['core', 'halo', 'ring', 'wave'] as const) sp[k].visible = !hidden;
        sp.core.scale.setScalar(radiusPx * 1.1 * perPx);
        sp.halo.scale.setScalar(radiusPx * 3.4 * perPx);
        sp.ring.scale.setScalar(radiusPx * 2.2 * perPx);
        sp.ring.material.opacity = 0.55;
        // the wave leaves the marker and fades
        const wave = pulse < PULSE_S ? t : 1;
        sp.wave.scale.setScalar(radiusPx * (2.2 + 5.5 * wave) * perPx);
        sp.wave.material.opacity = pulse < PULSE_S ? 0.9 * (1 - wave) : 0;
      });
      return pulse < PULSE_S + 0.2;
    },
    markers: () => (showing ? found : []),
    setStepScale(scale) {
      stepScale = Math.max(1, scale);
      uniforms.uStep.value = voxelM * (quality === 'high' ? 0.45 : 0.9) * stepScale;
    },
    dispose() {
      for (const sp of sprites) for (const k of ['core', 'halo', 'ring', 'wave'] as const) sp[k].material.dispose();
      glow.dispose();
      ringSolid.dispose();
      ringDashed.dispose();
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
