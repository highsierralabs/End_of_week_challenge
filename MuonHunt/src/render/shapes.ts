// Meshes, outlines and bounds for the six contract shapes. Everything the scene draws of a site
// comes through here, from SiteDef data. Point tests are src/geometry's.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Body, MaterialId, Shape, Vec3 } from '../contracts';
import { containsPoint } from '../geometry';

export interface Bounds {
  min: Vector3;
  max: Vector3;
}

const UP = new Vector3(0, 1, 0);
const XAXIS = new Vector3(1, 0, 0);

export const v3 = (a: Vec3): Vector3 => new Vector3(a[0], a[1], a[2]);

/** Rotation of a box: yaw about +y, then pitch about its own x axis (positive raises local +z). */
export function boxQuaternion(yaw = 0, pitch = 0): Quaternion {
  const q = new Quaternion().setFromAxisAngle(UP, yaw);
  return q.multiply(new Quaternion().setFromAxisAngle(XAXIS, -pitch));
}

export function shapeCentre(s: Shape): Vector3 {
  switch (s.kind) {
    case 'box':
    case 'ellipsoid':
      return v3(s.center);
    case 'pyramid':
      return new Vector3(s.base[0], s.base[1] + s.height / 4, s.base[2]);
    case 'frustum':
      return new Vector3(s.base[0], s.base[1] + s.height * 0.4, s.base[2]);
    case 'dome':
      return new Vector3(s.base[0], s.base[1] + s.radii[1] * 0.375, s.base[2]);
    case 'cylinder':
      return v3(s.a).add(v3(s.b)).multiplyScalar(0.5);
  }
}

export function shapeBounds(s: Shape): Bounds {
  switch (s.kind) {
    case 'box': {
      const c = v3(s.center);
      const q = boxQuaternion(s.yaw, s.pitch);
      const min = new Vector3(Infinity, Infinity, Infinity);
      const max = min.clone().negate();
      for (let i = 0; i < 8; i++) {
        const p = new Vector3(
          ((i & 1 ? 1 : -1) * s.size[0]) / 2,
          ((i & 2 ? 1 : -1) * s.size[1]) / 2,
          ((i & 4 ? 1 : -1) * s.size[2]) / 2,
        ).applyQuaternion(q).add(c);
        min.min(p);
        max.max(p);
      }
      return { min, max };
    }
    case 'pyramid': {
      const [x, y, z] = s.base;
      const w = s.halfWidth;
      return { min: new Vector3(x - w, y, z - w), max: new Vector3(x + w, y + s.height, z + w) };
    }
    case 'frustum': {
      const [x, y, z] = s.base;
      const r = Math.max(s.radiusBottom, s.radiusTop);
      return { min: new Vector3(x - r, y, z - r), max: new Vector3(x + r, y + s.height, z + r) };
    }
    case 'dome': {
      const [x, y, z] = s.base;
      const [rx, ry, rz] = s.radii;
      return { min: new Vector3(x - rx, y, z - rz), max: new Vector3(x + rx, y + ry, z + rz) };
    }
    case 'ellipsoid': {
      const c = v3(s.center);
      const r = v3(s.radii);
      return { min: c.clone().sub(r), max: c.add(r) };
    }
    case 'cylinder': {
      const a = v3(s.a);
      const b = v3(s.b);
      const d = b.clone().sub(a).normalize();
      const e = new Vector3(
        Math.sqrt(Math.max(0, 1 - d.x * d.x)),
        Math.sqrt(Math.max(0, 1 - d.y * d.y)),
        Math.sqrt(Math.max(0, 1 - d.z * d.z)),
      ).multiplyScalar(s.radius);
      return { min: a.clone().min(b).sub(e), max: a.max(b).add(e) };
    }
  }
}

export function shapeVolume(s: Shape): number {
  switch (s.kind) {
    case 'box':
      return s.size[0] * s.size[1] * s.size[2];
    case 'pyramid':
      return (4 * s.halfWidth * s.halfWidth * s.height) / 3;
    case 'frustum':
      return (Math.PI / 3) * s.height * (s.radiusBottom ** 2 + s.radiusBottom * s.radiusTop + s.radiusTop ** 2);
    case 'dome':
      return (2 / 3) * Math.PI * s.radii[0] * s.radii[1] * s.radii[2];
    case 'ellipsoid':
      return (4 / 3) * Math.PI * s.radii[0] * s.radii[1] * s.radii[2];
    case 'cylinder':
      return Math.PI * s.radius ** 2 * v3(s.a).distanceTo(v3(s.b));
  }
}

export interface Classified {
  /** the stone that holds everything else */
  hosts: Body[];
  /** known air spaces */
  voids: Body[];
  /** known solids inside or beside a host (plugs, casks, ore) */
  features: Body[];
}

/** Hosts are solids whose centre is in no earlier body, or that are large beside what holds them. */
export function classify(bodies: Body[]): Classified {
  const out: Classified = { hosts: [], voids: [], features: [] };
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i]!;
    if (b.material === 'air') {
      out.voids.push(b);
      continue;
    }
    const c = shapeCentre(b.shape).toArray() as Vec3;
    let holder: Body | null = null;
    for (let j = 0; j < i; j++) if (containsPoint(bodies[j]!.shape, c)) holder = bodies[j]!;
    if (!holder || (holder.material !== 'air' && shapeVolume(b.shape) > 0.5 * shapeVolume(holder.shape))) out.hosts.push(b);
    else out.features.push(b);
  }
  return out;
}

export const NATURAL: ReadonlySet<MaterialId> = new Set<MaterialId>(['rock', 'scoria', 'basalt', 'sand', 'ore']);

// ---- meshes ---------------------------------------------------------------------------------

function pyramidGeometry(hw: number, h: number): BufferGeometry {
  const a: Vec3 = [-hw, 0, -hw];
  const b: Vec3 = [hw, 0, -hw];
  const c: Vec3 = [hw, 0, hw];
  const d: Vec3 = [-hw, 0, hw];
  const top: Vec3 = [0, h, 0];
  // counter-clockwise seen from outside
  const tris: Vec3[] = [b, a, top, c, b, top, d, c, top, a, d, top, a, b, c, a, c, d];
  const pos = new Float32Array(tris.length * 3);
  tris.forEach((p, i) => pos.set(p, i * 3));
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const sz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), sx), l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), sx), sy),
    l(l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), sx), l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), sx), sy),
    sz,
  );
}

/**
 * Roughen a natural hill or cone for looks. Vertices only move inward (never past the true
 * surface), by at most `depth` of the radius, and not at all at the base.
 */
function roughen(g: BufferGeometry, height: number, radius: number, depth: number): void {
  const pos = g.getAttribute('position') as BufferAttribute;
  const p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const hr = Math.hypot(p.x, p.z);
    if (hr < 1e-6) continue;
    const ang = Math.atan2(p.z, p.x);
    const cx = Math.cos(ang) * 3;
    const cz = Math.sin(ang) * 3;
    const yn = p.y / height;
    // gullies run down the slope, with smaller lumps on top
    // gullies run down the slope but fade out towards the top, where they would all converge
    const gully = Math.abs(noise3(cx * 1.9, yn * 1.3, cz * 1.9) * 2 - 1);
    const lump = noise3((p.x / radius) * 4.5, yn * 4, (p.z / radius) * 4.5);
    const crag = noise3((p.x / radius) * 10 + 3, yn * 9, (p.z / radius) * 10);
    const amount = depth * (0.34 * (1 - gully) * (1 - smoothStep(0.55, 0.95, yn)) + 0.5 * lump + 0.34 * crag) * Math.min(1, yn * 5);
    const k = Math.max(0, hr - radius * amount) / hr;
    pos.setXYZ(i, p.x * k, p.y - height * amount * 0.35 * yn, p.z * k);
  }
  g.computeVertexNormals();
  // a pole or a rim vertex can end up with no face to take a normal from: point it up
  const nor = g.getAttribute('normal') as BufferAttribute;
  for (let i = 0; i < nor.count; i++) {
    if (Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) < 0.5) nor.setXYZ(i, 0, 1, 0);
  }
}

const smoothStep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function merge(parts: BufferGeometry[]): BufferGeometry {
  let total = 0;
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of flat) total += g.getAttribute('position').count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  let at = 0;
  for (const g of flat) {
    pos.set(g.getAttribute('position').array as Float32Array, at);
    nor.set(g.getAttribute('normal').array as Float32Array, at);
    at += g.getAttribute('position').count * 3;
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3));
  out.setAttribute('normal', new BufferAttribute(nor, 3));
  return out;
}

/** The surface of a shape in world coordinates. `rough` is only for natural hosts. */
export function shapeGeometry(s: Shape, rough = false): BufferGeometry {
  switch (s.kind) {
    case 'box': {
      const g = new BoxGeometry(s.size[0], s.size[1], s.size[2]);
      g.applyQuaternion(boxQuaternion(s.yaw, s.pitch));
      g.translate(s.center[0], s.center[1], s.center[2]);
      return merge([g]);
    }
    case 'pyramid': {
      const g = pyramidGeometry(s.halfWidth, s.height);
      g.translate(s.base[0], s.base[1], s.base[2]);
      return g;
    }
    case 'frustum': {
      const side = new CylinderGeometry(Math.max(s.radiusTop, 0), s.radiusBottom, s.height, rough ? 160 : 64, rough ? 40 : 1, true);
      side.translate(0, s.height / 2, 0);
      if (rough) roughen(side, s.height, s.radiusBottom, 0.11);
      const parts = [side];
      const bottom = new CircleGeometry(s.radiusBottom, 64);
      bottom.rotateX(Math.PI / 2);
      parts.push(bottom as unknown as CylinderGeometry);
      if (s.radiusTop > 0) {
        let topR = s.radiusTop;
        let topY = s.height;
        if (rough) {
          // meet the roughened rim
          topR *= 0.92;
          topY *= 0.975;
        }
        const top = new CircleGeometry(topR, 64);
        top.rotateX(-Math.PI / 2);
        top.translate(0, topY, 0);
        parts.push(top as unknown as CylinderGeometry);
      }
      const g = merge(parts);
      g.translate(s.base[0], s.base[1], s.base[2]);
      return g;
    }
    case 'dome': {
      const side = new SphereGeometry(1, rough ? 192 : 64, rough ? 64 : 24, 0, Math.PI * 2, 0, Math.PI / 2);
      side.scale(s.radii[0], s.radii[1], s.radii[2]);
      if (rough) roughen(side, s.radii[1], Math.max(s.radii[0], s.radii[2]), 0.1);
      const bottom = new CircleGeometry(1, 96);
      bottom.rotateX(Math.PI / 2);
      bottom.scale(s.radii[0], 1, s.radii[2]);
      const g = merge([side, bottom]);
      g.translate(s.base[0], s.base[1], s.base[2]);
      return g;
    }
    case 'ellipsoid': {
      const g = new SphereGeometry(1, 48, 32);
      g.scale(s.radii[0], s.radii[1], s.radii[2]);
      g.translate(s.center[0], s.center[1], s.center[2]);
      return merge([g]);
    }
    case 'cylinder': {
      const a = v3(s.a);
      const b = v3(s.b);
      const axis = b.clone().sub(a);
      const len = axis.length();
      const g = new CylinderGeometry(s.radius, s.radius, len, 40, 1, false);
      g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, axis.divideScalar(len)));
      const mid = a.add(b).multiplyScalar(0.5);
      g.translate(mid.x, mid.y, mid.z);
      return merge([g]);
    }
  }
}

// ---- outlines -------------------------------------------------------------------------------

function polyline(out: number[], pts: Vector3[]): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    out.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
}

function ellipse(centre: Vector3, u: Vector3, v: Vector3, from = 0, to = Math.PI * 2, n = 64): Vector3[] {
  const pts: Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = from + ((to - from) * i) / n;
    pts.push(centre.clone().addScaledVector(u, Math.cos(t)).addScaledVector(v, Math.sin(t)));
  }
  return pts;
}

/** The lines that make a shape's form readable, as segment pairs (x,y,z, x,y,z, ...). */
export function shapeOutline(s: Shape, rough = false): number[] {
  const out: number[] = [];
  switch (s.kind) {
    case 'box': {
      const q = boxQuaternion(s.yaw, s.pitch);
      const c = v3(s.center);
      const corner = (i: number) =>
        new Vector3(
          ((i & 1 ? 1 : -1) * s.size[0]) / 2,
          ((i & 2 ? 1 : -1) * s.size[1]) / 2,
          ((i & 4 ? 1 : -1) * s.size[2]) / 2,
        ).applyQuaternion(q).add(c);
      for (let i = 0; i < 8; i++)
        for (const bit of [1, 2, 4]) if (!(i & bit)) polyline(out, [corner(i), corner(i | bit)]);
      break;
    }
    case 'pyramid': {
      const [x, y, z] = s.base;
      const w = s.halfWidth;
      const corners = [
        new Vector3(x - w, y, z - w),
        new Vector3(x + w, y, z - w),
        new Vector3(x + w, y, z + w),
        new Vector3(x - w, y, z + w),
      ];
      const top = new Vector3(x, y + s.height, z);
      for (let i = 0; i < 4; i++) {
        polyline(out, [corners[i]!, corners[(i + 1) % 4]!]);
        polyline(out, [corners[i]!, top]);
      }
      break;
    }
    case 'frustum': {
      const base = v3(s.base);
      const top = base.clone().add(new Vector3(0, s.height, 0));
      const ring = (c: Vector3, r: number) => ellipse(c, new Vector3(r, 0, 0), new Vector3(0, 0, r), 0, Math.PI * 2, 96);
      polyline(out, ring(base, s.radiusBottom));
      if (!rough) {
        if (s.radiusTop > 0) polyline(out, ring(top, s.radiusTop));
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2 + Math.PI / 4;
          polyline(out, [
            base.clone().add(new Vector3(Math.cos(a) * s.radiusBottom, 0, Math.sin(a) * s.radiusBottom)),
            top.clone().add(new Vector3(Math.cos(a) * s.radiusTop, 0, Math.sin(a) * s.radiusTop)),
          ]);
        }
      }
      break;
    }
    case 'dome': {
      const c = v3(s.base);
      const [rx, ry, rz] = s.radii;
      polyline(out, ellipse(c, new Vector3(rx, 0, 0), new Vector3(0, 0, rz), 0, Math.PI * 2, 96));
      if (!rough) {
        polyline(out, ellipse(c, new Vector3(rx, 0, 0), new Vector3(0, ry, 0), 0, Math.PI));
        polyline(out, ellipse(c, new Vector3(0, 0, rz), new Vector3(0, ry, 0), 0, Math.PI));
      }
      break;
    }
    case 'ellipsoid': {
      const c = v3(s.center);
      const [rx, ry, rz] = s.radii;
      polyline(out, ellipse(c, new Vector3(rx, 0, 0), new Vector3(0, 0, rz)));
      polyline(out, ellipse(c, new Vector3(rx, 0, 0), new Vector3(0, ry, 0)));
      polyline(out, ellipse(c, new Vector3(0, 0, rz), new Vector3(0, ry, 0)));
      break;
    }
    case 'cylinder': {
      const a = v3(s.a);
      const b = v3(s.b);
      const d = b.clone().sub(a).normalize();
      const u = Math.abs(d.y) < 0.9 ? new Vector3().crossVectors(d, UP).normalize() : new Vector3(1, 0, 0);
      const w = new Vector3().crossVectors(d, u).normalize();
      const uu = u.multiplyScalar(s.radius);
      const ww = w.multiplyScalar(s.radius);
      polyline(out, ellipse(a, uu, ww, 0, Math.PI * 2, 40));
      polyline(out, ellipse(b, uu, ww, 0, Math.PI * 2, 40));
      for (let i = 0; i < 4; i++) {
        const t = (i * Math.PI) / 2;
        const off = uu.clone().multiplyScalar(Math.cos(t)).addScaledVector(ww, Math.sin(t));
        polyline(out, [a.clone().add(off), b.clone().add(off)]);
      }
      break;
    }
  }
  return out;
}
