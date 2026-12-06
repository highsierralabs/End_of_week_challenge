// Pad markers and detectors. Both are drawn over the scene (a detector inside the pyramid must
// stay findable) and are enlarged when they would be too small to see: a 1 m telescope in a 230 m
// pyramid is a few pixels wide.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { COLORS, DETECTORS, type Pad, type Placement, type SiteDef } from '../contracts';
import { detectorFrame, detectorOrigin, directionFor } from '../geometry';
import type { FatLine, LineKit } from './lines';
import { v3 } from './shapes';

export interface Picked {
  type: 'detector' | 'pad';
  id: string;
  /** set when a pad was picked by its name tag and not by its ring */
  via?: 'label';
}

/** Pads closer than this to another open pad are drawn with smaller rings and their tags on opposite sides. */
export const CROWDED_M = 3;

/** Where a telescope is drawn: for the muons that are shown reaching it. */
export interface Target {
  id: string;
  /** the middle of the lower plane */
  position: Vector3;
  n: Vector3;
  r: Vector3;
  w: Vector3;
  /** drawn side and gap, m (enlarged when far away) */
  side: number;
  gap: number;
  uMax: number;
}

const brassVertex = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = cameraPosition - w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const brassFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uGlow;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  float key = max(dot(n, normalize(vec3(-0.6, 0.75, 0.35))), 0.0);
  float fill = max(dot(n, normalize(vec3(0.7, 0.2, -0.6))), 0.0);
  float spec = pow(max(dot(reflect(-normalize(vec3(-0.6, 0.75, 0.35)), n), v), 0.0), 22.0);
  vec3 col = uColor * (0.22 + 0.85 * key + 0.3 * fill) + vec3(1.0, 0.82, 0.55) * spec * 0.9 + uColor * uGlow;
  gl_FragColor = vec4(col, 1.0);
}
`;

const planeVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
// strips cross at right angles on the two planes, as in a scintillator hodoscope
const planeFragment = /* glsl */ `
uniform float uFlash;
uniform float uAxis;
uniform float uSelected;
uniform vec2 uHit;
varying vec2 vUv;
void main() {
  float c = mix(vUv.x, vUv.y, uAxis) * 12.0;
  float d = abs(fract(c) - 0.5);
  float w = fwidth(c);
  float strip = smoothstep(0.5 - w * 1.5 - 0.04, 0.5, d) * (1.0 - smoothstep(0.35, 0.8, w));
  vec2 q = abs(vUv - 0.5) * 2.0;
  float rim = smoothstep(0.86, 0.98, max(q.x, q.y));
  vec3 col = vec3(1.0, 0.72, 0.36) * (0.42 + 0.7 * strip + 0.8 * rim) * (1.0 + 0.45 * uSelected);
  float spot = exp(-dot(vUv - uHit, vUv - uHit) * 70.0);
  col += vec3(1.2, 1.15, 0.95) * uFlash * (0.35 + 3.0 * spot);
  float a = 0.30 + 0.3 * strip + 0.45 * rim + uFlash * (0.2 + 0.6 * spot) + 0.1 * uSelected;
  gl_FragColor = vec4(col, min(a, 0.95));
}
`;

/** a small dark-glass tag with brass edge; `small` is the quieter size beside each pad */
function textTexture(text: string, small = false): { texture: CanvasTexture; width: number; height: number } {
  const scale = 2;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  const font = `${(small ? 12.5 : 14) * scale}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  g.font = font;
  const width = Math.ceil(g.measureText(text).width) + (small ? 16 : 22) * scale;
  const height = (small ? 22 : 28) * scale;
  canvas.width = width;
  canvas.height = height;
  g.font = font;
  g.fillStyle = small ? 'rgba(18, 15, 24, 0.8)' : 'rgba(18, 15, 24, 0.86)';
  g.beginPath();
  g.roundRect(1, 1, width - 2, height - 2, 7 * scale);
  g.fill();
  g.strokeStyle = COLORS.brass;
  g.lineWidth = scale;
  g.stroke();
  g.fillStyle = COLORS.ivory;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillText(text, width / 2, height / 2 + scale * 0.5);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  return { texture, width: width / scale, height: height / scale };
}

/** a soft upright gleam with a small diamond at its head */
function glintTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 192;
  const g = canvas.getContext('2d')!;
  const beam = g.createLinearGradient(0, 192, 0, 26);
  beam.addColorStop(0, 'rgba(255,255,255,0.95)');
  beam.addColorStop(1, 'rgba(255,255,255,0.12)');
  g.fillStyle = beam;
  g.fillRect(30, 26, 4, 166);
  const halo = g.createRadialGradient(32, 24, 1, 32, 24, 22);
  halo.addColorStop(0, 'rgba(255,255,255,0.75)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = halo;
  g.fillRect(8, 0, 48, 48);
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(32, 10);
  g.lineTo(43, 24);
  g.lineTo(32, 38);
  g.lineTo(21, 24);
  g.closePath();
  g.fill();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

interface PadMark {
  pad: Pad;
  group: Group;
  ring: Mesh;
  disc: Mesh;
  glint: Sprite;
}

interface Telescope {
  placement: Placement;
  key: string;
  /** sits at the lower plane, axes along (up, right, axis) of the image */
  body: Group;
  base: Mesh;
  planes: ShaderMaterial[];
  brass: ShaderMaterial;
  view: Group;
  viewLines: FatLine | null;
  flash: number;
  target: Target;
}

export interface Instruments {
  group: Group;
  setPads(site: SiteDef, allowed: string[], scale: number): void;
  setDetectors(placements: Placement[], selected: string | null): void;
  setHover(hover: Picked | null): void;
  targets(): Target[];
  flash(id: string, hitX: number, hitY: number): void;
  /**
   * keep sizes right for the camera and place the pad labels in the part of the window the side
   * panels leave clear; true while a flash or pulse is fading
   */
  update(dt: number, camera: PerspectiveCamera, view: { width: number; height: number; insets: { left: number; right: number; top: number; bottom: number }; reach: number }, quiet: boolean): boolean;
  pick(x: number, y: number, camera: PerspectiveCamera, width: number, height: number, touch: boolean): Picked | null;
  /** where the pad rings and name tags were drawn at the last update, in CSS pixels (for tests and measuring) */
  layout(): { rings: { id: string; radiusPx: number; crowded: boolean }[]; labels: { id: string; x0: number; y0: number; x1: number; y1: number; left: boolean }[] };
  dispose(): void;
}

export function createInstruments(kit: LineKit): Instruments {
  const group = new Group();
  const padGroup = new Group();
  const detectorGroup = new Group();
  const labelGroup = new Group();
  group.add(padGroup, detectorGroup, labelGroup);

  const brass = new Color(COLORS.brass);
  const ivory = new Color(COLORS.ivory);
  const ringGeo = new RingGeometry(0.78, 1, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const discGeo = new CircleGeometry(0.78, 48);
  discGeo.rotateX(-Math.PI / 2);
  const baseGeo = new RingGeometry(1.0, 1.14, 64);
  const glintMap = glintTexture();
  const boxGeo = new BoxGeometry(1, 1, 1);
  const planeGeo = new PlaneGeometry(1, 1);

  let pads: PadMark[] = [];
  const telescopes = new Map<string, Telescope>();
  // A telescope taken away hands its two shader materials to these lists, and the next one takes
  // them from there. Three forgets a shader's source when the last material using it is disposed,
  // and then builds a program again for the next one: a link at the moment a telescope is placed.
  const spareBrass: ShaderMaterial[] = [];
  const sparePlanes: ShaderMaterial[] = [];
  let selected: string | null = null;
  let hover: Picked | null = null;
  let siteScale = 50;
  let padsById = new Map<string, Pad>();
  let label: { sprite: Sprite; key: string; width: number; height: number } | null = null;
  // a quiet name beside every open pad ring, so two rings are never confused
  const padLabels = new Map<string, { sprite: Sprite; width: number; height: number }>();
  let pulse = 0;
  /** the tags drawn at the last update: what a click on a tag hits */
  const labelRects = new Map<string, { x0: number; y0: number; x1: number; y1: number; left: boolean }>();
  const ringPx = new Map<string, { radiusPx: number; crowded: boolean; restPx: number }>();

  function dropPadLabels(): void {
    for (const l of padLabels.values()) {
      labelGroup.remove(l.sprite);
      l.sprite.material.map?.dispose();
      l.sprite.material.dispose();
    }
    padLabels.clear();
  }

  function padLabel(pad: Pad): { sprite: Sprite; width: number; height: number } {
    let l = padLabels.get(pad.id);
    if (!l) {
      const { texture, width, height } = textTexture(pad.label, true);
      const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
      sprite.renderOrder = 19;
      labelGroup.add(sprite);
      l = { sprite, width, height };
      padLabels.set(pad.id, l);
    }
    return l;
  }

  function clearPads(): void {
    dropPadLabels();
    for (const p of pads) {
      (p.ring.material as MeshBasicMaterial).dispose();
      (p.disc.material as MeshBasicMaterial).dispose();
      p.glint.material.dispose();
    }
    pads = [];
    padGroup.clear();
  }

  function dropLabel(): void {
    if (!label) return;
    labelGroup.remove(label.sprite);
    label.sprite.material.map?.dispose();
    label.sprite.material.dispose();
    label = null;
  }

  function dropTelescope(id: string): void {
    const t = telescopes.get(id);
    if (!t) return;
    detectorGroup.remove(t.body, t.view, t.base);
    t.viewLines?.dispose();
    sparePlanes.push(...t.planes);
    spareBrass.push(t.brass);
    (t.base.material as MeshBasicMaterial).dispose();
    t.view.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as MeshBasicMaterial).dispose();
      }
    });
    telescopes.delete(id);
  }

  /** the directions the telescope accepts, as a faint pyramid out to `length` */
  function viewPyramid(placement: Placement, length: number): { group: Group; lines: FatLine } {
    const frame = detectorFrame(placement);
    const spec = DETECTORS[placement.size];
    const uMax = spec.sizeM / spec.gapM;
    const o = v3(detectorOrigin(placement));
    const corners = [
      [-uMax, -uMax],
      [uMax, -uMax],
      [uMax, uMax],
      [-uMax, uMax],
    ].map(([u, v]) => {
      const d = v3(directionFor(frame, u!, v!));
      // stop at the ground
      let t = length;
      if (d.y < 0 && o.y + d.y * t < 0) t = Math.max(0, -o.y / d.y);
      return o.clone().addScaledVector(d, t);
    });
    const segments: number[] = [];
    const faces: number[] = [];
    for (let i = 0; i < 4; i++) {
      const a = corners[i]!;
      const b = corners[(i + 1) % 4]!;
      segments.push(o.x, o.y, o.z, a.x, a.y, a.z, a.x, a.y, a.z, b.x, b.y, b.z);
      faces.push(o.x, o.y, o.z, a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(faces), 3));
    const mesh = new Mesh(
      g,
      new MeshBasicMaterial({ color: ivory, transparent: true, opacity: 0.025, side: DoubleSide, depthWrite: false, depthTest: false, blending: AdditiveBlending }),
    );
    mesh.renderOrder = 1;
    const lines = kit.make(segments, COLORS.ivory, 0.85, 1, 0.42);
    lines.material.depthTest = false;
    lines.mesh.renderOrder = 2;
    const out = new Group();
    out.add(mesh, lines.mesh);
    return { group: out, lines };
  }

  function buildTelescope(placement: Placement): Telescope {
    const spec = DETECTORS[placement.size];
    const frame = detectorFrame(placement);
    const n = v3(frame.n);
    const r = v3(frame.r);
    const w = v3(frame.w);
    const position = v3(placement.position);
    const body = new Group();
    body.position.copy(position);
    body.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(w, r, n));

    const brassMat =
      spareBrass.pop() ??
      new ShaderMaterial({
        vertexShader: brassVertex,
        fragmentShader: brassFragment,
        uniforms: { uColor: { value: brass.clone() }, uGlow: { value: 0 } },
      });
    brassMat.uniforms.uGlow!.value = 0;
    const half = spec.sizeM / 2;
    const bar = spec.sizeM * 0.055;
    const addBar = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      const m = new Mesh(boxGeo, brassMat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.renderOrder = 6;
      body.add(m);
    };
    for (const z of [0, spec.gapM]) {
      addBar(0, half, z, spec.sizeM + bar, bar, bar);
      addBar(0, -half, z, spec.sizeM + bar, bar, bar);
      addBar(half, 0, z, bar, spec.sizeM + bar, bar);
      addBar(-half, 0, z, bar, spec.sizeM + bar, bar);
    }
    for (const x of [-half, half]) for (const y of [-half, half]) addBar(x, y, spec.gapM / 2, bar, bar, spec.gapM);

    const planes: ShaderMaterial[] = [];
    for (const [z, axis] of [
      [0, 0],
      [spec.gapM, 1],
    ] as const) {
      const material =
        sparePlanes.pop() ??
        new ShaderMaterial({
          vertexShader: planeVertex,
          fragmentShader: planeFragment,
          uniforms: { uFlash: { value: 0 }, uAxis: { value: axis }, uSelected: { value: 0 }, uHit: { value: { x: 0.5, y: 0.5 } } },
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
        });
      material.uniforms.uFlash!.value = 0;
      material.uniforms.uAxis!.value = axis;
      material.uniforms.uSelected!.value = 0;
      material.uniforms.uHit!.value = { x: 0.5, y: 0.5 };
      const plane = new Mesh(planeGeo, material);
      plane.scale.set(spec.sizeM, spec.sizeM, 1);
      plane.position.z = z;
      plane.renderOrder = 7;
      planes.push(material);
      body.add(plane);
    }

    const base = new Mesh(baseGeo, new MeshBasicMaterial({ color: brass.clone().multiplyScalar(1.6), transparent: true, depthWrite: false, side: DoubleSide }));
    base.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(0, 1, 0));
    base.position.copy(position);
    base.renderOrder = 4;

    const { group: view, lines } = viewPyramid(placement, siteScale * 0.46);
    detectorGroup.add(view, base, body);
    return {
      placement,
      key: JSON.stringify([placement.position, placement.azimuthDeg, placement.tiltDeg, placement.size]),
      body,
      base,
      planes,
      brass: brassMat,
      view,
      viewLines: lines,
      flash: 0,
      target: { id: placement.id, position, n, r, w, side: spec.sizeM, gap: spec.gapM, uMax: spec.sizeM / spec.gapM },
    };
  }

  function styleSelection(): void {
    for (const [id, t] of telescopes) {
      const on = id === selected;
      t.view.visible = on;
      t.base.visible = on || (hover?.type === 'detector' && hover.id === id);
      for (const m of t.planes) m.uniforms.uSelected!.value = on ? 1 : 0;
      t.brass.uniforms.uGlow!.value = on ? 0.35 : 0;
    }
  }

  const occupied = (padId: string) => [...telescopes.values()].some((t) => t.placement.padId === padId);

  function styleLabel(): void {
    let key = '';
    let anchor: Vector3 | null = null;
    if (hover?.type === 'pad') {
      const pad = padsById.get(hover.id);
      // a pad picked by its tag keeps that tag lit where it stands and needs no second name above it
      if (pad && hover.via !== 'label') {
        key = pad.label;
        anchor = v3(pad.position);
      }
    } else if (hover?.type === 'detector') {
      const t = telescopes.get(hover.id);
      const pad = t?.placement.padId ? padsById.get(t.placement.padId) : undefined;
      if (t && pad) {
        key = pad.label;
        anchor = t.target.position.clone();
      }
    }
    if (!anchor || !key) {
      dropLabel();
      return;
    }
    if (!label || label.key !== key) {
      dropLabel();
      const { texture, width, height } = textTexture(key);
      const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, toneMapped: false }));
      sprite.center.set(0.5, -1.05);
      sprite.renderOrder = 20;
      labelGroup.add(sprite);
      label = { sprite, key, width, height };
    }
    label.sprite.position.copy(anchor);
  }

  const projected = new Vector3();
  const toScreen = (p: Vector3, camera: PerspectiveCamera, width: number, height: number) => {
    projected.copy(p).project(camera);
    return { x: ((projected.x + 1) / 2) * width, y: ((1 - projected.y) / 2) * height, ok: projected.z < 1 };
  };

  return {
    group,
    setPads(site, allowed, scale) {
      siteScale = scale;
      clearPads();
      dropLabel();
      for (const id of [...telescopes.keys()]) dropTelescope(id);
      hover = null;
      padsById = new Map(site.pads.map((p) => [p.id, p]));
      for (const pad of site.pads) {
        if (allowed.length && !allowed.includes(pad.id)) continue;
        const g = new Group();
        g.position.set(...pad.position);
        const ring = new Mesh(ringGeo, new MeshBasicMaterial({ color: brass.clone().multiplyScalar(1.7), transparent: true, depthWrite: false, depthTest: false, side: DoubleSide }));
        const disc = new Mesh(discGeo, new MeshBasicMaterial({ color: brass, transparent: true, opacity: 0.22, depthWrite: false, depthTest: false, side: DoubleSide }));
        const glint = new Sprite(
          new SpriteMaterial({ map: glintMap, color: ivory.clone().multiplyScalar(1.25), transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending }),
        );
        glint.center.set(0.5, 0);
        ring.renderOrder = 3;
        disc.renderOrder = 3;
        glint.renderOrder = 8;
        g.add(disc, ring, glint);
        padGroup.add(g);
        pads.push({ pad, group: g, ring, disc, glint });
      }
    },
    setDetectors(placements, nextSelected) {
      selected = nextSelected;
      const keep = new Set(placements.map((p) => p.id));
      for (const id of [...telescopes.keys()]) if (!keep.has(id)) dropTelescope(id);
      for (const p of placements) {
        const key = JSON.stringify([p.position, p.azimuthDeg, p.tiltDeg, p.size]);
        const old = telescopes.get(p.id);
        if (old && old.key === key) {
          old.placement = p;
          continue;
        }
        // built before the old one is dropped, so the shader programs stay held
        const fresh = buildTelescope(p);
        if (old) dropTelescope(p.id);
        telescopes.set(p.id, fresh);
      }
      styleSelection();
      styleLabel();
    },
    setHover(next) {
      hover = next;
      styleSelection();
      styleLabel();
    },
    targets: () => [...telescopes.values()].map((t) => t.target),
    flash(id, hitX, hitY) {
      const t = telescopes.get(id);
      if (!t) return;
      t.flash = 1;
      for (const m of t.planes) m.uniforms.uHit!.value = { x: hitX, y: hitY };
    },
    update(dt, camera, view, quiet) {
      const viewHeight = view.height;
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      const perPx = (p: Vector3) => (2 * camera.position.distanceTo(p) * tan) / viewHeight;
      let busy = false;
      if (!quiet) pulse += dt;
      const open = pads.filter((p) => !occupied(p.pad.id));
      /** the distance to the nearest other open pad, m */
      const nearest = (m: PadMark) => {
        let d = Infinity;
        for (const o of open) if (o !== m) d = Math.min(d, o.group.position.distanceTo(m.group.position));
        return d;
      };
      ringPx.clear();
      for (const m of pads) {
        const px = perPx(m.group.position);
        const hot = hover?.type === 'pad' && hover.id === m.pad.id;
        const used = occupied(m.pad.id);
        // Two pads a few metres apart would be rings on top of each other at the opening view: such
        // a pair is drawn with smaller rings (about as wide as half the gap between them, 4 to 8.5 px)
        // so that they read as two, and the one the pointer will pick is drawn larger and above.
        const gapM = used ? Infinity : nearest(m);
        const crowded = gapM < CROWDED_M;
        let radiusPx = 11.5;
        if (crowded) {
          // about as wide as half the distance on the screen to the nearest of the pads it is crowded with
          const here = toScreen(m.group.position, camera, view.width, view.height);
          let gapPx = Infinity;
          for (const o of open) {
            if (o === m || o.group.position.distanceTo(m.group.position) >= CROWDED_M) continue;
            const q = toScreen(o.group.position, camera, view.width, view.height);
            gapPx = Math.min(gapPx, Math.hypot(q.x - here.x, q.y - here.y));
          }
          radiusPx = Math.min(8.5, Math.max(4, gapPx * 0.45));
        }
        const floorM = crowded ? Math.min(0.75, gapM * 0.22) : 0.75;
        const r = Math.max(floorM, px * (hot ? radiusPx * (crowded ? 1.5 : 15 / 11.5) : radiusPx));
        // the tag stands off the ring as it is at rest, so lighting the ring does not move the tag
        ringPx.set(m.pad.id, { radiusPx: r / px, crowded, restPx: Math.max(floorM, px * radiusPx) / px });
        m.ring.renderOrder = hot ? 6 : 3;
        m.disc.renderOrder = hot ? 5 : 3;
        m.ring.scale.setScalar(r);
        m.disc.scale.setScalar(r);
        (m.ring.material as MeshBasicMaterial).opacity = used ? 0.25 : hot ? 1 : 0.88;
        (m.disc.material as MeshBasicMaterial).opacity = used ? 0.05 : hot ? 0.45 : 0.2;
        m.glint.visible = !used;
        const beat = quiet ? 1 : 1 + 0.07 * Math.sin(pulse * 2.4 + m.group.position.x * 0.3 + m.group.position.z * 0.17);
        const h = px * (hot ? 58 : 46) * beat;
        m.glint.scale.set(h / 3, h, 1);
        m.glint.material.opacity = hot ? 1 : 0.8;
      }
      for (const t of telescopes.values()) {
        const spec = DETECTORS[t.placement.size];
        const px = perPx(t.target.position);
        // drawn at true size when that is big enough to see
        const k = Math.max(1, (px * (t.placement.size === 'small' ? 29 : t.placement.size === 'standard' ? 36 : 45)) / spec.sizeM);
        t.body.scale.setScalar(k);
        t.base.scale.setScalar(spec.sizeM * 0.82 * k);
        t.target.side = spec.sizeM * k;
        t.target.gap = spec.gapM * k;
        if (t.flash > 0) {
          t.flash = Math.max(0, t.flash - dt * 4.5);
          busy = true;
        }
        for (const m of t.planes) m.uniforms.uFlash!.value = t.flash * t.flash;
      }
      if (label) {
        // constant size on screen
        const px = perPx(label.sprite.position);
        label.sprite.scale.set(label.width * px, label.height * px, 1);
      }

      // The tags beside the pads: nearest first, each placed to the right of its ring (or the left),
      // kept inside the clear part of the window, never on top of another tag, faded with distance,
      // and all of them gone while something is hovered (its own name is shown then).
      const clear = { l: view.insets.left + 8, r: view.width - view.insets.right - 8, t: view.insets.top + 8, b: view.height - view.insets.bottom - 8 };
      const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
      const hits = (a: { x0: number; y0: number; x1: number; y1: number }) => placed.some((q) => a.x0 < q.x1 + 4 && a.x1 > q.x0 - 4 && a.y0 < q.y1 + 4 && a.y1 > q.y0 - 4);
      const order = pads
        .filter((m) => !occupied(m.pad.id))
        .map((m) => ({ m, d: camera.position.distanceTo(m.group.position) }))
        .sort((a, b) => a.d - b.d);
      for (const l of padLabels.values()) l.sprite.visible = false;
      labelRects.clear();
      // A pad picked by its tag (the pointer is over it) keeps that tag, lit, where it is: the others
      // are laid out as before, so that tag does not move from under the pointer, and are not drawn.
      const only = hover?.type === 'pad' && hover.via === 'label' ? hover.id : null;
      if (!hover || only) {
        for (const { m, d } of order) {
          const fade = Math.min(0.95, 1.4 - 0.45 * (d / Math.max(view.reach, 1)));
          if (fade < 0.12) continue;
          const s = toScreen(m.group.position, camera, view.width, view.height);
          if (!s.ok) continue;
          const l = padLabel(m.pad);
          const gap = (ringPx.get(m.pad.id)?.restPx ?? 11.5) + 8;
          const y0 = s.y - l.height / 2 - 7;
          const fits = (r: { x0: number; y0: number; x1: number; y1: number }) => r.x0 >= clear.l && r.x1 <= clear.r && r.y0 >= clear.t && r.y1 <= clear.b && !hits(r);
          const onRight = { x0: s.x + gap, y0, x1: s.x + gap + l.width, y1: y0 + l.height };
          const onLeft = { x0: s.x - gap - l.width, y0, x1: s.x - gap, y1: y0 + l.height };
          // Right of the ring first, as ever; but beside a pad within CROWDED_M the tags go to opposite
          // sides: the one on the left of the pair puts its tag on the left, the other on the right.
          let towardsLeft = false;
          let sum = 0;
          let n = 0;
          let tie = false;
          for (const o of open) {
            if (o === m || o.group.position.distanceTo(m.group.position) >= CROWDED_M) continue;
            const q = toScreen(o.group.position, camera, view.width, view.height);
            if (!q.ok) continue;
            sum += q.x;
            n++;
            if (Math.abs(q.x - s.x) < 3 && o.pad.id < m.pad.id) tie = true;
          }
          if (n) towardsLeft = Math.abs(sum / n - s.x) < 3 ? tie : sum / n > s.x;
          let left = towardsLeft;
          let rect = left ? onLeft : onRight;
          if (!fits(rect)) {
            left = !left;
            rect = left ? onLeft : onRight;
            if (!fits(rect)) continue;
          }
          placed.push(rect);
          if (only && m.pad.id !== only) continue;
          const px = perPx(m.group.position);
          l.sprite.visible = true;
          l.sprite.position.copy(m.group.position);
          l.sprite.center.set(left ? 1 + gap / l.width : -gap / l.width, 0.5 - 7 / l.height);
          l.sprite.scale.set(l.width * px, l.height * px, 1);
          l.sprite.material.opacity = only ? 1 : fade;
          l.sprite.material.color.setScalar(only ? 1.35 : 1);
          labelRects.set(m.pad.id, { ...rect, left });
        }
      }
      return busy;
    },
    pick(x, y, camera, width, height, touch) {
      // A name tag is a target of its own, but only the ground it covers: anywhere else the rings and
      // telescopes are picked as before. (Tags drawn are the ones in labelRects.)
      const slack = touch ? 6 : 2;
      for (const [id, r] of labelRects) {
        if (x >= r.x0 - slack && x <= r.x1 + slack && y >= r.y0 - slack && y <= r.y1 + slack && !occupied(id)) return { type: 'pad', id, via: 'label' };
      }
      let best: Picked | null = null;
      let bestScore = 1;
      const reach = touch ? 34 : 24;
      const consider = (type: Picked['type'], id: string, p: Vector3, radius: number, bias: number) => {
        const s = toScreen(p, camera, width, height);
        if (!s.ok) return;
        const score = (Math.hypot(s.x - x, s.y - y) / radius) * bias;
        if (score < bestScore) {
          bestScore = score;
          best = { type, id };
        }
      };
      for (const [id, t] of telescopes) {
        const centre = t.target.position.clone().addScaledVector(t.target.n, t.target.gap / 2);
        consider('detector', id, centre, reach * 1.15, 0.7);
      }
      for (const m of pads) {
        if (occupied(m.pad.id)) continue;
        consider('pad', m.pad.id, m.group.position, reach, 1);
        // the gleam above the ring is part of the target
        const s = toScreen(m.group.position, camera, width, height);
        if (s.ok && Math.abs(s.x - x) < reach * 0.6 && s.y - y > 0 && s.y - y < 48 && bestScore >= 1) {
          best = { type: 'pad', id: m.pad.id };
          bestScore = 0.99;
        }
      }
      return best;
    },
    layout() {
      return {
        rings: [...ringPx].map(([id, v]) => ({ id, radiusPx: v.radiusPx, crowded: v.crowded })),
        labels: [...labelRects].map(([id, r]) => ({ id, ...r })),
      };
    },
    dispose() {
      clearPads();
      dropLabel();
      for (const id of [...telescopes.keys()]) dropTelescope(id);
      for (const m of [...spareBrass, ...sparePlanes]) m.dispose();
      ringGeo.dispose();
      discGeo.dispose();
      baseGeo.dispose();
      boxGeo.dispose();
      planeGeo.dispose();
      glintMap.dispose();
    },
  };
}
