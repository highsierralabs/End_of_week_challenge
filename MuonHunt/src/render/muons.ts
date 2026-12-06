// Falling muons, drawn as thin streaks: zenith angles spread like cos^2, some fading inside the
// stone, some shown reaching a detector. An illustration, not the physics model: the rate, speed
// and stopping depths here are chosen to be seen; the counting is the engine's.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { MATERIALS, type Body, type Vec3 } from '../contracts';
import { raySegments } from '../geometry';
import type { Target } from './instruments';

/** at most this many detector hits are reported a second */
export const MAX_HITS_PER_SECOND = 12;

const vertex = /* glsl */ `
attribute vec2 corner;
attribute vec3 aStart;
attribute vec3 aDir;
attribute vec4 aRun;
uniform float uNow;
uniform float uLength;
uniform float uWidth;
uniform vec2 uResolution;
varying float vAlong;
varying float vAcross;
varying float vBright;
varying float vSpark;
void main() {
  float travel = (uNow - aRun.x) * aRun.y;
  float stopAt = aRun.z;
  float head = clamp(travel, 0.0, stopAt);
  float tail = clamp(travel - uLength, 0.0, stopAt);
  if (travel <= 0.0 || tail >= stopAt - 1e-4) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  mat4 vp = projectionMatrix * viewMatrix;
  vec4 a = vp * vec4(aStart + aDir * tail, 1.0);
  vec4 b = vp * vec4(aStart + aDir * head, 1.0);
  if (a.w <= 0.0 || b.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 dir = (b.xy / b.w - a.xy / a.w) * uResolution;
  dir = length(dir) > 1e-3 ? normalize(dir) : vec2(0.0, 1.0);
  vec4 p = mix(a, b, corner.x);
  p.xy += vec2(-dir.y, dir.x) * corner.y * uWidth * 2.0 / uResolution * p.w;
  gl_Position = p;
  vAlong = corner.x;
  vAcross = corner.y;
  float over = max(travel - stopAt, 0.0);
  vBright = aRun.w * (1.0 - smoothstep(0.0, uLength, over));
  vSpark = step(0.001, over) * (1.0 - smoothstep(0.0, uLength * 0.45, over));
}
`;

const fragment = /* glsl */ `
uniform vec3 uTail;
uniform vec3 uHead;
varying float vAlong;
varying float vAcross;
varying float vBright;
varying float vSpark;
void main() {
  float soft = 1.0 - smoothstep(0.15, 1.0, abs(vAcross));
  // MSAA can carry a varying just past its range: never hand pow() a negative base
  float along = clamp(vAlong, 0.0, 1.0);
  float a = pow(along, 1.7) * soft * vBright;
  vec3 col = mix(uTail, uHead, along * along);
  a += vSpark * smoothstep(0.86, 1.0, along) * soft * 0.8;
  gl_FragColor = vec4(col, a);
}
`;

interface Pool {
  mesh: Mesh;
  start: InstancedBufferAttribute;
  dir: InstancedBufferAttribute;
  run: InstancedBufferAttribute;
  material: ShaderMaterial;
  next: number;
  size: number;
  /** when the last streak spawned will be gone */
  until: number;
}

function pool(size: number, tail: string, head: string, intensity: number, depthTest: boolean): Pool {
  const base = new BufferGeometry();
  base.setAttribute('corner', new BufferAttribute(new Float32Array([0, -1, 1, -1, 1, 1, 0, 1]), 2));
  base.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
  const g = new InstancedBufferGeometry();
  g.index = null;
  g.setAttribute('corner', base.getAttribute('corner'));
  g.setAttribute('position', base.getAttribute('position'));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const attr = (n: number) => {
    const a = new InstancedBufferAttribute(new Float32Array(size * n), n);
    a.setUsage(DynamicDrawUsage);
    return a;
  };
  const start = attr(3);
  const dir = attr(3);
  const run = attr(4);
  g.setAttribute('aStart', start);
  g.setAttribute('aDir', dir);
  g.setAttribute('aRun', run);
  g.instanceCount = size;
  const material = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      uNow: { value: 0 },
      uLength: { value: 10 },
      uWidth: { value: 1 },
      uResolution: { value: new Vector2(1, 1) },
      uTail: { value: new Color(tail).multiplyScalar(intensity * 0.7) },
      uHead: { value: new Color(head).multiplyScalar(intensity) },
    },
    transparent: true,
    depthWrite: false,
    depthTest,
    blending: AdditiveBlending,
  });
  const mesh = new Mesh(g, material);
  mesh.frustumCulled = false;
  return { mesh, start, dir, run, material, next: 0, size, until: 0 };
}

export interface Muons {
  /** streaks in the world, hidden behind what is solid */
  sky: Group;
  /** streaks bound for detectors, drawn over the scene */
  aimed: Group;
  setWorld(bodies: Body[], scale: number, footprint: number): void;
  setResolution(width: number, height: number, pixelRatio: number): void;
  /** streaks a second from the sky, and a second aimed at detectors */
  setRates(sky: number, aimed: number): void;
  /** fill the sky at once, as if it had been raining all along */
  prefill(): void;
  update(dt: number, targets: Target[], onHit: (id: string, x: number, y: number) => void): void;
  /** true while any streak is still in the air */
  alive(): boolean;
  /** what share of the streaks to draw, 0..1: fewer fall, and a smaller pool is drawn */
  setBudget(share: number): void;
  dispose(): void;
}

export function createMuons(quality: 'high' | 'low'): Muons {
  const skyPool = pool(quality === 'high' ? 700 : 280, '#8d86d8', '#fff1d6', 1.0, true);
  const aimedPool = pool(48, '#ffb765', '#fffbe9', 1.55, false);
  skyPool.mesh.renderOrder = 25;
  aimedPool.mesh.renderOrder = 9;
  const sky = new Group();
  const aimed = new Group();
  sky.add(skyPool.mesh);
  aimed.add(aimedPool.mesh);

  let now = 0;
  let share = 1;
  const skyMax = skyPool.size;
  let bodies: Body[] = [];
  let scale = 50;
  let reach = 60;
  let skyRate = 0;
  let aimedRate = 0;
  let skyDebt = 0;
  let aimedDebt = 0;
  let tokens = MAX_HITS_PER_SECOND;
  let turn = 0;
  let pending: { at: number; id: string; x: number; y: number }[] = [];

  const speed = () => scale * 1.5;
  const length = () => scale * 0.15;

  function emit(p: Pool, start: Vector3, dir: Vector3, stopAt: number, born: number, velocity: number, bright: number): void {
    const i = p.next;
    p.next = (p.next + 1) % p.size;
    p.start.setXYZ(i, start.x, start.y, start.z);
    p.dir.setXYZ(i, dir.x, dir.y, dir.z);
    p.run.setXYZW(i, born, velocity, stopAt, bright);
    for (const a of [p.start, p.dir, p.run]) a.needsUpdate = true;
    p.until = Math.max(p.until, born + (stopAt + length()) / velocity);
  }

  /** how far a muon gets: a rough picture of "more rock, fewer get through" */
  function stopDistance(origin: Vec3, dir: Vec3, ground: number): number {
    const range = scale * 0.9 * (Math.pow(Math.random() + 1e-6, -0.62) - 1);
    let spent = 0;
    for (const seg of raySegments(origin, dir, bodies)) {
      if (seg.t0 >= ground) break;
      const rho = MATERIALS[seg.body.material].density;
      const cost = rho * (Math.min(seg.t1, ground) - seg.t0);
      if (spent + cost > range && rho > 0.1) return Math.min(ground, seg.t0 + (range - spent) / rho);
      spent += cost;
    }
    return ground;
  }

  function fall(born: number): void {
    const cos = Math.cbrt(Math.random() * 0.97 + 0.03);
    const sin = Math.sqrt(1 - cos * cos);
    const phi = Math.random() * Math.PI * 2;
    const dir: Vec3 = [sin * Math.cos(phi), -cos, sin * Math.sin(phi)];
    const top = scale * 2.1;
    // aim at a point on the ground, then back up to the starting height
    const r = reach * Math.sqrt(Math.random());
    const a = Math.random() * Math.PI * 2;
    const t = top / cos;
    const origin: Vec3 = [Math.cos(a) * r - dir[0] * t, top, Math.sin(a) * r - dir[2] * t];
    const stop = stopDistance(origin, dir, t);
    emit(skyPool, new Vector3(...origin), new Vector3(...dir), stop, born, speed() * (0.85 + Math.random() * 0.3), 0.2 + 0.55 * Math.random() ** 2);
  }

  function aim(target: Target): void {
    // a direction the telescope accepts, coming down from above
    const dir = new Vector3();
    for (let tries = 0; tries < 8; tries++) {
      const u = (Math.random() - 0.5) * 1.5 * target.uMax;
      const v = (Math.random() - 0.5) * 1.5 * target.uMax;
      dir.copy(target.n).addScaledVector(target.r, u).addScaledVector(target.w, v).normalize();
      if (dir.y > 0.22) break;
    }
    if (dir.y <= 0.1) return;
    const x = (Math.random() - 0.5) * 0.6;
    const y = (Math.random() - 0.5) * 0.6;
    // image axes: w is the plane's first axis, r its second
    const point = target.position.clone().addScaledVector(target.w, x * target.side).addScaledVector(target.r, y * target.side);
    const far = Math.max(scale * 0.5, Math.min(scale * 1.25, (scale * 1.6 - point.y) / dir.y));
    const start = point.clone().addScaledVector(dir, far);
    const velocity = speed() * 1.25;
    emit(aimedPool, start, dir.clone().negate(), far, now, velocity, 0.95);
    pending.push({ at: now + far / velocity, id: target.id, x: x + 0.5, y: y + 0.5 });
  }

  return {
    sky,
    aimed,
    setWorld(next, s, footprint) {
      bodies = next;
      scale = s;
      reach = Math.max(footprint, s) * 1.5;
      pending = [];
      for (const p of [skyPool, aimedPool]) {
        (p.run.array as Float32Array).fill(0);
        p.run.needsUpdate = true;
        p.until = 0;
        p.material.uniforms.uLength!.value = length() * (p === aimedPool ? 0.9 : 1);
      }
    },
    setResolution(width, height, ratio) {
      for (const p of [skyPool, aimedPool]) {
        (p.material.uniforms.uResolution!.value as Vector2).set(width * ratio, height * ratio);
        p.material.uniforms.uWidth!.value = ratio * (p === aimedPool ? 1.5 : 0.85);
      }
    },
    setRates(a, b) {
      skyRate = a * share;
      aimedRate = b;
    },
    setBudget(next) {
      share = Math.min(1, Math.max(0.05, next));
      // a smaller pool is drawn, and what was in the part left out is gone
      const size = Math.max(8, Math.round(skyMax * share));
      const run = skyPool.run.array as Float32Array;
      run.fill(0, size * 4, skyMax * 4);
      skyPool.run.needsUpdate = true;
      skyPool.size = size;
      skyPool.next %= size;
      (skyPool.mesh.geometry as InstancedBufferGeometry).instanceCount = size;
    },
    prefill() {
      const lifetime = (scale * 2.3) / speed();
      const n = Math.min(skyPool.size, Math.round(skyRate * lifetime));
      for (let i = 0; i < n; i++) fall(now - Math.random() * lifetime);
    },
    update(dt, targets, onHit) {
      now += dt;
      skyPool.material.uniforms.uNow!.value = now;
      aimedPool.material.uniforms.uNow!.value = now;
      skyDebt += skyRate * dt;
      while (skyDebt >= 1) {
        skyDebt -= 1;
        fall(now - Math.random() * dt);
      }
      if (targets.length && aimedRate > 0) {
        aimedDebt = Math.min(2, aimedDebt + aimedRate * dt);
        while (aimedDebt >= 1) {
          aimedDebt -= 1;
          aim(targets[turn++ % targets.length]!);
        }
      } else aimedDebt = 0;
      tokens = Math.min(2, tokens + MAX_HITS_PER_SECOND * dt);
      if (pending.length) {
        const rest: typeof pending = [];
        for (const hit of pending) {
          if (hit.at > now) rest.push(hit);
          else if (tokens >= 1 && targets.some((t) => t.id === hit.id)) {
            tokens -= 1;
            onHit(hit.id, hit.x, hit.y);
          }
        }
        pending = rest;
      }
    },
    alive: () => skyRate > 0 || (aimedRate > 0 && pending.length > 0) || now < skyPool.until || now < aimedPool.until,
    dispose() {
      for (const p of [skyPool, aimedPool]) {
        p.mesh.geometry.dispose();
        p.material.dispose();
      }
    },
  };
}
