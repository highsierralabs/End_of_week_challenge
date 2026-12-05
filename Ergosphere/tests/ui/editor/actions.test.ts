// The editor's actions against a fake store (plan T15): every control's action sends exactly
// one edit per commit, a refused action sends none, and a drag (the same action repeated
// quickly) is one undo step in the real store.
//
// The one thing to know before changing anything: the first half uses a recorder that only
// counts and applies edits; the second half uses the real store of plan T13 over its fake
// client, with a clock the test moves, because "one coalesced entry per drag" is a promise about
// the two working together: the action must keep its label and its body id steady through the
// drag, and the store must join what arrives close together.
import { describe, expect, it } from 'vitest';
import { add, norm, sub, type Vec3 } from '../../../src/contracts/math';
import { MAX_MASSIVE_BODIES, SPIN_MAX } from '../../../src/contracts/physics';
import { type Body, type CameraPose } from '../../../src/contracts/scene';
import { STAR_TYPES } from '../../../src/data/stars';
import { inSimUnits } from '../../../src/data/types';
import { circularSpeed, propagateKepler } from '../../../src/physics/orbits/kepler';
import { buildStore } from '../../../src/state/store';
import { type EditorActions, LABELS, REFIT_ALONE_M, createActions } from '../../../src/ui/editor/actions';
import { DEFAULT_DISK } from '../../../src/ui/editor/derived';
import { type ElementForm, MASS_MAX, SPEED_MAX, bodiesOf, bodyOf, elementForm, holeSpec, probeSpec, starSpec } from '../../../src/ui/editor/model';
import { FakeClient, tick } from '../../state/fake-client';
import { AU, M_EARTH, R_SUN, hole, planet, probe, recorder, rel, sceneOf, star } from './fixtures';

const circular = (r: number, mu: number): Vec3 => [0, circularSpeed(r, mu), 0];
const base = (): Body[] => [
  hole('h', 1e6, [0, 0, 0.5]),
  star('s', [100 * AU, 0, 0], circular(100 * AU, 1e6 + 1)),
  planet('p', [300 * AU, 0, 0], circular(300 * AU, 1e6)),
  probe('q', [50 * AU, 0, 0]),
];

describe('each action sends exactly one edit', () => {
  const sun = STAR_TYPES.find((t) => t.id === 'g-dwarf')!;
  const cases: readonly (readonly [string, (a: EditorActions) => { readonly ok: boolean }, string, string])[] = [
    ['rename', (a) => a.rename('s', 'Sol'), LABELS.rename, 'editBody'],
    ['mass', (a) => a.setMass('h', 2e6), LABELS.mass, 'editBody'],
    ['radius', (a) => a.setRadius('s', 1e6), LABELS.radius, 'editBody'],
    ['temperature', (a) => a.setTemperature('s', 9000), LABELS.temperature, 'editBody'],
    ['star type', (a) => a.setStarType('s', sun), LABELS.starType, 'editBody'],
    ['spin size', (a) => a.setSpinSize('h', 0.9, { tilt: 0, turn: 0 }), LABELS.spin, 'editBody'],
    ['spin axis', (a) => a.setSpinAxis('h', 1, 2), LABELS.spinAxis, 'editBody'],
    ['align spin', (a) => a.alignSpin('h', 's'), LABELS.spinAxis, 'editBody'],
    ['disk on', (a) => a.setDiskOn('h', true), LABELS.disk, 'editBody'],
    ['position', (a) => a.setPosition('p', [1, 2, 3], null), LABELS.position, 'editBody'],
    ['velocity', (a) => a.setVelocity('p', [0.01, 0, 0], 'h'), LABELS.velocity, 'editBody'],
    ['orbit element', (a) => a.setElement('p', 'h', 'e', 0.3), LABELS.orbit, 'editBody'],
    ['circularize', (a) => a.circularize('q', 'h'), LABELS.circularize, 'editBody'],
    ['escape speed', (a) => a.setEscapeSpeed('q', 'h'), LABELS.escape, 'editBody'],
    ['stop', (a) => a.stop('p', null), LABELS.stop, 'editBody'],
    ['add', (a) => a.add(probeSpec()), LABELS.add, 'addBody'],
    ['copy', (a) => a.duplicate('p'), LABELS.copy, 'addBody'],
    ['delete', (a) => a.remove('q'), LABELS.remove, 'removeBody'],
  ];

  it.each(cases)('%s', (_name, act, label, type) => {
    const app = recorder(...base());
    const outcome = act(createActions(app));
    expect(outcome.ok).toBe(true);
    expect(app.calls).toHaveLength(1);
    expect(app.calls[0]!.label).toBe(label);
    expect(app.calls[0]!.command.type).toBe(type);
  });

  it('a disk field too, once there is a disk', () => {
    const app = recorder(...base());
    const a = createActions(app);
    a.setDiskOn('h', true);
    expect(app.body('h')).toMatchObject({ disk: DEFAULT_DISK });
    app.calls.length = 0;
    expect(a.patchDisk('h', { mdot: 0.5 }, LABELS.diskRate).ok).toBe(true);
    expect(a.patchDisk('h', { outer: 80 }, LABELS.diskSize).ok).toBe(true);
    expect(a.patchDisk('h', { displayKelvin: null }, LABELS.diskColour).ok).toBe(true);
    expect(app.calls.map((c) => c.label)).toEqual([LABELS.diskRate, LABELS.diskSize, LABELS.diskColour]);
    expect(app.body('h')).toMatchObject({ disk: { mdot: 0.5, outer: 80, displayKelvin: null } });
  });
});

describe('a refused action sends nothing and says why', () => {
  const refused: readonly (readonly [string, (a: EditorActions) => { readonly ok: boolean; readonly reason?: string }])[] = [
    ['a body that is gone', (a) => a.setMass('nobody', 1)],
    ['a reference that is gone', (a) => a.setPosition('p', [0, 0, 0], 'nobody')],
    ['an empty name', (a) => a.rename('s', '   ')],
    ['a mass of zero for a star', (a) => a.setMass('s', 0)],
    ['a mass that is not a number', (a) => a.setMass('h', Number.NaN)],
    ['a radius of zero', (a) => a.setRadius('s', 0)],
    ['a temperature below zero', (a) => a.setTemperature('s', -5)],
    ['a star type for a planet', (a) => a.setStarType('p', STAR_TYPES[0]!)],
    ['a disk on a star', (a) => a.setDiskOn('s', true)],
    ['a disk field with no disk', (a) => a.patchDisk('h', { mdot: 0.5 }, LABELS.diskRate)],
    ['a position that is not a number', (a) => a.setPosition('p', [Number.NaN, 0, 0], null)],
    ['an orbit for a body with none', (a) => a.setElement('q', 'h', 'e', 0.3)],
    ['an orbit element that is not a number', (a) => a.setElement('p', 'h', 'e', Number.NaN)],
    ['an orbit of no size', (a) => a.setElement('p', 'h', 'a', 0)],
    ['circularize about a probe', (a) => a.circularize('p', 'q')],
    ['lining spin up with a body at rest', (a) => a.alignSpin('h', 'q')],
  ];

  it.each(refused)('%s', (_name, act) => {
    const app = recorder(...base());
    const outcome = act(createActions(app));
    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toMatch(/\S/);
    expect(app.calls).toHaveLength(0);
  });

  it('a disk value outside its range, and a body on top of its centre', () => {
    const app = recorder(...base(), probe('on-top', [0, 0, 0]));
    const a = createActions(app);
    a.setDiskOn('h', true);
    app.calls.length = 0;
    for (const patch of [{ mdot: 0 }, { mdot: 101 }, { outer: -1 }, { outer: 2e6 }, { displayKelvin: 100 }, { displayKelvin: Number.NaN }]) {
      expect(a.patchDisk('h', patch, LABELS.diskRate).ok).toBe(false);
    }
    expect(a.circularize('on-top', 'h').ok).toBe(false);
    expect(a.setEscapeSpeed('on-top', 'h').ok).toBe(false);
    expect(app.calls).toHaveLength(0);
  });

  it('nothing to change is no edit and no complaint', () => {
    const app = recorder(...base());
    const a = createActions(app);
    expect(a.rename('s', 's').ok).toBe(true);
    expect(a.setDiskOn('h', false).ok).toBe(true);
    expect(app.calls).toHaveLength(0);
  });

  it('no more bodies than the scene holds', () => {
    const many = Array.from({ length: MAX_MASSIVE_BODIES }, (_, i) => star(`s${i}`, [i * AU, 0, 0]));
    const app = recorder(...many);
    const a = createActions(app);
    expect(a.add(holeSpec())).toMatchObject({ ok: false });
    expect(a.duplicate('s0')).toMatchObject({ ok: false });
    expect(a.add(probeSpec()).ok).toBe(true);
    expect(app.calls).toHaveLength(1);
  });
});

describe('what the edits hold', () => {
  it('mass, radius and temperature go in as given; a probe may weigh nothing', () => {
    const app = recorder(...base());
    const a = createActions(app);
    a.setMass('h', 2e6);
    a.setMass('q', 0);
    a.setRadius('s', 123);
    a.setTemperature('s', 9000);
    expect(app.body('h').mass).toBe(2e6);
    expect(app.body('q').mass).toBe(0);
    expect(app.body('s')).toMatchObject({ radius: 123, teff: 9000 });
  });

  it('a star type fills mass, radius and temperature in one step', () => {
    const app = recorder(...base());
    const giant = STAR_TYPES.find((t) => t.id === 'red-giant')!;
    createActions(app).setStarType('s', giant);
    expect(app.calls).toHaveLength(1);
    expect(app.body('s')).toMatchObject({ mass: inSimUnits(giant.mass), radius: inSimUnits(giant.radius), teff: giant.teff.value });
  });

  it('spin size keeps the axis, spin axis keeps the size, and the size is held at the cap', () => {
    const app = recorder(hole('h', 10, [0, 0.3, 0.4]));
    const a = createActions(app);
    a.setSpinSize('h', 0.8, { tilt: 0, turn: 0 });
    const chi = (app.body('h') as { chi: Vec3 }).chi;
    expect(norm(chi)).toBeCloseTo(0.8, 12);
    expect(chi[1]! / chi[2]!).toBeCloseTo(0.75, 12);
    a.setSpinAxis('h', Math.PI / 2, 0);
    const turned = (app.body('h') as { chi: Vec3 }).chi;
    expect(turned[0]).toBeCloseTo(0.8, 12);
    expect(Math.abs(turned[2]!)).toBeLessThan(1e-12);
    const over = a.setSpinSize('h', 5, { tilt: 0, turn: 0 });
    expect(over).toMatchObject({ ok: true });
    expect((over as { notice?: string }).notice).toMatch(/0\.998/);
    expect(norm((app.body('h') as { chi: Vec3 }).chi)).toBeCloseTo(SPIN_MAX, 12);
  });

  it('a mass above the limit is held at the limit, and the notice says so in a sentence (QA rev)', () => {
    const app = recorder(...base());
    const a = createActions(app);
    const over = a.setMass('h', 1e15);
    expect(over.ok).toBe(true);
    expect(app.body('h').mass).toBe(MASS_MAX);
    expect((over as { notice?: string }).notice).toContain('is more than this simulation can hold: the mass is set to the largest it allows');
    expect(app.calls).toHaveLength(1);
    // The spin says the same kind of thing about its own limit.
    expect((a.setSpinSize('h', 1, { tilt: 0, turn: 0 }) as { notice?: string }).notice).toBe(`A spin of 1 is more than this simulation allows: it is set to ${SPIN_MAX}, the most a hole fed by a disk can reach.`);
  });

  it('a hole grown round the camera takes the camera back to frame it (QA rev)', () => {
    const app = recorder(hole('h', 10, [0, 0, 0]));
    const moves: { pose: CameraPose; seconds: number }[] = [];
    // The camera 400 sim lengths from the hole: 40 M of the hole as it is.
    const camera = {
      pose: (): CameraPose => ({ rig: 'orbit', target: 'h', offset: [0, 0, 0], distance: 400, orientation: [0, 0, 0, 1], fovY: 0.8 }),
      state: () => ({ pos: [0, 0, 400] as Vec3, u: [1, 0, 0, 0] as const, tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, -1]] as const, fovY: 0.8, rig: 'orbit', moving: false }),
      goTo: (pose: CameraPose, seconds: number) => { moves.push({ pose, seconds }); return Promise.resolve(); },
    };
    const a = createActions({ ...app, camera });
    // Ten times heavier: the camera, 400 out, is then 4 M of the new hole, inside REFIT_WITHIN_M.
    const grown = a.setMass('h', 100);
    expect(moves).toHaveLength(1);
    expect(moves[0]!.pose.distance).toBe(REFIT_ALONE_M * 100);
    expect(moves[0]!.pose.target).toBe('h');
    expect((grown as { notice?: string }).notice).toContain('The hole grew past the camera');
    // A little heavier, with the camera still far out in the new radii: nothing moves.
    const app2 = recorder(hole('h', 10, [0, 0, 0]));
    const moves2: unknown[] = [];
    createActions({ ...app2, camera: { ...camera, goTo: (pose: CameraPose) => { moves2.push(pose); return Promise.resolve(); } } }).setMass('h', 20);
    expect(moves2).toHaveLength(0);
    // Lighter never moves it; with a disk it is framed at three disk radii.
    const app3 = recorder({ ...hole('h', 10, [0, 0, 0]), disk: { mdot: 0.1, outer: 40, displayKelvin: null } } as Body);
    const moves3: CameraPose[] = [];
    const a3 = createActions({ ...app3, camera: { ...camera, goTo: (pose: CameraPose) => { moves3.push(pose); return Promise.resolve(); } } });
    a3.setMass('h', 5);
    expect(moves3).toHaveLength(0);
    a3.setMass('h', 1e4);
    expect(moves3[0]!.distance).toBe(3 * 40 * 1e4);
  });

  it('a hole without spin takes its axis from what the panel remembers, and turning it sends nothing', () => {
    const app = recorder(hole('h', 10));
    const a = createActions(app);
    expect(a.setSpinAxis('h', 1, 2).ok).toBe(true);
    expect(app.calls).toHaveLength(0);
    a.setSpinSize('h', 0.5, { tilt: Math.PI / 2, turn: Math.PI / 2 });
    const chi = (app.body('h') as { chi: Vec3 }).chi;
    expect(chi[1]).toBeCloseTo(0.5, 12);
  });

  it('lining the spin up with an orbit points it along that orbit’s axis', () => {
    const app = recorder(hole('h', 10, [0, 0, 0.6]), star('s', [0, 0, 1e6], [0.001, 0, 0]));
    const out = createActions(app).alignSpin('h', 's');
    // r along +z, v along +x: the orbit's axis is +y.
    expect(out.axis![1]).toBeCloseTo(1, 12);
    const chi = (app.body('h') as { chi: Vec3 }).chi;
    expect(chi[1]).toBeCloseTo(0.6, 12);
    expect(Math.hypot(chi[0], chi[2])).toBeLessThan(1e-12);
  });

  it('a position typed relative to a body lands relative to where that body is', () => {
    const app = recorder(...base());
    const a = createActions(app);
    a.setPosition('p', [1, 2, 3], 's');
    expect(app.body('p').pos).toEqual([100 * AU + 1, 2, 3]);
    expect(app.calls[0]!.command).toMatchObject({ patch: { pos: [100 * AU + 1, 2, 3] } });
    expect('vel' in (app.calls[0]!.command as { patch: object }).patch).toBe(false);
    a.setVelocity('p', [0.001, 0, 0], 's');
    const sVel = app.body('s').vel;
    expect(app.body('p').vel).toEqual(add(sVel, [0.001, 0, 0]));
    a.stop('p', 's');
    expect(app.body('p').vel).toEqual(sVel);
    a.stop('p', null);
    expect(app.body('p').vel).toEqual([0, 0, 0]);
  });

  it('a velocity faster than light is held below it, and the visitor is told', () => {
    const app = recorder(...base());
    const out = createActions(app).setVelocity('p', [3, 0, 0], null);
    expect(out.ok).toBe(true);
    expect((out as { notice?: string }).notice).toMatch(/0\.99/);
    expect(norm(app.body('p').vel)).toBeCloseTo(SPEED_MAX, 12);
  });

  it('circularize and escape speed change the velocity only', () => {
    const app = recorder(...base());
    const a = createActions(app);
    a.circularize('q', 'h');
    expect(app.body('q').pos).toEqual([50 * AU, 0, 0]);
    expect(rel(norm(app.body('q').vel), circularSpeed(50 * AU, 1e6))).toBeLessThan(1e-12);
    a.setEscapeSpeed('q', 'h');
    expect(rel(norm(app.body('q').vel), Math.SQRT2 * circularSpeed(50 * AU, 1e6))).toBeLessThan(1e-12);
  });

  it('an orbit field is applied to the orbit as it is at the moment of the edit, not as it was', () => {
    const app = recorder(...base());
    const a = createActions(app);
    a.setElement('p', 'h', 'e', 0.4);
    const before = elementForm(bodyOf(app.snapshot.peek(), 'p')!, bodyOf(app.snapshot.peek(), 'h')!) as ElementForm;
    expect(before.e).toBeCloseTo(0.4, 9);

    // Time runs: the planet moves a good way round, as the worker would move it.
    const p = app.body('p');
    const moved = propagateKepler(p.pos, p.vel, 1e6 + M_EARTH, 0.3 * 2 * Math.PI * Math.sqrt(before.a ** 3 / 1e6));
    app.setScene(sceneOf(...app.scene().bodies.map((b) => (b.id === 'p' ? { ...b, pos: moved.pos, vel: moved.vel } : b))));
    const live = elementForm(bodyOf(app.snapshot.peek(), 'p')!, bodyOf(app.snapshot.peek(), 'h')!) as ElementForm;
    expect(Math.abs(live.nu - before.nu)).toBeGreaterThan(0.5);

    a.setElement('p', 'h', 'a', 500 * AU);
    const after = elementForm(bodyOf(app.snapshot.peek(), 'p')!, bodyOf(app.snapshot.peek(), 'h')!) as ElementForm;
    expect(rel(after.a, 500 * AU)).toBeLessThan(1e-9);
    expect(after.e).toBeCloseTo(0.4, 8);
    // The phase is where the planet had got to, not where it was when the first edit was made.
    expect(after.nu).toBeCloseTo(live.nu, 7);
  });

  it('add selects a clear place and answers with the new id; copy and delete name the body', () => {
    const app = recorder(...base());
    const a = createActions(app);
    const added = a.add(starSpec(STAR_TYPES.find((t) => t.id === 'm-dwarf')!));
    expect(added).toMatchObject({ ok: true, id: 'star-1' });
    const made = app.body('star-1');
    expect(made.kind).toBe('star');
    // With no camera to ask, it circles the heaviest body.
    expect(norm(sub(made.pos, app.body('h').pos))).toBeGreaterThan(6e6);
    const copy = a.duplicate('p');
    expect(copy).toMatchObject({ ok: true, id: 'planet-1' });
    expect(app.body('planet-1').name).toBe('p copy');
    a.remove('p');
    expect(app.scene().bodies.some((b) => b.id === 'p')).toBe(false);
  });

  it('a star resolved into gas keeps its id, its name and its place in the count (Rev 2)', () => {
    const sun = STAR_TYPES.find((t) => t.id === 'g-dwarf')!;
    const app = recorder(hole('hole-1', 1e6), { ...star('star-1', [100 * AU, 0, 0], circular(100 * AU, 1e6)), name: sun.name });
    app.resolve('star-1');
    const a = createActions(app);
    // The ghost is not in the list the visitor sees, but the worker still holds "star-1".
    expect(bodiesOf(app.snapshot.peek()).map((b) => b.id)).toEqual(['hole-1']);
    const added = a.add(starSpec(sun));
    expect(added).toMatchObject({ ok: true, id: 'star-2' });
    expect(app.body('star-2').name).toBe(`${sun.name} 2`);
    expect(new Set(app.scene().bodies.map((b) => b.id)).size).toBe(3);
    // And the new star is put clear of where the resolved one still is.
    expect(norm(sub(app.body('star-2').pos, app.body('star-1').pos))).toBeGreaterThan(3 * 2 * R_SUN);
    const copy = a.duplicate('star-2');
    expect(copy).toMatchObject({ ok: true, id: 'star-3' });
  });

  it('ghosts count towards the most a scene holds (Rev 2)', () => {
    const many = Array.from({ length: MAX_MASSIVE_BODIES }, (_, i) => star(`s${i}`, [i * AU, 0, 0]));
    const app = recorder(...many);
    for (let i = 0; i < 10; i++) app.resolve(`s${i}`);
    expect(bodiesOf(app.snapshot.peek())).toHaveLength(MAX_MASSIVE_BODIES - 10);
    const a = createActions(app);
    expect(a.add(holeSpec())).toMatchObject({ ok: false });
    expect(a.duplicate('s20')).toMatchObject({ ok: false });
    expect(app.calls).toHaveLength(0);
  });

  it('add asks the camera where to put the body, and survives a camera that is not ready', () => {
    const app = recorder(...base());
    const withCamera = {
      ...app,
      camera: {
        pose: () => ({ rig: 'orbit', target: 's', offset: [0, 0, 0] as Vec3, distance: 1, orientation: [0, 0, 0, 1] as const, fovY: 1 }),
        state: () => ({ pos: [100 * AU, -4 * AU, 0] as Vec3, u: [1, 0, 0, 0] as const, tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0]] as const, fovY: 1, rig: 'orbit', moving: false }),
      },
    };
    createActions(withCamera).add(probeSpec());
    const placed = app.body('probe-1');
    // A quarter of the camera's distance from the focused star, on the camera's right.
    expect(sub(placed.pos, app.body('s').pos)[0]! / AU).toBeCloseTo(1, 9);
    const broken = { ...app, camera: { pose: () => { throw new Error('not ready'); }, state: () => { throw new Error('not ready'); } } };
    expect(createActions(broken).add(probeSpec()).ok).toBe(true);
  });
});

describe('with the real store: undo steps', () => {
  function setup() {
    const client = new FakeClient();
    let now = 0;
    const store = buildStore(client, { scenarios: [], storage: null, now: () => now });
    store.load(sceneOf(...base()));
    client.publish();
    // The store's edits go to the client; a snapshot follows each, as a worker would send.
    const app = { snapshot: store.snapshot, edit: (label: string, command: Parameters<typeof store.edit>[1]) => { store.edit(label, command); client.publish(); } };
    return { client, store, actions: createActions(app), advance: (ms: number) => { now += ms; } };
  }
  const undoCount = async (store: ReturnType<typeof setup>['store']): Promise<number> => {
    await store.settled();
    await tick();
    return store.history.peek().undoCount;
  };

  it('a drag is one step: the same action repeated quickly', async () => {
    const { store, actions, advance, client } = setup();
    for (let i = 1; i <= 30; i++) {
      actions.setMass('h', 1e6 + i * 1e4);
      advance(16);
    }
    expect(await undoCount(store)).toBe(1);
    expect(store.history.peek().undoLabel).toBe(LABELS.mass);
    expect(client.sent.filter((c) => c.type === 'editBody')).toHaveLength(30);
    // And one undo takes the whole drag back.
    store.undo();
    await store.settled();
    await tick();
    client.publish();
    expect(bodyOf(store.snapshot.peek(), 'h')!.mass).toBe(1e6);
  });

  it('a drag of a vector, a spin or an orbit field is one step each', async () => {
    const { store, actions, advance } = setup();
    for (let i = 0; i < 10; i++) { actions.setPosition('p', [300 * AU + i, 0, 0], null); advance(16); }
    expect(await undoCount(store)).toBe(1);
    advance(2000);
    for (let i = 0; i < 10; i++) { actions.setSpinSize('h', 0.5 + i * 0.01, { tilt: 0, turn: 0 }); advance(16); }
    expect(await undoCount(store)).toBe(2);
    advance(2000);
    for (let i = 0; i < 10; i++) { actions.setElement('p', 'h', 'e', 0.1 + i * 0.01); advance(16); }
    expect(await undoCount(store)).toBe(3);
  });

  it('two commits some time apart are two steps, and so are two different fields', async () => {
    const { store, actions, advance } = setup();
    actions.setMass('h', 2e6);
    advance(5000);
    actions.setMass('h', 3e6);
    expect(await undoCount(store)).toBe(2);
    advance(10);
    actions.setSpinSize('h', 0.9, { tilt: 0, turn: 0 });
    expect(await undoCount(store)).toBe(3);
    advance(10);
    // The same field of another body is another step.
    actions.setMass('s', 2);
    expect(await undoCount(store)).toBe(4);
  });

  it('add, copy and delete are a step each, never joined', async () => {
    const { store, actions, advance } = setup();
    actions.add(probeSpec());
    advance(1);
    actions.add(probeSpec());
    advance(1);
    actions.duplicate('p');
    advance(1);
    actions.remove('q');
    expect(await undoCount(store)).toBe(4);
    expect(store.history.peek().undoLabel).toBe(LABELS.remove);
  });
});
