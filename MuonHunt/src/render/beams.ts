// Sight lines: from each radiograph peak's origin along its direction. Cyan and unbroken for an
// excess; magenta and dashed for a deficit, so colour is not the only sign.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Mesh, ShaderMaterial, Vector2, Vector3 } from 'three';
import { COLORS, type Peak, type SiteDef } from '../contracts';
import { v3 } from './shapes';

const vertex = /* glsl */ `
attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec2 corner;
uniform float uWidth;
uniform vec2 uResolution;
varying float vAcross;
varying float vDistance;
varying float vAlong;
void main() {
  mat4 vp = projectionMatrix * viewMatrix;
  vec3 from = aFrom;
  vec3 to = aTo;
  vec4 a = vp * vec4(from, 1.0);
  vec4 b = vp * vec4(to, 1.0);
  // clip against the near plane so a line passing the camera does not flip
  float near = 0.01;
  if (a.w < near && b.w >= near) { float t = (near - a.w) / (b.w - a.w); from = mix(from, to, t); a = vp * vec4(from, 1.0); }
  if (b.w < near && a.w >= near) { float t = (near - b.w) / (a.w - b.w); to = mix(to, from, t); b = vp * vec4(to, 1.0); }
  vec2 dir = (b.xy / b.w - a.xy / a.w) * uResolution;
  dir = length(dir) > 1e-3 ? normalize(dir) : vec2(0.0, 1.0);
  vec4 p = mix(a, b, corner.x);
  p.xy += vec2(-dir.y, dir.x) * corner.y * uWidth * 2.0 / uResolution * p.w;
  gl_Position = p;
  vAcross = corner.y;
  vDistance = distance(mix(from, to, corner.x), aFrom);
  vAlong = distance(mix(from, to, corner.x), aFrom) / max(distance(aFrom, aTo), 1e-4);
}
`;

const fragment = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
uniform float uDashed;
uniform float uPeriod;
varying float vAcross;
varying float vDistance;
varying float vAlong;
void main() {
  float x = abs(vAcross);
  float core = 1.0 - smoothstep(0.08, 0.24, x);
  float glow = exp(-x * x * 5.0);
  float dash = uDashed > 0.5 ? smoothstep(0.30, 0.36, abs(fract(vDistance / uPeriod) - 0.5)) * 0.9 + 0.1 : 1.0;
  float ends = smoothstep(0.0, 0.04, vAlong) * (1.0 - smoothstep(0.82, 1.0, vAlong));
  float a = (core * 0.95 + glow * 0.3) * dash * ends * uStrength;
  vec3 col = mix(uColor, vec3(1.0), core * 0.22);
  gl_FragColor = vec4(col * 1.15, a);
}
`;

export interface Beams {
  group: Group;
  setWorld(site: SiteDef, scale: number): void;
  setPeaks(peaks: Peak[], visible: boolean): void;
  setResolution(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}

/** distance along a ray to where it leaves a box it starts in or enters; 0 if it misses */
function exitDistance(o: Vector3, d: Vector3, min: Vector3, max: Vector3): number {
  let near = -Infinity;
  let far = Infinity;
  for (const k of ['x', 'y', 'z'] as const) {
    if (Math.abs(d[k]) < 1e-9) {
      if (o[k] < min[k] || o[k] > max[k]) return 0;
      continue;
    }
    const a = (min[k] - o[k]) / d[k];
    const b = (max[k] - o[k]) / d[k];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return far > Math.max(near, 0) ? far : 0;
}

export function createBeams(): Beams {
  const group = new Group();
  const resolution = new Vector2(1, 1);
  const width = { value: 10 };
  let ratio = 1;
  let min = new Vector3();
  let max = new Vector3();
  let scale = 50;

  function clear(): void {
    for (const child of group.children as Mesh[]) {
      child.geometry.dispose();
      (child.material as ShaderMaterial).dispose();
    }
    group.clear();
  }

  return {
    group,
    setWorld(site, s) {
      scale = s;
      min = v3(site.analysis.min);
      max = v3(site.analysis.max);
      clear();
    },
    setPeaks(peaks, visible) {
      // the new lines are made before the old are dropped: a shader program nobody holds is deleted,
      // and would be built again
      const old = [...group.children] as Mesh[];
      group.clear();
      const drop = () => {
        for (const child of old) {
          child.geometry.dispose();
          (child.material as ShaderMaterial).dispose();
        }
      };
      if (!visible) {
        drop();
        return;
      }
      for (const peak of peaks) {
        const from = v3(peak.origin);
        const dir = v3(peak.direction).normalize();
        const exit = exitDistance(from, dir, min, max);
        const length = exit > 0 ? exit + scale * 0.14 : scale * 0.9;
        const to = from.clone().addScaledVector(dir, length);
        const g = new BufferGeometry();
        const a = new Float32Array(12);
        const b = new Float32Array(12);
        for (let i = 0; i < 4; i++) {
          a.set([from.x, from.y, from.z], i * 3);
          b.set([to.x, to.y, to.z], i * 3);
        }
        g.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
        g.setAttribute('aFrom', new BufferAttribute(a, 3));
        g.setAttribute('aTo', new BufferAttribute(b, 3));
        g.setAttribute('corner', new BufferAttribute(new Float32Array([0, -1, 1, -1, 1, 1, 0, 1]), 2));
        g.setIndex([0, 1, 2, 0, 2, 3]);
        const strength = Math.min(1, Math.max(0.45, peak.sigma / 9));
        const material = new ShaderMaterial({
          vertexShader: vertex,
          fragmentShader: fragment,
          uniforms: {
            uColor: { value: new Color(peak.sign > 0 ? COLORS.void : COLORS.dense) },
            uStrength: { value: strength },
            uDashed: { value: peak.sign > 0 ? 0 : 1 },
            uPeriod: { value: scale * 0.05 },
            uWidth: width,
            uResolution: { value: resolution },
          },
          transparent: true,
          depthWrite: false,
          depthTest: false,
          blending: AdditiveBlending,
        });
        const mesh = new Mesh(g, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = 0;
        group.add(mesh);
      }
      drop();
    },
    setResolution(w, h, r) {
      ratio = r;
      resolution.set(w * ratio, h * ratio);
      width.value = 9 * ratio;
    },
    dispose: clear,
  };
}
