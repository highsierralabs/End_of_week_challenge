// The claim marker: a glowing wire sphere in the colour of what is claimed, with arrow heads on
// its horizontal axes, a handle above for height, and a drop line to the ground to show where it
// stands. Dragging moves it on the level plane at its height; the handle moves it up and down.
import {
  AdditiveBlending,
  ConeGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  Raycaster,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { COLORS, type ClaimMarker, type SiteDef } from '../contracts';
import type { FatLine, LineKit } from './lines';
import { v3 } from './shapes';

const shellVertex = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = cameraPosition - w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const shellFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uDense;
varying vec3 vN;
varying vec3 vV;
void main() {
  float fres = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.2);
  float hatch = uDense > 0.5 ? step(0.62, fract((gl_FragCoord.x - gl_FragCoord.y) / 9.0)) * 0.1 : 0.0;
  gl_FragColor = vec4(uColor * (0.7 + fres), 0.05 + fres * 0.45 + hatch);
}
`;

export type Grab = 'level' | 'height';

/** a ray flatter than this does not meet the marker's plane well enough to drag by it; to go back to it the ray must be a little steeper (so a drag at the edge does not flip) */
const PLANE_STAY = 0.12;
const PLANE_ENTER = 0.16;

export interface Claim {
  group: Group;
  setWorld(site: SiteDef, scale: number): void;
  set(marker: ClaimMarker | null, draggable: boolean): void;
  update(camera: PerspectiveCamera, viewHeight: number): void;
  /** which handle is under the pointer */
  grab(x: number, y: number, camera: PerspectiveCamera, width: number, height: number, touch: boolean): Grab | null;
  startDrag(kind: Grab, x: number, y: number, camera: PerspectiveCamera, width: number, height: number): void;
  /** the new centre, already applied, or null if nothing changed */
  drag(x: number, y: number, camera: PerspectiveCamera, width: number, height: number): Vector3 | null;
  endDrag(): void;
  /** null when there is no marker */
  centre(): Vector3 | null;
  dispose(): void;
}

export function createClaim(kit: LineKit): Claim {
  const group = new Group();
  const ball = new Group();
  const extras = new Group();
  group.add(ball, extras);
  group.visible = false;

  const shellGeo = new SphereGeometry(1, 48, 32);
  const shellMat = new ShaderMaterial({
    vertexShader: shellVertex,
    fragmentShader: shellFragment,
    uniforms: { uColor: { value: new Color() }, uDense: { value: 0 } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const shell = new Mesh(shellGeo, shellMat);
  shell.renderOrder = 10;
  ball.add(shell);

  const solid = new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
  const knobGeo = new OctahedronGeometry(1, 0);
  const coneGeo = new ConeGeometry(0.5, 1.25, 16);
  const knob = new Mesh(knobGeo, solid);
  const dot = new Mesh(knobGeo, solid);
  const arrows: { mesh: Mesh; dir: Vector3 }[] = [];
  for (const dir of [new Vector3(1, 0, 0), new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 0, -1)]) {
    const mesh = new Mesh(coneGeo, solid);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
    arrows.push({ mesh, dir });
    extras.add(mesh);
  }
  for (const m of [knob, dot]) {
    m.renderOrder = 12;
    extras.add(m);
  }

  let lines: FatLine[] = [];
  let drop: FatLine | null = null;
  let marker: ClaimMarker | null = null;
  let colourKey = '';
  let draggable = false;
  let scale = 50;
  let min = new Vector3(-1e9, -1e9, -1e9);
  let max = new Vector3(1e9, 1e9, 1e9);
  let box: FatLine | null = null;
  const position = new Vector3();
  let handleLength = 1;
  // A drag on the level moves the marker by the ray from the pointer to the plane it sits in (the
  // 'plane' method, anchored by the grab offset), or, when that plane is seen nearly edge on, with
  // the pointer across the screen (the 'screen' method). The method is chosen when the pointer goes
  // down and changes mid-drag only when the other becomes the only one that works; each change
  // starts again from the marker where it is and the pointer where it is, so the marker never jumps.
  let dragging: { kind: Grab; method: 'plane' | 'screen'; offset: Vector3; x: number; y: number; from: Vector3 } | null = null;
  const raycaster = new Raycaster();
  /** the pointer's ray meets the horizontal plane at height `y`, or null when that plane is seen too edge on (a ray flatter than `minSlope`) or lies behind */
  function planeHit(x: number, y: number, camera: PerspectiveCamera, width: number, height: number, planeY: number, minSlope: number): Vector3 | null {
    raycaster.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
    const { origin, direction } = raycaster.ray;
    const t = (planeY - origin.y) / direction.y;
    return Math.abs(direction.y) > minSlope && t > 0 ? origin.clone().addScaledVector(direction, t) : null;
  }

  function circle(plane: 'xy' | 'xz' | 'yz', radius: number, y = 0): number[] {
    const out: number[] = [];
    const n = 72;
    const at = (i: number): [number, number, number] => {
      const a = (i / n) * Math.PI * 2;
      const c = Math.cos(a) * radius;
      const s = Math.sin(a) * radius;
      if (plane === 'xz') return [c, y, s];
      if (plane === 'xy') return [c, s, 0];
      return [0, s, c];
    };
    for (let i = 0; i < n; i++) out.push(...at(i), ...at(i + 1));
    return out;
  }

  function addLine(target: Group, positions: number[], colour: string, intensity: number, width: number, opacity: number): FatLine {
    const line = kit.make(positions, colour, intensity, width, opacity);
    line.material.depthTest = false;
    line.mesh.renderOrder = 11;
    target.add(line.mesh);
    return line;
  }

  function restyle(colour: string): void {
    for (const l of lines) l.dispose();
    drop?.dispose();
    lines = [
      addLine(ball, circle('xz', 1), colour, 1.5, 2.2, 1),
      addLine(ball, circle('xy', 1), colour, 1.2, 1.4, 0.75),
      addLine(ball, circle('yz', 1), colour, 1.2, 1.4, 0.75),
      addLine(ball, circle('xz', Math.cos(0.75), Math.sin(0.75)), colour, 1.0, 1, 0.45),
      addLine(ball, circle('xz', Math.cos(0.75), -Math.sin(0.75)), colour, 1.0, 1, 0.45),
    ];
    // unit shapes: the handle from the top of the ball, and the drop line below it
    lines.push(addLine(extras, [0, 0, 0, 0, 1, 0], colour, 1.4, 1.6, 0.9));
    drop = addLine(group, [0, 0, 0, 0, -1, 0], colour, 1.0, 1, 0.65);
    drop.material.dashed = true;
    drop.material.dashSize = 0.04;
    drop.material.gapSize = 0.025;
    // The distances along the line are in the geometry's own unit length, so scaling the mesh to the
    // marker's height does not change them: worked out once here, not (allocating) at every layout.
    drop.mesh.computeLineDistances();
    lines.push(addLine(group, circle('xz', 1), colour, 1.0, 1.2, 0.55));
    solid.color.set(colour).multiplyScalar(1.5);
    (shellMat.uniforms.uColor!.value as Color).set(colour);
    colourKey = colour;
  }

  function layout(): void {
    if (!marker) return;
    const r = marker.radiusM;
    ball.position.copy(position);
    ball.scale.setScalar(r);
    extras.position.copy(position);
    // the drop line and its ring on the ground (or on the floor of the box, below ground)
    const floor = Math.min(0, min.y);
    drop!.mesh.position.copy(position);
    drop!.mesh.scale.set(1, Math.max(0.001, position.y - floor), 1);
    const ring = lines[lines.length - 1]!;
    ring.mesh.position.set(position.x, floor + scale * 0.002, position.z);
    ring.mesh.scale.set(r, 1, r);
  }

  return {
    group,
    setWorld(site, s) {
      scale = s;
      min = v3(site.analysis.min);
      max = v3(site.analysis.max);
      box?.dispose();
      const segments: number[] = [];
      for (let i = 0; i < 8; i++)
        for (const bit of [1, 2, 4]) {
          if (i & bit) continue;
          for (const k of [i, i | bit]) segments.push(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z);
        }
      box = addLine(group, segments, COLORS.ivory, 0.7, 1, 0.2);
      box.mesh.renderOrder = 9;
      dragging = null;
      marker = null;
      group.visible = false;
    },
    set(next, canDrag) {
      marker = next;
      draggable = canDrag && !!next;
      group.visible = !!next;
      if (!next) {
        dragging = null;
        return;
      }
      const colour = next.sign === 'void' ? COLORS.void : COLORS.dense;
      if (colour !== colourKey || !drop) restyle(colour);
      shellMat.uniforms.uDense!.value = next.sign === 'dense' ? 1 : 0;
      position.set(...next.center);
      extras.visible = true;
      knob.visible = draggable;
      lines[5]!.mesh.visible = draggable;
      for (const a of arrows) a.mesh.visible = draggable;
      if (box) box.mesh.visible = draggable;
      layout();
    },
    update(camera, viewHeight) {
      if (!marker) return;
      const perPx = (2 * camera.position.distanceTo(position) * Math.tan((camera.fov * Math.PI) / 360)) / viewHeight;
      const r = marker.radiusM;
      handleLength = Math.max(r * 0.55, perPx * 34);
      lines[5]!.mesh.position.set(0, r, 0);
      lines[5]!.mesh.scale.set(1, handleLength, 1);
      knob.position.set(0, r + handleLength, 0);
      knob.scale.set(perPx * 8, perPx * 11, perPx * 8);
      dot.scale.setScalar(perPx * 4);
      for (const a of arrows) {
        a.mesh.position.copy(a.dir).multiplyScalar(r + perPx * 9);
        a.mesh.scale.setScalar(perPx * 10);
      }
    },
    grab(x, y, camera, width, height, touch) {
      if (!marker || !draggable) return null;
      const screen = (p: Vector3) => {
        const q = p.clone().project(camera);
        return { x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height, ok: q.z < 1 };
      };
      const top = screen(position.clone().add(new Vector3(0, marker.radiusM + handleLength, 0)));
      if (top.ok && Math.hypot(top.x - x, top.y - y) < (touch ? 30 : 17)) return 'height';
      const centre = screen(position);
      const perPx = (2 * camera.position.distanceTo(position) * Math.tan((camera.fov * Math.PI) / 360)) / height;
      const reach = Math.max(marker.radiusM / perPx + 12, touch ? 32 : 20);
      return centre.ok && Math.hypot(centre.x - x, centre.y - y) < reach ? 'level' : null;
    },
    startDrag(kind, x, y, camera, width, height) {
      const offset = new Vector3();
      let method: 'plane' | 'screen' = 'screen';
      if (kind === 'level') {
        const hit = planeHit(x, y, camera, width, height, position.y, PLANE_ENTER);
        if (hit) {
          method = 'plane';
          offset.copy(position).sub(hit);
        }
      }
      dragging = { kind, method, offset, x, y, from: position.clone() };
    },
    drag(x, y, camera, width, height) {
      if (!dragging || !marker) return null;
      const next = position.clone();
      const perPx = (2 * camera.position.distanceTo(dragging.from) * Math.tan((camera.fov * Math.PI) / 360)) / height;
      const forward = new Vector3();
      camera.getWorldDirection(forward);
      if (dragging.kind === 'height') {
        const level = Math.hypot(forward.x, forward.z);
        next.y = dragging.from.y - ((y - dragging.y) * perPx) / Math.max(0.35, level);
      } else {
        // the method in use keeps its ground until it fails; the other is taken up only when it must be
        const hit = planeHit(x, y, camera, width, height, dragging.from.y, dragging.method === 'plane' ? PLANE_STAY : PLANE_ENTER);
        if (dragging.method === 'plane' && !hit) {
          dragging = { ...dragging, method: 'screen', offset: new Vector3(), from: position.clone(), x, y };
        } else if (dragging.method === 'screen' && hit) {
          dragging = { ...dragging, method: 'plane', offset: position.clone().sub(hit), from: position.clone(), x, y };
        }
        if (dragging.method === 'plane' && hit) {
          next.copy(hit).add(dragging.offset);
        } else {
          // seen nearly edge on: move with the screen instead
          const ahead = new Vector3(forward.x, 0, forward.z).normalize();
          const right = new Vector3(-ahead.z, 0, ahead.x);
          next.copy(dragging.from);
          next.addScaledVector(right, (x - dragging.x) * perPx);
          next.addScaledVector(ahead, (-(y - dragging.y) * perPx) / Math.max(0.35, Math.abs(forward.y)));
        }
        next.y = dragging.from.y;
      }
      next.clamp(min, max);
      if (next.distanceToSquared(position) < 1e-8) return null;
      position.copy(next);
      layout();
      return next;
    },
    endDrag() {
      dragging = null;
    },
    centre: () => (marker ? position.clone() : null),
    dispose() {
      for (const l of lines) l.dispose();
      drop?.dispose();
      box?.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      knobGeo.dispose();
      coneGeo.dispose();
      solid.dispose();
    },
  };
}
