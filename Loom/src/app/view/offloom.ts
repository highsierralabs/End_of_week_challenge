// Off the loom: the draft woven to the size of a scarf, a table runner or a cushion and draped by
// the cloth simulation, and a close-up in which each yarn is built from twisted plies of fibres.

import * as THREE from 'three';
import { type Draft, drawdown, extendEnds, extendPicks, ends, liftMasks } from '../../core/draft';
import { type Cloth, cushion, runnerOnTable, scarfOverRail, maxSpeed } from '../../core/drape';
import { unfoldDoubleWidth } from '../../core/unfold';
import { type Model } from '../model';
import { type Stage } from './stage';
import { type Loom } from './loom3d';
import { ClothTextures, clothMaterial, fibreLook } from './weave';
import { woodTexture } from './wood';
import { el } from '../ui/dom';

export type Piece = 'scarf' | 'runner' | 'cushion';

const PIECES: Record<Piece, { name: string; width: (W: number) => number; length: number; view: { pos: [number, number, number]; target: [number, number, number]; fov: number }; note: string }> = {
  scarf: { name: 'Scarf', width: (W) => W, length: 1.7, view: { pos: [1.0, 1.25, 1.5], target: [0, 0.75, 0], fov: 38 }, note: 'the width of the warp, 1.7 m long, hung over a rail' },
  runner: { name: 'Table runner', width: (W) => W, length: 2.0, view: { pos: [1.35, 1.45, 1.35], target: [0, 0.7, 0], fov: 38 }, note: 'the width of the warp, 2 m long, on a table' },
  cushion: { name: 'Cushion', width: () => 0.42, length: 0.42, view: { pos: [0.55, 0.95, 0.75], target: [0, 0.52, 0], fov: 38 }, note: '42 cm square, front and back sewn together and lightly stuffed, on a bench' },
};

export class OffLoom {
  readonly group = new THREE.Group();
  readonly macroGroup = new THREE.Group();
  piece: Piece | null = null;
  inMacro = false;
  private cloth: Cloth | null = null;
  private mesh: THREE.Mesh | null = null;
  private tex: ClothTextures | null = null;
  private props = new THREE.Group();
  private simTime = 0;
  settled = false;
  /** The opened-out draft when the cloth on the loom is woven double width. */
  unfolded: Draft | null = null;
  private wood: Record<string, THREE.MeshStandardMaterial> = {};

  constructor(private stage: Stage, private model: Model, private loom: Loom, private quality: 'high' | 'low') {
    this.group.visible = false;
    this.macroGroup.visible = false;
    this.group.add(this.props);
    stage.scene.add(this.group, this.macroGroup);
    this.wood.oak = new THREE.MeshStandardMaterial({ map: woodTexture({ light: '#b48a5c', dark: '#7a5534', seed: 41, rings: 5 }), roughness: 0.5 });
    this.wood.walnut = new THREE.MeshStandardMaterial({ map: woodTexture({ light: '#6f4b33', dark: '#3a2616', seed: 43, rings: 4 }), roughness: 0.4 });
    model.addEventListener('change', (ev) => {
      const kind = (ev as CustomEvent).detail as string;
      if ((kind === 'warp' || kind === 'draft') && (this.piece || this.inMacro)) {
        if (this.inMacro) this.macro(); else if (this.piece) this.show(this.piece);
      }
    });
  }

  get visible(): boolean { return this.group.visible || this.macroGroup.visible; }

  /** Called whenever a piece or the close-up is shown (the app stops Run then). */
  onShow: () => void = () => {};

  hide() {
    if (!this.visible) return;
    this.group.visible = false;
    this.macroGroup.visible = false;
    this.loom.group.visible = true;
    this.piece = null;
    this.inMacro = false;
    // Nothing off the loom is kept once it is put away: three.js frees nothing by itself.
    this.disposeCloth();
    this.disposeProps();
    this.disposeMacro();
    if (this.stage.view === 'off' || this.stage.view === 'macro') this.stage.setView('weaver');
  }

  /** The draft woven to the piece's size: threading repeated across, treadling repeated along. */
  private wovenDraft(d: Draft, width: number, length: number): Draft {
    const E = Math.max(8, Math.round(width * 100 * d.epc));
    const P = Math.max(8, Math.round(length * 100 * d.ppc));
    return extendPicks(extendEnds(d, E), P);
  }

  show(kind: Piece) {
    this.onShow();
    this.piece = kind;
    this.inMacro = false;
    this.loom.halt();
    this.loom.group.visible = false;
    this.macroGroup.visible = false;
    this.group.visible = true;
    this.disposeCloth();
    this.disposeProps();
    this.disposeMacro();
    const spec = PIECES[kind];
    const d = this.model.draft;
    // Cloth woven double width comes off the loom and opens out to twice the width.
    this.unfolded = unfoldDoubleWidth(d, this.model.analysis.hang);
    const src = this.unfolded ?? d;
    const W = ends(src) / src.epc / 100;
    const width = spec.width(W), length = spec.length;
    // Heavier yarn, heavier cloth: grams per square metre from the yarns and sett, roughly.
    const wy = d.yarns[d.warp[0] ?? 0]!, fy = d.yarns[d.weft[0] ?? 0]!;
    const dens = { wool: 1100, cotton: 1300, linen: 1350, silk: 1250 };
    const area = (y: typeof wy) => Math.PI * (y.diameter / 2000) ** 2 * 0.6 * dens[y.fibre];
    const mass = Math.min(0.6, Math.max(0.08, area(wy) * d.epc * 100 + area(fy) * d.ppc * 100));
    const bend = Math.min(3e-4, Math.max(1e-5, 4e-5 * (wy.diameter + fy.diameter) ** 2));
    if (kind === 'scarf') {
      this.cloth = scarfOverRail({ width, length, railHeight: 1.05, railRadius: 0.016, offset: 0.12, mass, bend, friction: 0.6 });
      this.addRack(width);
    } else if (kind === 'runner') {
      this.cloth = runnerOnTable({ width, length, tableLength: 1.4, tableWidth: 0.8, tableHeight: 0.75, tableThickness: 0.04, mass, bend, friction: 0.5 });
      this.addTable();
    } else {
      this.cloth = cushion({ width, length, floor: 0.45, mass, bend, fill: 1.1 });
      this.addBench();
    }
    const woven = this.wovenDraft(src, width, length);
    const E = ends(woven), P = woven.weft.length;
    this.tex = new ClothTextures(woven, P);
    const masks = liftMasks(woven);
    for (let p = 0; p < P; p++) this.tex.setPick(p, masks[p]!, woven.weft[p]!, woven, false);
    this.tex.refreshAll();
    this.tex.commit();
    const mat = clothMaterial(this.tex, woven);
    mat.uniforms.uAcross.value = E;
    mat.uniforms.uThreads.value.set(E, P, 0, P);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.cloth.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.cloth.normals(), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.cloth.uv(), 2));
    geo.setIndex(new THREE.BufferAttribute(this.cloth.indices(), 1));
    (geo.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.mesh = new THREE.Mesh(geo, mat.material);
    this.mesh.castShadow = this.quality === 'high';
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.simTime = 0;
    this.settled = false;
    this.stage.setView('off', 1.2, spec.view);
  }

  /** Step the simulation while it is still moving. */
  update(dt: number) {
    if (!this.cloth || !this.mesh || this.settled || !this.group.visible) return;
    const steps = this.quality === 'high' ? 2 : 1;
    for (let i = 0; i < steps; i++) this.cloth.step(Math.min(dt, 1 / 30) / steps * 1.0);
    this.simTime += dt;
    const geo = this.mesh.geometry;
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    const n = geo.getAttribute('normal') as THREE.BufferAttribute;
    (n.array as Float32Array).set(this.cloth.normals());
    n.needsUpdate = true;
    geo.computeBoundingSphere();
    if (this.simTime > 1.5 && (this.simTime > 12 || maxSpeed(this.cloth) < 0.002)) this.settled = true;
  }

  /** Run the simulation to rest at once (for tests and screenshots). */
  settleNow(seconds = 8) {
    if (!this.cloth) return;
    for (let t = 0; t < seconds; t += 1 / 60) this.cloth.step(1 / 60);
    this.simTime = 99;
    this.settled = false;
    this.update(0);
    this.settled = true;
  }

  private addRack(width: number) {
    const W = this.wood.oak!;
    const span = Math.max(0.6, width + 0.35);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, span + 0.06, 24).rotateZ(Math.PI / 2), W);
    rail.position.set(0, 1.05, 0);
    this.props.add(rail);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.1, 0.035), W);
      post.position.set(sx * (span / 2 + 0.02), 0.55, 0);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.42), W);
      foot.position.set(sx * (span / 2 + 0.02), 0.015, 0);
      this.props.add(post, foot);
    }
    this.props.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  }

  private addTable() {
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.8), this.wood.walnut!);
    top.position.set(0, 0.73, 0);
    this.props.add(top);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.71, 0.05), this.wood.walnut!);
      leg.position.set(sx * 0.62, 0.355, sz * 0.33);
      this.props.add(leg);
    }
    const apron = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 0.68), this.wood.walnut!);
    apron.position.set(0, 0.67, 0);
    this.props.add(apron);
    this.props.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  }

  private addBench() {
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.5), this.wood.oak!);
    top.position.set(0.2, 0.425, 0);
    this.props.add(top);
    for (const sx of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.44), this.wood.oak!);
      end.position.set(0.2 + sx * 0.48, 0.2, 0);
      this.props.add(end);
    }
    this.props.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  }

  private disposeProps() {
    this.props.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
    this.props.clear();
  }

  private disposeMacro() {
    this.macroGroup.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
    this.macroGroup.clear();
  }

  private disposeCloth() {
    if (this.mesh) {
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
      this.group.remove(this.mesh);
      this.mesh = null;
    }
    this.tex?.dispose();
    this.tex = null;
    this.cloth = null;
  }

  // ------------------------------------------------------------------------------- close up

  /**
   * A patch of the cloth built from real yarn: every yarn follows its crimp over and under the
   * crossings, each ply winds round the yarn's centre at its twist, and fibres wind round each
   * ply the other way. Shown 40 times life size.
   */
  macro() {
    this.onShow();
    this.inMacro = true;
    this.piece = null;
    this.loom.halt();
    this.loom.group.visible = false;
    this.group.visible = false;
    this.macroGroup.visible = true;
    this.disposeMacro();
    this.disposeCloth();
    this.disposeProps();
    const d = this.model.draft;
    const N = 12, M = 12;
    // The patch: the last picks woven, or the start of the draft.
    const cloth = this.model.cloth;
    const E = ends(d);
    const dd = drawdown(d);
    const up = (e: number, p: number): boolean => {
      const ee = ((e % E) + E) % E;
      if (cloth.length >= M) {
        const pick = cloth[cloth.length - M + p]!;
        const s = d.threading[ee]!;
        return s >= 0 && (pick.mask & (1 << s)) !== 0;
      }
      const P = d.weft.length;
      return dd[(((p % P) + P) % P) * E + ee] === 1;
    };
    const weftYarn = (p: number) => {
      if (cloth.length >= M) return cloth[cloth.length - M + p]!.yarn;
      return d.weft[p % d.weft.length]!;
    };
    const S = 40 / 1000; // metres of scene per millimetre of cloth: 40x life size
    const sx = 10 / d.epc, sz = 10 / d.ppc; // mm between ends, between picks
    const g = new THREE.Group();
    g.scale.setScalar(S);
    g.position.set(-((N - 1) * sx * S) / 2, 0.8, ((M - 1) * sz * S) / 2);
    const e0 = Math.floor(E / 2) - Math.floor(N / 2);
    for (let i = 0; i < N; i++) {
      const e = e0 + i;
      if (d.threading[((e % E) + E) % E]! < 0) continue;
      const y = d.yarns[d.warp[((e % E) + E) % E]!]!;
      const pts: THREE.Vector3[] = [];
      for (let p = -1; p <= M; p++) {
        // Over or under each pick by half the two yarns' diameters, that pick's own weft included.
        const pp = Math.max(0, Math.min(M - 1, p));
        const amp = (y.diameter + d.yarns[weftYarn(pp)]!.diameter) / 4;
        const h = up(e, pp) ? amp : -amp;
        pts.push(new THREE.Vector3(i * sx, h, -p * sz));
      }
      g.add(yarnMesh(pts, y, new THREE.Vector3(1, 0, 0), this.quality));
    }
    for (let p = 0; p < M; p++) {
      const y = d.yarns[weftYarn(p)]!;
      const pts: THREE.Vector3[] = [];
      for (let i = -1; i <= N; i++) {
        const ii = Math.max(0, Math.min(N - 1, i));
        const yWarp = d.yarns[d.warp[(((e0 + ii) % E) + E) % E]!]!;
        const amp = (y.diameter + yWarp.diameter) / 4;
        const h = up(e0 + ii, p) ? -amp : amp;
        pts.push(new THREE.Vector3(i * sx, h, -p * sz));
      }
      g.add(yarnMesh(pts, y, new THREE.Vector3(0, 0, 1), this.quality));
    }
    this.macroGroup.add(g);
    const w = (N - 1) * sx * S;
    this.stage.setView('macro', 1.2, { pos: [w * 0.5, 0.8 + w * 1.05, w * 1.35], target: [0, 0.8, -w * 0.05], fov: 34 });
  }

  /** The panel shown at the top of the Yarns and cloth tab. */
  panel(host: HTMLElement) {
    const on = (k: Piece) => this.piece === k && this.group.visible;
    host.append(
      el('h3', {}, 'Off the loom'),
      el('p', { class: 'small' }, 'See this draft as a finished piece: woven to size, then draped by a cloth simulation. Drag to look around; scroll to look closer.'),
      el('div', { class: 'row offrow' },
        ...(['scarf', 'runner', 'cushion'] as Piece[]).map((k) => el('button', { class: on(k) ? 'on' : '', onclick: () => { this.show(k); host.dispatchEvent(new Event('rerender', { bubbles: true })); } }, PIECES[k].name)),
        el('button', { class: this.inMacro ? 'on' : '', onclick: () => { this.macro(); host.dispatchEvent(new Event('rerender', { bubbles: true })); } }, 'Close up: the yarn'),
        el('button', { onclick: () => { this.hide(); host.dispatchEvent(new Event('rerender', { bubbles: true })); } }, 'Back to the loom'),
      ),
      this.piece ? el('p', { class: 'small' }, `${PIECES[this.piece].name}: ${this.unfolded ? PIECES[this.piece].note.replace('the width of the warp', 'twice the width of the warp') : PIECES[this.piece].note}.`) : '',
      this.piece && this.unfolded ? el('p', { class: 'small' }, 'Woven double width: here it is opened out to twice the width of the loom, the bottom layer turned over at the selvedge where the weft joins it to the top.') : '',
      !this.unfolded && this.model.analysis.hang.verdict.kind === 'two' ? el('p', { class: 'small warnline' }, 'This draft weaves two layers that are not joined at one edge only. Off the loom they are draped as one piece showing its top layer, not as a tube or as two cloths.') : '',
      this.inMacro ? el('p', { class: 'small' }, 'Twelve ends by twelve picks from the cloth, 40 times life size. Each yarn is its plies twisted round each other, and each ply its fibres twisted the other way.') : '',
    );
  }
}

/** A curve offset from a centreline at a twisting angle: one ply of a yarn, or one fibre of a ply. */
class Helix extends THREE.Curve<THREE.Vector3> {
  constructor(private base: THREE.Curve<THREE.Vector3>, private side: THREE.Vector3, private radius: number, private turns: number, private phase: number) { super(); }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const c = this.base.getPoint(t);
    const T = this.base.getTangent(t);
    const B = this.side.clone().sub(T.clone().multiplyScalar(this.side.dot(T))).normalize();
    const N = new THREE.Vector3().crossVectors(B, T).normalize();
    const a = this.phase + this.turns * Math.PI * 2 * t;
    return target.copy(c).addScaledVector(N, Math.cos(a) * this.radius).addScaledVector(B, Math.sin(a) * this.radius);
  }
}

function yarnMesh(points: THREE.Vector3[], y: Draft['yarns'][number], side: THREE.Vector3, quality: 'high' | 'low'): THREE.Group {
  const g = new THREE.Group();
  const centre = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  const len = centre.getLength(); // mm
  const plies = Math.max(1, y.plies);
  const dir = y.twist === 'Z' ? 1 : -1;
  const turns = dir * (len / 1000) * y.tpm;
  const plyR = plies > 1 ? y.diameter / 4 : y.diameter / 2;
  const off = plies > 1 ? y.diameter / 4 : 0;
  const look = fibreLook(y.fibre);
  const color = new THREE.Color(y.color);
  const mat = new THREE.MeshPhysicalMaterial({ color, roughness: look.roughness, sheen: look.sheen + 0.2, sheenRoughness: look.sheenRoughness, sheenColor: color.clone().lerp(new THREE.Color(1, 1, 1), 0.5) });
  const segs = Math.max(48, Math.round(Math.abs(turns) * 40));
  for (let k = 0; k < plies; k++) {
    const ply = new Helix(centre, side, off, turns, (k / plies) * Math.PI * 2);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(ply, segs, plyR * 1.02, quality === 'high' ? 12 : 8, false), mat);
    tube.castShadow = true; tube.receiveShadow = true;
    g.add(tube);
    // Fibres on the ply's surface, twisted the other way (the singles twist).
    const fib = quality === 'high' ? 9 : 5;
    const fturns = -turns * 2.2;
    const lineMat = new THREE.LineBasicMaterial({ color: color.clone().multiplyScalar(0.75) });
    for (let f = 0; f < fib; f++) {
      const fibre = new Helix(ply, side, plyR * 0.98, fturns, (f / fib) * Math.PI * 2);
      const pts = fibre.getPoints(segs * 2);
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
    }
  }
  return g;
}
