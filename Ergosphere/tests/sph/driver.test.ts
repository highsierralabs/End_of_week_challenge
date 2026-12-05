// The main-thread half of tidal disruption (plan T22) with a stand-in fluid: what it sends the
// worker, and that a snapshot's events are acted on once however often the snapshot is shown.
import { describe, expect, it } from 'vitest';
import { type Body } from '../../src/contracts/scene';
import { type SimCommand, type SimEvent } from '../../src/contracts/sim';
import { type SphPoolSpec } from '../../src/contracts/sph';
import { FLUID_ALL_PAIRS_MAX, createTdeDriver, fluidFrameBudgetMs, snapshotOf, type Fluid, type TdeExtra } from '../../src/sph/index';
import { TDE_SYSTEM_ID, type TdePayload, type TdePoolReport } from '../../src/sim/systems/tde/protocol';

const bodies: Body[] = [
  { kind: 'blackhole', id: 'hole', name: 'Hole', mass: 1e6, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null },
  { kind: 'star', id: 'star', name: 'Star', mass: 1, radius: 4.7e5, pos: [1e8, 0, 0], vel: [0, 0.1, 0], teff: 5772, polytrope: 1.5 },
];

function stub(available = true): { fluid: Fluid; resolved: SphPoolSpec[]; queue: TdePoolReport[]; resets: number[]; kept: number[] } {
  const kept: number[] = [];
  const resolved: SphPoolSpec[] = [];
  const queue: TdePoolReport[] = [];
  const resets: number[] = [];
  const fluid = {
    available,
    stats: { capacity: 16384 },
    time: 0,
    resolve(spec: SphPoolSpec) {
      resolved.push(spec);
      return { accepted: true, count: spec.count, notice: null };
    },
    step: () => ({ advanced: 0, active: resolved.length > 0, substeps: 0 }),
    reports: () => queue.splice(0),
    refusals: () => [],
    pools: () => [],
    retire: () => undefined,
    reset: () => { resets.push(1); },
    setShockHeating: (k: number) => { kept.push(k); },
  } as unknown as Fluid;
  return { fluid, resolved, queue, resets, kept };
}

const withExtra = (t: number, events: SimEvent[], extra: TdeExtra | undefined) => {
  const snap = snapshotOf(t, bodies, events);
  return extra ? { ...snap, extras: { [TDE_SYSTEM_ID]: extra } } : snap;
};

describe('the driver', () => {
  it('tells the worker the fluid exists until the worker says it has heard', () => {
    const { fluid } = stub();
    const sent: SimCommand[] = [];
    const driver = createTdeDriver(fluid, (c) => sent.push(c));
    driver.frame(withExtra(0, [], { scene: 1, encounters: [], resolving: [], fluid: false, heard: false }), 10);
    expect(sent).toEqual([{ type: 'report', system: TDE_SYSTEM_ID, payload: { kind: 'ready', available: true } satisfies TdePayload }]);
    driver.frame(withExtra(1, [], { scene: 1, encounters: [], resolving: [], fluid: true, heard: true }), 10);
    expect(sent.length).toBe(1);
    // No tde read-out at all (the system is switched off): nothing to say.
    driver.frame(withExtra(2, [], undefined), 10);
    expect(sent.length).toBe(1);
  });

  it('acts on a resolve-star event once, even when the same snapshot is shown on several frames (no list from the worker)', () => {
    const { fluid, resolved } = stub();
    const driver = createTdeDriver(fluid, () => undefined);
    const snap = withExtra(5, [{ type: 'resolve-star', t: 5, bodyId: 'star', anchorId: 'hole' }], undefined);
    driver.frame(snap, 10);
    driver.frame(snap, 10);
    expect(resolved.length).toBe(1);
    expect(resolved[0]!).toMatchObject({ id: 'star', anchorId: 'hole', polytrope: 1.5, mass: 1, radius: 4.7e5, pos: [1e8, 0, 0], vel: [0, 0.1, 0], count: 16384 });
  });

  it('starts the gas where and when the worker turned the star into gas, once, from its list', () => {
    const { fluid, resolved } = stub();
    const calls: (number | undefined)[] = [];
    const resolveSpy = fluid.resolve.bind(fluid);
    (fluid as { resolve: Fluid['resolve'] }).resolve = (spec, set, at) => { calls.push(at); return resolveSpy(spec, set, at); };
    const driver = createTdeDriver(fluid, () => undefined);
    const waiting = { bodyId: 'star', anchorId: 'hole', t: 2, pos: [3e8, 0, 0] as [number, number, number], vel: [-0.1, 0.05, 0] as [number, number, number] };
    // The snapshot is later than the moment the star became gas, and no event is in it (a snapshot the app skipped held it).
    driver.frame(withExtra(9, [], { scene: 1, encounters: [], resolving: [waiting], fluid: true, heard: true }), 10);
    driver.frame(withExtra(10, [], { scene: 1, encounters: [], resolving: [waiting], fluid: true, heard: true }), 10);
    expect(resolved.length).toBe(1);
    expect(resolved[0]!.pos).toEqual([3e8, 0, 0]);
    expect(resolved[0]!.vel).toEqual([-0.1, 0.05, 0]);
    expect(calls).toEqual([2]);
  });

  it('passes what holes swallowed on as accrete commands, and the reports to the worker', () => {
    const { fluid, queue } = stub();
    const sent: SimCommand[] = [];
    const driver = createTdeDriver(fluid, (c) => sent.push(c));
    queue.push({ poolId: 'star', t: 1, accreted: [{ holeId: 'hole', mass: 0.01, angMom: [0, 0, 3] }], bound: 0.5, unbound: 0.49, com: [0, 0, 0], comVel: [0, 0, 0], retired: false, absorbed: [], condensed: null, coreMass: 0 });
    driver.frame(withExtra(1, [], { scene: 1, encounters: [], resolving: [], fluid: true, heard: true }), 10);
    expect(sent[0]).toEqual({ type: 'accrete', holeId: 'hole', mass: 0.01, angMom: [0, 0, 3] });
    expect(sent[1]!.type).toBe('report');
  });

  it('passes negative energy swallowed from the ergosphere on as it is (Rev 5, review finding 4)', () => {
    const { fluid, queue } = stub();
    const sent: SimCommand[] = [];
    const driver = createTdeDriver(fluid, (c) => sent.push(c));
    queue.push({ poolId: 'star', t: 1, accreted: [{ holeId: 'hole', mass: -4.484314e-7, angMom: [0, 0, -4.55015e-6], rest: 1e-6 }], bound: 0.5, unbound: 0.49, com: [0, 0, 0], comVel: [0, 0, 0], retired: false, absorbed: [], condensed: null, coreMass: 0 });
    driver.frame(withExtra(1, [], { scene: 1, encounters: [], resolving: [], fluid: true, heard: true }), 10);
    expect(sent[0]).toEqual({ type: 'accrete', holeId: 'hole', mass: -4.484314e-7, angMom: [0, 0, -4.55015e-6] });
  });

  it('forgets the gas when the scene number of the worker changes, and tags its reports with the number', () => {
    const { fluid, resets, queue } = stub();
    const sent: SimCommand[] = [];
    const driver = createTdeDriver(fluid, (c) => sent.push(c));
    driver.frame(withExtra(10, [], { scene: 4, encounters: [], resolving: [], fluid: true, heard: true }), 10);
    // A later snapshot of the same scene, even at an earlier time (an undo), is not another scene.
    driver.frame(withExtra(20, [], { scene: 4, encounters: [], resolving: [], fluid: true, heard: true }), 10);
    expect(resets.length).toBe(0);
    queue.push({ poolId: 'star', t: 20, accreted: [], bound: 0.5, unbound: 0.5, com: [0, 0, 0], comVel: [0, 0, 0], retired: false, absorbed: [], condensed: null, coreMass: 0 });
    driver.frame(withExtra(30, [], { scene: 5, encounters: [], resolving: [], fluid: true, heard: true }), 10);
    expect(resets.length).toBe(1);
    const report = sent.find((c) => c.type === 'report' && (c.payload as TdePayload).kind === 'pools');
    expect((report as { payload: TdePayload } | undefined)?.payload).toMatchObject({ kind: 'pools', scene: 5 });
  });

  it('forgets the gas when simulation time runs backwards and the worker gives no scene number', () => {
    const { fluid, resets } = stub();
    const driver = createTdeDriver(fluid, () => undefined);
    driver.frame(withExtra(10, [], undefined), 10);
    driver.frame(withExtra(3, [], undefined), 10);
    expect(resets.length).toBe(1);
  });
});

describe('the driver, Rev 2', () => {
  it('applies the cooling choice to the fluid every frame: efficient by default, adiabatic when chosen', () => {
    const { fluid, kept } = stub();
    let mode: 'efficient' | 'adiabatic' = 'efficient';
    const driver = createTdeDriver(fluid, () => undefined, { cooling: () => mode });
    driver.frame(withExtra(1, [], undefined), 10);
    mode = 'adiabatic';
    driver.frame(withExtra(2, [], undefined), 10);
    expect(kept).toEqual([0, 1]);
    // The shared default (cooling.ts) is efficient cooling.
    const plain = stub();
    createTdeDriver(plain.fluid, () => undefined).frame(withExtra(1, [], undefined), 10);
    expect(plain.kept).toEqual([0]);
  });

  it('turns a gas cloud thrown at a hole into gas with its own temperature and no stellar model (backlog A12)', () => {
    const cloudy: Body[] = [bodies[0]!, { kind: 'cloud', id: 'cloud', name: 'Gas cloud', mass: 1e-5, radius: 1.5e9, pos: [1e12, 0, 0], vel: [-0.01, 0.001, 0], temperature: 1e4 }];
    const { fluid, resolved } = stub();
    const driver = createTdeDriver(fluid, () => undefined);
    const snap = { ...snapshotOf(3, cloudy, []), extras: { [TDE_SYSTEM_ID]: { scene: 1, encounters: [], resolving: [{ bodyId: 'cloud', anchorId: 'hole', t: 3, pos: [1e12, 0, 0] as [number, number, number], vel: [-0.01, 0.001, 0] as [number, number, number] }], fluid: true, heard: true } satisfies TdeExtra } };
    driver.frame(snap, 10);
    expect(resolved.length).toBe(1);
    expect(resolved[0]!).toMatchObject({ id: 'cloud', polytrope: null, temperature: 1e4, mass: 1e-5, radius: 1.5e9 });
  });
});

describe('the frame budget', () => {
  it('gives the gas seven tenths of a frame: about 11.7 ms at 60 fps, two substeps of the largest pool measured', () => {
    expect(fluidFrameBudgetMs(60)).toBeCloseTo(11.667, 3);
    expect(fluidFrameBudgetMs(30)).toBeCloseTo(23.333, 3);
    expect(fluidFrameBudgetMs(0)).toBeCloseTo(11.667, 3);
    expect(FLUID_ALL_PAIRS_MAX).toBe(16384);
  });
});

describe('a star too heavy for the hole (Rev 7, visitor QA)', () => {
  it('is said once per approach, by name, and never resolved; a star that only steps (no gas) leaves time alone', () => {
    const { fluid, resolved } = stub();
    const driver = createTdeDriver(fluid, () => undefined);
    const enc = { bodyId: 'star', heavyId: 'hole', tidalRadius: 1, periapsis: 2, beta: 0.5, fate: 'untouched' as const, state: 'passed' as const, t: 3, comparable: true };
    const r1 = driver.frame(withExtra(4, [], { scene: 1, encounters: [enc], resolving: [], fluid: true, heard: true }), 10);
    driver.frame(withExtra(5, [], { scene: 1, encounters: [enc], resolving: [], fluid: true, heard: true }), 10);
    const said = driver.notices();
    expect(said.length).toBe(1);
    expect(said[0]).toMatch(/^Star weighs more than a tenth of Hole, so this is not a tidal disruption/);
    expect(driver.notices()).toEqual([]);
    expect(resolved.length).toBe(0);
    // No gas: the driver's step is not active, so the shell keeps the warp (boot.ts targetTime).
    expect(r1.active).toBe(false);
  });
});