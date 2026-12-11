import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Astronomy, AtlasState, Planet } from '../contracts.ts';
import { PLANETS } from '../contracts.ts';
import {
  BASE_Y,
  HUB_X,
  HUB_Z,
  PLATES,
  POSES,
  boxPoints,
  fitDistance,
  heightFor,
  toRadians,
} from './mechanism.ts';
import type { Pose } from './mechanism.ts';
import { HINGE_X, LEAF_D, LEAF_W } from './leaf-print.ts';
import { Stock } from './parts.ts';
import { loadPrints } from './prints.ts';
import { makeBook } from './book.ts';

type V3 = readonly [number, number, number];
export type CameraChoice = Pose | 'detail' | 'free';
interface Events {
  select: (planet: Planet) => void;
  camera: (pose: CameraChoice) => void;
  lost: () => void;
}
export interface ReliefStage {
  update: (s: Readonly<AtlasState>, lift: number, hinge: number) => void;
  pose: (v: Pose | 'detail') => void;
  zoom: (scale: number) => void;
  resize: () => void;
  dispose: () => void;
}

export async function createStage(
  host: HTMLElement,
  astro: Astronomy,
  events: Events,
  signal: AbortSignal,
): Promise<ReliefStage> {
  const canvas = document.createElement('canvas');
  canvas.className = 'relief-canvas';
  canvas.tabIndex = 0;
  const marker = document.createElement('span');
  marker.className = 'relief-marker';
  marker.hidden = true;
  marker.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  marker.append(label);
  canvas.setAttribute(
    'aria-label',
    'Three-dimensional paper orrery. Drag to orbit. Use the arrow keys to turn, plus or minus to zoom, and Home to return.',
  );
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: true,
    powerPreference: 'default',
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.65));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#48382c');
  scene.fog = new THREE.FogExp2('#48382c', 0.0185);
  const stock = new Stock(renderer);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.045, 120);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.22;
  controls.enablePan = false;
  controls.minDistance = 1.95;
  controls.maxDistance = 52;
  controls.minPolarAngle = 0.018;
  controls.maxPolarAngle = Math.PI / 2 - 0.068;
  controls.rotateSpeed = 0.75;
  controls.zoomSpeed = 0.78;
  let disposed = false,
    frame = 0,
    env: THREE.WebGLRenderTarget | undefined,
    observer: ResizeObserver | undefined;
  const key = new THREE.DirectionalLight(0xffead0, 2.3);
  const listeners = new AbortController();
  function dispose() {
    if (disposed) return;
    disposed = true;
    signal.removeEventListener('abort', dispose);
    listeners.abort();
    cancelAnimationFrame(frame);
    observer?.disconnect();
    controls.dispose();
    key.shadow.map?.dispose();
    key.shadow.mapPass?.dispose();
    stock.dispose();
    scene.clear();
    env?.dispose();
    renderer.renderLists.dispose();
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    canvas.remove();
    marker.remove();
  }
  signal.addEventListener('abort', dispose, { once: true });
  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault();
      if (!disposed) {
        dispose();
        events.lost();
      }
    },
    { signal: listeners.signal },
  );
  try {
    const art = await loadPrints(signal);
    if (signal.aborted || disposed) throw new DOMException('The model was closed.', 'AbortError');
    const room = new RoomEnvironment();
    const generator = new THREE.PMREMGenerator(renderer);
    try {
      env = generator.fromScene(room, 0.055, 0.1, 60);
    } finally {
      generator.dispose();
      room.dispose();
    }
    scene.environment = env.texture;
    scene.environmentIntensity = 0.35;
    scene.add(new THREE.HemisphereLight(0xfff3db, 0x6c5c4a, 0.92));
    key.position.set(-7.8, 9.8, -5.0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -9;
    key.shadow.camera.right = 9;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.camera.near = 0.4;
    key.shadow.camera.far = 28;
    key.shadow.normalBias = 0.012;
    key.shadow.bias = -0.00038;
    key.shadow.radius = 2;
    scene.add(key, key.target);
    const edgeLight = new THREE.DirectionalLight(0xdce8ff, 0.48);
    edgeLight.position.set(6, 4, 4);
    scene.add(edgeLight);
    const book = makeBook(stock, scene, art, astro);
    host.prepend(canvas);
    host.append(marker);
    let state: Readonly<AtlasState> | undefined,
      lift = 0,
      hinge = 13,
      lastTime = NaN,
      lastPlanet = '',
      lastLift = -1,
      lastHinge = -1;
    let choice: CameraChoice = host.clientWidth < 600 ? 'wheel' : 'folio';
    let tween:
      | {
          from: THREE.Spherical;
          to: THREE.Spherical;
          at: THREE.Vector3;
          aim: THREE.Vector3;
          start: number;
        }
      | undefined;
    let w = 0,
      h = 0;
    const reduced = matchMedia('(prefers-reduced-motion:reduce)');
    const toTuple = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

    function frameFor(p: Pose | 'detail') {
      const top = heightFor(0, lift) + 0.27 + lift * 0.24;
      const wheelBounds: V3[] = [];
      for (const [r, y] of [
        [3.28, 0.5],
        [0.35, top],
        ...PLATES.map((v) => [v.rim + 0.045, heightFor(v.index, lift) + 0.17]),
      ]) {
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI) / 8;
          wheelBounds.push([HUB_X + r * Math.cos(a), y, HUB_Z + r * Math.sin(a)]);
        }
      }
      const angle = toRadians(hinge),
        leafX = HINGE_X + LEAF_W * Math.cos(angle),
        leafY = 0.46 + LEAF_W * Math.sin(angle);
      const leafCorners = ([-1, 1] as const).flatMap(
        (k) =>
          [
            [HINGE_X, 0.46, (k * LEAF_D) / 2],
            [leafX, leafY, (k * LEAF_D) / 2],
          ] as V3[],
      );
      let target: V3, dir: V3, points: V3[];
      if (p === 'detail') {
        const selected = state?.planet ?? 'Mars',
          i = PLANETS.indexOf(selected);
        const pos = book.worldPosition(selected);
        target = toTuple(pos);
        const outward = pos
          .clone()
          .sub(new THREE.Vector3(HUB_X, pos.y, HUB_Z))
          .normalize();
        // Look over a raised sky leaf if the chosen medal is on its side of the hub.
        const clearance = Math.max(0, outward.x) * Math.sin(angle);
        dir = [outward.x * (0.78 - 0.49 * clearance), 0.77 + 0.6 * clearance, outward.z * 0.78];
        const side = 0.54 + i * 0.045;
        points = boxPoints(
          pos.x - side,
          pos.x + side,
          pos.y - 0.17,
          pos.y + 0.2,
          pos.z - side,
          pos.z + side,
        );
      } else if (p === 'leaf') {
        target = [(HINGE_X + leafX) / 2, (leafY + 0.46) / 2, 0.7];
        // Frame the star field and dated caption. Keep the nearer edge above the upper wheels.
        dir = [-0.82 * Math.sin(angle), Math.cos(angle) + 0.44, 0.14];
        points = [0.05, 0.95].flatMap((f) =>
          [-1.15, 3.05].map(
            (z) =>
              [
                HINGE_X + LEAF_W * f * Math.cos(angle),
                0.46 + LEAF_W * f * Math.sin(angle),
                z,
              ] as V3,
          ),
        );
      } else if (p === 'folio') {
        target = [-0.15, 0.3 + Math.max(top, leafY) * 0.35, 0.12];
        dir = POSES.folio;
        points = [
          ...boxPoints(-6.48, HINGE_X + LEAF_W + 0.16, -0.05, 0.46, -3.92, 3.95),
          ...wheelBounds,
          ...leafCorners,
        ];
      } else {
        target = [HUB_X, BASE_Y + (top - BASE_Y) * 0.5, HUB_Z];
        dir = POSES[p];
        points = wheelBounds;
      }
      const direction = new THREE.Vector3(...dir).normalize(),
        aim = new THREE.Vector3(...target);
      const vertical: V3 = p === 'leaf' ? [0, 0, -1] : [0, 1, 0];
      const right = new THREE.Vector3()
        .crossVectors(new THREE.Vector3(...vertical), direction)
        .normalize();
      const up = new THREE.Vector3().crossVectors(direction, right);
      const margin = p === 'folio' ? 1.055 : 1.1;
      let radius = fitDistance(points, target, dir, camera.aspect, camera.fov, margin, vertical);
      // Centre the projected silhouette, including the narrower upper tiers of the lifted stack.
      for (let j = 0; j < 2; j++) {
        let x0 = Infinity,
          x1 = -Infinity,
          y0 = Infinity,
          y1 = -Infinity;
        for (const pt of points) {
          const difference = new THREE.Vector3(...pt).sub(aim),
            k = radius / (radius - difference.dot(direction));
          const x = difference.dot(right) * k,
            y = difference.dot(up) * k;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
        aim.addScaledVector(right, (x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2);
        radius = fitDistance(
          points,
          toTuple(aim),
          dir,
          camera.aspect,
          camera.fov,
          margin,
          vertical,
        );
      }
      radius = THREE.MathUtils.clamp(radius, 2.1, 51);
      return { aim, offset: direction.multiplyScalar(radius) };
    }
    function invalidate() {
      if (!frame && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function draw(stamp: number) {
      frame = 0;
      if (disposed || document.hidden) return;
      if (tween) {
        const t = Math.min(1, (stamp - tween.start) / 340),
          mix = 1 - Math.pow(1 - t, 3);
        const s = new THREE.Spherical(
          THREE.MathUtils.lerp(tween.from.radius, tween.to.radius, mix),
          THREE.MathUtils.lerp(tween.from.phi, tween.to.phi, mix),
          THREE.MathUtils.lerp(tween.from.theta, tween.to.theta, mix),
        );
        controls.target.lerpVectors(tween.at, tween.aim, mix);
        camera.position.setFromSpherical(s).add(controls.target);
        if (t >= 1) tween = undefined;
      }
      controls.update();
      if (choice === 'leaf') {
        camera.up.set(0, 0, -1);
        camera.lookAt(controls.target);
        camera.up.set(0, 1, 0);
      }
      renderer.render(scene, camera);
      marker.hidden = choice !== 'detail' || !state;
      if (!marker.hidden && state) {
        const spot = book.worldPosition(state.planet).project(camera);
        marker.style.left = (spot.x + 1) * 50 + '%';
        marker.style.top = (1 - spot.y) * 50 + '%';
        const title = PLATES[PLANETS.indexOf(state.planet)].ordinal + ' · ' + state.planet;
        if (label.textContent !== title) label.textContent = title;
      }
      if (tween) invalidate();
    }
    function setPose(p: Pose | 'detail', animate = true) {
      const end = frameFor(p);
      choice = p;
      events.camera(choice);
      if (animate && !reduced.matches && w > 0) {
        const from = new THREE.Spherical().setFromVector3(
          camera.position.clone().sub(controls.target),
        );
        const to = new THREE.Spherical().setFromVector3(end.offset);
        to.theta =
          from.theta + Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta));
        tween = { from, to, at: controls.target.clone(), aim: end.aim, start: performance.now() };
      } else {
        tween = undefined;
        controls.target.copy(end.aim);
        camera.position.copy(end.aim).add(end.offset);
      }
      controls.update();
      invalidate();
    }
    function resize() {
      if (disposed) return;
      const nw = host.clientWidth,
        nh = host.clientHeight;
      if (nw <= 0 || nh <= 0 || (nw === w && nh === h)) return;
      w = nw;
      h = nh;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (choice !== 'free') setPose(choice, false);
      invalidate();
    }
    const manual = () => {
      tween = undefined;
      if (choice !== 'free') {
        choice = 'free';
        events.camera(choice);
      }
    };
    controls.addEventListener('start', manual);
    controls.addEventListener('change', invalidate);
    function zoom(scale: number) {
      manual();
      const v = camera.position.clone().sub(controls.target);
      v.setLength(
        THREE.MathUtils.clamp(v.length() * scale, controls.minDistance, controls.maxDistance),
      );
      camera.position.copy(controls.target).add(v);
      controls.update();
      invalidate();
    }
    canvas.addEventListener(
      'keydown',
      (e) => {
        const key = e.key;
        if (key === 'Home') {
          e.preventDefault();
          setPose(w < 600 ? 'wheel' : 'folio');
          return;
        }
        if (key === '+' || key === '=' || key === '-') {
          e.preventDefault();
          zoom(key === '-' ? 1.22 : 1 / 1.22);
          return;
        }
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return;
        e.preventDefault();
        manual();
        if (key === 'ArrowLeft' || key === 'ArrowRight')
          controls.rotateLeft(key === 'ArrowLeft' ? 0.1 : -0.1);
        else controls.rotateUp(key === 'ArrowUp' ? 0.075 : -0.075);
        controls.update();
        invalidate();
      },
      { signal: listeners.signal },
    );
    let down: { x: number; y: number; id: number } | undefined,
      multi = false;
    const active = new Set<number>();
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        active.add(e.pointerId);
        if (active.size === 1) {
          multi = false;
          down = { x: e.clientX, y: e.clientY, id: e.pointerId };
        } else multi = true;
      },
      { signal: listeners.signal },
    );
    canvas.addEventListener(
      'pointercancel',
      (e) => {
        active.delete(e.pointerId);
        down = undefined;
      },
      { signal: listeners.signal },
    );
    const ray = new THREE.Raycaster();
    canvas.addEventListener(
      'pointerup',
      (e) => {
        active.delete(e.pointerId);
        if (
          !multi &&
          down?.id === e.pointerId &&
          Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5
        ) {
          const r = canvas.getBoundingClientRect();
          ray.setFromCamera(
            new THREE.Vector2(
              ((e.clientX - r.x) / r.width) * 2 - 1,
              1 - ((e.clientY - r.y) / r.height) * 2,
            ),
            camera,
          );
          const hit = ray.intersectObjects(book.book.children, true).find((h) => h.object.visible);
          let el = hit?.object;
          while (el) {
            if (el.userData.planet) {
              events.select(el.userData.planet as Planet);
              break;
            }
            el = el.parent ?? undefined;
          }
        }
        down = undefined;
      },
      { signal: listeners.signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        if (!document.hidden) invalidate();
      },
      { signal: listeners.signal },
    );
    observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    return {
      update(next, raised, angle) {
        if (disposed) return;
        state = next;
        lift = raised;
        hinge = angle;
        if (
          lastTime === next.time &&
          lastPlanet === next.planet &&
          lastLift === lift &&
          lastHinge === hinge
        )
          return;
        const positionChanged = lastLift !== lift || lastHinge !== hinge;
        book.update(next, lift, hinge);
        renderer.shadowMap.needsUpdate = true;
        if (choice === 'detail' || (positionChanged && choice !== 'free')) setPose(choice, false);
        lastTime = next.time;
        lastPlanet = next.planet;
        lastLift = lift;
        lastHinge = hinge;
        invalidate();
      },
      pose: setPose,
      zoom,
      resize,
      dispose,
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
