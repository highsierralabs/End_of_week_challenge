// Shared set-up for the ship's tests: a real simulation core with the probe system, a small
// scene, an idle input frame and a stand-in for the app's services that records what is sent.
//
// The one thing to know before changing anything: the stand-in's `send` and `edit` go to a real
// core, so a test that presses a button sees the worker's own answer in the next snapshot, not
// a guess at it.
import { signal, type Signal } from '@preact/signals';
import { type InputFrame } from '../../src/contracts/camera';
import { type Vec3 } from '../../src/contracts/math';
import { emptyScene, type BlackHoleBody, type Body, type CameraPose, type ProbeBody } from '../../src/contracts/scene';
import { type EditCommand, type SimCommand, type SimSnapshot } from '../../src/contracts/sim';
import { type AppServices } from '../../src/contracts/ui';
import { SimCore } from '../../src/sim/core/core';
import { systems } from '../../src/sim/systems/probe/system';

export const hole = (mass: number, chi = 0): BlackHoleBody => ({ kind: 'blackhole', id: 'hole', name: 'Hole', mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, chi], disk: null });
export const probe = (pos: Vec3, vel: Vec3, piloted = true, id = 'ship'): ProbeBody => ({ kind: 'probe', id, name: id, mass: 0, pos, vel, tau: 0, piloted });

export function coreWith(bodies: readonly Body[]): SimCore {
  const core = new SimCore({ systems });
  core.handle({ type: 'load', scene: { ...emptyScene('Test'), bodies } });
  return core;
}
export const run = (core: SimCore, until: number): SimSnapshot => core.handle({ type: 'advance', until, budgetMs: Infinity }) as SimSnapshot;

export function input(over: Partial<InputFrame> = {}): InputFrame {
  return { dragX: 0, dragY: 0, panX: 0, panY: 0, zoom: 1, twist: 0, keys: new Set<string>(), stick: [0, 0, 0], width: 1200, height: 800, ...over };
}

export interface FakeApp {
  readonly app: AppServices;
  readonly core: SimCore;
  readonly snapshot: Signal<SimSnapshot | null>;
  /** Every command sent or edited, oldest first. */
  readonly sent: (SimCommand | EditCommand)[];
  readonly rig: Signal<string>;
  cameraPos: Vec3 | null;
  /** Advance the core and publish the snapshot, as a frame of the app does. */
  tick(until: number): SimSnapshot;
}

/** Services over a real core: only what the ship's link and panel use is there; the rest throws if touched. */
export function fakeApp(bodies: readonly Body[]): FakeApp {
  const core = coreWith(bodies);
  const snapshot = signal<SimSnapshot | null>(run(core, 0));
  const sent: (SimCommand | EditCommand)[] = [];
  const rig = signal('orbit');
  const selection = signal<string | null>(null);
  const fake: FakeApp = {
    core, snapshot, sent, rig, cameraPos: null,
    app: null as unknown as AppServices,
    tick(until: number): SimSnapshot {
      const snap = run(core, until);
      snapshot.value = snap;
      return snap;
    },
  };
  const pose = (): CameraPose => ({ rig: rig.peek(), target: null, offset: [0, 0, 0], distance: 1, orientation: [0, 0, 0, 1], fovY: 1 });
  const services = {
    snapshot,
    selection,
    select: (id: string | null) => { selection.value = id; },
    send: (cmd: SimCommand) => { sent.push(cmd); core.handle(cmd); },
    edit: (_label: string, cmd: EditCommand) => { sent.push(cmd); core.handle(cmd); },
    camera: {
      pose,
      setRig: (id: string) => { rig.value = id; },
      focus: () => undefined,
      state: () => (fake.cameraPos ? { pos: fake.cameraPos, u: [1, 0, 0, 0], tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], fovY: 1, rig: rig.peek(), moving: false } : null),
    },
  };
  (fake as { app: AppServices }).app = new Proxy(services, {
    get(target, key: string) {
      if (key in target) return (target as Record<string, unknown>)[key];
      throw new Error(`the fake app has no "${key}"`);
    },
  }) as unknown as AppServices;
  return fake;
}
