// The engine of plan T30's missions, the completion marks, and the controller's refusal of edits
// made by hand, on fakes: a mission of two goals and a rule, an app whose store is a few signals.
import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import { emptyScene, type Scene } from '../../src/contracts/scene';
import { type EditCommand, type SimEvent, type SimSnapshot } from '../../src/contracts/sim';
import { type AppServices } from '../../src/contracts/ui';
import { createController, EDIT_REFUSED } from '../../src/missions/controller';
import { available, leversFor, startRun } from '../../src/missions/engine';
import { firstEvent, goal, status, survives } from '../../src/missions/goals';
import { PROGRESS_KEY, readProgress, withWin, writeProgress } from '../../src/missions/progress';
import { type MissionDef } from '../../src/missions/types';
import { frame, snap } from './fake';

const collision = (absorbedId: string): SimEvent => ({ type: 'collision', t: 0, survivorId: 'x', absorbedId });
const bang = firstEvent({ id: 'bang', text: 'Make a collision', type: 'collision', about: (e) => e.absorbedId === 'rock', judge: () => ({ ok: true, detail: 'It hit' }) });
const late = goal('late', 'Reach t = 5', () => ({ update: (f) => status(f.snapshot.t / 5, f.snapshot.t >= 5) }));
const fussy = goal('fussy', 'Be met only at t = 2', () => ({ update: (f) => status(f.snapshot.t === 2 ? 1 : 0, f.snapshot.t === 2) }));

function scene(): Scene {
  return { ...emptyScene('Mission: Test'), bodies: [
    { kind: 'planet', id: 'rock', name: 'rock', mass: 1e-6, pos: [1, 0, 0], vel: [0, 0, 0], radius: 1e-3 },
    { kind: 'planet', id: 'keep', name: 'keep', mass: 1e-6, pos: [9, 0, 0], vel: [0, 0, 0], radius: 1e-3 },
  ] };
}

const mission: MissionDef = {
  id: 'test', title: 'Test', group: 'orbits', order: 0, needs: [], brief: '', why: 'Because.', note: 'motion-kepler', hints: ['a', 'b', 'c'],
  levers: [
    { kind: 'slider', id: 'x', label: 'X', min: 0, max: 10, scale: 'linear', digits: 2, initial: 3, text: (v) => String(v) },
    { kind: 'choice', id: 'y', label: 'Y', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], initial: 'a' },
  ],
  build: scene,
  warp: () => 1,
  allow: [],
  goals: [bang, late, survives('keep', 'keeper')],
  bonus: [fussy],
  timeLimit: () => 10,
  solution: { levers: {}, steps: () => [], within: 10, look: 1 },
};
const bodies = [{ id: 'rock', pos: [1, 0, 0] as const }, { id: 'keep', pos: [9, 0, 0] as const }];
const at = (t: number, events: SimEvent[] = [], ids = bodies) => snap(t, ids.map((b) => ({ id: b.id, pos: [...b.pos] as [number, number, number] })), events);

describe('an attempt', () => {
  it('latches goals, wins when all are met, and then stops changing', () => {
    const run = startRun(mission, {});
    expect(run.update(frame(at(0))).state).toBe('running');
    expect(run.update(frame(at(1, [collision('rock')]))).goals.map((g) => g.met)).toEqual([true, false, true]);
    run.update(frame(at(2)));
    const won = run.update(frame(at(5)));
    expect(won.state).toBe('won');
    // The bonus was met at t = 2 but not at the moment of winning: a bonus does not latch.
    expect(won.bonus[0]!.met).toBe(false);
    expect(run.update(frame(at(6, [], [bodies[0]!])))).toBe(won);
  });

  it('is lost when a rule breaks, even though the rule was met before', () => {
    const run = startRun(mission, {});
    run.update(frame(at(0)));
    const lost = run.update(frame(at(1, [], [bodies[0]!])));
    expect(lost.state).toBe('lost');
    expect(lost.reason).toBe('The keeper is gone.');
  });

  it('is lost when the time runs out, counted from the first frame it sees', () => {
    const run = startRun(mission, {});
    run.update(frame(at(100)));
    expect(run.update(frame(at(109))).state).toBe('running');
    expect(run.update(frame(at(111)))).toMatchObject({ state: 'lost', reason: 'Time ran out before every goal was met.' });
  });

  it('can be abandoned from outside with a reason', () => {
    const run = startRun(mission, {});
    expect(run.abandon('Stopped.')).toMatchObject({ state: 'lost', reason: 'Stopped.' });
  });

  it('turns a goal that throws into a lost attempt that says so', () => {
    const broken: MissionDef = { ...mission, goals: [goal('bad', 'Bad', () => ({ update: () => { throw new Error('boom'); } }))] };
    expect(startRun(broken, {}).update(frame(at(0)))).toMatchObject({ state: 'lost', reason: 'This mission could not judge "Bad" (boom).' });
  });
});

describe('levers and availability', () => {
  it('fills in starting values and clamps or drops what is not valid', () => {
    expect(leversFor(mission)).toEqual({ x: 3, y: 'a' });
    expect(leversFor(mission, { x: 99, y: 'b' })).toEqual({ x: 10, y: 'b' });
    expect(leversFor(mission, { x: Number.NaN, y: 'zzz', z: 4 })).toEqual({ x: 3, y: 'a' });
  });

  it('offers only missions whose needs are all present', () => {
    const needy = { ...mission, id: 'needy', needs: ['tde'] };
    expect(available([mission, needy], (f) => f !== 'tde').map((m) => m.id)).toEqual(['test']);
  });
});

/** A storage that holds what it is given, or throws on every call. */
function memory(initial: Record<string, string> = {}, broken = false) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => { if (broken) throw new Error('forbidden'); return data[k] ?? null; },
    setItem: (k: string, v: string) => { if (broken) throw new Error('full'); data[k] = v; },
  };
}

describe('completion marks', () => {
  const ids = ['a', 'b'];
  it('tolerate a corrupt, foreign or missing value', () => {
    for (const text of ['{', 'null', '[]', '"x"', '{"done":[1]}', '{"done":{"a":true,"b":{"bonus":"yes"},"zz":{"bonus":true}}}']) {
      expect(readProgress(memory({ [PROGRESS_KEY]: text }), ids)).toEqual({ done: {} });
    }
    expect(readProgress(memory(), ids)).toEqual({ done: {} });
    expect(readProgress(memory({}, true), ids)).toEqual({ done: {} });
    expect(readProgress(null, ids)).toEqual({ done: {} });
  });

  it('keep a bonus once earned, and survive a round trip', () => {
    const store = memory();
    const p = withWin(withWin({ done: {} }, 'a', true), 'a', false);
    expect(p.done.a).toEqual({ bonus: true });
    expect(writeProgress(store, p)).toBe(true);
    expect(readProgress(store, ids)).toEqual(p);
    expect(writeProgress(memory({}, true), p)).toBe(false);
  });
});

describe('the controller', () => {
  function fakeApp() {
    const snapshot = signal<SimSnapshot | null>(null);
    const history = signal({ undoCount: 0 });
    const loaded = signal<Scene>(emptyScene());
    const calls: string[] = [];
    const app = {
      snapshot, history, loaded,
      has: () => true,
      format: (v: number) => String(v),
      caption: (text: string) => { calls.push(`caption: ${text}`); },
      loadScene: (s: Scene) => { calls.push(`load ${s.name}`); loaded.value = s; },
      setWarp: (w: number) => { calls.push(`warp ${w}`); },
      setPaused: (p: boolean) => { calls.push(`paused ${p}`); },
      undo: () => { calls.push('undo'); history.value = { undoCount: 0 }; },
      edit: (_l: string, _c: EditCommand) => { history.value = { undoCount: history.peek().undoCount + 1 }; },
      openNote: () => undefined,
    } as unknown as AppServices;
    return { app, snapshot, history, loaded, calls };
  }

  it('loads the mission, judges the snapshots, and records a win', () => {
    const { app, snapshot, calls } = fakeApp();
    const store = memory();
    const c = createController(app, [mission], store);
    c.choose('test');
    expect(c.view.value).toBe('brief');
    c.launch();
    expect(calls).toEqual(['load Mission: Test', 'warp 1', 'paused false']);
    snapshot.value = at(0);
    snapshot.value = at(1, [collision('rock')]);
    snapshot.value = at(5);
    expect(c.view.value).toBe('result');
    expect(c.status.value?.state).toBe('won');
    expect(c.progress.value.done.test).toEqual({ bonus: false });
    expect(JSON.parse(store.data[PROGRESS_KEY]!)).toMatchObject({ done: { test: { bonus: false } } });
  });

  it('undoes an edit made by hand during a mission and says why', () => {
    const { app, snapshot, calls } = fakeApp();
    const c = createController(app, [mission], memory());
    c.choose('test');
    c.launch();
    snapshot.value = at(0);
    app.edit('Throw a star', { type: 'removeBody', id: 'rock' });
    expect(calls).toContain('undo');
    expect(c.notice.value).toBe(EDIT_REFUSED);
    // The undo's own load goes back in time; it is not taken as a reset or a new scene.
    snapshot.value = at(0.5);
    snapshot.value = at(0.4);
    expect(c.status.value?.state).toBe('running');
    expect(c.notice.value).toBe(EDIT_REFUSED);
  });

  it('leaves edits alone when no mission is being played', () => {
    const { app, calls } = fakeApp();
    createController(app, [mission], memory());
    app.edit('Throw a star', { type: 'removeBody', id: 'rock' });
    expect(calls).not.toContain('undo');
  });

  it('starts the attempt again on a reset, and stops it when another scene is opened', () => {
    const { app, snapshot, loaded } = fakeApp();
    const c = createController(app, [mission], memory());
    c.choose('test');
    c.launch();
    snapshot.value = at(0);
    snapshot.value = at(3);
    snapshot.value = at(0);
    expect(c.notice.value).toBe('The scene was reset, so the attempt started again.');
    expect(c.status.value?.state).toBe('running');
    loaded.value = emptyScene('Something else');
    expect(c.view.value).toBe('result');
    expect(c.status.value).toMatchObject({ state: 'lost', reason: 'Another scene was opened, so the attempt stopped.' });
  });

  it('binds the attempt to its own load: a scene of the same name opened later stops it; its own reset and undo do not (Rev 2)', () => {
    const { app, snapshot } = fakeApp();
    const loads = new Set<(scene: Scene, reason: string) => void>();
    const announce = (scene: Scene, reason: string) => { for (const fn of [...loads]) fn(scene, reason); };
    const withLoads = Object.assign(app, {
      onLoad: (fn: (scene: Scene, reason: string) => void) => { loads.add(fn); return () => { loads.delete(fn); }; },
      loadScene: (sc: Scene) => announce(sc, 'scene'),
      undo: () => { announce(emptyScene('Mission: Test'), 'undo'); },
    });
    const c = createController(withLoads, [mission], memory());
    c.choose('test');
    c.launch();
    snapshot.value = at(0);
    // The time bar's reset of the mission's own scene, and an undo the controller asked for.
    announce(emptyScene('Mission: Test'), 'reset');
    expect(c.status.value?.state).toBe('running');
    app.edit('Throw a star', { type: 'removeBody', id: 'rock' });
    expect(c.status.value?.state).toBe('running');
    // A file of the same name, opened by the visitor, is another scene.
    announce(emptyScene('Mission: Test'), 'file');
    expect(c.view.value).toBe('result');
    expect(c.status.value).toMatchObject({ state: 'lost', reason: 'Another scene was opened, so the attempt stopped.' });
  });
});
