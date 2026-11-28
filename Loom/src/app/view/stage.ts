// The room the loom stands in: renderer, lights, camera and its views, picking.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { floorTexture, plasterTexture } from './wood';

export type ViewId = 'weaver' | 'fell' | 'side' | 'under' | 'top' | 'off' | 'macro';

interface ViewDef { pos: [number, number, number]; target: [number, number, number]; fov?: number }

export const VIEWS: Record<ViewId, ViewDef> = {
  weaver: { pos: [0.04, 1.16, 0.4], target: [0, 0.76, -0.38], fov: 50 },
  fell: { pos: [0.06, 0.95, -0.12], target: [0, 0.79, -0.34], fov: 34 },
  side: { pos: [1.9, 1.25, 0.25], target: [0, 0.62, -0.5] },
  under: { pos: [0.32, 0.27, 0.62], target: [0, 0.2, -0.55], fov: 48 },
  top: { pos: [0.0, 1.05, -0.08], target: [0, 0.8, -0.16], fov: 32 },
  off: { pos: [0.0, 1.35, 1.9], target: [0, 0.75, 0], fov: 36 },
  macro: { pos: [0, 0.06, 0.09], target: [0, 0, 0], fov: 30 },
};

export interface StageOptions { quality: 'high' | 'low' }

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.005, 60);
  readonly controls: OrbitControls;
  readonly canvas: HTMLCanvasElement;
  readonly room = new THREE.Group();
  readonly key: THREE.DirectionalLight;
  view: ViewId = 'weaver';
  private glide: { from: THREE.Vector3; to: THREE.Vector3; tf: THREE.Vector3; tt: THREE.Vector3; fov0: number; fov1: number; t: number; dur: number } | null = null;
  private ray = new THREE.Raycaster();
  onFrame: (dt: number, t: number) => void = () => {};
  private last = 0;
  private running = false;
  /** Frames drawn, for tests. */
  frames = 0;

  constructor(host: HTMLElement, readonly options: StageOptions) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, options.quality === 'high' ? 2 : 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = options.quality === 'high';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'stage';
    host.appendChild(this.canvas);

    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    this.scene.background = new THREE.Color(0x2a221b);
    pm.dispose();

    // Daylight from a window on the weaver's left, and a warm fill.
    this.key = new THREE.DirectionalLight(0xfff1dc, 2.6);
    this.key.position.set(-2.2, 2.6, 1.2);
    this.key.target.position.set(0, 0.6, -0.5);
    this.key.castShadow = options.quality === 'high';
    this.key.shadow.mapSize.set(2048, 2048);
    const sc = this.key.shadow.camera;
    sc.left = -1.3; sc.right = 1.3; sc.top = 1.3; sc.bottom = -1.3; sc.near = 0.5; sc.far = 7;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.01;
    this.scene.add(this.key, this.key.target);
    this.scene.add(new THREE.HemisphereLight(0xfbf2e3, 0x5b4330, 0.9));
    const fill = new THREE.PointLight(0xffc98a, 0.9, 6, 1.6);
    fill.position.set(1.4, 1.6, 1.0);
    this.scene.add(fill);

    this.buildRoom();
    this.scene.add(this.room);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    // Stay above the floor and inside the room.
    this.controls.minDistance = 0.05;
    this.controls.maxDistance = 3.2;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.addEventListener('start', () => { this.glide = null; });
    this.setView('weaver', 0);

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(host);
    this.resize();
  }

  private buildRoom() {
    const floorTex = floorTexture();
    floorTex.repeat.set(3, 3);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.62 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.room.add(floor);
    const plaster = plasterTexture();
    plaster.repeat.set(3, 1.2);
    const wallMat = new THREE.MeshStandardMaterial({ map: plaster, roughness: 0.95 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.2), wallMat);
    back.position.set(0, 1.6, -2.3);
    back.receiveShadow = true;
    this.room.add(back);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.2), wallMat);
    left.position.set(-2.6, 1.6, 0);
    left.rotation.y = Math.PI / 2;
    left.receiveShadow = true;
    this.room.add(left);
    // The window: a bright pane with glazing bars.
    const win = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.5), new THREE.MeshBasicMaterial({ color: 0xfff6e6 }));
    win.add(pane);
    const barMat = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.8 });
    for (const x of [-0.65, 0, 0.65]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.55, 0.06), barMat); b.position.x = x; win.add(b); }
    for (const y of [-0.75, 0, 0.75]) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.05, 0.06), barMat); b.position.y = y; win.add(b); }
    win.position.set(-2.58, 1.65, 0.6);
    win.rotation.y = Math.PI / 2;
    this.room.add(win);
    // Skirting.
    const sk = new THREE.Mesh(new THREE.BoxGeometry(9, 0.12, 0.02), new THREE.MeshStandardMaterial({ color: 0x6b5139, roughness: 0.6 }));
    sk.position.set(0, 0.06, -2.29);
    this.room.add(sk);
  }

  resize() {
    const host = this.canvas.parentElement!;
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Adjust a view before it is used (the loom moves its fell, so the views near it follow). */
  adjust: (id: ViewId, def: ViewDef) => ViewDef = (_id, def) => def;

  setView(id: ViewId, dur = 1.1, def: ViewDef = this.adjust(id, VIEWS[id])) {
    this.view = id;
    const to = new THREE.Vector3(...def.pos), tt = new THREE.Vector3(...def.target);
    const fov1 = def.fov ?? 40;
    if (dur <= 0) {
      this.camera.position.copy(to); this.controls.target.copy(tt); this.camera.fov = fov1; this.camera.updateProjectionMatrix(); this.controls.update();
      this.glide = null;
      return;
    }
    this.glide = { from: this.camera.position.clone(), to, tf: this.controls.target.clone(), tt, fov0: this.camera.fov, fov1, t: 0, dur };
  }

  get gliding(): boolean { return !!this.glide; }

  /** Objects under a client point. */
  pick(x: number, y: number, objects: THREE.Object3D[]): THREE.Intersection | null {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hits = this.ray.intersectObjects(objects, true);
    return hits.find((h) => h.object.visible) ?? null;
  }

  project(v: THREE.Vector3): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    const p = v.clone().project(this.camera);
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.frame(dt, now / 1000);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** Stop the animation loop (frames can still be drawn one at a time with frame()). */
  stop() { this.running = false; }

  frame(dt: number, t = performance.now() / 1000) {
    if (this.glide) {
      const g = this.glide;
      g.t += dt;
      const u = Math.min(1, g.t / g.dur);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      this.camera.position.lerpVectors(g.from, g.to, e);
      this.controls.target.lerpVectors(g.tf, g.tt, e);
      this.camera.fov = g.fov0 + (g.fov1 - g.fov0) * e;
      this.camera.updateProjectionMatrix();
      if (u >= 1) this.glide = null;
    }
    this.controls.update();
    this.onFrame(dt, t);
    this.renderer.render(this.scene, this.camera);
    this.frames++;
  }
}
