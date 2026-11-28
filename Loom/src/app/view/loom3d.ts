// The floor loom: a jack loom with lams, built to the warp it carries and moved by the draft.
//
// Pressing a treadle pulls down the lams tied to it; the lams pull the jacks, and the jacks lift
// their shafts. Every end threaded through a heddle on a lifted shaft goes up, the rest stay
// down, and the gap between the two sheets of warp is the shed. The shuttle crosses the shed on
// the shuttle race, the beater swings the reed forward and packs the new pick against the cloth.
//
// Units are metres. x runs across the loom (end 1 at the weaver's left, -x), y is up, and the
// weaver sits at +z looking towards -z.

import * as THREE from 'three';
import { type Draft, ends } from '../../core/draft';
import { ClothTextures, clothMaterial, maskTexture, rowTexture, setMask, srgbBytes, stripeMaterial, type ClothUniforms, type StripeUniforms } from './weave';
import { woodTexture } from './wood';

export const Y_WARP = 0.8;
const Y_EYE_DOWN = 0.772;
const LIFT = 0.075;
/** Where the fell starts after the warp is advanced, and how far it may move back before the next advance. */
const Z_FELL_FRONT = -0.07;
const FELL_TRAVEL = 0.26;
const Z_BREAST = 0.0;
const Z_BACK = -1.06;
const Z_SHAFT0 = -0.62;
const SHAFT_GAP = 0.013;
const PIVOT = new THREE.Vector3(0, 0.1, -0.4);
const SWORD = 0.7; // pivot to warp line
/** The cloth's ring of texture rows must hold every pick visible from the fell to the cloth beam: about a metre of cloth. */
const ringRows = (ppc: number) => Math.max(1024, Math.ceil(1.0 * ppc * 100) + 64);
const TREADLE_REST = -0.1;

export interface LoomPart { kind: 'treadle' | 'shaft' | 'lam' | 'beater' | 'shuttle' | 'heddles' | 'cloth' | 'warp' | 'frame' | 'reed' | 'beam'; index: number }

interface Timeline { press: number; throw: number; beat: number; release: number }
const BASE: Timeline = { press: 0.22, throw: 0.42, beat: 0.26, release: 0.18 };

/** A pick on its way through the loom: its lift and weft, and the draft pick it follows (-1: your own). */
export interface PendingPick { mask: number; yarn: number; treadles: number[]; own: boolean; from: number }

function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.BoxGeometry(w, h, d);
  woodUv(g, [w, h, d]);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/**
 * Lay the grain along a box's longest side at a real scale (one texture repeat per 0.7 m along
 * the grain, 0.16 m across it), and end grain on its ends.
 */
function woodUv(g: THREE.BufferGeometry, size: [number, number, number]) {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const long = size.indexOf(Math.max(...size));
  const seed = (size[0] * 13.1 + size[1] * 7.7 + size[2] * 3.3) % 1;
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const n = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))];
    const axis = n.indexOf(Math.max(...n));
    if (axis === long) {
      const [a, b] = [0, 1, 2].filter((k) => k !== axis);
      uv.setXY(i, p[a!]! / 0.05 + seed, p[b!]! / 0.05);
    } else {
      const across = [0, 1, 2].find((k) => k !== axis && k !== long)!;
      uv.setXY(i, p[across]! / 0.16 + seed * 3, p[long]! / 0.7 + seed * 5);
    }
  }
  uv.needsUpdate = true;
}
function cyl(r: number, len: number, mat: THREE.Material, axis: 'x' | 'y' | 'z' = 'x', seg = 24): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
const ease = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export class Loom {
  readonly group = new THREE.Group();
  readonly pickables: THREE.Object3D[] = [];
  draft: Draft;
  W = 0.2;
  Wl = 0.8;
  private mats: Record<string, THREE.Material> = {};
  private built = new THREE.Group();
  private shafts: THREE.Group[] = [];
  private lams: THREE.Group[] = [];
  private treadles: THREE.Group[] = [];
  private jacks: THREE.Object3D[] = [];
  private shaftCords: THREE.Mesh[] = [];
  private tieCords: { mesh: THREE.Mesh; t: number; s: number }[] = [];
  beater = new THREE.Group();
  private shuttles: { group: THREE.Group; yarn: number; side: number; bobbin: THREE.Mesh }[] = [];
  private weftLine!: THREE.Mesh;
  private weftMat!: THREE.MeshStandardMaterial;
  cloth!: ClothTextures;
  clothUniforms!: ClothUniforms;
  private clothMesh!: THREE.Mesh;
  private underMesh!: THREE.Mesh;
  /** Where the fell is now: it moves back as cloth is woven, and forward when the warp is advanced. */
  fellZ = Z_FELL_FRONT;
  private sheets: { mesh: THREE.Mesh; uniforms: StripeUniforms; from: 'fell' | 'eye' | 'back'; up: boolean }[] = [];
  private liftMask!: THREE.DataTexture;
  private warpColors!: THREE.DataTexture;
  private clothBeam!: THREE.Mesh;
  private clothBeamMat!: THREE.MeshStandardMaterial;
  private synced = 0;
  private rows = 1024;
  /** Textures this build made: disposing a material does not dispose its textures. */
  private owned: THREE.Texture[] = [];
  private own<T extends THREE.Texture>(t: T): T { this.owned.push(t); return t; }

  // Motion state.
  shed = 0; // 0 closed .. 1 open
  pressed: number[] = [];
  liftedMask = 0;
  beat = 0; // 0 rest .. 1 against the fell
  shuttleX = 0;
  private activeShuttle = -1;
  private weftFrom = 0;
  private queue: PendingPick[] = [];
  private current: { pick: PendingPick; t: number; dur: Timeline; committed: boolean; fromSide: number } | null = null;
  speed = 1;
  /** Called at the moment the beater packs a pick into the cloth. */
  onCommit: (p: PendingPick) => void = () => {};
  /** Sound cues. */
  onCue: (cue: 'press' | 'throw' | 'catch' | 'beat' | 'release', strength: number) => void = () => {};

  constructor(draft: Draft, private quality: 'high' | 'low') {
    this.draft = draft;
    this.group.add(this.built);
    this.makeMaterials();
    this.rebuild(draft, []);
  }

  private makeMaterials() {
    const ash = woodTexture({ light: '#d4b083', dark: '#a27a50', seed: 11, rings: 4 });
    const maple = woodTexture({ light: '#e0c49a', dark: '#b38d60', seed: 23, rings: 5, figure: 0.4 });
    const walnut = woodTexture({ light: '#75513a', dark: '#3e2818', seed: 5, rings: 4 });
    this.mats.frame = new THREE.MeshStandardMaterial({ map: ash, roughness: 0.55, metalness: 0 });
    this.mats.light = new THREE.MeshStandardMaterial({ map: maple, roughness: 0.5 });
    this.mats.dark = new THREE.MeshStandardMaterial({ map: walnut, roughness: 0.45 });
    this.mats.steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.85, roughness: 0.35 });
    this.mats.cord = new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: 0.9 });
    this.mats.brass = new THREE.MeshStandardMaterial({ color: 0xb88a3e, metalness: 0.9, roughness: 0.3 });
  }

  /** Build the loom for a draft and lay the cloth already woven onto it. */
  rebuild(d: Draft, woven: { mask: number; yarn: number }[]) {
    this.draft = d;
    for (const o of [...this.built.children]) this.disposeTree(o);
    this.built.clear();
    this.pickables.length = 0;
    this.shafts = []; this.lams = []; this.treadles = []; this.jacks = []; this.shaftCords = []; this.tieCords = []; this.sheets = []; this.shuttles = [];
    this.beater = new THREE.Group();
    this.cloth?.dispose();
    for (const tx of this.owned) tx.dispose();
    this.owned = [];
    this.current = null; this.queue = []; this.shed = 0; this.beat = 0; this.pressed = []; this.liftedMask = 0;

    const E = ends(d);
    this.W = E / d.epc / 100;
    this.Wl = Math.max(this.W + 0.62, 0.8);
    const W = this.W, Wl = this.Wl;
    const xo = Wl / 2 + 0.06; // outer frame
    const F = this.mats.frame!, Lt = this.mats.light!, Dk = this.mats.dark!;
    const tag = (o: THREE.Object3D, kind: LoomPart['kind'], index = 0) => { o.traverse((c) => { c.userData.part = { kind, index }; }); this.pickables.push(o); return o; };

    // --- Side frames, posts and rails.
    for (const sx of [-1, 1]) {
      const x = sx * xo;
      const front = box(0.06, 0.84, 0.06, F); front.position.set(x, 0.42, Z_BREAST); this.built.add(tag(front, 'frame'));
      const back = box(0.06, 0.84, 0.06, F); back.position.set(x, 0.42, Z_BACK); this.built.add(tag(back, 'frame'));
      const rail = box(0.06, 0.06, Math.abs(Z_BACK - Z_BREAST) + 0.06, F); rail.position.set(x, 0.05, (Z_BACK + Z_BREAST) / 2); this.built.add(tag(rail, 'frame'));
      const mid = box(0.05, 0.05, Math.abs(Z_BACK - Z_BREAST), F); mid.position.set(x, 0.5, (Z_BACK + Z_BREAST) / 2); this.built.add(tag(mid, 'frame'));
      for (const z of [-0.54, -0.82]) {
        const post = box(0.05, 1.32, 0.05, F); post.position.set(x, 0.66, z); this.built.add(tag(post, 'frame'));
      }
      const capRail = box(0.05, 0.05, 0.34, F); capRail.position.set(x, 1.31, -0.68); this.built.add(tag(capRail, 'frame'));
    }
    // The weaver's bench.
    {
      const seat = box(Math.min(1.1, 2 * xo), 0.04, 0.3, Lt); seat.position.set(0, 0.56, 0.5); this.built.add(tag(seat, 'frame'));
      for (const sx of [-1, 1]) {
        const leg = box(0.05, 0.54, 0.26, F); leg.position.set(sx * (Math.min(1.1, 2 * xo) / 2 - 0.06), 0.27, 0.5); this.built.add(tag(leg, 'frame'));
      }
    }
    // Cross members.
    const breast = box(2 * xo + 0.08, 0.06, 0.075, Lt); breast.position.set(0, Y_WARP - 0.032, Z_BREAST); this.built.add(tag(breast, 'beam'));
    const backBeam = box(2 * xo + 0.08, 0.06, 0.075, Lt); backBeam.position.set(0, Y_WARP - 0.032, Z_BACK); this.built.add(tag(backBeam, 'beam', 1));
    for (const z of [-0.54, -0.82]) { const top = box(2 * xo + 0.06, 0.06, 0.05, F); top.position.set(0, 1.33, z); this.built.add(tag(top, 'frame')); }
    const stretcher = box(2 * xo, 0.05, 0.05, F); stretcher.position.set(0, 0.05, Z_BACK + 0.06); this.built.add(tag(stretcher, 'frame'));
    // Warp beam with the warp wound on, and the cloth beam.
    this.warpColors = this.own(rowTexture(d.warp.map((y, e) => (d.threading[e]! < 0 ? [70, 60, 50] : srgbBytes(d.yarns[y]!.color)))));
    const warpBeam = cyl(0.05, 2 * xo, Dk); warpBeam.position.set(0, 0.22, Z_BACK + 0.03); this.built.add(tag(warpBeam, 'beam', 2));
    const wound = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, W, 40, 1, true).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ map: this.warpColors, color: 0xb0a89a, roughness: 0.95 }));
    // Map the warp colours across the beam: the cylinder's u runs round it, so rotate its uv.
    const uv = wound.geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
    wound.position.copy(warpBeam.position); wound.castShadow = true;
    this.built.add(tag(wound, 'warp'));
    this.clothBeamMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.9 });
    const clothBeam = cyl(0.045, 2 * xo, Dk); clothBeam.position.set(0, 0.36, -0.04); this.built.add(tag(clothBeam, 'beam', 3));
    this.clothBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, W, 40, 1, true).rotateZ(Math.PI / 2), this.clothBeamMat);
    this.clothBeam.position.copy(clothBeam.position);
    this.built.add(tag(this.clothBeam, 'cloth'));

    // --- Shafts with their heddles, jacks above, lams below.
    const S = d.shafts;
    const threadMasks = Array.from({ length: S }, (_, s) => d.threading.map((t) => (t === s ? 1 : 0)));
    const steel = this.mats.steel!;
    for (let s = 0; s < S; s++) {
      const g = new THREE.Group();
      const z = Z_SHAFT0 - s * SHAFT_GAP;
      g.position.set(0, 0, z);
      const hw = W / 2 + 0.05;
      const top = box(2 * hw + 0.03, 0.018, 0.009, Lt); top.position.y = Y_EYE_DOWN + 0.165; g.add(top);
      const bot = box(2 * hw + 0.03, 0.018, 0.009, Lt); bot.position.y = Y_EYE_DOWN - 0.165; g.add(bot);
      for (const sx of [-1, 1]) { const side = box(0.016, 0.34, 0.009, Lt); side.position.set(sx * (hw + 0.007), Y_EYE_DOWN, 0); g.add(side); }
      for (const yy of [0.15, -0.15]) { const bar = cyl(0.0018, 2 * hw, steel); bar.position.set(0, Y_EYE_DOWN + yy, 0); g.add(bar); }
      const heddles = stripeMaterial(this.own(rowTexture(threadMasks[s]!.map(() => [150, 155, 160]))), this.own(maskTexture(threadMasks[s]!)), E, { which: 1, half: 0.11, eye: 1, metal: true, roughness: 0.35 });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.3), heddles.material);
      plane.position.set(0, Y_EYE_DOWN, 0);
      g.add(plane);
      this.built.add(tag(g, 'shaft', s));
      this.shafts.push(g);
      // Jacks on the rails over the castle, and the cords they hang the shaft by.
      for (const sx of [-1, 1]) {
        const jack = new THREE.Group();
        const lever = box(0.11, 0.022, 0.009, Dk); lever.position.x = sx * 0.03; jack.add(lever);
        jack.position.set(sx * (W / 2 + 0.02), 1.4, z);
        jack.userData.sx = sx;
        this.built.add(tag(jack, 'shaft', s));
        this.jacks.push(jack);
      }
      for (const sx of [-1, 1]) {
        const c = cyl(0.0012, 1, this.mats.cord!, 'y', 6);
        c.castShadow = false;
        c.userData.x = sx * (W / 2 + 0.02); c.userData.z = z;
        this.built.add(c);
        this.shaftCords.push(c);
      }
      const lam = new THREE.Group();
      const lamBar = box(0.55, 0.022, 0.012, Dk);
      lam.add(lamBar);
      lam.position.set(0, 0.3, z);
      this.built.add(tag(lam, 'lam', s));
      this.lams.push(lam);
    }
    for (const sx of [-1, 1]) { const rail = box(0.03, 0.03, 0.34, Dk); rail.position.set(sx * (W / 2 + 0.02), 1.375, -0.68); this.built.add(tag(rail, 'frame')); }

    // --- Treadles, hinged at the back.
    const T = d.liftplan ? 0 : d.treadles;
    const spacing = Math.min(0.062, 0.5 / Math.max(1, T));
    for (let t = 0; t < T; t++) {
      const g = new THREE.Group();
      const x = (t - (T - 1) / 2) * spacing;
      g.position.set(x, 0.06, Z_BACK + 0.08);
      const len = 0.92;
      const bar = box(Math.min(0.038, spacing * 0.7), 0.024, len, Lt);
      bar.position.set(0, 0, len / 2);
      g.add(bar);
      const pad = box(Math.min(0.05, spacing * 0.85), 0.012, 0.09, Dk); pad.position.set(0, 0.016, len - 0.06); g.add(pad);
      this.built.add(tag(g, 'treadle', t));
      this.treadles.push(g);
    }
    if (!d.liftplan) d.tieup.forEach((sh, t) => sh.forEach((s) => {
      if (s >= S || t >= T) return;
      const c = cyl(0.0014, 1, this.mats.cord!, 'y', 6);
      c.castShadow = false;
      this.built.add(c);
      this.tieCords.push({ mesh: c, t, s });
    }));
    const hinge = cyl(0.012, 0.6, steel); hinge.position.set(0, 0.06, Z_BACK + 0.08); this.built.add(hinge);

    // --- Beater: swords, shuttle race, reed, handtree; hung from a pivot near the floor.
    const B = this.beater;
    B.position.copy(PIVOT);
    for (const sx of [-1, 1]) { const sword = box(0.04, 0.98, 0.03, Lt); sword.position.set(sx * (Wl / 2 + 0.01), 0.48, 0); B.add(sword); }
    const race = box(Wl, 0.04, 0.07, Lt); race.position.set(0, SWORD - 0.033, 0.025); B.add(race);
    const hand = box(Wl, 0.05, 0.05, Lt); hand.position.set(0, SWORD + 0.075, 0); B.add(hand);
    const reedCount = Math.round(Wl * 100 * d.epc);
    const reed = stripeMaterial(this.own(rowTexture([[176, 168, 150]])), this.own(maskTexture([1])), reedCount, { which: 2, half: 0.12, offset: 0.5, metal: true, roughness: 0.3 });
    const reedPlane = new THREE.Mesh(new THREE.PlaneGeometry(Wl - 0.02, 0.098), reed.material);
    reedPlane.position.set(0, SWORD + 0.035, 0);
    B.add(reedPlane);
    for (const yy of [SWORD - 0.013, SWORD + 0.086]) { const rib = box(Wl - 0.02, 0.008, 0.012, this.mats.dark!); rib.position.set(0, yy, 0); B.add(rib); }
    this.built.add(tag(B, 'beater'));
    this.setBeat(0);

    // --- Shuttles, one per weft yarn, resting on the race at alternate sides.
    const weftYarns = [...new Set(d.weft)];
    weftYarns.slice(0, 4).forEach((y, i) => {
      const group = this.makeShuttle(d.yarns[y]!.color);
      group.userData.yarn = y;
      B.add(tag(group, 'shuttle', i));
      this.shuttles.push({ group, yarn: y, side: i % 2 === 0 ? -1 : 1, bobbin: group.children[1] as THREE.Mesh });
    });
    this.layShuttles();

    // The weft being thrown.
    this.weftMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    this.weftLine = cyl(0.0007, 1, this.weftMat, 'x', 6);
    this.weftLine.visible = false;
    this.weftLine.castShadow = false;
    B.add(this.weftLine);

    // --- The warp in sheets: fell to heddles (up and down), heddles to back beam, back beam to warp beam.
    this.liftMask = this.own(maskTexture(new Array(E).fill(0)));
    const mkSheet = (from: 'fell' | 'eye' | 'back', up: boolean, which: number) => {
      const st = stripeMaterial(this.warpColors, this.liftMask, E, { which, half: Math.min(0.48, d.yarns[d.warp[0] ?? 0]!.diameter * d.epc / 20 * 1.1), roughness: 0.85 });
      const geo = new THREE.PlaneGeometry(1, 1);
      const m = new THREE.Mesh(geo, st.material);
      m.castShadow = this.quality === 'high';
      m.receiveShadow = true;
      this.built.add(tag(m, 'warp'));
      this.sheets.push({ mesh: m, uniforms: st.uniforms, from, up });
      return m;
    };
    mkSheet('fell', true, 1); mkSheet('fell', false, 0);
    mkSheet('eye', true, 1); mkSheet('eye', false, 0);
    mkSheet('back', false, 2);

    // --- The cloth: from the fell over the breast beam and down to the cloth beam.
    this.fellZ = this.fellFor(woven.length);
    this.rows = ringRows(d.ppc);
    this.cloth = new ClothTextures(d, this.rows);
    const cm = clothMaterial(this.cloth, d);
    this.clothUniforms = cm.uniforms;
    const path = this.clothPath();
    const geo = ribbon(path, W);
    this.clothMesh = new THREE.Mesh(geo, cm.material);
    this.clothMesh.receiveShadow = true;
    this.clothMesh.castShadow = this.quality === 'high';
    this.built.add(tag(this.clothMesh, 'cloth'));
    // The bare warp under the cloth, seen before anything is woven.
    const under = stripeMaterial(this.warpColors, this.liftMask, E, { which: 2, half: 0.3, roughness: 0.85 });
    this.underMesh = new THREE.Mesh(ribbon(path, W, -0.0012), under.material);
    this.underMesh.receiveShadow = true;
    this.built.add(tag(this.underMesh, 'warp'));
    this.clothUniforms.uThreads.value.set(E, this.rows, 0, -d.ppc * 100);
    this.synced = 0;
    this.sync(woven);
    this.placeSheets();
    this.placeCords();
  }

  private makeShuttle(color: string): THREE.Group {
    const g = new THREE.Group();
    const L = 0.27, w = 0.034;
    const shape = new THREE.Shape();
    const n = 24;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = -L / 2 + t * L;
      const y = (w / 2) * Math.pow(Math.sin(Math.PI * t), 0.45);
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    for (let i = n; i >= 0; i--) {
      const t = i / n, x = -L / 2 + t * L;
      shape.lineTo(x, -(w / 2) * Math.pow(Math.sin(Math.PI * t), 0.45));
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 4 });
    geo.rotateX(-Math.PI / 2); // lie flat: extrusion goes up
    const body = new THREE.Mesh(geo, this.mats.dark!);
    body.castShadow = true;
    g.add(body);
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.12, 16).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
    bob.position.set(0, 0.022, 0);
    g.add(bob);
    for (const sx of [-1, 1]) { const tip = new THREE.Mesh(new THREE.ConeGeometry(0.004, 0.012, 8).rotateZ(-sx * Math.PI / 2), this.mats.steel!); tip.position.set(sx * (L / 2 + 0.004), 0.012, 0); g.add(tip); }
    return g;
  }

  /** The fell after n picks: it starts near the breast beam and moves back; every FELL_TRAVEL the warp is advanced. */
  fellFor(n: number): number {
    const per = Math.max(1, Math.floor(FELL_TRAVEL * this.draft.ppc * 100));
    return Z_FELL_FRONT - (n % per) / (this.draft.ppc * 100);
  }

  /** Path of the cloth in the (z, y) plane, from the fell forward: points with arc length. */
  private clothPath(): THREE.Vector2[] {
    const pts: THREE.Vector2[] = [];
    // Fell to the front edge of the breast beam, rising very slightly.
    const N = 40;
    for (let i = 0; i <= N; i++) { const t = i / N; pts.push(new THREE.Vector2(this.fellZ + t * (Z_BREAST + 0.035 - this.fellZ), Y_WARP + 0.002 + t * 0.004)); }
    // Round the breast beam's front edge.
    const c = new THREE.Vector2(Z_BREAST + 0.012, Y_WARP - 0.018);
    for (let i = 1; i <= 10; i++) { const a = Math.PI / 2 - (i / 10) * Math.PI * 0.75; pts.push(new THREE.Vector2(c.x + 0.025 * Math.cos(a), c.y + 0.025 * Math.sin(a))); }
    // Down and back to the cloth beam.
    const last = pts[pts.length - 1]!;
    const end = new THREE.Vector2(-0.04 + 0.05, 0.36 + 0.02);
    for (let i = 1; i <= 20; i++) { const t = i / 20; pts.push(new THREE.Vector2(last.x + (end.x - last.x) * t, last.y + (end.y - last.y) * t)); }
    return pts;
  }

  /** Bring the cloth textures up to date with the woven picks. */
  sync(woven: { mask: number; yarn: number }[]) {
    const n = woven.length;
    if (n === this.synced + 1) {
      const p = woven[n - 1]!;
      this.cloth.setPick(n - 1, p.mask, p.yarn, this.draft);
    } else if (n === this.synced - 1) {
      this.cloth.clearPick(this.synced - 1);
    } else if (n !== this.synced) {
      const from = Math.max(0, n - this.rows);
      for (let i = from; i < n; i++) this.cloth.setPick(i, woven[i]!.mask, woven[i]!.yarn, this.draft);
      for (let i = n; i < Math.min(this.synced, n + this.rows); i++) this.cloth.clearPick(i);
    }
    this.synced = n;
    this.cloth.commit();
    const f = this.fellFor(n);
    if (f !== this.fellZ) {
      this.fellZ = f;
      const path = this.clothPath();
      this.clothMesh.geometry.dispose(); this.clothMesh.geometry = ribbon(path, this.W);
      this.underMesh.geometry.dispose(); this.underMesh.geometry = ribbon(path, this.W, -0.0012);
      this.placeSheets();
    }
    this.clothUniforms.uThreads.value.z = n;
    // The roll on the cloth beam takes the colour of the cloth.
    if (n > 0) {
      const last = woven[n - 1]!;
      const c = new THREE.Color(this.draft.yarns[last.yarn]!.color).lerp(new THREE.Color(this.draft.yarns[this.draft.warp[0] ?? 0]!.color), 0.5);
      this.clothBeamMat.color.copy(c);
      this.clothBeam.visible = n > 300;
      const r = 0.05 + Math.min(0.03, n / this.draft.ppc / 100 * 0.002);
      this.clothBeam.scale.set(1, r / 0.052, r / 0.052);
    } else this.clothBeam.visible = false;
  }

  private layShuttles() {
    this.shuttles.forEach((s, i) => {
      const out = this.W / 2 + 0.17 + Math.floor(i / 2) * 0.012;
      s.group.position.set(s.side * out, SWORD - 0.012, 0.046 + Math.floor(i / 2) * 0.0);
      s.group.visible = true;
    });
  }

  private setBeat(b: number) {
    this.beat = b;
    const rest = Math.asin((-0.46 - PIVOT.z) / SWORD);
    const hit = Math.asin((this.fellZ - 0.004 - PIVOT.z) / SWORD);
    const a = rest + (hit - rest) * b;
    this.beater.rotation.x = a;
  }

  /** World position of the reed's face at the warp line. */
  reedZ(): number {
    return PIVOT.z + SWORD * Math.sin(this.beater.rotation.x);
  }

  private shaftLift(s: number): number {
    return (this.liftedMask & (1 << s)) ? this.shed * LIFT : 0;
  }

  private placeSheets() {
    const W = this.W;
    const eyeZ = Z_SHAFT0 - ((this.draft.shafts - 1) * SHAFT_GAP) / 2;
    const yUp = Y_EYE_DOWN + this.shed * LIFT, yDown = Y_EYE_DOWN;
    for (const s of this.sheets) {
      const pos = (s.mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
      let a: [number, number], b: [number, number];
      if (s.from === 'fell') { a = [this.fellZ, Y_WARP]; b = [eyeZ, s.up ? yUp : yDown]; }
      else if (s.from === 'eye') { a = [eyeZ, s.up ? yUp : yDown]; b = [Z_BACK, Y_WARP]; }
      else { a = [Z_BACK - 0.01, Y_WARP]; b = [Z_BACK + 0.03 - 0.07, 0.22]; }
      // PlaneGeometry(1,1) vertices: (-.5, .5), (.5, .5), (-.5, -.5), (.5, -.5); top row = a.
      const xs = [-W / 2, W / 2, -W / 2, W / 2];
      const ends2 = [a, a, b, b];
      for (let i = 0; i < 4; i++) pos.setXYZ(i, xs[i]!, ends2[i]![1], ends2[i]![0]);
      pos.needsUpdate = true;
      s.mesh.geometry.computeVertexNormals();
      s.mesh.geometry.computeBoundingSphere();
    }
    // Shafts rise.
    this.shafts.forEach((g, s) => { g.position.y = this.shaftLift(s); });
    this.jacks.forEach((j, i) => { j.rotation.z = (j.userData.sx as number) * this.shaftLift(Math.floor(i / 2)) * 2.4; });
  }

  private placeCords() {
    const set = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
      const mid = a.clone().add(b).multiplyScalar(0.5);
      m.position.copy(mid);
      const dir = b.clone().sub(a);
      const len = dir.length();
      m.scale.set(1, Math.max(1e-4, len), 1);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    };
    this.shaftCords.forEach((c, i) => {
      const s = Math.floor(i / 2);
      const lift = this.shaftLift(s);
      set(c, new THREE.Vector3(c.userData.x as number, Y_EYE_DOWN + 0.175 + lift, c.userData.z as number), new THREE.Vector3(c.userData.x as number, 1.36, c.userData.z as number));
    });
    const tread = (t: number, z: number) => {
      const g = this.treadles[t]!;
      const dz = z - g.position.z;
      return new THREE.Vector3(g.position.x, g.position.y + Math.sin(-g.rotation.x) * dz + 0.012, z);
    };
    for (const tc of this.tieCords) {
      const lam = this.lams[tc.s]!;
      const z = lam.position.z;
      const a = tread(tc.t, z);
      const b = new THREE.Vector3(this.treadles[tc.t]!.position.x, lam.position.y - 0.011, z);
      set(tc.mesh, a, b);
    }
  }

  // ------------------------------------------------------------------------------ motion

  /** Queue a pick to weave, with its animation. */
  enqueue(p: PendingPick): boolean {
    if (this.queue.length >= 3) return false;
    this.queue.push(p);
    return true;
  }

  get busy(): boolean { return !!this.current || this.queue.length > 0; }

  /** Picks queued or in the shed that have not been packed into the cloth yet. */
  get pending(): number { return this.queue.length + (this.current && !this.current.committed ? 1 : 0); }

  /** The draft pick after the last one queued or in the shed, or null when none is. */
  nextDraftPick(): number | null {
    const all = [...(this.current && !this.current.committed ? [this.current.pick] : []), ...this.queue].filter((p) => !p.own);
    const last = all[all.length - 1];
    return last ? last.from + 1 : null;
  }

  /** Stop at once, finishing nothing (used when the draft changes). */
  halt() {
    this.queue = [];
    if (this.current && !this.current.committed) {
      // Put the shuttle back where it started.
      const sh = this.shuttles[this.activeShuttle];
      if (sh) sh.side = this.current.fromSide;
    }
    this.current = null;
    this.shed = 0; this.pressed = []; this.liftedMask = 0;
    this.setBeat(0);
    this.weftLine.visible = false;
    this.layShuttles();
    this.applyTreadles();
    this.placeSheets();
    this.placeCords();
  }

  update(dt: number) {
    if (!this.current && this.queue.length) {
      const pick = this.queue.shift()!;
      const k = Math.max(0.25, this.speed);
      const dur: Timeline = { press: BASE.press / k, throw: BASE.throw / k, beat: BASE.beat / k, release: BASE.release / k };
      let si = this.shuttles.findIndex((s) => s.yarn === pick.yarn);
      if (si < 0) si = 0;
      this.activeShuttle = si;
      const sh = this.shuttles[si];
      this.current = { pick, t: 0, dur, committed: false, fromSide: sh ? sh.side : -1 };
      this.pressed = pick.treadles;
      this.liftedMask = pick.mask;
      setMask(this.liftMask, this.draft.threading.map((s) => (s >= 0 && (pick.mask & (1 << s)) ? 1 : 0)));
      if (sh) this.weftMat.color.set(this.draft.yarns[pick.yarn]?.color ?? '#fff');
      this.weftFrom = sh ? sh.side : -1;
      this.onCue('press', pick.treadles.length || 1);
    }
    const c = this.current;
    if (!c) return;
    const prev = c.t;
    c.t += dt;
    const { press, throw: thr, beat, release } = c.dur;
    const t1 = press, t2 = t1 + thr, t3 = t2 + beat, t4 = t3 + release;
    const crossed = (x: number) => prev < x && c.t >= x;
    // Shed.
    if (c.t < t1) this.shed = ease(clamp01(c.t / press));
    else if (c.t < t3) this.shed = 1;
    else this.shed = 1 - ease(clamp01((c.t - t3) / release));
    // Shuttle.
    const sh = this.shuttles[this.activeShuttle];
    if (sh) {
      const out = this.W / 2 + 0.17;
      if (c.t >= t1 && c.t < t2) {
        const u = ease(clamp01((c.t - t1) / thr));
        const x = c.fromSide * out * (1 - 2 * u);
        sh.group.position.x = x;
        sh.group.position.y = SWORD - 0.012;
        // The weft trails from the selvedge it entered at to the shuttle, inside the warp.
        const x0 = c.fromSide * this.W / 2;
        const x1 = Math.max(-this.W / 2, Math.min(this.W / 2, x));
        this.weftLine.visible = Math.abs(x1 - x0) > 0.002;
        this.weftLine.position.set((x0 + x1) / 2, SWORD - 0.004, 0.03);
        this.weftLine.scale.set(Math.max(1e-4, Math.abs(x1 - x0)), 1, 1);
      }
      if (crossed(t1)) this.onCue('throw', 1);
      if (crossed(t2)) { sh.side = -c.fromSide; this.layShuttles(); this.onCue('catch', 1); }
    }
    // Beat.
    if (c.t >= t2 && c.t < t3) {
      const u = (c.t - t2) / beat;
      this.setBeat(u < 0.5 ? ease(u * 2) : 1 - ease((u - 0.5) * 2));
      if (!c.committed && u >= 0.5) {
        c.committed = true;
        this.weftLine.visible = false;
        this.onCue('beat', 1);
        this.onCommit(c.pick);
      }
    } else if (c.t >= t3) this.setBeat(0);
    if (crossed(t3)) this.onCue('release', 1);
    this.applyTreadles();
    this.placeSheets();
    this.placeCords();
    if (c.t >= t4) {
      if (!c.committed) { c.committed = true; this.onCommit(c.pick); }
      this.current = null;
      this.shed = 0; this.pressed = []; this.liftedMask = 0;
      this.applyTreadles();
      this.placeSheets();
      this.placeCords();
    }
  }

  private applyTreadles() {
    const press = this.shed;
    // At rest the treadles' front ends are up; pressing one takes it to the floor.
    this.treadles.forEach((g, t) => { g.rotation.x = TREADLE_REST * (this.pressed.includes(t) ? 1 - press : 1); });
    // Lams tied to a pressed treadle come down with it.
    const down = new Array(this.lams.length).fill(0);
    if (this.draft.liftplan) {
      for (let s = 0; s < this.lams.length; s++) if (this.liftedMask & (1 << s)) down[s] = 1;
    } else {
      for (const t of this.pressed) for (const s of this.draft.tieup[t] ?? []) if (s < down.length) down[s] = 1;
    }
    this.lams.forEach((l, s) => { l.position.y = 0.3 - 0.06 * press * down[s]; });
  }

  /** Which shafts and treadles a part is, for hover text. */
  describe(part: LoomPart): string {
    const d = this.draft;
    switch (part.kind) {
      case 'treadle': {
        const sh = d.tieup[part.index] ?? [];
        return `Treadle ${part.index + 1}: tied to ${sh.length ? `shaft${sh.length > 1 ? 's' : ''} ${sh.map((s) => s + 1).join(', ')}` : 'nothing'}. Click it, or press ${part.index < 9 ? part.index + 1 : part.index === 9 ? '0' : 'its key'}, to weave a pick with it.`;
      }
      case 'shaft': case 'heddles': {
        const n = d.threading.filter((s) => s === part.index).length;
        return `Shaft ${part.index + 1}: ${n} heddle${n === 1 ? '' : 's'} carrying ${n} end${n === 1 ? '' : 's'}. When it rises, they rise.`;
      }
      case 'lam': return d.liftplan ? `Lam ${part.index + 1}: this draft is a liftplan, so shaft ${part.index + 1} is lifted directly and no treadle pulls the lam.` : `Lam ${part.index + 1}: the treadles tied to it pull it down, and its jack lifts shaft ${part.index + 1}.`;
      case 'beater': return 'The beater, with the reed: it keeps the ends spaced and packs each pick against the cloth.';
      case 'shuttle': return 'A boat shuttle. It carries the weft through the shed on a bobbin.';
      case 'cloth': return 'The cloth, wound forward over the breast beam onto the cloth beam.';
      case 'warp': return `The warp: ${ends(d)} ends at ${d.epc} a centimetre.`;
      case 'beam': return ['The breast beam: the cloth passes over it.', 'The back beam: the warp comes over it from the warp beam.', 'The warp beam, with the warp wound on.', 'The cloth beam, where the finished cloth is wound.'][part.index] ?? 'A beam.';
      default: return 'The loom frame.';
    }
  }

  private disposeTree(o: THREE.Object3D) {
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mat && !Array.isArray(mat) && !Object.values(this.mats).includes(mat)) mat.dispose();
    });
  }
}

/**
 * A ribbon of width w across x, following a path in the (z, y) plane; v is the arc length in
 * metres from the start, u runs 0..1 across. `offset` moves it along its normal.
 */
export function ribbon(path: THREE.Vector2[], w: number, offset = 0): THREE.BufferGeometry {
  const n = path.length;
  const pos = new Float32Array(n * 2 * 3), uv = new Float32Array(n * 2 * 2);
  let s = 0;
  for (let i = 0; i < n; i++) {
    const p = path[i]!;
    if (i > 0) s += p.distanceTo(path[i - 1]!);
    const a = path[Math.max(0, i - 1)]!, b = path[Math.min(n - 1, i + 1)]!;
    const tz = b.x - a.x, ty = b.y - a.y, tl = Math.hypot(tz, ty) || 1;
    // Normal pointing "up" from the cloth surface: rotate the tangent by +90 degrees.
    const nz = -ty / tl, ny = tz / tl;
    for (let k = 0; k < 2; k++) {
      const j = i * 2 + k;
      pos[j * 3] = (k === 0 ? -w / 2 : w / 2);
      pos[j * 3 + 1] = p.y + ny * offset;
      pos[j * 3 + 2] = p.x + nz * offset;
      uv[j * 2] = k;
      uv[j * 2 + 1] = s;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i + 1 < n; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
