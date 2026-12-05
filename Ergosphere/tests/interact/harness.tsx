// A page for using the pointer tools (plan T20) before the app shell (plan T14) is in: the real
// simulation worker, the real store and the real camera, the tools as the registry finds them,
// and a flat sketch of the scene in place of the lensed picture. Dev only: the dev server serves
// it at tests/interact/harness.html and no build includes it.
//
// The one thing to know before changing anything: the browser check in shots/ drives this page
// with a mouse, with emulated touch and by keyboard, and reads `window.throwHarness` (the live
// scene, the undo count, what was said, where a scene point is on the canvas); keep those
// stable. The sketch draws bodies as dots where the camera's own `project` puts them: it is
// what the tools' overlay is laid over, and nothing in it bends light.
import { signal } from '@preact/signals';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { type Vec3 } from '../../src/contracts/math';
import { type Scene } from '../../src/contracts/scene';
import { OFF_MASS, OFF_POS, OFF_RADIUS, numOf, vecOf, type SimSnapshot } from '../../src/contracts/sim';
import { type SimEvent } from '../../src/contracts/sim';
import { type AppServices, type Tool, type ToolDef } from '../../src/contracts/ui';
import { createCameraController } from '../../src/camera/index';
import { setToolOverlayHost } from '../../src/interact/overlay';
import { throwSessionFor } from '../../src/interact/session';
import { tools } from '../../src/registry/tools';
import { createSimClient } from '../../src/sim/core/client';
import { createStore } from '../../src/state/index';
import { Button, Panel, Select, useReadable } from '../../src/ui/kit';

const canvas = document.getElementById('view') as HTMLCanvasElement;
setToolOverlayHost(canvas);

const client = createSimClient({ cell: signal });
const store = createStore(client, { storage: null });
const camera = createCameraController(canvas, { snapshot: store.snapshot });

const said = signal('');
const saidAll: string[] = [];
const say = (text: string): void => {
  saidAll.push(text);
  said.value = text;
};
const notesAsked: string[] = [];
const events: SimEvent[] = [];
store.onEvent((event) => { events.push(event); });

/** What `has` answers: the fluid can be switched on from the address, to see the gas cloud choice. */
const features = new Set(new URLSearchParams(location.search).get('has')?.split(',').filter(Boolean) ?? []);

const app: AppServices = {
  ...store,
  camera,
  openNote(id) {
    notesAsked.push(id);
    say(`Note asked for: ${id}.`);
  },
  caption: say,
  has: (id) => features.has(id),
};

store.onLoad((scene, reason) => {
  if (reason !== 'undo' && reason !== 'redo') camera.placeFor(scene);
});
store.setCameraSource(() => ({ camera: camera.pose(), focus: camera.pose().target }));

const SCENES = [
  { value: 'known-sgr-a-star', label: 'Sagittarius A*' },
  { value: 'solar-system', label: 'The solar system' },
  { value: 'build-your-own', label: 'One small hole' },
  { value: 's-stars', label: 'Stars round Sagittarius A*' },
];
const sceneId = signal(new URLSearchParams(location.search).get('scene') ?? SCENES[0]!.value);
store.openScenario(sceneId.peek());
store.setPaused(new URLSearchParams(location.search).get('run') === null);

// ---------------------------------------------------------------------------------------------
// The active tool: handed to the camera's input layer, as the shell will.

const activeId = signal<string | null>(null);
let activeTool: Tool | null = null;
function setTool(id: string | null): void {
  if (id === activeId.peek()) return;
  activeTool?.dispose();
  const def = tools.find((d) => d.id === id) ?? null;
  activeTool = def ? def.create(app) : null;
  camera.setTool(activeTool);
  activeId.value = def ? def.id : null;
}

// A tap that no tool took selects the body under it, standing in for the shell's own rule.
camera.onTap((tap) => {
  const snapshot = store.snapshot.peek();
  if (!snapshot) return;
  let best: string | null = null;
  let bestD = 14;
  for (let i = 0; i < snapshot.n; i++) {
    const at = camera.project(vecOf(snapshot, i, OFF_POS));
    if (!at) continue;
    const d = Math.hypot(at.x - tap.x, at.y - tap.y);
    if (d < bestD) {
      best = snapshot.meta[i]!.id;
      bestD = d;
    }
  }
  store.select(best);
  if (tap.double && best) camera.focus(best);
});

// ---------------------------------------------------------------------------------------------
// The frame: advance the worker, move the camera, sketch the scene.

const ctx2d = canvas.getContext('2d');
const trails = new Map<string, Vec3[]>();
let frames = 0;
let last = performance.now();

function sketch(snapshot: SimSnapshot): void {
  if (!ctx2d) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  const style = getComputedStyle(document.documentElement);
  ctx2d.fillStyle = style.getPropertyValue('--c-ground') || 'black';
  ctx2d.fillRect(0, 0, w, h);
  const state = camera.state();
  const right: Vec3 = state ? [state.tetrad[1][1], state.tetrad[1][2], state.tetrad[1][3]] : [1, 0, 0];
  const selected = store.selection.peek();
  ctx2d.font = `11px ${style.getPropertyValue('--font-ui') || 'sans-serif'}`;
  for (let i = 0; i < snapshot.n; i++) {
    const meta = snapshot.meta[i]!;
    const pos = vecOf(snapshot, i, OFF_POS);
    const trail = trails.get(meta.id) ?? [];
    const tail = trail[trail.length - 1];
    if (!tail || tail[0] !== pos[0] || tail[1] !== pos[1] || tail[2] !== pos[2]) trail.push(pos);
    if (trail.length > 600) trail.shift();
    trails.set(meta.id, trail);
    ctx2d.strokeStyle = style.getPropertyValue('--c-edge');
    ctx2d.beginPath();
    let pen = false;
    for (const p of trail) {
      const at = camera.project(p);
      if (!at) { pen = false; continue; }
      if (pen) ctx2d.lineTo(at.x, at.y);
      else ctx2d.moveTo(at.x, at.y);
      pen = true;
    }
    ctx2d.stroke();
    const at = camera.project(pos);
    if (!at) continue;
    // The body's own size on the canvas: a hole's horizon (2 M without spin), a star's radius.
    const reach = meta.kind === 'blackhole' ? 2 * numOf(snapshot, i, OFF_MASS) : numOf(snapshot, i, OFF_RADIUS);
    const edge = camera.project([pos[0] + right[0] * reach, pos[1] + right[1] * reach, pos[2] + right[2] * reach]);
    const size = Math.max(meta.kind === 'blackhole' ? 4 : meta.kind === 'star' ? 3 : 2, edge ? Math.hypot(edge.x - at.x, edge.y - at.y) : 0);
    ctx2d.beginPath();
    ctx2d.arc(at.x, at.y, Math.min(size, 4000), 0, 2 * Math.PI);
    if (meta.kind === 'blackhole') {
      ctx2d.fillStyle = 'black';
      ctx2d.fill();
      ctx2d.strokeStyle = style.getPropertyValue('--ov-horizon');
      ctx2d.stroke();
    } else {
      ctx2d.fillStyle = meta.color ?? (meta.kind === 'star' ? style.getPropertyValue('--c-accent-strong') : style.getPropertyValue('--c-text'));
      ctx2d.fill();
    }
    if (meta.id === selected) {
      ctx2d.strokeStyle = style.getPropertyValue('--c-accent');
      ctx2d.beginPath();
      ctx2d.arc(at.x, at.y, Math.min(size, 4000) + 5, 0, 2 * Math.PI);
      ctx2d.stroke();
    }
    ctx2d.fillStyle = style.getPropertyValue('--c-text-dim');
    ctx2d.fillText(meta.name, at.x + 8, at.y - 8);
  }
}

function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  client.send({ type: 'advance', until: store.targetTime(dt), budgetMs: 8 });
  const snapshot = store.snapshot.peek();
  if (snapshot) {
    camera.update(dt, snapshot);
    sketch(snapshot);
    frames++;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------------------------------------
// What the browser check reads.

declare global {
  interface Window {
    throwHarness?: {
      readonly ready: () => boolean;
      readonly scene: () => Promise<Scene>;
      readonly bodies: () => { id: string; kind: string; name: string; pos: Vec3; x: number | null; y: number | null }[];
      readonly undoCount: () => number;
      readonly undoLabel: () => string | null;
      readonly selection: () => string | null;
      readonly said: () => readonly string[];
      readonly notes: () => readonly string[];
      readonly tool: () => string | null;
      readonly paused: () => boolean;
      readonly time: () => number;
      readonly frames: () => number;
      readonly project: (pos: Vec3) => { x: number; y: number } | null;
      readonly mode: () => string;
      readonly setWarp: (warp: number) => void;
      readonly focus: (id: string) => void;
      readonly events: () => readonly SimEvent[];
      /** The throw being aimed: its read-out, how its predicted path ends, and the path itself. */
      readonly preview: () => { lines: readonly string[]; end: string | null; refId: string | null; periapsis: number | null; times: number[]; points: number[]; pos: Vec3; vel: Vec3 } | null;
    };
  }
}
window.throwHarness = {
  ready: () => store.snapshot.peek() !== null && camera.state() !== null && frames > 2,
  scene: () => store.exportScene(),
  bodies: () => {
    const s = store.snapshot.peek();
    if (!s) return [];
    return s.meta.map((m, i) => {
      const pos = vecOf(s, i, OFF_POS);
      const at = camera.project(pos);
      return { id: m.id, kind: m.kind, name: m.name, pos, x: at?.x ?? null, y: at?.y ?? null };
    });
  },
  undoCount: () => store.history.peek().undoCount,
  undoLabel: () => store.history.peek().undoLabel,
  selection: () => store.selection.peek(),
  said: () => saidAll,
  notes: () => notesAsked,
  tool: () => activeId.peek(),
  paused: () => store.time.peek().paused,
  time: () => store.snapshot.peek()?.t ?? 0,
  frames: () => frames,
  project: (pos) => camera.project(pos),
  mode: () => client.mode.peek(),
  setWarp: (warp) => store.setWarp(warp),
  focus: (id) => camera.focus(id),
  events: () => events,
  preview: () => {
    const p = throwSessionFor(app).preview.peek();
    if (!p) return null;
    const path = p.prediction;
    return {
      lines: p.lines, end: path?.end ?? null, refId: path?.refId ?? null, periapsis: path?.periapsis ?? null,
      times: path ? Array.from(path.times) : [], points: path ? Array.from(path.points) : [], pos: p.aim.pos, vel: p.aim.vel,
    };
  },
};

// ---------------------------------------------------------------------------------------------
// The page.

function Bar() {
  const active = useReadable(activeId);
  const time = useReadable(store.time);
  const history = useReadable(store.history);
  const scene = useReadable(sceneId);
  return (
    <div class="th-bar" role="toolbar" aria-label="Tools and time">
      <Select label="Scene" hideLabel value={scene} options={SCENES} onChange={(id) => { sceneId.value = id; trails.clear(); store.openScenario(id); store.setPaused(true); }} />
      <Button pressed={active === null} label="No tool: the pointer moves the camera" onClick={() => setTool(null)}>Camera</Button>
      {tools.map((d: ToolDef) => (
        <Button key={d.id} icon={d.icon as never} pressed={active === d.id} label={`${d.title} tool`} onClick={() => setTool(d.id)}>{d.title}</Button>
      ))}
      <Button icon={time.paused ? 'play' : 'pause'} label={time.paused ? 'Run time' : 'Pause time'} onClick={() => store.setPaused(!time.paused)}>{time.paused ? 'Run' : 'Pause'}</Button>
      <Button label="Slower" onClick={() => store.nudgeWarp(-1)}>Slower</Button>
      <Button label="Faster" onClick={() => store.nudgeWarp(1)}>Faster</Button>
      <Button icon="undo" disabled={history.undoCount === 0} label={history.undoLabel ? `Undo ${history.undoLabel}` : 'Undo'} onClick={() => store.undo()}>Undo</Button>
      <Button icon="redo" disabled={history.redoCount === 0} label="Redo" onClick={() => store.redo()}>Redo</Button>
      <span data-testid="undo-count">{history.undoCount} undo steps</span>
    </div>
  );
}

function Dock() {
  const active = useReadable(activeId);
  const def = tools.find((d) => d.id === active);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => setCollapsed(false), [active]);
  if (!def?.palette) return null;
  const Palette = def.palette as (props: { readonly app: AppServices }) => preact.ComponentChild;
  return (
    <div class="th-dock">
      <Panel title={def.title} icon={def.icon} dock="right" collapsed={collapsed} onCollapse={setCollapsed}>
        <Palette app={app} />
      </Panel>
    </div>
  );
}

function Said() {
  const text = useReadable(said);
  return <p class="th-said" role="status">{text}</p>;
}

function Page() {
  return (
    <>
      <Bar />
      <Dock />
      <Said />
    </>
  );
}

const root = document.getElementById('harness');
if (root) render(<Page />, root);
