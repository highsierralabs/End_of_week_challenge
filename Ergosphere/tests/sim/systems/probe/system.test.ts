// The probe system inside the simulation core, in Node (plan T19's checks): clocks against
// their closed forms, the fall through a horizon to the end of the ride, conserved constants
// with the engine off, the engine against special relativity, the autopilot and the read-out.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../../src/contracts/math';
import { emptyScene, type BlackHoleBody, type Body, type ProbeBody, type Scene } from '../../../../src/contracts/scene';
import { OFF_POS, OFF_TAU, OFF_VEL, indexOfBody, numOf, vecOf, type SimEvent, type SimSnapshot } from '../../../../src/contracts/sim';
import { circularOrbit, circularOrbitState, constantsOfMotion, iscoRadius, kerrHole, momentumFromVelocity } from '../../../../src/physics/kerr/index';
import { hoverGravity } from '../../../../src/physics/probe/frame';
import { SimCore } from '../../../../src/sim/core/core';
import { END_RADIUS_M, endRadius, systems } from '../../../../src/sim/systems/probe/system';
import { PROBE_SYSTEM_ID, probeExtraOf, type ProbeReadout, type ProbeReport } from '../../../../src/sim/systems/probe/types';
import { radialInfall } from '../../../physics/probe/states';

const hole = (mass: number, chi = 0, id = 'hole'): BlackHoleBody => ({ kind: 'blackhole', id, name: id, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, chi], disk: null });
const probe = (id: string, pos: Vec3, vel: Vec3, piloted = true): ProbeBody => ({ kind: 'probe', id, name: id, mass: 0, pos, vel, tau: 0, piloted });
const sceneOf = (bodies: readonly Body[]): Scene => ({ ...emptyScene('Test'), bodies });

function coreWith(bodies: readonly Body[]): SimCore {
  const core = new SimCore({ systems });
  core.handle({ type: 'load', scene: sceneOf(bodies) });
  return core;
}
const run = (core: SimCore, until: number): SimSnapshot => core.handle({ type: 'advance', until, budgetMs: Infinity }) as SimSnapshot;
const report = (core: SimCore, payload: ProbeReport): void => { core.handle({ type: 'report', system: PROBE_SYSTEM_ID, payload }); };
const shipOf = (snap: SimSnapshot): ProbeReadout => {
  const ship = probeExtraOf(snap.extras)?.ship;
  if (!ship) throw new Error('no ship in the snapshot');
  return ship;
};
const finiteState = (snap: SimSnapshot): boolean => snap.state.every((x) => Number.isFinite(x));

describe('clocks', () => {
  it('on a circular orbit without spin the ship\'s clock runs at sqrt(1 - 3M/r)', () => {
    // u^t = 1 / sqrt(1 - 3M/r) (Bardeen, Press and Teukolsky 1972, ApJ 178, 347, eqs 2.12 and 2.16 at a = 0).
    const M = 10;
    for (const rM of [6, 10, 30]) {
      const h = kerrHole(M, 0);
      const { pos, vel } = circularOrbitState(rM * M, h, 1);
      const core = coreWith([hole(M), probe('ship', pos, vel)]);
      const period = (2 * Math.PI) / Math.abs(circularOrbit(rM * M, h, 1).omega);
      let snap = run(core, 0.4 * period);
      snap = run(core, 3 * period);
      const tau = numOf(snap, indexOfBody(snap, 'ship'), OFF_TAU);
      expect(tau / snap.t / Math.sqrt(1 - 3 / rM)).toBeCloseTo(1, 11);
      expect(shipOf(snap).rate).toBeCloseTo(Math.sqrt(1 - 3 / rM), 11);
      expect(shipOf(snap).tau).toBe(tau);
      console.log(`circular orbit at ${rM} M: tau / t = ${(tau / snap.t).toFixed(13)} against sqrt(1 - 3M/r) = ${Math.sqrt(1 - 3 / rM).toFixed(13)}`);
    }
  });

  it('at the innermost stable orbit of a spin-0.998 hole it runs at T02\'s 1 / u^t', () => {
    const h = kerrHole(4, 0.998);
    const r = iscoRadius(h, 1);
    const { pos, vel } = circularOrbitState(r, h, 1);
    const core = coreWith([hole(4, 0.998), probe('ship', pos, vel)]);
    // A third of a turn: the orbit is only marginally stable, so rounding grows along it.
    const snap = run(core, (2 * Math.PI) / Math.abs(circularOrbit(r, h, 1).omega) / 3);
    expect(numOf(snap, indexOfBody(snap, 'ship'), OFF_TAU) / snap.t / (1 / circularOrbit(r, h, 1).ut)).toBeCloseTo(1, 7);
  });

  it('held still without spin it runs at sqrt(1 - 2M/r), and the ship weighs M / (r^2 sqrt(1 - 2M/r))', () => {
    // The static observer of Schwarzschild: dtau/dt = sqrt(1 - 2M/r) (Misner, Thorne and Wheeler 1973, eq 31.1).
    const M = 5;
    const r = 8 * M;
    const core = coreWith([hole(M), probe('ship', [0, r, 0], [0, 0, 0])]);
    report(core, { type: 'hold', on: true });
    let snap = run(core, 300);
    snap = run(core, 5000);
    const i = indexOfBody(snap, 'ship');
    const pos = vecOf(snap, i, OFF_POS);
    expect(Math.hypot(...pos) / r).toBeCloseTo(1, 12);
    expect(Math.hypot(...vecOf(snap, i, OFF_VEL))).toBeLessThan(1e-12);
    expect(numOf(snap, i, OFF_TAU) / snap.t / Math.sqrt(1 - 2 / 8)).toBeCloseTo(1, 11);
    const ship = shipOf(snap);
    expect(ship.hold).toBe(true);
    expect(ship.thrust / (M / (r * r * Math.sqrt(1 - 2 / 8)))).toBeCloseTo(1, 9);
    expect(ship.hoverGravity).toBeCloseTo(hoverGravity(0, r, 0, M, 0), 14);
    // Delta-v used while hovering: the weight times the ship's own time.
    expect(ship.deltaV / (ship.thrust * ship.tau)).toBeCloseTo(1, 6);
  });

  it('keeps every probe\'s clock and nobody else\'s; far from everything a clock at rest keeps the distant time', () => {
    const M = 1;
    const core = coreWith([hole(M), probe('ship', [0, 20, 0], [0.2, 0, 0]), probe('far', [1e12, 0, 0], [0, 0, 0], false), probe('fast', [-1e12, 0, 0], [0, 0.6, 0], false)]);
    const snap = run(core, 50);
    expect(numOf(snap, indexOfBody(snap, 'hole'), OFF_TAU)).toBe(0);
    expect(numOf(snap, indexOfBody(snap, 'far'), OFF_TAU) / 50).toBeCloseTo(1, 11);
    // Time dilation of special relativity: sqrt(1 - v^2) = 0.8 at 0.6 c (Einstein 1905, section 4).
    expect(numOf(snap, indexOfBody(snap, 'fast'), OFF_TAU) / 50).toBeCloseTo(0.8, 11);
    expect(numOf(snap, indexOfBody(snap, 'ship'), OFF_TAU)).toBeLessThan(50);
  });

  it('a ship launched in the middle of a scene starts the distant clock with its own, and so does one launched again under the same id', () => {
    const M = 10;
    const h = kerrHole(M, 0);
    const rM = 30;
    const { pos, vel } = circularOrbitState(rM * M, h, 1);
    const core = coreWith([hole(M)]);
    run(core, 5000);
    for (const start of [5000, 9000]) {
      core.handle({ type: 'addBody', body: probe('ship', pos, vel) });
      let snap = run(core, start);
      expect(shipOf(snap).far).toBe(0);
      expect(shipOf(snap).tau).toBe(0);
      snap = run(core, start + 2000);
      const ship = shipOf(snap);
      expect(ship.t).toBeCloseTo(start + 2000, 9);
      expect(ship.far).toBeCloseTo(2000, 9);
      // The ratio of the two clocks is the clock rate on a circular orbit, sqrt(1 - 3M/r)
      // (Bardeen, Press and Teukolsky 1972, eqs 2.12 and 2.16 at a = 0).
      expect(ship.tau / ship.far / Math.sqrt(1 - 3 / rM)).toBeCloseTo(1, 10);
      core.handle({ type: 'removeBody', id: 'ship' });
      snap = run(core, start + 4000);
      expect(probeExtraOf(snap.extras)?.ship ?? null).toBeNull();
    }
  });
});

describe('falling in', () => {
  it('from rest far away: the ship\'s clock follows (2/3)(r0^(3/2) - r^(3/2)) / sqrt(2M) through the horizon to the end', () => {
    // dr/dtau = -sqrt(2M/r) at energy 1 (Misner, Thorne and Wheeler 1973, section 25.5); from the
    // horizon to the centre that is (4/3) M.
    const M = 10;
    const r0 = 12 * M;
    const start = radialInfall(r0, M);
    const core = coreWith([hole(M), probe('ship', start.x, start.v), probe('drone', [0, 6 * M, 0], [0, 0, 0], false)]);
    const analytic = (r: number): number => ((2 / 3) * (r0 ** 1.5 - r ** 1.5)) / Math.sqrt(2 * M);
    const events: SimEvent[] = [];
    let worst = 0;
    let sawInside = false;
    let lastInside: ProbeReadout | null = null;
    let snap = run(core, 0);
    for (let k = 1; k <= 4000 && probeExtraOf(snap.extras)?.ship; k++) {
      snap = run(core, k * 0.25);
      events.push(...snap.events);
      expect(finiteState(snap)).toBe(true);
      const ship = probeExtraOf(snap.extras)?.ship;
      if (!ship) break;
      const r = Math.hypot(...vecOf(snap, indexOfBody(snap, 'ship'), OFF_POS));
      worst = Math.max(worst, Math.abs(ship.tau - analytic(r)) / analytic(Math.min(r, r0 - 1e-3)));
      expect(ship.radius).toBeCloseTo(r, 9);
      if (ship.inside) {
        sawInside = true;
        lastInside = ship;
        expect(r).toBeLessThan(2 * M);
        expect(ship.orbit?.kind).toBe('inside');
        // The countdown: what is left on this path to the end radius.
        expect(ship.remaining! / (analytic(END_RADIUS_M * M) - analytic(r))).toBeCloseTo(1, 6);
      } else {
        expect(ship.orbit?.kind).toBe('plunging');
        expect(ship.toHorizon! / (analytic(2 * M) - analytic(r))).toBeCloseTo(1, 6);
      }
      // Tides of a radial fall: 2M/r^3 and M/r^3 (Misner, Thorne and Wheeler 1973, eq 31.6 and section 32.6).
      expect(ship.stretch / ((2 * M) / r ** 3)).toBeCloseTo(1, 6);
      expect(ship.squeeze / (M / r ** 3)).toBeCloseTo(1, 6);
    }
    expect(worst).toBeLessThan(1e-10);
    expect(sawInside).toBe(true);
    expect(lastInside!.rate).toBeGreaterThan(0);
    // The piloted probe is not swallowed at the horizon; the drone that fell from rest is.
    expect(events.filter((e) => e.type === 'capture').map((e) => (e.type === 'capture' ? e.bodyId : ''))).toEqual(['drone']);
    const lostEvents = events.filter((e) => e.type === 'probe-lost');
    expect(lostEvents).toHaveLength(1);
    const lost = probeExtraOf(snap.extras)!.lost!;
    expect(lost.id).toBe('ship');
    expect(lost.holeId).toBe('hole');
    expect(indexOfBody(snap, 'ship')).toBe(-1);
    // From the horizon to the end of the ride: between the time to the end radius and the full (4/3) M.
    const inside = lost.tau - analytic(2 * M);
    expect(inside).toBeGreaterThan(analytic(END_RADIUS_M * M) - analytic(2 * M) - 1e-9);
    expect(inside).toBeLessThan((4 / 3) * M);
    expect(inside / ((4 / 3) * M)).toBeGreaterThan(0.995);
    console.log(`radial fall: worst clock error ${worst.toExponential(2)}; horizon to the end ${(inside / M).toFixed(6)} M against (4/3) M = ${(4 / 3).toFixed(6)} M`);
    // The world goes on without it.
    const after = run(core, snap.t + 100);
    expect(finiteState(after)).toBe(true);
    expect(probeExtraOf(after.extras)).toEqual({ ship: null, lost });
  });

  it('a spinning hole: the ride ends just outside the inner horizon, with nothing but numbers on the way', () => {
    const M = 3;
    const h = kerrHole(M, 0.9);
    expect(endRadius(h)).toBeCloseTo(1.02 * (M - Math.sqrt(M * M - h.a * h.a)), 12);
    expect(endRadius(kerrHole(M, 0))).toBe(END_RADIUS_M * M);
    const core = coreWith([hole(M, 0.9), probe('ship', [6 * M, 0, 2 * M], [-0.2, 0.1, 0])]);
    let snap = run(core, 0);
    const events: SimEvent[] = [];
    for (let k = 1; k <= 3000 && probeExtraOf(snap.extras)?.ship; k++) {
      snap = run(core, k * 0.1);
      events.push(...snap.events);
      expect(finiteState(snap)).toBe(true);
      const ship = probeExtraOf(snap.extras)?.ship;
      if (ship) for (const value of Object.values(ship)) if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
    }
    expect(events.filter((e) => e.type === 'probe-lost')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'capture')).toHaveLength(0);
    expect(probeExtraOf(snap.extras)!.lost!.tauAtHorizon).not.toBeNull();
  });
});

describe('engines off', () => {
  it('the path keeps T02\'s constants of motion to 1e-9 over 100 orbits', () => {
    const M = 2;
    const h = kerrHole(M, 0.9);
    // A tilted, eccentric orbit between about 8 M and 15 M.
    const x: Vec3 = [20, 0, 6];
    const v: Vec3 = [0.02, 0.25, 0.06];
    const core = coreWith([hole(M, 0.9), probe('ship', x, v)]);
    const constants = (snap: SimSnapshot) => {
      const i = indexOfBody(snap, 'ship');
      const pos = vecOf(snap, i, OFF_POS);
      return constantsOfMotion(pos, momentumFromVelocity(pos, vecOf(snap, i, OFF_VEL), h), h);
    };
    let snap = run(core, 0);
    const c0 = constants(snap);
    const orbit = shipOf(snap).orbit!;
    expect(orbit.kind).toBe('bound');
    // Kepler's period at the mean radius, to count orbits by.
    const mean = 0.5 * (orbit.periapsis! + orbit.apoapsis!);
    const period = 2 * Math.PI * Math.sqrt(mean ** 3 / M);
    let worst = 0;
    for (let k = 1; k <= 100; k++) {
      snap = run(core, k * period);
      const c = constants(snap);
      worst = Math.max(worst, Math.abs(c.energy - c0.energy) / c0.energy, Math.abs(c.lz - c0.lz) / Math.abs(c0.lz), Math.abs(c.carter - c0.carter) / c0.carter);
      const ship = shipOf(snap);
      expect(ship.thrust).toBe(0);
      expect(ship.deltaV).toBe(0);
      // The read-out's turning points do not wander either.
      expect(ship.orbit!.periapsis! / orbit.periapsis!).toBeCloseTo(1, 7);
    }
    expect(worst).toBeLessThan(1e-9);
    console.log(`engines off, 100 orbits at spin 0.9: worst relative drift of E, L_z, Q = ${worst.toExponential(2)}`);
  });
});

describe('the engine', () => {
  it('far from any mass, a steady push changes speed as special relativity says', () => {
    // Hyperbolic motion from rest with proper acceleration a: v = tanh(a tau) and
    // t = sinh(a tau) / a (Misner, Thorne and Wheeler 1973, eq 6.4).
    const a = 1e-3;
    const core = coreWith([probe('ship', [0, 0, 0], [0, 0, 0])]);
    core.handle({ type: 'thrust', id: 'ship', accel: [a, 0, 0] });
    let snap = run(core, 100);
    for (const t of [500, 1500, 4000]) {
      snap = run(core, t);
      const i = indexOfBody(snap, 'ship');
      const tau = numOf(snap, i, OFF_TAU);
      const speed = Math.hypot(...vecOf(snap, i, OFF_VEL));
      expect(speed).toBeCloseTo(Math.tanh(a * tau), 11);
      expect(Math.sinh(a * tau) / a / t).toBeCloseTo(1, 11);
      const ship = shipOf(snap);
      expect(ship.thrust).toBe(a);
      expect(ship.deltaV).toBeCloseTo(a * tau, 12);
      expect(ship.speed).toBeCloseTo(speed, 12);
      expect(ship.holeId).toBeNull();
    }
    console.log(`push of ${a} for t = 4000: speed ${Math.hypot(...vecOf(snap, 0, OFF_VEL)).toFixed(12)} against tanh(a tau) = ${Math.tanh(a * numOf(snap, 0, OFF_TAU)).toFixed(12)}`);
    // Engines off: the speed stays.
    core.handle({ type: 'thrust', id: 'ship', accel: [0, 0, 0] });
    const speed = Math.hypot(...vecOf(snap, 0, OFF_VEL));
    snap = run(core, 5000);
    expect(Math.hypot(...vecOf(snap, 0, OFF_VEL))).toBe(speed);
    expect(shipOf(snap).thrust).toBe(0);
  });

  it('pushes along the orbital frame: prograde raises the far side, up tilts the plane', () => {
    const M = 1;
    const h = kerrHole(M, 0);
    const { pos, vel } = circularOrbitState(20, h, 1);
    const g = M / 400;
    const pro = coreWith([hole(M), probe('ship', pos, vel)]);
    pro.handle({ type: 'thrust', id: 'ship', accel: [0.05 * g, 0, 0] });
    let snap = run(pro, 100);
    expect(shipOf(snap).orbit!.apoapsis!).toBeGreaterThan(20.5);
    expect(shipOf(snap).orbit!.energy).toBeGreaterThan(circularOrbit(20, h, 1).energy);
    expect(vecOf(snap, indexOfBody(snap, 'ship'), OFF_POS)[2]).toBe(0);
    const up = coreWith([hole(M), probe('ship', pos, vel)]);
    up.handle({ type: 'thrust', id: 'ship', accel: [0, 0, 0.05 * g] });
    snap = run(up, 100);
    expect(vecOf(snap, indexOfBody(snap, 'ship'), OFF_POS)[2]).toBeGreaterThan(0.1);
    // Left on an anticlockwise circular orbit is towards the hole.
    const left = coreWith([hole(M), probe('ship', pos, vel)]);
    left.handle({ type: 'thrust', id: 'ship', accel: [0, 0.05 * g, 0] });
    snap = run(left, 30);
    expect(shipOf(snap).radius).toBeLessThan(20);
  });

  it('stays something the integrator can follow where the orbital frame has no natural meaning', () => {
    // Counted with a clock that advances a millisecond per reading and a budget: an engine whose
    // direction chattered would use the budget up and report 'cpu' (the first version did, with
    // steps of a billionth of a time unit).
    const cases: { name: string; vel: Vec3; accel: Vec3; push?: boolean }[] = [
      { name: 'released from rest, pushing up', vel: [0, 0, 0], accel: [3e-6, 0, 4e-6] },
      { name: 'falling, braking five times harder than gravity pulls', vel: [0, -0.05, 0], accel: [-2e-3, 0, 0] },
      { name: 'rising straight up through its highest point, pushing left', vel: [0, 0.01, 0], accel: [0, 1e-4, 0] },
      { name: 'a fixed push from rest', vel: [0, 0, 0], accel: [1e-4, 2e-4, 0], push: true },
    ];
    for (const c of cases) {
      let ticks = 0;
      const core = new SimCore({ systems, now: () => ticks++ });
      core.handle({ type: 'load', scene: sceneOf([hole(1), probe('ship', [0, 50, 0], c.vel)]) });
      if (c.push) report(core, { type: 'push', accel: c.accel });
      else core.handle({ type: 'thrust', id: 'ship', accel: c.accel });
      let steps = 0;
      let snap = core.handle({ type: 'advance', until: 0, budgetMs: 1 }) as SimSnapshot;
      for (let k = 1; k <= 20; k++) {
        snap = core.handle({ type: 'advance', until: k * 10, budgetMs: 4000 }) as SimSnapshot;
        steps += snap.diag.steps;
        expect(snap.limiter, c.name).toBe('none');
      }
      expect(snap.t).toBe(200);
      expect(steps, c.name).toBeLessThan(2500);
      expect(finiteState(snap)).toBe(true);
      console.log(`${c.name}: ${steps} steps to t = 200`);
    }
    // The braking burn ends by itself when the ship has stopped; the ship then falls freely.
    const core = coreWith([hole(1), probe('ship', [0, 50, 0], [0, -0.05, 0])]);
    core.handle({ type: 'thrust', id: 'ship', accel: [-2e-3, 0, 0] });
    const events: SimEvent[] = [];
    let snap = run(core, 0);
    let stoppedAt = NaN;
    for (let k = 1; k <= 100; k++) {
      snap = run(core, k);
      events.push(...snap.events);
      if (Number.isNaN(stoppedAt) && shipOf(snap).thrust === 0) stoppedAt = snap.t;
    }
    // It was falling at 0.05 and braking at 2e-3 less gravity's 4e-4: about 30 time units to stop.
    expect(stoppedAt).toBeGreaterThan(25);
    expect(stoppedAt).toBeLessThan(40);
    expect(events.filter((e) => e.type === 'refused').map((e) => (e.type === 'refused' ? e.reason : ''))).toEqual(['The ship has stopped, so the retrograde burn is over.']);
    const vy = vecOf(snap, indexOfBody(snap, 'ship'), OFF_VEL)[1];
    expect(vy).toBeLessThan(0);
    expect(shipOf(snap).orbit!.kind).toBe('plunging');
  });

  it('a fixed push keeps its direction in the scene while the orbit turns', () => {
    // Along the motion a steady push adds rapidity at the rate a per unit of the ship's own time
    // (Misner, Thorne and Wheeler 1973, section 6.2): atanh(v) = atanh(v0) + a tau.
    const along = coreWith([probe('ship', [0, 0, 0], [0, 0.5, 0])]);
    report(along, { type: 'push', accel: [0, 1e-3, 0] });
    let snap = run(along, 300);
    expect(Math.atanh(vecOf(snap, 0, OFF_VEL)[1])).toBeCloseTo(Math.atanh(0.5) + 1e-3 * shipOf(snap).tau, 11);
    expect(vecOf(snap, 0, OFF_VEL)[0]).toBe(0);
    expect(shipOf(snap).thrust).toBe(1e-3);
    // Across a circular orbit the direction stays the scene's x: after half a turn it has pushed
    // the ship both ways along its path and never out of the plane.
    const h = kerrHole(1, 0);
    const { pos, vel } = circularOrbitState(30, h, 1);
    const round = coreWith([hole(1), probe('ship', pos, vel)]);
    report(round, { type: 'push', accel: [1e-6, 0, 0] });
    snap = run(round, 500);
    const i = indexOfBody(snap, 'ship');
    expect(vecOf(snap, i, OFF_POS)[2]).toBe(0);
    expect(shipOf(snap).deltaV).toBeCloseTo(1e-6 * shipOf(snap).tau, 12);
    report(round, { type: 'push', accel: [0, 0, 0] });
    expect(shipOf(run(round, 501)).thrust).toBe(0);
  });

  it('is capped by the limit, and refuses what is not a probe or not three numbers', () => {
    const core = coreWith([hole(1), probe('ship', [0, 50, 0], [0, 0, 0])]);
    report(core, { type: 'limit', accel: 1e-6 });
    core.handle({ type: 'thrust', id: 'ship', accel: [3e-6, 0, 4e-6] });
    let snap = run(core, 10);
    expect(shipOf(snap).thrust).toBe(1e-6);
    expect(shipOf(snap).limit).toBe(1e-6);
    report(core, { type: 'limit', accel: null });
    snap = run(core, 20);
    expect(shipOf(snap).thrust).toBeCloseTo(5e-6, 18);
    expect(shipOf(snap).limit).toBeNull();
    core.handle({ type: 'thrust', id: 'hole', accel: [1, 0, 0] });
    core.handle({ type: 'thrust', id: 'ship', accel: [NaN, 0, 0] as unknown as Vec3 });
    snap = run(core, 21);
    expect(snap.events.filter((e) => e.type === 'refused')).toHaveLength(2);
    expect(finiteState(snap)).toBe(true);
  });
});

describe('the autopilot', () => {
  it('circularize: one burn, and the path turns nowhere', () => {
    const core = coreWith([hole(2, 0.5), probe('ship', [30, 0, 0], [-0.05, 0.1, 0])]);
    report(core, { type: 'burn', burn: 'circularize' });
    let snap = run(core, 1);
    const ship = shipOf(snap);
    expect(ship.orbit!.kind).toBe('bound');
    expect(ship.orbit!.apoapsis! / ship.orbit!.periapsis!).toBeCloseTo(1, 4);
    expect(ship.deltaV).toBeGreaterThan(0);
    snap = run(core, 3000);
    expect(shipOf(snap).radius / ship.radius).toBeCloseTo(1, 6);
    expect(shipOf(snap).deltaV).toBe(ship.deltaV);
  });

  it('periapsis and stop burns do what they say; impossible ones are refused with a sentence', () => {
    const h = kerrHole(1, 0);
    const { pos, vel } = circularOrbitState(40, h, 1);
    const core = coreWith([hole(1), probe('ship', pos, vel)]);
    report(core, { type: 'burn', burn: 'periapsis', periapsis: 10 });
    let snap = run(core, 1);
    expect(shipOf(snap).orbit!.periapsis!).toBeCloseTo(10, 4);
    report(core, { type: 'burn', burn: 'stop' });
    snap = run(core, 1);
    expect(shipOf(snap).orbit!.kind).toBe('plunging');
    report(core, { type: 'burn', burn: 'periapsis', periapsis: 1e6 });
    snap = run(core, 2);
    const refused = snap.events.filter((e) => e.type === 'refused');
    expect(refused).toHaveLength(1);
    expect(refused[0]!.type === 'refused' && refused[0]!.reason).toMatch(/closest approach/);
  });

  it('hold: lets go by itself where nothing can hold still, and is refused inside the horizon', () => {
    const core = coreWith([hole(1), probe('ship', [0, 2.3, 0], [0, 0, 0])]);
    report(core, { type: 'limit', accel: 0.5 * hoverGravity(0, 2.3, 0, 1, 0) });
    report(core, { type: 'hold', on: true });
    // With half the thrust it needs the ship sinks; near the horizon the hold lets go.
    let snap = run(core, 0);
    const events: SimEvent[] = [];
    for (let k = 1; k <= 400 && probeExtraOf(snap.extras)?.ship?.hold; k++) {
      snap = run(core, k * 0.2);
      events.push(...snap.events);
    }
    expect(shipOf(snap).hold).toBe(false);
    expect(shipOf(snap).radius).toBeLessThan(2.3);
    expect(events.filter((e) => e.type === 'refused')).toHaveLength(1);
    for (let k = 0; k < 200 && !shipOf(snap).inside; k++) snap = run(core, snap.t + 0.2);
    expect(shipOf(snap).inside).toBe(true);
    report(core, { type: 'hold', on: true });
    report(core, { type: 'burn', burn: 'circularize' });
    snap = run(core, snap.t + 0.01);
    expect(snap.events.filter((e) => e.type === 'refused')).toHaveLength(2);
    expect(shipOf(snap).hold).toBe(false);
  });
});

describe('the read-out', () => {
  it('is plain data that survives a structured clone, with null for what does not exist', () => {
    const core = coreWith([hole(1, 0.9), probe('ship', [1.9, 0.9, 0], [0, 0.3, 0])]);
    const snap = run(core, 0.01);
    const extra = probeExtraOf(snap.extras)!;
    expect(structuredClone(extra)).toEqual(extra);
    expect(JSON.parse(JSON.stringify(extra))).toEqual(extra);
    // Inside the ergosphere nothing hovers.
    expect(extra.ship!.hoverGravity).toBeNull();
    expect(extra.ship!.inside).toBe(false);
    expect(extra.lost).toBeNull();
    expect(probeExtraOf({})).toBeNull();
    expect(probeExtraOf({ probe: 3 })).toBeNull();
  });

  it('with no black hole: Newtonian tides and the pull of the nearest body', () => {
    const sun: Body = { kind: 'star', id: 'sun', name: 'Sun', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0], radius: 4.7e5, teff: 5772, polytrope: 3 };
    const d = 1e8;
    const core = coreWith([sun, probe('ship', [d, 0, 0], [0, Math.sqrt(1 / d), 0])]);
    const snap = run(core, 1e6);
    const ship = shipOf(snap);
    expect(ship.holeId).toBeNull();
    expect(ship.primaryId).toBe('sun');
    expect(ship.localGravity / (1 / d ** 2)).toBeCloseTo(1, 6);
    expect(ship.stretch / (2 / d ** 3)).toBeCloseTo(1, 6);
    // dtau/dt = sqrt(1 + 2 Phi - v^2) = sqrt(1 - 3 m/d) on a circular orbit, to first order.
    expect(1 - ship.rate).toBeCloseTo(1.5 / d, 14);
    expect(ship.orbit).toBeNull();
    // And the autopilot circularizes round it.
    report(core, { type: 'burn', burn: 'stop' });
    report(core, { type: 'burn', burn: 'circularize' });
    const after = run(core, 1e6 + 1);
    expect(Math.hypot(...vecOf(after, indexOfBody(after, 'ship'), OFF_VEL)) / Math.sqrt(1 / d)).toBeCloseTo(1, 6);
  });

  it('follows an edit of the hole made while paused: position, velocity and spin direction (Rev 2)', () => {
    // Codex review repro: probe at x = 20, the unit hole moved from x = 0 to x = 10 while paused;
    // the clock rate updated but the radius stayed at 20 M (it should be 10 M). The read-out's
    // cache was keyed on the probe's absolute state, which the edit did not change.
    const core = coreWith([hole(1, 0.5), probe('ship', [20, 0, 0], [0, 0.2, 0])]);
    let snap = run(core, 0);
    expect(shipOf(snap).radius).toBeCloseTo(20, 1);
    const at = snap.t;
    core.handle({ type: 'editBody', id: 'hole', patch: { pos: [10, 0, 0] } });
    snap = run(core, at);
    console.log(`after moving the hole: radius ${shipOf(snap).radius.toFixed(6)} M (was 20)`);
    // Kerr-Schild radius of (10, 0, 0) about a hole of a = 0.5 on its equator: sqrt(100 - 0.25).
    expect(shipOf(snap).radius).toBeCloseTo(Math.sqrt(100 - 0.25), 9);
    // A velocity edit of the hole changes the orbit read-out (the relative velocity changes).
    const before = shipOf(snap).orbit!.energy;
    core.handle({ type: 'editBody', id: 'hole', patch: { vel: [0, 0.1, 0] } });
    snap = run(core, at);
    expect(shipOf(snap).orbit!.energy).not.toBe(before);
    // Turning the spin axis over (same size) changes the hole's frame: the axial angular momentum
    // about the new axis has the other sign. (Not exactly minus the old value: p_phi = g_{phi a}
    // u^a includes the frame dragging term, which now opposes the motion.)
    const lz = shipOf(snap).orbit!.lz;
    core.handle({ type: 'editBody', id: 'hole', patch: { chi: [0, 0, -0.5] } });
    snap = run(core, at);
    expect(Math.sign(shipOf(snap).orbit!.lz)).toBe(-Math.sign(lz));
    expect(Math.abs(lz)).toBeGreaterThan(0.1);
  });

  it('says nothing about a ship when the scene has none', () => {
    const core = coreWith([hole(1), probe('drone', [0, 30, 0], [0.1, 0, 0], false)]);
    const snap = run(core, 5);
    expect(probeExtraOf(snap.extras)).toEqual({ ship: null, lost: null });
    expect(numOf(snap, indexOfBody(snap, 'drone'), OFF_TAU)).toBeGreaterThan(0);
  });
});
