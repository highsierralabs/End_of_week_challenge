import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export class Stock {
  readonly geometries = new Set<THREE.BufferGeometry>();
  readonly materials = new Set<THREE.Material>();
  readonly textures = new Set<THREE.Texture>();
  renderer: THREE.WebGLRenderer;
  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
  }
  geometry<G extends THREE.BufferGeometry>(g: G): G {
    this.geometries.add(g);
    return g;
  }
  material(opts: THREE.MeshStandardMaterialParameters) {
    const m = new THREE.MeshStandardMaterial(opts);
    this.materials.add(m);
    return m;
  }
  texture(image: HTMLCanvasElement | HTMLImageElement) {
    const tex = new THREE.Texture(image);
    tex.needsUpdate = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures.add(tex);
    return tex;
  }
  mesh(
    g: THREE.BufferGeometry,
    m: THREE.Material | THREE.Material[],
    parent: THREE.Object3D,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const mesh = new THREE.Mesh(this.geometry(g), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  rounded(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    r: number,
    m: THREE.Material | THREE.Material[],
    x: number,
    y: number,
    z: number,
  ) {
    return this.mesh(new RoundedBoxGeometry(w, h, d, 2, r), m, parent, x, y, z);
  }
  box(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    m: THREE.Material | THREE.Material[],
    x: number,
    y: number,
    z: number,
  ) {
    return this.mesh(new THREE.BoxGeometry(w, h, d), m, parent, x, y, z);
  }
  cylinder(
    parent: THREE.Object3D,
    top: number,
    bottom: number,
    height: number,
    m: THREE.Material | THREE.Material[],
    x: number,
    y: number,
    z: number,
    segments = 32,
  ) {
    return this.mesh(new THREE.CylinderGeometry(top, bottom, height, segments), m, parent, x, y, z);
  }
  plate(
    parent: THREE.Object3D,
    w: number,
    d: number,
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const geom = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
    const mesh = this.mesh(geom, m, parent, x, y, z);
    mesh.castShadow = false;
    return mesh;
  }
  dispose() {
    for (const m of this.materials) m.dispose();
    for (const g of this.geometries) g.dispose();
    for (const t of this.textures) t.dispose();
    this.materials.clear();
    this.geometries.clear();
    this.textures.clear();
  }
}

function circleHole(radius: number) {
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius, 0, Math.PI * 2, true);
  return hole;
}
export function annulus(outer: number, inner: number, thickness: number, windows = 0) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
  if (inner > 0) shape.holes.push(circleHole(inner));
  if (windows) {
    const a = outer * 0.32,
      b = outer - 0.35;
    if (b > a + 0.06)
      for (let j = 0; j < windows; j++) {
        const c = (j * Math.PI * 2) / windows + Math.PI / windows;
        const lo = c - 0.59,
          hi = c + 0.59,
          hole = new THREE.Path();
        hole.moveTo(a * Math.cos(lo), a * Math.sin(lo));
        hole.absarc(0, 0, a, lo, hi, false);
        hole.lineTo(b * Math.cos(hi), b * Math.sin(hi));
        hole.absarc(0, 0, b, hi, lo, true);
        hole.closePath();
        shape.holes.push(hole);
      }
  }
  const curveSegments = outer <= 0.35 ? 18 : outer <= 0.95 ? 32 : 48;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.006, thickness * 0.15),
    bevelSize: 0.006,
    bevelSegments: 1,
    curveSegments,
  });
  // Explicit planar UVs let the engraving remain concentric through cutouts and seams.
  const pos = g.getAttribute('position'),
    normal = g.getAttribute('normal'),
    uv = g.getAttribute('uv');
  g.clearGroups();
  let active = -1,
    start = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const nz = (normal.getZ(i) + normal.getZ(i + 1) + normal.getZ(i + 2)) / 3;
    const group = nz > 0.96 ? 0 : nz < -0.96 ? 2 : 1;
    if (group !== active) {
      if (active >= 0) g.addGroup(start, i - start, active);
      start = i;
      active = group;
    }
    for (let j = i; j < i + 3; j++)
      uv.setXY(j, 0.5 + pos.getX(j) / (2 * outer), 0.5 + pos.getY(j) / (2 * outer));
  }
  g.addGroup(start, pos.count - start, active);
  g.rotateX(-Math.PI / 2);
  return g;
}
export function rod(
  start: THREE.Vector3,
  end: THREE.Vector3,
  thickness: number,
  material: THREE.Material,
  stock: Stock,
  parent: THREE.Object3D,
) {
  const delta = end.clone().sub(start);
  const midpoint = start.clone().lerp(end, 0.5);
  const result = stock.cylinder(
    parent,
    thickness,
    thickness,
    delta.length(),
    material,
    midpoint.x,
    midpoint.y,
    midpoint.z,
    12,
  );
  result.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  return result;
}
