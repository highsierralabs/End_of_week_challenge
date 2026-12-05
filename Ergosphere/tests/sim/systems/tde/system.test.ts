// The worker half of tidal disruption inside the real simulation core (plan T22): the watch,
// the fate, the `resolve-star` event and the ghost it leaves, what the gas's reports do to the
// ghost, and a star swallowed whole above the Hills mass. The gas itself is the GPU's; here its
// reports are written by hand.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../../src/contracts/math';
import { emptyScene, type Body } from '../../../../src/contracts/scene';
import { OFF_MASS, OFF_POS, indexOfBody, numOf, vecOf, type SimEvent, type SimSnapshot } from '../../../../src/contracts/sim';
import { R_SUN_M, SIM_LENGTH_M } from '../../../../src/contracts/units';
import { tidalRadius } from '../../../../src/physics/tidal/index';
import { SimCore } from '../../../../src/sim/core/core';
import { TDE_SYSTEM_ID, type TdeExtra, type TdePayload, type TdePoolReport } from '../../../../src/sim/systems/tde/protocol';
import { WATCH_RADII, systems } from '../../../../src/sim/systems/tde/system';
import { parabolicApproach } from '../../../../src/sph/orbits';

const SUN_RADIUS = R_SUN_M / SIM_LENGTH_M;
const TD = Math.sqrt(SUN_RADIUS ** 3);

function coreWith(holeMass: number, beta: number, start = 3.3): { core: SimCore; events: SimEvent[]; tidal: number } {
  const tidal = tidalRadius(holeMass, 1, SUN_RADIUS);
  const s = parabolicApproach({ mass: holeMass, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, Math.max(start * tidal, 12 * holeMass), beta > 0 ? tidal / beta : 0)!;
  const bodies: Body[] = [
    { kind: 'blackhole', id: 'hole', name: 'Hole', mass: holeMass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null },
    { kind: 'star', id: 'star', name: 'Star', mass: 1, radius: SUN_RADIUS, pos: s.pos, vel: s.vel, teff: 5772, polytrope: 1.5 },
  ];
  const core = new SimCore({ systems });
  core.handle({ type: 'load', scene: { ...emptyScene('Test'), bodies } });
  return { core, events: [], tidal };
}

const advance = (core: SimCore, until: number, events: SimEvent[]): SimSnapshot => {
  const snap = core.handle({ type: 'advance', until, budgetMs: Infinity }) as SimSnapshot;
  events.push(...snap.events);
  return snap;
};
const report = (core: SimCore, payload: TdePayload): void => { core.handle({ type: 'report', system: TDE_SYSTEM_ID, payload }); };
const extraOf = (snap: SimSnapshot): TdeExtra => snap.extras[TDE_SYSTEM_ID] as TdeExtra;
const ghostOf = (snap: SimSnapshot, id: string): boolean => snap.meta[indexOfBody(snap, id)]!.ghost;

/** Run until the star is within the watch radius and has been judged. */
function runToWatch(core: SimCore, events: SimEvent[], tidal: number, step = 0.05 * TD): SimSnapshot {
  let snap = advance(core, step, events);
  for (let k = 0; k < 400 && extraOf(snap).encounters.length === 0 && indexOfBody(snap, 'star') >= 0; k++) snap = advance(core, snap.t + step, events);
  void tidal;
  return snap;
}

describe('a star thrown at a hole of a million solar masses at beta = 1', () => {
  it('without a fluid that said ready, is judged and shown but stays a point', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    let snap = runToWatch(core, events, tidal);
    const e = extraOf(snap);
    expect(e.heard).toBe(false);
    expect(e.encounters[0]!.fate).toBe('disrupted');
    expect(e.encounters[0]!.state).toBe('approaching');
    // Past the closest approach, still without a fluid: it has passed as a point.
    for (let k = 0; k < 200 && extraOf(snap).encounters[0]?.state === 'approaching'; k++) snap = advance(core, snap.t + 0.05 * TD, events);
    expect(extraOf(snap).encounters[0]?.state ?? 'passed').toBe('passed');
    expect(events.some((x) => x.type === 'resolve-star')).toBe(false);
    expect(ghostOf(snap, 'star')).toBe(false);
  });

  it('with a fluid ready, is turned into gas once, within the watch radius, and becomes a ghost', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    report(core, { kind: 'ready', available: true });
    const snap = runToWatch(core, events, tidal);
    const e = extraOf(snap);
    expect(e.heard).toBe(true);
    expect(e.fluid).toBe(true);
    const enc = e.encounters[0]!;
    expect(enc.fate).toBe('disrupted');
    expect(enc.state).toBe('resolved');
    // The geodesic periapsis the orbit was set up for: beta = r_t / r_p = 1.
    expect(enc.beta).toBeCloseTo(1, 4);
    const resolves = events.filter((x) => x.type === 'resolve-star');
    expect(resolves.length).toBe(1);
    const d = Math.hypot(...vecOf(snap, indexOfBody(snap, 'star'), OFF_POS));
    expect(d).toBeLessThan(WATCH_RADII * tidal);
    expect(ghostOf(snap, 'star')).toBe(true);
    // The star's state at that moment is listed for the main thread until the gas reports.
    const waiting = e.resolving.find((r) => r.bodyId === 'star')!;
    expect(waiting.anchorId).toBe('hole');
    expect(waiting.t).toBe(resolves[0]!.t);
    expect(Math.hypot(...waiting.pos)).toBeLessThan(WATCH_RADII * tidal);
    // Until the first report the ghost still flies its orbit as a point.
    const later = advance(core, snap.t + 0.05 * TD, events);
    expect(Math.hypot(...vecOf(later, indexOfBody(later, 'star'), OFF_POS))).toBeLessThan(d);
  });

  it('follows the reports: the ghost goes where the gas is and weighs what is left; a retired pool takes the body away', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal);
    const com: Vec3 = [tidal, 2 * tidal, 0];
    const comVel: Vec3 = [0, 0, 0];
    const r: TdePoolReport = { poolId: 'star', t: snap.t, accreted: [], bound: 0.4, unbound: 0.5, com, comVel, retired: false, absorbed: [], condensed: null, coreMass: 0 };
    report(core, { kind: 'pools', scene: extraOf(snap).scene, reports: [r] });
    snap = advance(core, snap.t + 0.01 * TD, events);
    expect(extraOf(snap).resolving.length).toBe(0);
    const i = indexOfBody(snap, 'star');
    expect(vecOf(snap, i, OFF_POS)[0]).toBeCloseTo(tidal, -1);
    expect(vecOf(snap, i, OFF_POS)[1]).toBeCloseTo(2 * tidal, -1);
    expect(numOf(snap, i, OFF_MASS)).toBeCloseTo(0.9, 12);
    report(core, { kind: 'pools', scene: extraOf(snap).scene, reports: [{ ...r, t: snap.t, retired: true }] });
    snap = advance(core, snap.t + 0.01 * TD, events);
    expect(indexOfBody(snap, 'star')).toBe(-1);
  });

  it('judged before any fluid spoke, waits, and becomes gas as soon as one says ready while the star still falls in', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    let snap = runToWatch(core, events, tidal);
    expect(extraOf(snap).encounters[0]!.state).toBe('approaching');
    expect(ghostOf(snap, 'star')).toBe(false);
    report(core, { kind: 'ready', available: true });
    snap = advance(core, snap.t + 0.01 * TD, events);
    expect(extraOf(snap).encounters[0]!.state).toBe('resolved');
    expect(events.filter((e) => e.type === 'resolve-star').length).toBe(1);
  });

  it('ignores a report about the gas of a scene loaded before', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal);
    const r: TdePoolReport = { poolId: 'star', t: snap.t, accreted: [], bound: 0, unbound: 0, com: [0, 0, 0], comVel: [0, 0, 0], retired: true, absorbed: [], condensed: null, coreMass: 0 };
    report(core, { kind: 'pools', scene: extraOf(snap).scene - 1, reports: [r] });
    snap = advance(core, snap.t + 0.01 * TD, events);
    expect(indexOfBody(snap, 'star')).toBeGreaterThanOrEqual(0);
    expect(ghostOf(snap, 'star')).toBe(true);
  });

  it('becomes a star again, a point with the core\'s mass, when the core is reported condensed', () => {
    const { core, events, tidal } = coreWith(1e6, 0.7);
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal);
    expect(extraOf(snap).encounters[0]!.fate).toBe('partial');
    const pos: Vec3 = [4 * tidal, 0, 0];
    const vel: Vec3 = [0.01, 0, 0];
    report(core, { kind: 'pools', scene: extraOf(snap).scene, reports: [{ poolId: 'star', t: snap.t, accreted: [], bound: 0.1, unbound: 0.1, com: pos, comVel: vel, retired: false, absorbed: [], condensed: { mass: 0.75, pos, vel }, coreMass: 0 }] });
    snap = advance(core, snap.t + 1, events);
    const i = indexOfBody(snap, 'star');
    expect(ghostOf(snap, 'star')).toBe(false);
    expect(numOf(snap, i, OFF_MASS)).toBe(0.75);
    // Beyond the re-arm radius the pass is forgotten, so the next approach is judged afresh.
    expect(extraOf(snap).encounters.some((e) => e.state === 'resolved')).toBe(false);
  });

  it('is let go again when the fluid refuses it', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal);
    expect(ghostOf(snap, 'star')).toBe(true);
    report(core, { kind: 'refused', scene: extraOf(snap).scene, bodyId: 'star', reason: 'no room' });
    snap = advance(core, snap.t + 1, events);
    expect(ghostOf(snap, 'star')).toBe(false);
  });

  it('is never turned into gas by a fluid that says it cannot take stars', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    report(core, { kind: 'ready', available: false });
    const snap = runToWatch(core, events, tidal);
    expect(extraOf(snap).heard).toBe(true);
    expect(extraOf(snap).fluid).toBe(false);
    expect(events.some((x) => x.type === 'resolve-star')).toBe(false);
  });
});

describe('a star thrown at a hole of a billion solar masses', () => {
  it('is swallowed whole: no gas, and the core captures it at the horizon', () => {
    // The Hills mass of the Sun is about 1e8 solar masses (Hills 1975; T21's hillsMass): above it the
    // tidal radius is inside the horizon.
    const { core, events, tidal } = coreWith(1e9, 0);
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal, 0.5 * 1e9);
    expect(extraOf(snap).encounters[0]?.fate).toBe('swallowed-whole');
    for (let k = 0; k < 400 && indexOfBody(snap, 'star') >= 0; k++) snap = advance(core, snap.t + 0.5e9, events);
    const types = events.map((e) => e.type);
    expect(types).toContain('swallowed-whole');
    expect(types).not.toContain('resolve-star');
    expect(types).toContain('capture');
    expect(indexOfBody(snap, 'star')).toBe(-1);
  });
});
