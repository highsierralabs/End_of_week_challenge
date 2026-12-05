// A page for flying the ship (plan T19) before the app shell (plan T14) and the lens pass are
// in: the real simulation core with the probe system on the main thread, the real camera
// controller with the ship's rig and the real input layer, the ship's panel in the kit's
// `Panel` as the shell will wrap it, and a top-down map in place of the picture. Dev only: the
// dev server serves it at tests/ui/probe/harness.html and no build includes it.
//
// The one thing to know before changing anything: the browser check in shots/ drives this page.
// It finds controls by accessible name and reads `window.shipHarness`; keep those stable. The
// map is a plain drawing in flat space of the plane of the screen (x to the right, y up): it
// bends no light and shows no aberration. What the lens pass will draw from the rig's observer
// is checked in tests/ship/rig.test.ts, not here.
import { render } from 'preact';
import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { type ScenarioDef } from '../../../src/contracts/scenario';
import { type Scene } from '../../../src/contracts/scene';
import { OFF_MASS, OFF_POS, holesOf, numOf, vecOf, type EditCommand, type SimCommand, type SimEvent, type SimSnapshot } from '../../../src/contracts/sim';
import { type AppServices } from '../../../src/contracts/ui';
import { SIM_TIME_S, type Dimension } from '../../../src/contracts/units';
import { createCameraController } from '../../../src/camera/index';
import { horizonRadius, iscoRadius, kerrHole, photonOrbitRadius } from '../../../src/physics/kerr/index';
import { notes } from '../../../src/physics/probe/notes';
import { scenarios } from '../../../src/ship/scenarios';
import { shipIn } from '../../../src/ship/shiprig';
import { SimCore } from '../../../src/sim/core/core';
import { systems } from '../../../src/sim/systems/probe/system';
import { probeExtraOf, type ProbeExtra } from '../../../src/sim/systems/probe/types';
import { DEFAULT_UNITS, formatValue } from '../../../src/state/units';
import { Button, Panel, useReadable } from '../../../src/ui/kit';
import { ShipView } from '../../../src/ui/probe/ShipView';

const core = new SimCore({ systems, now: () => performance.now() });
const snapshot = signal<SimSnapshot | null>(null);
const said = signal('');
const scenarioId = signal(scenarios[0]!.id);
const paused = signal(false);
const events: SimEvent[] = [];
let warp = scenarios[0]!.warp;
let sent = 0;
let loaded: Scene = scenarios[0]!.build();
let trail: [number, number, number][] = [];

const say = (text: string): void => { said.value = text; };
const format = (value: number, dimension: Dimension, digits?: number): string => formatValue(value, dimension, DEFAULT_UNITS, null, digits);

const canvasHost = document.createElement('canvas');
canvasHost.className = 'sh-map';
canvasHost.tabIndex = 0;
canvasHost.setAttribute('role', 'img');
canvasHost.setAttribute('aria-label', 'Map of the ship and the black hole; click here, then use the keys to fly');
const camera = createCameraController(canvasHost, { snapshot });

function load(scene: Scene): void {
  loaded = scene;
  events.length = 0;
  trail = [];
  snapshot.value = core.handle({ type: 'load', scene }) as SimSnapshot;
  if (scene.camera) camera.applyPose(scene.camera);
}

function open(def: ScenarioDef): void {
  scenarioId.value = def.id;
  warp = def.warp;
  load(def.build());
  say(def.caption);
}

const send = (command: SimCommand): void => {
  sent++;
  core.handle(command);
};

const services = {
  snapshot,
  format,
  send,
  edit: (_label: string, command: EditCommand): void => send(command),
  select: (): void => undefined,
  reset: (): void => load(loaded),
  camera,
  openNote(id: string): void {
    const note = notes.find((n) => n.id === id);
    say(note ? `${note.title}. ${note.body.split('\n\n')[0]}` : `Note asked for: ${id}.`);
  },
  caption: say,
  has: (): boolean => true,
};
// Anything the panel should not need throws, so that a new dependency on the store shows up here first.
const app = new Proxy(services, {
  get(target, key: string) {
    if (key in target) return (target as Record<string, unknown>)[key];
    throw new Error(`the ship harness has no "${key}"`);
  },
}) as unknown as AppServices;

declare global {
  interface Window {
    shipHarness?: {
      readonly t: () => number;
      readonly extra: () => ProbeExtra | null;
      readonly rig: () => string;
      readonly sent: () => number;
      readonly events: () => readonly SimEvent[];
      readonly said: () => string;
      readonly bodies: () => number;
      readonly cameraFinite: () => boolean;
    };
  }
}
let cameraFinite = true;
window.shipHarness = {
  t: () => snapshot.peek()?.t ?? 0,
  extra: () => { const s = snapshot.peek(); return s ? probeExtraOf(s.extras) : null; },
  rig: () => camera.pose().rig,
  sent: () => sent,
  events: () => events,
  said: () => said.peek(),
  bodies: () => snapshot.peek()?.n ?? 0,
  cameraFinite: () => cameraFinite,
};

// The frame is the clock, as in the app: each frame asks the core for the time the warp has reached.
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const snap = snapshot.peek();
  if (snap) {
    const until = paused.peek() ? snap.t : snap.t + (dt * warp) / SIM_TIME_S;
    const next = core.handle({ type: 'advance', until, budgetMs: 8 }) as SimSnapshot;
    for (const e of next.events) {
      events.push(e);
      if (e.type === 'refused') say(e.reason);
      if (e.type === 'probe-lost') say('The ship is lost.');
    }
    const state = camera.update(dt, next);
    cameraFinite = cameraFinite && state.tetrad.every((leg) => leg.every((x) => Number.isFinite(x))) && state.pos.every((x) => Number.isFinite(x));
    snapshot.value = next;
    draw(next);
  }
  requestAnimationFrame(frame);
}

/** The map: the heaviest hole at the centre with its horizon, photon orbit and innermost stable orbit, the ship, its trail and where it is looking. */
function draw(snap: SimSnapshot): void {
  const c = canvasHost;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const w = c.clientWidth;
  const h = c.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const style = getComputedStyle(c);
  const colour = (name: string): string => style.getPropertyValue(name).trim();
  ctx.fillStyle = colour('--c-ground');
  ctx.fillRect(0, 0, w, h);
  const hole = holesOf(snap)[0];
  const ship = shipIn(snap);
  const centre = hole ? hole.hole.pos : ship ? ship.pos : ([0, 0, 0] as const);
  const mass = hole ? hole.hole.mass : 1;
  if (ship) {
    const tail = trail[trail.length - 1];
    if (!tail || Math.hypot(tail[0] - ship.pos[0], tail[1] - ship.pos[1]) > 0.05 * mass) trail.push([ship.pos[0], ship.pos[1], ship.pos[2]]);
    if (trail.length > 1500) trail.shift();
  }
  const reach = Math.max(8 * mass, ...trail.map((p) => 1.15 * Math.hypot(p[0] - centre[0], p[1] - centre[1])));
  const scale = (0.46 * Math.min(w, h)) / reach;
  const at = (x: number, y: number): [number, number] => [w / 2 + (x - centre[0]) * scale, h / 2 - (y - centre[1]) * scale];
  const ring = (radius: number, stroke: string, dash: number[]): void => {
    ctx.setLineDash(dash);
    ctx.strokeStyle = stroke;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, radius * scale, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  if (hole) {
    const chi = Math.hypot(...hole.hole.chi);
    const k = kerrHole(mass, chi);
    ring(iscoRadius(k, 1), colour('--ov-isco'), [2, 4]);
    ring(photonOrbitRadius(k, 1), colour('--ov-photon-orbit'), [2, 4]);
    ctx.fillStyle = colour('--c-well');
    ctx.strokeStyle = colour('--ov-horizon');
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.max(2, horizonRadius(k) * scale), 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }
  ctx.strokeStyle = colour('--c-edge');
  ctx.beginPath();
  trail.forEach((p, i) => { const [x, y] = at(p[0], p[1]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
  ctx.stroke();
  for (let i = 0; i < snap.n; i++) {
    const m = snap.meta[i]!;
    if (m.kind === 'blackhole' && i === hole?.index) continue;
    const p = vecOf(snap, i, OFF_POS);
    const [x, y] = at(p[0], p[1]);
    ctx.fillStyle = m.piloted ? colour('--c-accent') : colour('--c-text');
    ctx.beginPath();
    ctx.arc(x, y, m.piloted ? 5 : numOf(snap, i, OFF_MASS) > 0 ? 4 : 3, 0, 2 * Math.PI);
    ctx.fill();
  }
  if (ship) {
    const state = camera.state();
    if (state) {
      const [x, y] = at(ship.pos[0], ship.pos[1]);
      const f = state.tetrad[3];
      const len = Math.hypot(f[1], f[2]) || 1;
      ctx.strokeStyle = colour('--c-accent-strong');
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (f[1] / len) * 26, y - (f[2] / len) * 26);
      ctx.stroke();
    }
  }
  ctx.fillStyle = colour('--c-text-faint');
  ctx.font = `${style.getPropertyValue('--fs-xs')} ${style.getPropertyValue('--font-ui')}`;
  ctx.fillText(`Map width: about ${Math.round((2 * reach) / mass)} M. Rings: innermost stable orbit and photon orbit.`, 10, h - 10);
}

function Bar() {
  const id = useReadable(scenarioId);
  const stopped = useReadable(paused);
  return (
    <div class="sh-bar">
      <div class="sh-row" role="group" aria-label="Scenes">
        {scenarios.map((s) => <Button key={s.id} pressed={s.id === id} onClick={() => open(s)}>{s.title}</Button>)}
      </div>
      <div class="sh-row">
        <Button icon={stopped ? 'play' : 'pause'} onClick={() => { paused.value = !stopped; }}>{stopped ? 'Run time' : 'Pause time'}</Button>
        <Button icon="reset" onClick={() => load(loaded)}>Start again</Button>
      </div>
      <p class="sh-said" role="status" data-testid="said">{useReadable(said)}</p>
    </div>
  );
}

function Page() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    host.current?.append(canvasHost);
    return () => canvasHost.remove();
  }, []);
  return (
    <div class="sh">
      <main class="sh-main">
        <h1>Ship harness</h1>
        <Bar />
        <div class="sh-stage" ref={host} />
      </main>
      <div class="sh-dock">
        <Panel title="Ship" icon="ship" dock="right">
          <ShipView app={app} />
        </Panel>
      </div>
    </div>
  );
}

open(scenarios[0]!);
const root = document.getElementById('harness');
if (root) render(<Page />, root);
requestAnimationFrame(frame);
