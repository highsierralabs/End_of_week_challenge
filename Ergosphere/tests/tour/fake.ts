// A fake of the app's services for the tour engine's tests: it records every command the tour
// gives, keeps view and time as the store would, and makes snapshots from the scenes "loaded".
// Not a test file itself (AGENTS.md: shared helpers go in a file not named *.test.ts).
import { signal } from '@preact/signals';
import { type CameraApi } from '../../src/contracts/camera';
import { DEFAULT_OBSERVER, DEFAULT_VIEW, type CameraPose, type Scene, type ViewSettings } from '../../src/contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, type BodyMeta, type EditCommand, type SimSnapshot } from '../../src/contracts/sim';
import { type AppServices, type TimeState, type ViewPatch } from '../../src/contracts/ui';

export interface FakeLog {
  loads: string[];
  scenarios: string[];
  edits: { label: string; command: EditCommand }[];
  goTos: CameraPose[];
  opened: string[];
  closed: string[];
}

export function snapshotOf(scene: Scene): SimSnapshot {
  const n = scene.bodies.length;
  const state = new Float64Array(n * BODY_STRIDE);
  const meta: BodyMeta[] = scene.bodies.map((b, i) => {
    state[i * BODY_STRIDE + OFF_MASS] = b.mass;
    state.set(b.pos, i * BODY_STRIDE + OFF_POS);
    if (b.kind === 'blackhole') state.set(b.chi, i * BODY_STRIDE + OFF_CHI);
    return { id: b.id, kind: b.kind, name: b.name, color: null, disk: b.kind === 'blackhole' ? b.disk : null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false };
  });
  return { t: 0, rev: 1, n, state, meta, events: [], warpAchieved: 1, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras: {} };
}

export function fakeApp(features: readonly string[], scenarioScenes: Readonly<Record<string, Scene>> = {}) {
  const log: FakeLog = { loads: [], scenarios: [], edits: [], goTos: [], opened: [], closed: [] };
  const snapshot = signal<SimSnapshot | null>(null);
  const view = signal<ViewSettings>(DEFAULT_VIEW);
  const time = signal<TimeState>({ paused: false, warp: 1, achieved: 1, limiter: 'none' });
  let scene: Scene | null = null;
  let pose: CameraPose = { rig: 'orbit', target: null, offset: [0, 0, 0], distance: 10, orientation: [0, 0, 0, 1], fovY: 0.8 };
  const has = new Set(features);

  const load = (s: Scene): void => {
    scene = s;
    view.value = s.view;
    snapshot.value = snapshotOf(s);
  };

  const camera: CameraApi = {
    rigs: () => ['orbit'],
    setRig: () => {},
    focus: () => {},
    frame: () => {},
    goTo: (p) => {
      log.goTos.push(p);
      pose = p;
      return Promise.resolve();
    },
    pose: () => pose,
    state: () => null,
    project: () => null,
    rayThrough: () => ({ origin: [0, 0, 0], dir: [0, 0, 1] }),
  };

  const app: AppServices = {
    snapshot,
    selection: signal(null),
    view,
    observer: signal(DEFAULT_OBSERVER),
    units: signal({ length: 'auto', time: 'auto', mass: 'auto', speed: 'auto', rgHole: null }),
    time,
    gw: signal(null),
    select: () => {},
    setView: (patch: ViewPatch) => {
      const v = view.peek();
      view.value = { ...v, ...patch, overlays: { ...v.overlays, ...patch.overlays }, waves: { ...v.waves, ...patch.waves } };
    },
    setObserver: () => {},
    setUnits: () => {},
    setPaused: (paused) => { time.value = { ...time.peek(), paused }; },
    setWarp: (warp) => { time.value = { ...time.peek(), warp }; },
    stepOnce: () => {},
    format: (v) => String(v),
    edit: (label, command) => {
      log.edits.push({ label, command });
      if (scene && command.type === 'editBody') {
        scene = { ...scene, bodies: scene.bodies.map((b) => (b.id === command.id ? ({ ...b, ...command.patch } as typeof b) : b)) };
        snapshot.value = snapshotOf(scene);
      }
    },
    undo: () => {},
    redo: () => {},
    send: () => {},
    onEvent: () => () => {},
    openScenario: (id) => {
      log.scenarios.push(id);
      const s = scenarioScenes[id];
      if (s) load(s);
    },
    loadScene: (s) => {
      log.loads.push(s.name);
      load(s);
    },
    // Read when the answer comes, as the real store reads the name, view and camera after the worker answers.
    exportScene: () => Promise.resolve().then(() => scene ?? { v: 1, name: 'Before', t: 0, bodies: [], focus: null, camera: null, view: DEFAULT_VIEW, observer: DEFAULT_OBSERVER }),
    reset: () => {},
    camera,
    openNote: () => {},
    caption: () => {},
    has: (id) => has.has(id),
    openPanel: (id) => { log.opened.push(id); },
    closePanel: (id) => { log.closed.push(id); },
  };

  return {
    app,
    log,
    /** Drop everything, as if the visitor had opened another scene. */
    replaceScene: (s: Scene) => load(s),
    setPose: (p: CameraPose) => { pose = p; },
  };
}
