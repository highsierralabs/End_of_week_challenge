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
import { FED_DISK_KELVIN, FED_DISK_RING_SHARE, FEED_RISE_FROM, FEED_RISE_SHARE, FEED_RISE_TICKS, FEED_STEP, WATCH_RADII, systems } from '../../../../src/sim/systems/tde/system';
import { eddingtonAccretionRate } from '../../../../src/physics/disk/flux';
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

  it('is held from the moment it is asked for, so an advance that crosses the hole cannot capture it before the gas starts (Rev 2, review finding 1)', () => {
    // A deep pass (beta = 4, closest approach about 12 M, outside the horizon): one advance runs
    // from outside the watch radius to well past the closest approach. Before Rev 2 the reply
    // could carry both `resolve-star` and `capture`, and the main thread then found no body to
    // seed. (Rev 9: this used a star falling straight in, which is now swallowed whole.)
    const { core, events, tidal } = coreWith(1e6, 4);
    report(core, { kind: 'ready', available: true });
    let snap = advance(core, 0.01 * TD, events);
    snap = advance(core, snap.t + 40 * TD, events);
    expect(events.some((x) => x.type === 'resolve-star')).toBe(true);
    expect(events.some((x) => x.type === 'capture' && x.bodyId === 'star')).toBe(false);
    expect(indexOfBody(snap, 'star')).toBeGreaterThanOrEqual(0);
    const waiting = extraOf(snap).resolving.find((r) => r.bodyId === 'star');
    expect(waiting).toBeDefined();
    // The seed state is from the moment of resolution, inside the watch radius and outside the horizon.
    expect(Math.hypot(...waiting!.pos)).toBeLessThan(WATCH_RADII * tidal * 1.01);
    expect(Math.hypot(...waiting!.pos)).toBeGreaterThan(2e6);
    // Refused: let go again, an ordinary point once more.
    report(core, { kind: 'refused', scene: extraOf(snap).scene, bodyId: 'star', reason: 'no room' });
    snap = advance(core, snap.t + 0.01 * TD, events);
    expect(extraOf(snap).resolving.length).toBe(0);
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

describe('a gas cloud thrown at a hole (backlog A12)', () => {
  it('is watched like a star and turned into gas when it comes within the watch radius', () => {
    // The throw tool's starting cloud (src/interact/kinds.ts DEFAULT_CLOUD): 1e-5 solar masses, 50 au, 1e4 K.
    const AU = 1.495978707e11 / SIM_LENGTH_M;
    const holeMass = 4.3e6;
    const cloud = { mass: 1e-5, radius: 50 * AU };
    const tidal = tidalRadius(holeMass, cloud.mass, cloud.radius);
    const s = parabolicApproach({ mass: holeMass, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, 3.3 * tidal, tidal / 2)!;
    const bodies: Body[] = [
      { kind: 'blackhole', id: 'hole', name: 'Hole', mass: holeMass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null },
      { kind: 'cloud', id: 'cloud', name: 'Gas cloud', mass: cloud.mass, radius: cloud.radius, pos: s.pos, vel: s.vel, temperature: 1e4 },
    ];
    const core = new SimCore({ systems });
    core.handle({ type: 'load', scene: { ...emptyScene('Test'), bodies } });
    report(core, { kind: 'ready', available: true });
    const events: SimEvent[] = [];
    const step = 0.002 * Math.sqrt(tidal ** 3 / holeMass);
    let snap = advance(core, step, events);
    for (let k = 0; k < 2000 && !events.some((e) => e.type === 'resolve-star'); k++) snap = advance(core, snap.t + step, events);
    const e = extraOf(snap).encounters.find((x) => x.bodyId === 'cloud')!;
    expect(e.fate).toBe('disrupted');
    expect(events.filter((x) => x.type === 'resolve-star' && x.bodyId === 'cloud').length).toBe(1);
    expect(ghostOf(snap, 'cloud')).toBe(true);
    expect(extraOf(snap).resolving.some((r) => r.bodyId === 'cloud')).toBe(true);
  });
});

describe('the hole\'s disk fed by the gas (Rev 2, backlog B4)', () => {
  it('appears on a hole without one while it swallows gas, follows the rate in Eddington units, and goes when the meal is over', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal);
    const holeIndex = (s: SimSnapshot) => indexOfBody(s, 'hole');
    expect(snap.meta[holeIndex(snap)]!.disk).toBeNull();
    // The smoothing time is one orbit at twice the closest approach (Bonnerot et al. 2016, eq. 12,
    // (1 + e) r_p, with e = 1): r = 2 r_t at beta = 1.
    const ring = 2 * tidal;
    const tau = 2 * Math.PI * Math.sqrt(ring ** 3 / 1e6);
    const edd = eddingtonAccretionRate(1e6, 0);
    const scene = extraOf(snap).scene;
    const step = tau / 20;
    // Fed at 50 times the Eddington rate for four smoothing times.
    for (let k = 0; k < 80; k++) {
      const r: TdePoolReport = { poolId: 'star', t: snap.t, accreted: [{ holeId: 'hole', mass: 50 * edd * step, angMom: [0, 0, 0] }], bound: 0.5, unbound: 0.4, com: [tidal, 0, 0], comVel: [0, 0, 0], retired: false, absorbed: [], condensed: null, coreMass: 0 };
      report(core, { kind: 'pools', scene, reports: [r] });
      snap = advance(core, snap.t + step, events);
    }
    const disk = snap.meta[holeIndex(snap)]!.disk!;
    expect(disk).not.toBeNull();
    // An exponential average after four of its times holds 1 - e^-4 = 0.98 of the rate; rewrites come in steps of 10 percent.
    expect(disk.mdot).toBeGreaterThan(50 * 0.98 / FEED_STEP);
    expect(disk.mdot).toBeLessThan(50 * FEED_STEP);
    // Rev 5 (orchestrator, from tde-tight-orbit): the fed disk ends inside the ring the gas settles
    // into at twice the geodesic periapsis (here the tidal radius to about 1e-4), at FED_DISK_RING_SHARE
    // of it, so that the ring and the disk inside it both show.
    expect(Math.abs(disk.outer / (FED_DISK_RING_SHARE * ring / 1e6) - 1)).toBeLessThan(1e-3);
    expect(disk.outer).toBeLessThan(ring / 1e6);
    expect(disk.displayKelvin).toBe(FED_DISK_KELVIN);
    // Nothing more is swallowed: the rate falls as e^(-t / tau) and the gained disk goes below FEED_OFF.
    for (let k = 0; k < 40 && snap.meta[holeIndex(snap)]!.disk !== null; k++) snap = advance(core, snap.t + tau / 2, events);
    expect(snap.meta[holeIndex(snap)]!.disk).toBeNull();
  });

  it('brightens a hole\'s own disk and gives it back unchanged afterwards', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    const own = { mdot: 0.1, outer: 30, displayKelvin: 5500 };
    core.handle({ type: 'editBody', id: 'hole', patch: { disk: own } });
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal);
    const tau = 2 * Math.PI * Math.sqrt((2 * tidal) ** 3 / 1e6);
    const edd = eddingtonAccretionRate(1e6, 0);
    const scene = extraOf(snap).scene;
    for (let k = 0; k < 60; k++) {
      const r: TdePoolReport = { poolId: 'star', t: snap.t, accreted: [{ holeId: 'hole', mass: 5 * edd * (tau / 20), angMom: [0, 0, 0] }], bound: 0.5, unbound: 0.4, com: [tidal, 0, 0], comVel: [0, 0, 0], retired: false, absorbed: [], condensed: null, coreMass: 0 };
      report(core, { kind: 'pools', scene, reports: [r] });
      snap = advance(core, snap.t + tau / 20, events);
    }
    const fed = snap.meta[indexOfBody(snap, 'hole')]!.disk!;
    expect(fed.mdot).toBeGreaterThan(4);
    expect(fed.outer).toBe(30);
    expect(fed.displayKelvin).toBe(5500);
    for (let k = 0; k < 40; k++) snap = advance(core, snap.t + tau / 2, events);
    expect(snap.meta[indexOfBody(snap, 'hole')]!.disk).toEqual(own);
  });
});

describe('the disk fed by gas with negative energy (Rev 5, review finding 4)', () => {
  it('counts the rest mass the hole swallowed, not its signed energy', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal);
    const tau = 2 * Math.PI * Math.sqrt((2 * tidal) ** 3 / 1e6);
    const edd = eddingtonAccretionRate(1e6, 0);
    const scene = extraOf(snap).scene;
    // Swallowed at 50 times the Eddington rate in rest mass, with energy at infinity below zero:
    // the disk is fed by the gas that falls in (rest mass), whatever the hole's mass does.
    for (let k = 0; k < 80; k++) {
      const rest = 50 * edd * (tau / 20);
      const r: TdePoolReport = { poolId: 'star', t: snap.t, accreted: [{ holeId: 'hole', mass: -0.4 * rest, angMom: [0, 0, 0], rest }], bound: 0.5, unbound: 0.4, com: [tidal, 0, 0], comVel: [0, 0, 0], retired: false, absorbed: [], condensed: null, coreMass: 0 };
      report(core, { kind: 'pools', scene, reports: [r] });
      snap = advance(core, snap.t + tau / 20, events);
    }
    const disk = snap.meta[indexOfBody(snap, 'hole')]!.disk;
    expect(disk).not.toBeNull();
    expect(disk!.mdot).toBeGreaterThan(50 * 0.98 / FEED_STEP);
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

describe('a star falling straight into Sagittarius A* (Rev 9, visitor QA)', () => {
  it('is swallowed whole, as the throw tool says: no gas, no disk, the core captures it', () => {
    // 4.3e6 solar masses: the Sun's tidal radius (about 18 M) is outside the horizon, so T21's fate
    // is `disrupted`; the orbit has no closest approach (beta infinite). Before Rev 9 the worker
    // turned it into gas, the gas fell in and the hole gained a disk at 100 Eddington rates.
    const { core, events, tidal } = coreWith(4.3e6, 0);
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal);
    const enc = extraOf(snap).encounters.find((e) => e.bodyId === 'star')!;
    expect(enc.fate).toBe('disrupted');
    expect(Number.isFinite(enc.beta)).toBe(false);
    expect(enc.state).toBe('swallowed');
    for (let k = 0; k < 400 && indexOfBody(snap, 'star') >= 0; k++) snap = advance(core, snap.t + 0.05 * TD, events);
    const types = events.map((e) => e.type);
    expect(types).toContain('swallowed-whole');
    expect(types).not.toContain('resolve-star');
    expect(types).toContain('capture');
    for (let k = 0; k < 20; k++) snap = advance(core, snap.t + 0.5 * TD, events);
    expect(snap.meta[indexOfBody(snap, 'hole')]!.disk).toBeNull();
  });
});

describe('the fed disk after the flare (Rev 9, visitor QA)', () => {
  it('fades back within a few orbits of the last gas, however large the burst', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal);
    const tau = 2 * Math.PI * Math.sqrt((2 * tidal) ** 3 / 1e6);
    const edd = eddingtonAccretionRate(1e6, 0);
    const scene = extraOf(snap).scene;
    // A burst at a hundred thousand Eddington rates for one orbit: the disk sits at the cap.
    for (let k = 0; k < 20; k++) {
      const r: TdePoolReport = { poolId: 'star', t: snap.t, accreted: [{ holeId: 'hole', mass: 1e5 * edd * (tau / 20), angMom: [0, 0, 0] }], bound: 0.5, unbound: 0.4, com: [tidal, 0, 0], comVel: [0, 0, 0], retired: false, absorbed: [], condensed: null, coreMass: 0 };
      report(core, { kind: 'pools', scene, reports: [r] });
      snap = advance(core, snap.t + tau / 20, events);
    }
    expect(snap.meta[indexOfBody(snap, 'hole')]!.disk!.mdot).toBe(100);
    // Then nothing: before Rev 9 the disk stayed at 100 for about ln(1e3) = 7 smoothing times and
    // was gone only after about 17. Now: below the cap within a quarter orbit, gone within seven
    // (ln(100 / FEED_OFF) = 10.4 falling times of half an orbit, then FEED_OFF_HOLD = 1 orbit held
    // below the floor so a lull between bursts of returning gas does not take it away).
    const end = snap.t;
    let below = Infinity;
    let gone = Infinity;
    for (let k = 0; k < 400 && gone === Infinity; k++) {
      snap = advance(core, snap.t + tau / 40, events);
      const disk = snap.meta[indexOfBody(snap, 'hole')]!.disk;
      if (below === Infinity && (disk === null || disk.mdot < 100)) below = snap.t - end;
      if (disk === null) gone = snap.t - end;
    }
    console.log(`fed disk: below the cap after ${(below / tau).toFixed(2)} orbits, gone after ${(gone / tau).toFixed(2)}`);
    expect(below).toBeLessThan(0.25 * tau);
    expect(gone).toBeLessThan(7 * tau);
    expect(gone).toBeGreaterThan(5 * tau);
  });
});

describe('the fed disk coming up (Rev 11, release-candidate test)', () => {
  it('fades in geometrically over FEED_RISE_SHARE of an orbit instead of switching on at the cap', () => {
    const { core, events, tidal } = coreWith(1e6, 1);
    report(core, { kind: 'ready', available: true });
    let snap = runToWatch(core, events, tidal);
    const tau = 2 * Math.PI * Math.sqrt((2 * tidal) ** 3 / 1e6);
    const edd = eddingtonAccretionRate(1e6, 0);
    const scene = extraOf(snap).scene;
    // A burst at a hundred thousand Eddington rates, the returning stream of tde-tight-orbit: the
    // smoothed rate reaches the cap at its first fold, a sixteenth of an orbit in.
    const step = tau / 200;
    const seen: { t: number; mdot: number }[] = [];
    for (let k = 0; k < 200; k++) {
      const r: TdePoolReport = { poolId: 'star', t: snap.t, accreted: [{ holeId: 'hole', mass: 1e5 * edd * step, angMom: [0, 0, 0] }], bound: 0.5, unbound: 0.4, com: [tidal, 0, 0], comVel: [0, 0, 0], retired: false, absorbed: [], condensed: null, coreMass: 0 };
      report(core, { kind: 'pools', scene, reports: [r] });
      snap = advance(core, snap.t + step, events);
      const disk = snap.meta[indexOfBody(snap, 'hole')]!.disk;
      if (disk) seen.push({ t: snap.t, mdot: disk.mdot });
    }
    expect(seen.length).toBeGreaterThan(0);
    const on = seen[0]!;
    console.log(`fed disk: first shown at ${on.mdot.toPrecision(3)} Eddington rates; ${new Set(seen.map((s) => s.mdot)).size} values on the way up`);
    // Before Rev 11 the first disk shown was at the cap (100).
    expect(on.mdot).toBeLessThanOrEqual(FEED_RISE_FROM * 1.0001);
    // It never steps down on the way up, and no step multiplies it by more than two ticks' worth of
    // the rise (a tick lands on the first advance after it is due, here up to a two-hundredth of an
    // orbit late): (100 / FEED_RISE_FROM)^(2 / FEED_RISE_TICKS).
    const most = Math.pow(100 / FEED_RISE_FROM, 2 / FEED_RISE_TICKS);
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]!.mdot).toBeGreaterThanOrEqual(seen[i - 1]!.mdot);
      expect(seen[i]!.mdot / seen[i - 1]!.mdot).toBeLessThan(most);
    }
    // Half-way through the rise it shows about the geometric mean of the start and the cap; after it, the cap, exactly.
    const mid = seen.find((s) => s.t >= on.t + 0.5 * FEED_RISE_SHARE * tau)!;
    const mean = Math.sqrt(FEED_RISE_FROM * 100);
    expect(mid.mdot).toBeGreaterThan(mean / 2);
    expect(mid.mdot).toBeLessThan(mean * 2);
    expect(seen[seen.length - 1]!.mdot).toBe(100);
    expect(seen.find((s) => s.mdot === 100)!.t - on.t).toBeLessThan(1.1 * FEED_RISE_SHARE * tau);
  });
});

describe('a star heavier than a tenth of the hole (Rev 7, visitor QA)', () => {
  it('is not turned into gas: the encounter says the bodies are comparable', () => {
    // An O-type star of 20 solar masses and about 7 solar radii thrown at a hole of 10: the hole
    // is not TIDAL_MASS_RATIO_MIN (10) times heavier, so the fixed-hole tidal radius does not apply.
    const holeMass = 10;
    const radius = 7 * SUN_RADIUS;
    const tidal = tidalRadius(holeMass, 20, radius);
    const bodies: Body[] = [
      { kind: 'blackhole', id: 'hole', name: 'Hole', mass: holeMass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null },
      { kind: 'star', id: 'star', name: 'Star', mass: 20, radius, pos: [2.5 * tidal, 0, 0], vel: [-0.002, 0.0005, 0], teff: 35000, polytrope: 3 },
    ];
    const core = new SimCore({ systems });
    core.handle({ type: 'load', scene: { ...emptyScene('Test'), bodies } });
    report(core, { kind: 'ready', available: true });
    const events: SimEvent[] = [];
    const snap = advance(core, 1, events);
    const enc = extraOf(snap).encounters.find((x) => x.bodyId === 'star');
    expect(enc).toBeDefined();
    expect(enc!.comparable).toBe(true);
    expect(enc!.state).toBe('passed');
    expect(enc!.fate).toBe('untouched');
    expect(events.some((x) => x.type === 'resolve-star')).toBe(false);
    expect(ghostOf(snap, 'star')).toBe(false);
    expect(extraOf(snap).resolving.length).toBe(0);
  });

  it('on a wide orbit that never comes within the tidal radius, is not said to be comparable (Rev 9, visitor QA 3)', () => {
    // Cygnus X-1's case: a companion of twice the hole's mass on a circular orbit inside the watch
    // radius. Before Rev 9 it was flagged, and the driver's notice ("if they meet, the hole sinks
    // into the star") covered the opening picture of a binary that never meets.
    const holeMass = 10;
    const radius = 7 * SUN_RADIUS;
    const tidal = tidalRadius(holeMass, 20, radius);
    const r = 2.5 * tidal;
    const v = Math.sqrt((holeMass + 20) / r);
    const bodies: Body[] = [
      { kind: 'blackhole', id: 'hole', name: 'Hole', mass: holeMass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null },
      { kind: 'star', id: 'star', name: 'Star', mass: 20, radius, pos: [r, 0, 0], vel: [-1e-6, v, 0], teff: 35000, polytrope: 3 },
    ];
    const core = new SimCore({ systems });
    core.handle({ type: 'load', scene: { ...emptyScene('Test'), bodies } });
    report(core, { kind: 'ready', available: true });
    const events: SimEvent[] = [];
    const snap = advance(core, 1, events);
    const enc = extraOf(snap).encounters.find((x) => x.bodyId === 'star');
    expect(enc).toBeDefined();
    expect(enc!.comparable).toBeUndefined();
    expect(enc!.state).toBe('passed');
    expect(events.some((x) => x.type === 'resolve-star')).toBe(false);
  });

  it('a Sun at a hole of exactly ten solar masses is still judged as a tidal encounter', () => {
    const { core, events, tidal } = coreWith(10, 1);
    report(core, { kind: 'ready', available: true });
    const snap = runToWatch(core, events, tidal, 0.01 * Math.sqrt(tidal ** 3 / 10));
    const enc = extraOf(snap).encounters[0]!;
    expect(enc.comparable).toBeUndefined();
    expect(enc.fate).not.toBe('untouched');
  });
});
describe('a star near two heavy bodies at once (Rev 8, final review finding 1)', () => {
  /**
   * A Sun inside the watch radius of a hole of a million solar masses, on its way to a pass at
   * beta = 2, with a hole of 5 solar masses a little way off, closing on it. The small hole is not
   * ten times the star (T21's TIDAL_MASS_RATIO_MIN), so its pass is 'comparable'; before Rev 8 that
   * watch took the star's only slot and the real disruption never fired, in one body order only.
   */
  function twoHoles(order: 'small-first' | 'big-first', second: { id: string; mass: number; offset: Vec3; relVel: Vec3 }): { core: SimCore; events: SimEvent[] } {
    const big = 1e6;
    const tidal = tidalRadius(big, 1, SUN_RADIUS);
    const s = parabolicApproach({ mass: big, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, 2.9 * tidal, tidal / 2)!;
    const hole = (id: string, mass: number, pos: Vec3, vel: Vec3): Body => ({ kind: 'blackhole', id, name: id, mass, pos, vel, chi: [0, 0, 0], disk: null });
    const a = hole('big', big, [0, 0, 0], [0, 0, 0]);
    const b = hole(second.id, second.mass, [s.pos[0] + second.offset[0], s.pos[1] + second.offset[1], s.pos[2] + second.offset[2]], [s.vel[0] + second.relVel[0], s.vel[1] + second.relVel[1], s.vel[2] + second.relVel[2]]);
    const star: Body = { kind: 'star', id: 'star', name: 'Star', mass: 1, radius: SUN_RADIUS, pos: s.pos, vel: s.vel, teff: 5772, polytrope: 1.5 };
    const bodies = order === 'small-first' ? [b, a, star] : [a, b, star];
    const core = new SimCore({ systems });
    core.handle({ type: 'load', scene: { ...emptyScene('Test'), bodies } });
    report(core, { kind: 'ready', available: true });
    return { core, events: [] };
  }

  for (const order of ['small-first', 'big-first'] as const) {
    it(`is torn apart by the massive hole whatever the comparable one does (${order})`, () => {
      // 1e6 Msun away from the star and closing at 1e-4 c: well inside the small hole's watch radius.
      const { core, events } = twoHoles(order, { id: 'small', mass: 5, offset: [1e6, 0, 0], relVel: [-1e-4, 0, 0] });
      let snap = advance(core, 1, events);
      for (let k = 0; k < 50 && !events.some((e) => e.type === 'resolve-star'); k++) snap = advance(core, snap.t + 0.01 * TD, events);
      const resolves = events.filter((e) => e.type === 'resolve-star');
      expect(resolves.length).toBe(1);
      expect(resolves[0]!.type === 'resolve-star' && resolves[0]!.anchorId).toBe('big');
      const list = extraOf(snap).encounters.filter((e) => e.bodyId === 'star');
      // Both passes are listed, the one that acted first.
      expect(list.map((e) => e.heavyId)).toEqual(['big', 'small']);
      expect(list[0]!.state).toBe('resolved');
      expect(list[1]!.comparable).toBe(true);
    });
  }

  it('picks the same hole in either body order when two would both tear the star apart', () => {
    // A second hole of two million solar masses, 2 r_t(1e6) ahead of the star across its path:
    // both passes disrupt; the choice is by fate, then depth, then id, never by array order.
    // Rev 10: the second hole now moves past the star (about a parabolic pass at half its tidal
    // radius). Until then it moved with the star, so the star fell straight into it: a plunge,
    // swallowed whole, and this test passed with `swallowed-whole` and `resolve-star` for the same
    // star in the same step, the defect of the final review's finding 1.
    const anchors: string[] = [];
    for (const order of ['small-first', 'big-first'] as const) {
      const tidal = tidalRadius(1e6, 1, SUN_RADIUS);
      const { core, events } = twoHoles(order, { id: 'other', mass: 2e6, offset: [-1.5 * tidal, 1.5 * tidal, 0], relVel: [0.04, -0.196, 0] });
      const snap = advance(core, 1, events);
      const resolves = events.filter((e) => e.type === 'resolve-star');
      expect(resolves.length).toBe(1);
      const list = extraOf(snap).encounters.filter((e) => e.bodyId === 'star');
      expect(list.length).toBe(2);
      // Both are real disruptions (not a plunge, Rev 10), so the two compete.
      for (const e of list) expect(['partial', 'disrupted']).toContain(e.fate);
      for (const e of list) expect(e.periapsis).toBeGreaterThan(0);
      expect(events.some((e) => e.type === 'swallowed-whole')).toBe(false);
      expect(list.filter((e) => e.state === 'resolved').length).toBe(1);
      anchors.push(resolves[0]!.type === 'resolve-star' ? resolves[0]!.anchorId : '');
    }
    expect(anchors[0]).toBe(anchors[1]);
  });

  it('is either swallowed or turned into gas in a step, never both, in either body order (Rev 10, final review finding 1)', () => {
    // A second hole of 1e5 solar masses falling straight at the star from 3e7 M_sun away (inside
    // its watch radius, three of its tidal radii, about 6.6e7): a plunge, so swallowed whole. The
    // massive hole's pass at beta = 2 would tear the star apart in the same step. Before Rev 10 the
    // reply carried `swallowed-whole` for the one and `resolve-star` for the other, both at t = 1.
    const outcomes: string[] = [];
    for (const order of ['small-first', 'big-first'] as const) {
      const d = 3e7;
      const { core, events } = twoHoles(order, { id: 'plunge', mass: 1e5, offset: [d, 0, 0], relVel: [-0.01, 0, 0] });
      const snap = advance(core, 1, events);
      const acted = events.filter((e) => (e.type === 'resolve-star' || e.type === 'swallowed-whole') && e.bodyId === 'star');
      expect(acted.length).toBe(1);
      const list = extraOf(snap).encounters.filter((e) => e.bodyId === 'star');
      expect(list.length).toBe(2);
      // Both passes were decided in this step, and would each have acted on the star.
      const plunge = list.find((e) => e.heavyId === 'plunge')!;
      expect(Number.isFinite(plunge.beta)).toBe(false);
      expect(list.find((e) => e.heavyId === 'big')!.fate).toBe('disrupted');
      expect(list.filter((e) => e.state === 'resolved' || e.state === 'swallowed').length).toBe(1);
      const e = acted[0]!;
      outcomes.push(`${e.type}:${e.type === 'swallowed-whole' ? e.holeId : e.type === 'resolve-star' ? e.anchorId : ''}`);
      expect(ghostOf(snap, 'star')).toBe(e.type === 'resolve-star');
    }
    // The swallow is chosen, in either order.
    expect(outcomes).toEqual(['swallowed-whole:plunge', 'swallowed-whole:plunge']);
  });
});
