// A small expedition camp beside the site: two canvas tents, a few crates and a lamp, at true size.
// Scenery only: it is not part of any site's data, and shows how big the structure is.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
} from 'three';
import type { SiteDef } from '../contracts';
import type { Environment } from './environment';
import { HAZE, SKY } from './glsl';
import type { SiteLayout } from './layout';
import { shapeBounds } from './shapes';

const vertex = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const fragment = /* glsl */ `
${SKY}
${HAZE}
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uBounce;
uniform vec3 uColor;
uniform float uGlow;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  float wrap = clamp((dot(n, uSunDir) + 0.2) / 1.2, 0.0, 1.0);
  vec3 col = uColor * (uSunColor * wrap * 0.9 + mix(uBounce, uSkyAmbient, 0.5 + 0.5 * n.y) * 1.3);
  // canvas lit from inside
  col += vec3(1.5, 0.66, 0.2) * uGlow * (0.55 + 0.45 * (1.0 - clamp(vWorld.y / 2.2, 0.0, 1.0)));
  gl_FragColor = vec4(applyHaze(col, vWorld), 1.0);
}
`;

/** a ridge tent: width along x, ridge along z */
function tentGeometry(width: number, height: number, length: number): { shell: BufferGeometry; ends: BufferGeometry } {
  const w = width / 2;
  const l = length / 2;
  const build = (tris: number[][]) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(tris.flat()), 3));
    g.computeVertexNormals();
    return g;
  };
  const a = [-w, 0, -l];
  const b = [w, 0, -l];
  const c = [0, height, -l];
  const d = [-w, 0, l];
  const e = [w, 0, l];
  const f = [0, height, l];
  return { shell: build([a, d, f, a, f, c, e, b, c, e, c, f]), ends: build([b, a, c, d, e, f]) };
}

export interface Camp {
  group: Group;
  /** x, z, reach, strength of the lamplight on the sand */
  lamp: Vector4;
  place(site: SiteDef, layout: SiteLayout, heightAt: (x: number, z: number) => number): void;
  dispose(): void;
}

export function createCamp(env: Environment): Camp {
  const group = new Group();
  const lamp = new Vector4(0, 0, 6, 0);
  const material = (hex: string, glow = 0) =>
    new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        uSunDir: env.uSunDir,
        uSunColor: env.uSunColor,
        uSkyAmbient: env.uSkyAmbient,
        uBounce: env.uBounce,
        uHaze: env.uHaze,
        uColor: { value: new Color(hex) },
        uGlow: { value: glow },
      },
      side: 2,
    });
  const canvas = material('#cdb48c');
  const canvasDim = material('#a8855f');
  const door = material('#7a5236', 0.75);
  const wood = material('#6e4a30');
  const lampMat = new MeshBasicMaterial({ color: new Color('#ffc46a').multiplyScalar(6) });

  const tent = tentGeometry(3.2, 2.1, 4.2);
  const small = tentGeometry(2.4, 1.6, 3);
  const crate = new BoxGeometry(0.9, 0.7, 0.9);
  const post = new BoxGeometry(0.08, 1.8, 0.08);
  const bulb = new SphereGeometry(0.16, 12, 8);

  const parts = new Group();
  const addTent = (g: typeof tent, shell: ShaderMaterial, x: number, z: number, turn: number) => {
    const t = new Group();
    t.add(new Mesh(g.shell, shell), new Mesh(g.ends, door));
    t.position.set(x, 0, z);
    t.rotation.y = turn;
    parts.add(t);
  };
  addTent(tent, canvas, -3.2, -1.2, 0.5);
  addTent(small, canvasDim, 2.9, -2.4, -0.45);
  for (const [x, y, z, turn] of [
    [1.7, 0.35, 1.6, 0.3],
    [2.75, 0.35, 1.2, -0.2],
    [2.15, 1.05, 1.45, 0.75],
  ] as const) {
    const m = new Mesh(crate, wood);
    m.position.set(x, y, z);
    m.rotation.y = turn;
    parts.add(m);
  }
  const pole = new Mesh(post, wood);
  pole.position.set(0, 0.9, 0.6);
  const light = new Mesh(bulb, lampMat);
  light.position.set(0, 1.9, 0.6);
  parts.add(pole, light);
  group.add(parts);

  return {
    group,
    lamp,
    place(site, layout, heightAt) {
      const { scale, host } = layout;
      const view = (site.view.azimuthDeg * Math.PI) / 180;
      const centre = host.min.clone().add(host.max).multiplyScalar(0.5);
      const boxes = site.known.map((b) => shapeBounds(b.shape));
      const taken = (x: number, z: number) =>
        boxes.some((b) => x > b.min.x - 7 && x < b.max.x + 7 && z > b.min.z - 7 && z < b.max.z + 7) ||
        site.pads.some((pad) => Math.hypot(pad.position[0] - x, pad.position[2] - z) < 10);
      let spot: Vector3 | null = null;
      // beside the opening view, clear of everything the site holds and of the pads
      for (const turn of [-112, 112, -92, 92, -135, 135, -66, 66]) {
        const a = view + (turn * Math.PI) / 180;
        let d = 6;
        while (d < scale * 3 && taken(centre.x + Math.cos(a) * d, centre.z + Math.sin(a) * d)) d += 2;
        d += 3 + scale * 0.07;
        const x = centre.x + Math.cos(a) * d;
        const z = centre.z + Math.sin(a) * d;
        if (d < scale * 3 && !taken(x, z)) {
          spot = new Vector3(x, 0, z);
          break;
        }
      }
      group.visible = !!spot;
      lamp.w = 0;
      if (!spot) return;
      spot.y = heightAt(spot.x, spot.z);
      parts.position.copy(spot);
      parts.rotation.y = -view + 0.4;
      lamp.set(spot.x, spot.z, 7.5, 0.9);
    },
    dispose() {
      for (const g of [tent.shell, tent.ends, small.shell, small.ends, crate, post, bulb]) g.dispose();
      for (const m of [canvas, canvasDim, door, wood]) m.dispose();
      lampMat.dispose();
    },
  };
}
