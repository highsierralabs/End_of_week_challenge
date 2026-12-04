// A page for looking at the editor panel (plan T15) before the app shell (plan T14) is in: the
// real store over a stand-in world (harness-world.ts), the panel in the kit's `Panel` as the
// shell will wrap it, and a small map so an edit can be seen to move something. Dev only: the
// dev server serves it at tests/ui/editor/harness.html and no build includes it.
//
// The one thing to know before changing anything: the browser check in shots/ drives this page.
// It finds controls by accessible name and reads `window.editorHarness` (how many edits were
// sent, how many undo steps there are, the live scene); keep those stable. The map is a plain
// top-down drawing in flat space, not the picture: nothing here bends light.
import { render } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { type Vec3 } from '../../../src/contracts/math';
import { type CameraState } from '../../../src/contracts/render';
import { type Scene, emptyScene } from '../../../src/contracts/scene';
import { type EditCommand } from '../../../src/contracts/sim';
import { type AppServices } from '../../../src/contracts/ui';
import { AU_M, SIM_LENGTH_M } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { PLANET_TYPES } from '../../../src/data/solarsystem';
import { STAR_TYPES } from '../../../src/data/stars';
import { inSimUnits } from '../../../src/data/types';
import { buildStore } from '../../../src/state/store';
import { EditorView } from '../../../src/ui/editor/Editor';
import { type BodyView, bodiesOf, makeBody, placeNewBody, planetSpec, probeSpec, starSpec } from '../../../src/ui/editor/model';
import { notes as editorNotes } from '../../../src/ui/editor/notes';
import { Button, Panel, ToastHost, useReadable } from '../../../src/ui/kit';
import { HarnessWorld } from './harness-world';

const AU = AU_M / SIM_LENGTH_M;

function startScene(): Scene {
  const sgr = KNOWN_HOLES.find((h) => h.id === 'sgr-a-star');
  const mass = sgr ? inSimUnits(sgr.mass) : 4.3e6;
  const scene: Scene = {
    ...emptyScene('Editor harness'),
    bodies: [{ id: 'sgr-a-star', kind: 'blackhole', name: 'Sagittarius A*', mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null }],
    focus: 'sgr-a-star',
  };
  const world = new HarnessWorld();
  world.send({ type: 'load', scene });
  const views = (): BodyView[] => bodiesOf(world.snapshot.peek());
  const put = (id: string, spec: ReturnType<typeof probeSpec>, distance: number): void => {
    const at = placeNewBody(spec, views(), 'sgr-a-star', { pos: [0, -distance / 0.25, 0], right: [1, 0, 0] });
    world.send({ type: 'addBody', body: makeBody(spec, id, spec.name, at) });
  };
  const sun = STAR_TYPES.find((t) => t.id === 'g-dwarf');
  const earth = PLANET_TYPES.find((t) => t.id === 'earth-like');
  if (sun) put('star-1', starSpec(sun), 120 * AU);
  if (earth) put('planet-1', planetSpec(earth), 300 * AU);
  put('probe-1', probeSpec(), 40 * AU);
  return world.scene;
}

const world = new HarnessWorld();
const store = buildStore(world, { scenarios: [], storage: null });

let edits = 0;
let focus: string | null = 'sgr-a-star';
const said: string[] = [];
const say = (text: string): void => {
  said.push(text);
  const line = document.getElementById('harness-said');
  if (line) line.textContent = text;
};

/** A camera that does not move: far up the y axis from the origin, looking at it, x to the right. */
const cameraState = (): CameraState => ({
  pos: [0, -1200 * AU, 300 * AU],
  u: [1, 0, 0, 0],
  tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0]],
  fovY: 0.8,
  rig: 'orbit',
  moving: false,
});

const app: AppServices = {
  ...store,
  edit(label: string, command: EditCommand) {
    edits++;
    store.edit(label, command);
  },
  camera: {
    rigs: () => ['orbit'],
    setRig: () => undefined,
    focus(id) { focus = id; say(`Camera on ${id}.`); },
    frame: () => undefined,
    goTo: () => Promise.resolve(),
    pose: () => ({ rig: 'orbit', target: focus, offset: [0, 0, 0], distance: 1200 * AU, orientation: [0, 0, 0, 1], fovY: 0.8 }),
    state: cameraState,
    project: () => null,
    rayThrough: () => ({ origin: [0, 0, 0], dir: [0, 0, 1] }),
  },
  openNote(id) { say(`Note asked for: ${id}.`); },
  caption: say,
  has: () => true,
};
// The store's extras ride along as they will when the shell spreads the store into its services.
const editorApp = Object.assign(app, { loaded: store.loaded, renameScene: store.renameScene, saveSceneFile: store.saveSceneFile, openSceneFile: store.openSceneFile, shareLink: store.shareLink });

store.load(startScene());
store.setWarp(2e5);
store.setPaused(true);

declare global {
  interface Window {
    editorHarness?: {
      readonly edits: () => number;
      readonly undoCount: () => number;
      readonly scene: () => Scene;
      readonly paused: () => boolean;
      readonly said: () => readonly string[];
      readonly view: () => unknown;
      readonly units: () => unknown;
    };
  }
}
window.editorHarness = {
  edits: () => edits,
  undoCount: () => store.history.peek().undoCount,
  scene: () => world.scene,
  paused: () => store.time.peek().paused,
  said: () => said,
  view: () => store.view.peek(),
  units: () => store.units.peek(),
};

// The frame is the clock, as in the app: each frame asks the world for the store's target time.
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  world.send({ type: 'advance', until: store.targetTime(dt), budgetMs: 4 });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/** A top-down map of the scene's x-y plane on a square-root distance scale, so 40 au and 300 au both show. */
function SceneMap() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const snap = useReadable(store.snapshot);
  const selected = useReadable(store.selection);
  const trails = useRef(new Map<string, Vec3[]>());
  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const size = c.clientWidth;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(size * dpr)) { c.width = Math.round(size * dpr); c.height = Math.round(size * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const bodies = bodiesOf(snap);
    const reach = Math.max(1, ...bodies.map((b) => Math.hypot(b.pos[0], b.pos[1])));
    const at = (p: Vec3): [number, number] => {
      const d = Math.hypot(p[0], p[1]);
      const s = d > 0 ? (Math.sqrt(d / reach) * (size * 0.46)) / d : 0;
      return [size / 2 + p[0] * s, size / 2 - p[1] * s];
    };
    const style = getComputedStyle(c);
    for (const b of bodies) {
      const trail = trails.current.get(b.id) ?? [];
      const tail = trail[trail.length - 1];
      if (!tail || Math.hypot(tail[0] - b.pos[0], tail[1] - b.pos[1]) > reach * 0.004) trail.push(b.pos);
      if (trail.length > 400) trail.shift();
      trails.current.set(b.id, trail);
      ctx.strokeStyle = style.getPropertyValue('--c-edge');
      ctx.beginPath();
      trail.forEach((p, i) => { const [x, y] = at(p); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      ctx.stroke();
      const [x, y] = at(b.pos);
      ctx.fillStyle = b.id === selected ? style.getPropertyValue('--c-accent') : style.getPropertyValue('--c-text');
      ctx.beginPath();
      ctx.arc(x, y, b.kind === 'blackhole' ? 6 : b.kind === 'star' ? 4 : 3, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = style.getPropertyValue('--c-text-dim');
      ctx.fillText(b.name, x + 8, y - 6);
    }
  });
  return <canvas ref={canvas} class="hn-map" role="img" aria-label="Top-down map of the scene" />;
}

function Bar() {
  const time = useReadable(store.time);
  const history = useReadable(store.history);
  return (
    <div class="hn-bar">
      <Button icon={time.paused ? 'play' : 'pause'} onClick={() => store.setPaused(!time.paused)}>{time.paused ? 'Run time' : 'Pause time'}</Button>
      <Button icon="undo" disabled={history.undoCount === 0} onClick={() => store.undo()}>Undo</Button>
      <Button icon="redo" disabled={history.redoCount === 0} onClick={() => store.redo()}>Redo</Button>
      <span class="hn-count" data-testid="undo-count">{history.undoCount} undo steps{history.undoLabel ? `, last: ${history.undoLabel}` : ''}</span>
    </div>
  );
}

const NOTE_IDS: ReadonlySet<string> = new Set([...editorNotes.map((n) => n.id), 'kerr-horizon-ergosphere', 'kerr-photon-orbit', 'kerr-isco', 'motion-kepler', 'disk-light']);

function Page() {
  return (
    <div class="hn">
      <main class="hn-main">
        <h1>Editor harness</h1>
        <p>The real store over a stand-in world. The map is a flat top-down sketch, not the picture.</p>
        <Bar />
        <SceneMap />
        <p id="harness-said" class="hn-said" role="status" />
      </main>
      <div class="hn-dock">
        <Panel title="Editor" icon="settings" dock="right">
          <EditorView app={editorApp} noteIds={NOTE_IDS} />
        </Panel>
      </div>
      <ToastHost />
    </div>
  );
}

const root = document.getElementById('harness');
if (root) render(<Page />, root);
