// The store as panels, tools and the app shell use it, over the stand-in worker: loading,
// editing with undo, time, units, the last session, scene files and share links.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type GwHistory } from '../../src/contracts/gw';
import { type ScenarioDef } from '../../src/contracts/scenario';
import { DEFAULT_OBSERVER, DEFAULT_VIEW, type Scene } from '../../src/contracts/scene';
import { type SimCommand, type SimEvent } from '../../src/contracts/sim';
import { type StoreServices } from '../../src/contracts/ui';
import { SIM_TIME_S, toSim } from '../../src/contracts/units';
import { sceneFileName, sceneFileText } from '../../src/state/files';
import { STORAGE_KEY, type StorageLike } from '../../src/state/persist';
import { shareDataOf } from '../../src/state/share';
import { buildStore, type Store, type StoreOptions } from '../../src/state/store';
import { MAX_FRAME_S, STEP_WALL_S } from '../../src/state/time';
import { type LoadReason } from '../../src/state/types';
import { FakeClient, memoryStorage, tick } from './fake-client';
import { asJson, everything, extraPlanet, small, solarSystemLike } from './fixtures';

const scenario = (id: string, build: () => Scene, warp = 3600): ScenarioDef => ({
  id, title: id, caption: '', blurb: '', group: 'orbits', order: 0, needs: [], warp, build,
});
const scenarios: readonly ScenarioDef[] = [
  scenario('small', () => small),
  scenario('solar', solarSystemLike, 1e6),
  scenario('broken', () => { throw new Error('no data'); }),
  scenario('nonsense', () => 5 as unknown as Scene),
];

function make(options: Partial<StoreOptions> = {}): { client: FakeClient; store: Store; clock: { ms: number } } {
  const client = new FakeClient();
  const clock = { ms: 0 };
  const store = buildStore(client, { scenarios, storage: null, now: () => clock.ms, href: () => 'https://example.org/ergosphere/', ...options });
  return { client, store, clock };
}

const loadsOf = (client: FakeClient): Scene[] => client.sent.filter((c): c is Extract<SimCommand, { type: 'load' }> => c.type === 'load').map((c) => c.scene);

/** Run `frames` animation frames the way the shell does: ask the store for the time, advance the worker to it. */
function run(store: Store, client: FakeClient, frames: number, frameDt = 1 / 60): number {
  let until = 0;
  for (let i = 0; i < frames; i++) {
    until = store.targetTime(frameDt);
    client.send({ type: 'advance', until, budgetMs: 8 });
  }
  return until;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the store', () => {
  it('provides the services of the contract', () => {
    const { store } = make();
    const services: StoreServices = store;
    expect(services.snapshot.value).toBeNull();
    expect(services.view.value).toEqual(DEFAULT_VIEW);
    expect(services.observer.value).toEqual(DEFAULT_OBSERVER);
    expect(services.time.value).toEqual({ paused: false, warp: 1, achieved: 0, limiter: 'none' });
    expect(services.selection.value).toBeNull();
    expect(services.gw.value).toBeNull();
    // Its functions do not depend on `this`: the shell spreads them into the full services.
    const spread = { ...store };
    expect(() => spread.setWarp(10)).not.toThrow();
    expect(store.time.value.warp).toBe(10);
  });
});

describe('loading a scene', () => {
  it('sends it to the worker and takes its view, observer and name', () => {
    const { client, store } = make();
    const reasons: LoadReason[] = [];
    store.onLoad((_, reason) => reasons.push(reason));
    store.select('rock');
    store.loadScene(everything);
    expect(client.sent).toEqual([{ type: 'load', scene: asJson(everything) }]);
    expect(store.loaded.value).toEqual(asJson(everything));
    expect(store.view.value).toEqual(everything.view);
    expect(store.observer.value).toEqual(everything.observer);
    expect(store.selection.value).toBeNull();
    expect(store.scenario.value).toBeNull();
    expect(reasons).toEqual(['scene']);
  });

  it('repairs what can be repaired and refuses what is not a scene', () => {
    const { client, store } = make();
    for (const junk of [null, 5, 'scene', [], {}, { bodies: 'many' }]) expect(store.load(junk).usable).toBe(false);
    expect(client.sent).toEqual([]);
    const repaired = store.load({ ...asJson(small), focus: 'nobody' }, 'file');
    expect(repaired.usable).toBe(true);
    expect(repaired.repairs.length).toBe(1);
    expect(loadsOf(client)).toEqual([{ ...asJson(small), focus: null }]);
  });

  it('opens a scenario by id at its warp, running, with undo cleared', async () => {
    const { client, store } = make();
    store.loadScene(everything);
    store.edit('Move', { type: 'editBody', id: 'earth', patch: { pos: [1, 2, 3] } });
    store.pause();
    await store.settled();
    expect(store.history.value.undoCount).toBe(1);

    store.openScenario('solar');
    expect(store.scenario.value).toBe('solar');
    expect(store.loaded.value.name).toBe('An intruder in the solar system');
    expect(store.time.value).toMatchObject({ paused: false, warp: 1e6 });
    expect(store.history.value).toEqual({ undoLabel: null, redoLabel: null, undoCount: 0, redoCount: 0 });
    expect(client.scene.bodies.length).toBe(11);
  });

  it('ignores a scenario that is unknown, cannot be built, or builds nonsense', () => {
    const { client, store } = make();
    store.openScenario('small');
    const sent = client.sent.length;
    for (const id of ['missing', 'broken', 'nonsense']) expect(() => store.openScenario(id)).not.toThrow();
    expect(client.sent.length).toBe(sent);
    expect(store.scenario.value).toBe('small');
    expect(store.open(scenarios[2]!)).toBe(false);
    expect(store.open(scenarios[0]!)).toBe(true);
  });

  it('reset goes back to the scene last loaded and clears undo', async () => {
    const { client, store } = make();
    const reasons: LoadReason[] = [];
    store.onLoad((_, reason) => reasons.push(reason));
    store.reset();
    expect(client.sent).toEqual([]);

    store.openScenario('small');
    store.edit('Delete', { type: 'removeBody', id: 'rock' });
    run(store, client, 30);
    await store.settled();
    expect(client.scene.bodies.length).toBe(2);
    expect(client.scene.t).toBeGreaterThan(0);

    store.reset();
    expect(client.scene).toEqual(small);
    expect(store.scenario.value).toBe('small');
    expect(store.history.value.undoCount).toBe(0);
    expect(reasons).toEqual(['scenario', 'reset']);
    // Time starts again from the scene's own time.
    expect(store.targetTime(0)).toBe(0);
  });

  it('a load sent as a plain command still goes through the store', () => {
    const { client, store } = make();
    store.send({ type: 'load', scene: small });
    expect(store.loaded.value).toEqual(small);
    store.send({ type: 'thrust', id: 'ship', accel: [1, 0, 0] });
    expect(client.types()).toEqual(['load', 'thrust']);
  });

  it('a listener that throws does not stop a load', () => {
    const { client, store } = make();
    const heard: string[] = [];
    store.onLoad(() => { throw new Error('camera not ready'); });
    const stop = store.onLoad((scene) => heard.push(scene.name));
    store.loadScene(small);
    stop();
    store.loadScene(everything);
    expect(heard).toEqual(['Small']);
    expect(client.types()).toEqual(['load', 'load']);
  });
});

describe('editing', () => {
  it('edit, undo and redo restore the exported scenes exactly', async () => {
    const { client, store } = make();
    store.openScenario('small');
    const e0 = await store.exportScene();
    store.edit('Add a planet', { type: 'addBody', body: extraPlanet });
    const e1 = await store.exportScene();
    store.edit('Spin up', { type: 'editBody', id: 'hole', patch: { chi: [0, 0, 0.9], mass: 12 } });
    const e2 = await store.exportScene();
    store.edit('Delete', { type: 'removeBody', id: 'star' });
    const e3 = await store.exportScene();
    expect(new Set([e0, e1, e2, e3].map((s) => JSON.stringify(s))).size).toBe(4);

    const now = async (): Promise<Scene> => { await store.settled(); return store.exportScene(); };
    store.undo();
    expect(await now()).toEqual(e2);
    store.undo();
    expect(await now()).toEqual(e1);
    store.undo();
    expect(await now()).toEqual(e0);
    store.undo();
    expect(await now()).toEqual(e0);
    store.redo();
    expect(await now()).toEqual(e1);
    store.redo();
    store.redo();
    expect(await now()).toEqual(e3);
    store.redo();
    expect(await now()).toEqual(e3);
    expect(store.history.value).toEqual({ undoLabel: 'Delete', redoLabel: null, undoCount: 3, redoCount: 0 });
    expect(client.scene.bodies.map((b) => b.id)).toEqual(['hole', 'rock', 'extra']);
  });

  it('a coalesced drag is one entry', async () => {
    const { client, store, clock } = make();
    store.openScenario('small');
    const before = await store.exportScene();
    for (let i = 1; i <= 40; i++) {
      clock.ms += 16;
      store.edit('Move Rock', { type: 'editBody', id: 'rock', patch: { pos: [2e6 + i, 0, 0] } });
    }
    await store.settled();
    expect(store.history.value).toEqual({ undoLabel: 'Move Rock', redoLabel: null, undoCount: 1, redoCount: 0 });
    expect(client.types().filter((t) => t === 'editBody').length).toBe(40);
    store.undo();
    await store.settled();
    expect(await store.exportScene()).toEqual(before);
  });

  it('a batch is one undoable step under its label', async () => {
    const { client, store } = make();
    store.openScenario('small');
    const before = await store.exportScene();
    const edits = Array.from({ length: 8 }, (_, i) => ({ type: 'addBody', body: { ...extraPlanet, id: `rock${i}`, pos: [3e6 + i, 0, 0] } }) as const);
    store.edit('Throw shower', { type: 'batch', edits });
    const after = await store.exportScene();
    await store.settled();
    expect(after.bodies.length).toBe(11);
    expect(client.types()).toEqual(['load', 'batch']);
    expect(store.history.value).toEqual({ undoLabel: 'Throw shower', redoLabel: null, undoCount: 1, redoCount: 0 });
    store.undo();
    await store.settled();
    expect(await store.exportScene()).toEqual(before);
    expect(store.history.value).toEqual({ undoLabel: null, redoLabel: 'Throw shower', undoCount: 0, redoCount: 1 });
    store.redo();
    await store.settled();
    expect(await store.exportScene()).toEqual(after);
  });

  it('undo returns to the moment before the edit, time included, and keeps the view and the camera', async () => {
    const { client, store } = make();
    const reasons: LoadReason[] = [];
    store.openScenario('small');
    store.onLoad((_, reason) => reasons.push(reason));
    run(store, client, 60);
    const tEdit = client.scene.t;
    expect(tEdit).toBeGreaterThan(0);
    store.edit('Delete', { type: 'removeBody', id: 'rock' });
    const after = run(store, client, 60);
    expect(after).toBeGreaterThan(tEdit);
    store.setView({ overlays: { horizon: true } });

    store.undo();
    await store.settled();
    expect(client.scene.t).toBe(tEdit);
    expect(client.scene.bodies.length).toBe(3);
    expect(store.view.value.overlays.horizon).toBe(true);
    expect(client.scene.view.overlays.horizon).toBe(true);
    // 'undo' tells the shell to leave the camera where it is.
    expect(reasons).toEqual(['undo']);
    // The newest snapshot is still the one from before the undo; time must go on from the undone moment.
    expect(client.snapshot.value!.t).toBe(after);
    const next = store.targetTime(1 / 60);
    expect(next).toBeGreaterThan(tEdit);
    expect(next).toBeLessThan(after);
    // Reset still goes back to the scene that was opened, not to an undo step.
    expect(store.loaded.value).toEqual(small);
  });

  it('a body that is swallowed or removed does not stay selected', async () => {
    const { client, store } = make();
    store.openScenario('small');
    client.publish();
    store.select('rock');
    store.edit('Delete', { type: 'removeBody', id: 'star' });
    client.publish();
    expect(store.selection.value).toBe('rock');
    store.edit('Delete', { type: 'removeBody', id: 'rock' });
    client.publish();
    expect(store.selection.value).toBeNull();
    await store.settled();
  });
});

describe('view, observer and other settings', () => {
  it('a view patch merges one level deep', () => {
    const { store } = make();
    store.setView({ bloom: false, overlays: { horizon: true }, waves: { gridStyle: 'lattice' } });
    store.setView({ overlays: { isco: true }, exposureTrim: 2 });
    expect(store.view.value).toEqual({
      ...DEFAULT_VIEW, bloom: false, exposureTrim: 2,
      overlays: { ...DEFAULT_VIEW.overlays, horizon: true, isco: true },
      waves: { ...DEFAULT_VIEW.waves, gridStyle: 'lattice' },
    });
    // Undefined fields and unknown keys change nothing.
    const before = store.view.value;
    store.setView({ bloom: undefined, overlays: { horizon: undefined }, extra: 1 } as never);
    expect(store.view.value).toEqual(before);
  });

  it('an observer patch is applied only when it leaves a usable observer', () => {
    const { store } = make();
    store.setObserver({ inclination: 1.2 });
    expect(store.observer.value).toEqual({ ...DEFAULT_OBSERVER, inclination: 1.2 });
    store.setObserver({ distance: -5 });
    store.setObserver({ azimuth: NaN });
    expect(store.observer.value).toEqual({ ...DEFAULT_OBSERVER, inclination: 1.2 });
  });

  it('keeps tier and sound within what exists', () => {
    const { store } = make();
    store.setTier('phone');
    store.setTier('mega' as never);
    expect(store.tier.value).toBe('phone');
    store.setSound({ muted: true });
    store.setSound({ volume: 5 });
    expect(store.sound.value).toEqual({ muted: true, volume: 1 });
  });

  it('renames the loaded scene, and the exported scene carries the name', async () => {
    const { store } = make();
    store.loadScene(small);
    store.renameScene('My scene');
    expect(store.loaded.value.name).toBe('My scene');
    expect((await store.exportScene()).name).toBe('My scene');
    store.renameScene('');
    expect(store.loaded.value.name).toBe('Untitled');
  });

  it('forwards the worker\'s events until told to stop', () => {
    const { client, store } = make();
    const heard: SimEvent[] = [];
    store.onEvent(() => { throw new Error('a panel broke'); });
    const stop = store.onEvent((event) => heard.push(event));
    const capture: SimEvent = { type: 'capture', t: 1, bodyId: 'rock', holeId: 'hole', mass: 3e-6 };
    client.emit(capture);
    stop();
    client.emit(capture);
    expect(heard).toEqual([capture]);
  });

  it('takes the wave history from the snapshot, or from whoever hands it over', () => {
    const { client, store } = make();
    store.loadScene(small);
    const fromWorker: GwHistory = { dt: 1, t0: 0, count: 0, q2: new Float32Array(6), origin: [0, 0, 0] };
    client.publish({ extras: { gw: fromWorker } });
    expect(store.gw.value).toBe(fromWorker);
    client.publish({ extras: { gw: { dt: 'soon' } } });
    expect(store.gw.value).toBeNull();
    const given = { ...fromWorker, count: 1 };
    store.setGw(given);
    client.publish({ extras: { gw: fromWorker } });
    expect(store.gw.value).toBe(given);
  });

  it('exports the live scene with the store\'s view and the shell\'s camera', async () => {
    const { store } = make();
    store.loadScene(everything);
    store.setView({ bloom: true });
    const pose = { ...everything.camera!, distance: 77 };
    store.setCameraSource(() => ({ camera: pose, focus: 'sun' }));
    const scene = await store.exportScene();
    expect(scene).toEqual({ ...asJson(everything), view: { ...everything.view, bloom: true }, camera: pose, focus: 'sun' });
    // A camera or focus on a body that is gone would make the scene invalid: it is dropped.
    store.setCameraSource(() => ({ camera: { ...pose, target: 'ghost' }, focus: 'ghost' }));
    expect(await store.exportScene()).toMatchObject({ camera: null, focus: null });
  });

  it('takes the name, view and camera at the call, so a load before the answer cannot mix two scenes (Rev 3)', async () => {
    const { client, store } = make();
    store.loadScene({ ...small, name: 'First' });
    store.setView({ bloom: true });
    const pose = { ...everything.camera!, target: null, distance: 42 };
    let cam = pose;
    store.setCameraSource(() => ({ camera: cam, focus: null }));
    client.hold = true;
    const asked = store.exportScene();
    store.loadScene({ ...everything, name: 'Second' });
    store.setView({ bloom: false });
    cam = { ...pose, distance: 9 };
    client.release();
    const scene = await asked;
    expect(scene.name).toBe('First');
    expect(scene.bodies.map((b) => b.id)).toEqual(small.bodies.map((b) => b.id));
    expect(scene.view.bloom).toBe(true);
    expect(scene.camera?.distance).toBe(42);
  });
});

describe('time', () => {
  it('advances by warp times frame time', () => {
    const { client, store } = make();
    store.loadScene(small);
    store.setWarp(86400);
    run(store, client, 120);
    // Two wall seconds at a day per second.
    expect(client.scene.t * SIM_TIME_S).toBeCloseTo(2 * 86400, 6);
  });

  it('stops when paused and goes on when played', () => {
    const { client, store } = make();
    store.loadScene(small);
    run(store, client, 10);
    const t = client.scene.t;
    store.setPaused(true);
    run(store, client, 10);
    expect(client.scene.t).toBe(t);
    expect(store.time.value).toMatchObject({ paused: true, achieved: 0, limiter: 'paused' });
    store.play();
    run(store, client, 10);
    expect(client.scene.t).toBeGreaterThan(t);
  });

  it('steps once on request', () => {
    const { client, store } = make();
    store.loadScene(small);
    store.setWarp(100);
    store.stepOnce();
    expect(store.time.value.paused).toBe(true);
    run(store, client, 10);
    expect(client.scene.t * SIM_TIME_S).toBeCloseTo(STEP_WALL_S * 100, 9);
    store.stepOnce();
    run(store, client, 10);
    expect(client.scene.t * SIM_TIME_S).toBeCloseTo(2 * STEP_WALL_S * 100, 9);
  });

  it('clamps a long frame to a tenth of a second of wall time', () => {
    const { client, store } = make();
    store.loadScene(small);
    run(store, client, 1, 45);
    expect(client.scene.t * SIM_TIME_S).toBeCloseTo(MAX_FRAME_S, 9);
  });

  it('shows the warp the worker achieved and what limits it', () => {
    const { client, store } = make();
    store.loadScene(small);
    store.setWarp(1e9);
    client.publish({ warpAchieved: 2.5e7, limiter: 'cpu' });
    expect(store.time.value).toEqual({ paused: false, warp: 1e9, achieved: 2.5e7, limiter: 'cpu' });
    // A change too small to read is not a new value: the time bar is not redrawn for it.
    const shown = store.time.value;
    client.publish({ warpAchieved: 2.51e7, limiter: 'cpu' });
    expect(store.time.value).toBe(shown);
    client.publish({ warpAchieved: 9e8, limiter: 'none' });
    expect(store.time.value).toMatchObject({ achieved: 9e8, limiter: 'none' });
  });

  it('a worker that reaches half of each request is never asked for more than a tenth of a second ahead', () => {
    const { client, store } = make();
    store.loadScene(small);
    store.setWarp(1e6);
    client.reachFraction = 0.5;
    for (let i = 0; i < 200; i++) {
      const until = store.targetTime(1 / 60);
      expect((until - client.scene.t) * SIM_TIME_S).toBeLessThanOrEqual(MAX_FRAME_S * 1e6 * (1 + 1e-9));
      client.send({ type: 'advance', until, budgetMs: 8 });
    }
  });

  it('keeps the warp within range and moves it by rungs', () => {
    const { store } = make();
    store.setWarp(1e20);
    expect(store.time.value.warp).toBe(1e9);
    store.setWarp(NaN);
    expect(store.time.value.warp).toBe(1);
    store.nudgeWarp(1);
    store.nudgeWarp(1);
    expect(store.time.value.warp).toBe(5);
    store.nudgeWarp(-1);
    expect(store.time.value.warp).toBe(2);
  });
});

describe('units', () => {
  it('formats in the automatic unit, then in the one the visitor chooses', () => {
    const { store } = make();
    const au = toSim(1, 'au');
    expect(store.format(au, 'length')).toBe('1.00 au');
    expect(store.unitFor(au, 'length').id).toBe('au');
    store.setUnits({ length: 'km', speed: 'furlongs' as string });
    expect(store.format(au, 'length')).toBe('1.50e8 km');
    expect(store.format(au, 'length', 6)).toBe('1.49598e8 km');
    expect(store.units.value).toEqual({ length: 'km', time: 'auto', mass: 'auto', speed: 'auto', rgHole: null });
    expect(store.parse('2', 'length')).toBeCloseTo(toSim(2, 'km'), 9);
    expect(store.parse('2 au', 'length')).toBeCloseTo(toSim(2, 'au'), 3);
  });

  it('measures gravitational radii by the heaviest hole, or the one that is chosen', () => {
    const { client, store } = make();
    store.loadScene(everything);
    // No snapshot yet: no hole to measure by.
    expect(store.format(60, 'length')).toBe('88.6 km');
    client.publish();
    // The heaviest hole of the scene has 4.3e6 solar masses.
    expect(store.format(6 * 4.3e6, 'length')).toBe('6.00 rg');
    store.setUnits({ rgHole: 'hole' });
    expect(store.format(60, 'length')).toBe('6.00 rg');
    expect(store.parse('3 rg', 'length')).toBe(30);
    store.setUnits({ rgHole: 'gone' });
    expect(store.format(6 * 4.3e6, 'length')).toBe('6.00 rg');
  });

  it('uses the number formatter it was built with', () => {
    const { store } = make({ formatNumber: (value, digits) => `${value.toFixed(digits)}!` });
    expect(store.format(3, 'mass', 2)).toBe('3.00! solar masses');
  });
});

describe('the last session', () => {
  it('preferences survive a reload', async () => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    const first = make({ storage });
    first.store.setUnits({ length: 'km', time: 'yr', rgHole: 'hole' });
    first.store.setTier('laptop');
    first.store.setSound({ muted: true, volume: 0.2 });
    first.store.setWarp(5000);
    expect(storage.writes).toBe(0);
    await vi.advanceTimersByTimeAsync(600);
    // Written once, after the changes paused.
    expect(storage.writes).toBe(1);
    first.store.dispose();

    const second = make({ storage });
    expect(second.store.units.value).toEqual({ length: 'km', time: 'yr', mass: 'auto', speed: 'auto', rgHole: 'hole' });
    expect(second.store.tier.value).toBe('laptop');
    expect(second.store.sound.value).toEqual({ muted: true, volume: 0.2 });
    expect(second.store.time.value.warp).toBe(5000);
    expect(second.store.lastSession()).toBeNull();
    expect(second.store.loadLastSession()).toBe(false);
  });

  it('the scene survives a reload, edits and all', async () => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    const first = make({ storage });
    first.store.openScenario('small');
    first.store.edit('Add a planet', { type: 'addBody', body: extraPlanet });
    first.store.setView({ overlays: { isco: true } });
    await vi.advanceTimersByTimeAsync(600);
    const left = await first.store.exportScene();
    first.store.dispose();

    const second = make({ storage });
    expect(second.store.lastSession()).toEqual(left);
    expect(second.client.sent).toEqual([]);
    expect(second.store.loadLastSession()).toBe(true);
    expect(second.client.scene).toEqual(left);
    expect(second.store.view.value.overlays.isco).toBe(true);
    expect(second.store.scenario.value).toBe('small');
    expect(second.store.time.value.warp).toBe(3600);
  });

  it('saves at once when asked, with the world as it is now', async () => {
    const storage = memoryStorage();
    const first = make({ storage });
    first.store.openScenario('small');
    run(first.store, first.client, 30);
    expect(await first.store.saveSession()).toBe(true);
    const second = make({ storage });
    expect(second.store.lastSession()!.t).toBe(first.client.scene.t);
    expect(second.store.lastSession()!.t).toBeGreaterThan(0);
  });

  it('a corrupt stored value falls back to defaults and boot goes on', () => {
    for (const text of ['not json', '[]', '{"units":5,"tier":7,"sound":"x","warp":"fast","scene":{"bodies":3}}']) {
      const storage = memoryStorage({ [STORAGE_KEY]: text });
      const { client, store } = make({ storage });
      expect(store.units.value).toEqual({ length: 'auto', time: 'auto', mass: 'auto', speed: 'auto', rgHole: null });
      expect(store.tier.value).toBe('auto');
      expect(store.sound.value).toEqual({ muted: false, volume: 0.7 });
      expect(store.time.value.warp).toBe(1);
      expect(store.lastSession()).toBeNull();
      store.openScenario('small');
      expect(client.scene).toEqual(small);
    }
  });

  it('storage that refuses everything costs nothing but the memory', async () => {
    vi.useFakeTimers();
    const broken: StorageLike = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('quota'); },
    };
    const { client, store } = make({ storage: broken });
    store.openScenario('small');
    store.setUnits({ length: 'km' });
    await vi.advanceTimersByTimeAsync(600);
    expect(await store.saveSession()).toBe(false);
    expect(client.scene).toEqual(small);
    expect(store.units.value.length).toBe('km');
  });

  it('writes preferences without touching a scene it has not loaded', async () => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    const first = make({ storage });
    first.store.openScenario('small');
    await first.store.saveSession();
    first.store.dispose();
    // A second visit that changes a preference before any scene is loaded keeps the old scene.
    const second = make({ storage });
    second.store.setTier('ultra');
    second.store.setView({ bloom: false });
    await vi.advanceTimersByTimeAsync(600);
    expect(await second.store.saveSession()).toBe(true);
    const third = make({ storage });
    expect(third.store.tier.value).toBe('ultra');
    expect(third.store.lastSession()).toEqual(small);
  });

  it('writes nothing after it is disposed', async () => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    const { client, store } = make({ storage });
    store.setTier('phone');
    store.dispose();
    store.setTier('ultra');
    await vi.advanceTimersByTimeAsync(5000);
    expect(storage.writes).toBe(0);
    expect(client.listenerCount()).toBe(0);
  });
});

describe('scene files and share links', () => {
  it('a saved file opens as the same scene', async () => {
    const { store } = make();
    store.loadScene(everything);
    const scene = await store.exportScene();
    expect(sceneFileName(scene)).toBe('a-little-of-everything.ergosphere.json');
    expect(sceneFileName({ ...scene, name: '***' })).toBe('scene.ergosphere.json');

    const other = make();
    const reasons: LoadReason[] = [];
    other.store.onLoad((_, reason) => reasons.push(reason));
    const read = await other.store.openSceneFile(new Blob([sceneFileText(scene)]));
    expect(read).toEqual({ ok: true, scene, repairs: [] });
    expect(other.client.scene).toEqual(scene);
    expect(reasons).toEqual(['file']);
  });

  it('a file that is not a scene is refused and nothing is loaded', async () => {
    const { client, store } = make();
    for (const text of ['', 'hello', '{"bodies":7}', '[1,2,3]', '\u0000\u0001']) {
      const read = await store.openSceneFile(new Blob([text]));
      expect(read.ok).toBe(false);
    }
    const huge = await store.openSceneFile(new Blob([new Uint8Array(2_000_001)]));
    expect(huge).toEqual({ ok: false, reason: 'The file is too large to be a scene file.' });
    const unreadable = await store.openSceneFile({ size: 10, text: () => Promise.reject(new Error('gone')) } as unknown as Blob);
    expect(unreadable.ok).toBe(false);
    expect(client.sent).toEqual([]);
  });

  it('saving a file where there is no page to download from answers false', async () => {
    const { store } = make();
    store.loadScene(small);
    expect(await store.saveSceneFile()).toBe(false);
  });

  it('a share link opens as the same scene in another page', async () => {
    const { client, store } = make({ href: () => 'https://example.org/ergosphere/#s=stale' });
    store.openScenario('solar');
    store.edit('Add a planet', { type: 'addBody', body: extraPlanet });
    run(store, client, 20);
    const link = await store.shareLink();
    expect(link.url.startsWith('https://example.org/ergosphere/#s=')).toBe(true);
    expect(link.tooLong).toBe(false);
    const shared = await store.exportScene();

    const other = make({ href: () => link.url });
    const reasons: LoadReason[] = [];
    other.store.onLoad((_, reason) => reasons.push(reason));
    const read = await other.store.loadFromLocation();
    const warp = store.time.value.warp;
    expect(read).toEqual({ ok: true, scene: asJson(shared), repairs: [], time: { warp, paused: false } });
    expect(other.client.scene).toEqual(asJson(shared));
    expect(other.client.scene.bodies.length).toBe(12);
    expect(reasons).toEqual(['link']);
    // Rev 9 (visitor QA): the link opens at the warp it was shared at, not this page's last warp.
    expect(warp).not.toBe(1);
    expect(other.store.time.value).toMatchObject({ warp, paused: false });
  });

  it('a share link made while paused at a chosen warp opens paused at that warp (Rev 9)', async () => {
    const { client, store } = make({ href: () => 'https://example.org/ergosphere/' });
    store.openScenario('solar');
    run(store, client, 5);
    store.setWarp(5e5);
    store.pause();
    const link = await store.shareLink();
    const other = make({ href: () => link.url });
    expect(other.store.time.value.warp).not.toBe(5e5);
    const read = await other.store.loadFromLocation();
    expect(read?.ok && read.time).toEqual({ warp: 5e5, paused: true });
    expect(other.store.time.value).toMatchObject({ warp: 5e5, paused: true });
  });

  it('an address with no link gives null, and a bad link is refused without loading', async () => {
    const none = make({ href: () => 'https://example.org/ergosphere/' });
    expect(await none.store.loadFromLocation()).toBeNull();
    const notes = make({ href: () => 'https://example.org/ergosphere/#notes' });
    expect(await notes.store.loadFromLocation()).toBeNull();

    const good = shareDataOf((await make().store.shareLink()).url.slice((await make().store.shareLink()).url.indexOf('#')))!;
    for (const data of ['', '!!!', good.slice(0, good.length - 4), `${good}AAAA`, 'A'.repeat(300_000)]) {
      const bad = make({ href: () => `https://example.org/ergosphere/#s=${data}` });
      const read = await bad.store.loadFromLocation();
      if (read?.ok) {
        // Extra bytes after a whole stream may be ignored by the browser; then the scene must still be the good one.
        expect(data).toBe(`${good}AAAA`);
      } else {
        expect(read).not.toBeNull();
        expect(bad.client.sent).toEqual([]);
      }
    }
  });

  it('settles with nothing in flight', async () => {
    const { store } = make();
    await expect(store.settled()).resolves.toBeUndefined();
    await tick();
  });
});
