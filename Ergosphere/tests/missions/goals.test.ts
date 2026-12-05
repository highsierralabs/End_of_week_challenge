// The goal library of plan T30 on synthetic streams of snapshots: each goal is met when it
// should be and not before, fails when it should, and its progress does not go backwards where
// it is defined to grow.
import { describe, expect, it } from 'vitest';
import { type SimEvent } from '../../src/contracts/sim';
import {
  captured, clockHeld, closePasses, deltaVWithin, dipsInside, fateIs, firstEvent, precesses, shipLeaves, speedAtInfinity, survives,
} from '../../src/missions/goals';
import { type GoalDef, type GoalStatus } from '../../src/missions/types';
import { PROBE_SYSTEM_ID, type ProbeExtra, type ProbeReadout } from '../../src/sim/systems/probe/types';
import { TDE_SYSTEM_ID, type TdeExtra } from '../../src/sim/systems/tde/protocol';
import { ellipse, frame, snap, type FakeBody } from './fake';

const HOLE: FakeBody = { id: 'hole', kind: 'blackhole', mass: 1, pos: [0, 0, 0] };

/** Run a goal over a stream; return every status. */
function stream(def: GoalDef, frames: readonly ReturnType<typeof snap>[]): GoalStatus[] {
  const tracker = def.create();
  return frames.map((s) => tracker.update(frame(s)));
}

const nonDecreasing = (xs: readonly number[]): boolean => xs.every((x, i) => i === 0 || x >= xs[i - 1]! - 1e-12);

describe('closePasses', () => {
  // An ellipse far out (a = 2000 M): there the Kerr turning points and Kepler's agree closely, so
  // the closest approach is a (1 - e) to well within the margins used here.
  const a = 2000;
  const e = 0.6;
  const period = 2 * Math.PI * Math.sqrt(a * a * a);
  const looks = (orbits: number, perOrbit: number) => Array.from({ length: Math.round(orbits * perOrbit) + 1 }, (_, k) => {
    const t = (k * period) / perOrbit;
    const s = ellipse(1, a, e, t);
    return snap(t, [HOLE, { id: 'p', pos: s.pos, vel: s.vel }]);
  });

  it('counts one pass per orbit, even when looking only 7 times an orbit, and is met at the count', () => {
    const def = closePasses({ id: 'x', body: 'p', around: 'hole', count: 5, within: 900, text: '' });
    const s = stream(def, looks(5.5, 7));
    const firstMet = s.findIndex((x) => x.met);
    // Starting at the farthest point, the fifth closest point is at 4.5 orbits.
    expect(firstMet).toBeGreaterThan(Math.floor(4.5 * 7) - 1);
    expect(firstMet).toBeLessThanOrEqual(Math.ceil(4.5 * 7) + 1);
    expect(s.slice(0, firstMet).some((x) => x.met)).toBe(false);
    expect(nonDecreasing(s.map((x) => x.progress))).toBe(true);
    expect(s.every((x) => x.failed === null)).toBe(true);
    // The closest approach is read from the geodesic, not the looks: a (1 - e) = 800 M.
    const deepest = Number(/closest approach about (\d+) M/.exec(s.at(-1)!.detail ?? '')?.[1]);
    expect(Math.abs(deepest / 800 - 1)).toBeLessThan(0.01);
  });

  it('fails an orbit whose closest approach is outside the radius asked for', () => {
    const def = closePasses({ id: 'x', body: 'p', around: 'hole', count: 5, within: 700, text: '' });
    const s = stream(def, looks(2, 40));
    const failed = s.findIndex((x) => x.failed !== null);
    expect(failed).toBeGreaterThan(0);
    expect(s[failed]!.failed).toMatch(/does not come within 700 M/);
  });

  it('does not count the rounding noise of a circular orbit as passes', () => {
    const r = 1000;
    const v = Math.sqrt(1 / r);
    const frames = Array.from({ length: 400 }, (_, k) => {
      const ang = k * 0.05;
      // A radial wobble of a part in a billion, changing sign every look.
      const rr = r * (1 + (k % 2 ? 1e-9 : -1e-9));
      return snap(k, [HOLE, { id: 'p', pos: [rr * Math.cos(ang), rr * Math.sin(ang), 0], vel: [-v * Math.sin(ang) + (k % 2 ? 1e-12 : -1e-12) * Math.cos(ang), v * Math.cos(ang), 0] }]);
    });
    const s = stream(closePasses({ id: 'x', body: 'p', around: 'hole', count: 3, text: '' }), frames);
    expect(s.at(-1)!.progress).toBe(0);
  });
});

describe('dipsInside', () => {
  it('is met once the path\'s closest approach is inside the radius', () => {
    const a = 2000;
    const s1 = ellipse(1, a, 0.6, 0);
    const deep = stream(dipsInside({ id: 'd', body: 'p', around: 'hole', radius: 900, text: '' }), [snap(0, [HOLE, { id: 'p', ...s1 }])]);
    expect(deep[0]!.met).toBe(true);
    const shallow = stream(dipsInside({ id: 'd', body: 'p', around: 'hole', radius: 700, text: '' }), [snap(0, [HOLE, { id: 'p', ...s1 }])]);
    expect(shallow[0]!.met).toBe(false);
  });
});

describe('precesses', () => {
  const a = 1000;
  const e = 0.5;
  const period = 2 * Math.PI * Math.sqrt(a * a * a);
  const run = (turnPerOrbit: number, orbits: number, maxOrbits: number) => {
    const frames = Array.from({ length: orbits * 50 + 1 }, (_, k) => {
      const t = (k * period) / 50;
      const s = ellipse(1, a, e, t, (o) => turnPerOrbit * o);
      return snap(t, [HOLE, { id: 'p', pos: s.pos, vel: s.vel }]);
    });
    return stream(precesses({ body: 'p', around: 'hole', turns: 1, maxOrbits, text: '' }), frames);
  };

  it('is met when the ellipse has turned a full circle, not before', () => {
    // 0.5 rad per orbit: a full turn after 12.6 orbits, read at the 13th farthest point after the first.
    const s = run(0.5, 16, 20);
    const met = s.findIndex((x) => x.met);
    expect(met).toBeGreaterThan(12 * 50);
    expect(met).toBeLessThan(15 * 50);
    expect(s.slice(0, met).every((x) => !x.met)).toBe(true);
    expect(s.at(-1)!.detail).toMatch(/Turned about \d+ degrees/);
  });

  it('fails when the orbits run out first', () => {
    const s = run(0.1, 12, 10);
    const failed = s.find((x) => x.failed !== null);
    expect(failed?.failed).toMatch(/After 10 orbits the orbit had turned only about 5\d degrees/);
    expect(s.some((x) => x.met)).toBe(false);
  });
});

describe('survives', () => {
  it('fails when the body is captured, and only then', () => {
    const capture: SimEvent = { type: 'capture', t: 2, bodyId: 'p', holeId: 'hole', mass: 0 };
    const s = stream(survives('p', 'probe'), [snap(0, [HOLE, { id: 'p', pos: [10, 0, 0] }]), snap(1, [HOLE, { id: 'p', pos: [9, 0, 0] }]), snap(2, [HOLE], [capture])]);
    expect(s.map((x) => x.failed === null)).toEqual([true, true, false]);
    expect(s[2]!.failed).toBe('The probe fell into the hole.');
  });
});

describe('firstEvent', () => {
  const remnant = (spin: number): SimEvent => ({ type: 'remnant', t: 1, id: 'a', from: ['a', 'b'], info: { mass: 1, chi: [0, 0, spin], kick: [0, 0, 0], radiated: 0, outsideCalibration: false, modelled: true } });
  const def = firstEvent({ id: 'r', text: '', type: 'remnant', judge: (e) => ({ ok: e.info.chi[2] > 0.8, detail: `spin ${e.info.chi[2]}` }) });

  it('waits for the event, then decides once', () => {
    const s = stream(def, [snap(0, []), snap(1, [], [remnant(0.9)]), snap(2, [], [remnant(0.1)])]);
    expect(s.map((x) => x.met)).toEqual([false, true, true]);
    expect(s[2]!.detail).toBe('spin 0.9');
  });

  it('fails on an event that does not meet it', () => {
    const s = stream(def, [snap(0, [], [remnant(0.5)])]);
    expect(s[0]!.met).toBe(false);
    expect(s[0]!.failed).toBe('spin 0.5');
  });
});

describe('fateIs', () => {
  const tde = (fate: TdeExtra['encounters'][number]['fate'], beta: number): Record<string, unknown> => ({
    [TDE_SYSTEM_ID]: { encounters: [{ bodyId: 'star', heavyId: 'hole', tidalRadius: 47, periapsis: 47 / beta, beta, fate, state: 'approaching', t: 0 }], fluid: false, heard: false } as unknown as TdeExtra,
  });
  const def = fateIs({ id: 'f', text: '', body: 'star', wanted: ['disrupted'] });

  it('is undecided until the disruption system has judged the pass', () => {
    const s = stream(def, [snap(0, []), snap(1, [], [], tde('disrupted', 2.4))]);
    expect(s[0]).toMatchObject({ met: false, failed: null });
    expect(s[1]!.met).toBe(true);
    expect(s[1]!.detail).toMatch(/torn apart completely \(penetration factor about 2.40\)/);
  });

  it('gives its verdict only once the star is past its closest point', () => {
    const bodies = (vx: number) => [HOLE, { id: 'star', kind: 'star' as const, mass: 1, pos: [100, 0, 0] as [number, number, number], vel: [vx, 0.1, 0] as [number, number, number] }];
    const s = stream(def, [snap(0, bodies(-0.1), [], tde('disrupted', 2.4)), snap(1, bodies(0.1), [], tde('disrupted', 2.4))]);
    expect(s[0]).toMatchObject({ met: false, failed: null, progress: 0.5 });
    expect(s[1]!.met).toBe(true);
  });

  it('fails a pass of the wrong kind, and a star swallowed whole', () => {
    expect(stream(def, [snap(0, [], [], tde('partial', 1))])[0]!.failed).toMatch(/kept a core/);
    expect(stream(def, [snap(0, [], [{ type: 'swallowed-whole', t: 0, bodyId: 'star', holeId: 'hole' }])])[0]!.failed).toMatch(/swallowed whole/);
  });

  describe('a star swallowed whole (Rev 7, final review finding 2)', () => {
    const swallowed: SimEvent = { type: 'swallowed-whole', t: 1, bodyId: 'star', holeId: 'hole' };
    const capture: SimEvent = { type: 'capture', t: 2, bodyId: 'star', holeId: 'hole', mass: 1 };
    // The worker's encounter of a star falling straight in (T22 Rev 9): T21's fate `disrupted`, no
    // closest approach (periapsis 0, beta infinite), state `swallowed`.
    const plunge: Record<string, unknown> = {
      [TDE_SYSTEM_ID]: { encounters: [{ bodyId: 'star', heavyId: 'hole', tidalRadius: 47, periapsis: 0, beta: Infinity, fate: 'disrupted', state: 'swallowed', t: 1 }], fluid: true, heard: true } as unknown as TdeExtra,
    };
    // Above the Hills mass: fate `swallowed-whole`, the tidal radius inside the horizon.
    const hills: Record<string, unknown> = {
      [TDE_SYSTEM_ID]: { encounters: [{ bodyId: 'star', heavyId: 'hole', tidalRadius: 0.5, periapsis: 1, beta: 0.5, fate: 'swallowed-whole', state: 'swallowed', t: 1 }], fluid: true, heard: true } as unknown as TdeExtra,
    };
    const falling = [HOLE, { id: 'star', kind: 'star' as const, mass: 1, pos: [100, 0, 0] as [number, number, number], vel: [-0.1, 0, 0] as [number, number, number] }];
    const whole = fateIs({ id: 'w', text: '', body: 'star', wanted: ['swallowed-whole'] });

    it('a plunge is never reported as torn apart once the capture has taken the star', () => {
      // The swallow mission at its default million suns: swallowed-whole, then capture. Before Rev 7
      // the verdict read the encounter's fate after the capture: "The star was torn apart completely."
      for (const d of [def, whole]) {
        const s = stream(d, [snap(1, falling, [swallowed], plunge), snap(2, [HOLE], [capture], plunge)]);
        expect(s[0]!.failed).not.toBeNull();
        expect(s[1]).toEqual(s[0]);
        for (const x of s) expect(`${x.failed} ${x.detail}`).not.toMatch(/torn apart completely/);
        expect(s[0]!.detail).toBe('Swallowed whole, falling straight in');
      }
      expect(stream(def, [snap(1, falling, [swallowed], plunge)])[0]!.failed).toMatch(/fell straight in and was swallowed whole/);
      expect(stream(whole, [snap(1, falling, [swallowed], plunge)])[0]!.failed).toMatch(/below its Hills mass/);
    });

    it('says the hole is above the Hills mass when that was the cause, and is met then when it was wanted', () => {
      expect(stream(def, [snap(1, falling, [swallowed], hills)])[0]!.failed).toMatch(/^The star was swallowed whole before its tides could tear it: the hole is above its Hills mass\.$/);
      // Wanted: met once the star has gone, as before.
      const s = stream(whole, [snap(1, falling, [swallowed], hills), snap(2, [HOLE], [capture], hills)]);
      expect(s[0]).toMatchObject({ met: false, failed: null });
      expect(s[1]!.met).toBe(true);
      expect(s[1]!.detail).toMatch(/was swallowed whole/);
    });

    it('is judged by the encounter\'s state when the event itself came before the first look', () => {
      const s = stream(def, [snap(2, [HOLE], [capture], plunge)]);
      expect(s[0]!.failed).toMatch(/fell straight in/);
    });
  });
});

/** A ship read-out with the given fields over plain defaults. */
function ship(patch: Partial<ProbeReadout>): Record<string, unknown> {
  // Cast: the read-out grows fields while plan T19 is being finished, and these goals read only some.
  const base = {
    id: 'ship', t: 0, tau: 0, rate: 1, speed: 0, holeId: 'hole', holeMass: 1, horizon: 2, radius: 100, inside: false, primaryId: 'hole', localGravity: 1e-4, distance: 100,
    hoverGravity: null, engine: 'off', thrust: 0, deltaV: 0, hold: false, limit: null, stretch: 0, squeeze: 0, orbit: null, toHorizon: null, remaining: null,
  } as unknown as ProbeReadout;
  return { [PROBE_SYSTEM_ID]: { ship: { ...base, ...patch }, lost: null } satisfies ProbeExtra };
}

describe('the ship goals', () => {
  it('clockHeld: needs the slow clock without a break for the whole duration', () => {
    const rates = [0.9, 0.45, 0.45, 0.6, 0.45, 0.45, 0.45, 0.45];
    const s = stream(clockHeld({ id: 'c', text: '', rate: 0.5, duration: 3 }), rates.map((rate, t) => snap(t, [], [], ship({ rate }))));
    expect(s.map((x) => x.met)).toEqual([false, false, false, false, false, false, false, true]);
    expect(nonDecreasing(s.map((x) => x.progress))).toBe(true);
  });

  it('deltaVWithin: a rule that breaks when the budget is spent', () => {
    const s = stream(deltaVWithin(0.02), [0, 0.01, 0.021].map((deltaV, t) => snap(t, [], [], ship({ deltaV }))));
    expect(s.map((x) => x.failed === null)).toEqual([true, true, false]);
  });

  it('shipLeaves: only an unbound ship moving out, far away, with the engine off; the speed is read from the energy', () => {
    const E = 1 / Math.sqrt(1 - 0.25 * 0.25);
    expect(speedAtInfinity(E)).toBeCloseTo(0.25, 12);
    const orbit = { kind: 'unbound' as const, periapsis: 10, apoapsis: null, energy: E, lz: 0 };
    const at = (t: number, x: number, vx: number, engine: ProbeReadout['engine']) => snap(t, [HOLE, { id: 'ship', kind: 'probe', pos: [x, 0, 0], vel: [vx, 0, 0] }], [], ship({ radius: x, engine, orbit }));
    const def = shipLeaves({ id: 'l', text: '', radiusM: 300, speed: 0.24 });
    const s = stream(def, [at(0, 400, -0.2, 'off'), at(1, 50, 0.2, 'thrust'), at(2, 350, 0.25, 'thrust'), at(3, 360, 0.25, 'off')]);
    expect(s.map((x) => x.met)).toEqual([false, false, false, true]);
    const slow = stream(shipLeaves({ id: 'l', text: '', radiusM: 300, speed: 0.3 }), [at(0, 360, 0.25, 'off')]);
    expect(slow[0]!.failed).toMatch(/short of/);
  });
});

describe('captured', () => {
  const names = { neptune: 'Neptune', hole: 'Black hole', sun: 'Sun' };
  const def = captured({ id: 'c', text: '', body: 'neptune', to: 'hole', from: 'sun', distance: 100, names });
  const sun: FakeBody = { id: 'sun', mass: 1, pos: [0, 0, 0] };
  // Neptune 1 unit from a hole of mass 10, circling it (bound), or rushing past it (free); the
  // hole itself is leaving the Sun far faster than escape speed.
  const at = (t: number, d: number, nepSpeed: number) => snap(t, [sun, { id: 'hole', mass: 10, pos: [d, 0, 0], vel: [1, 0, 0] }, { id: 'neptune', mass: 1e-4, pos: [d + 1, 0, 0], vel: [1, nepSpeed, 0] }]);

  it('waits until the thief is far, then is met when the planet is bound to it', () => {
    const s = stream(def, [at(0, 50, Math.sqrt(10)), at(1, 99, Math.sqrt(10)), at(2, 101, Math.sqrt(10))]);
    expect(s.map((x) => x.met)).toEqual([false, false, true]);
  });

  it('fails when the planet is not bound by then', () => {
    const s = stream(def, [at(0, 101, 10)]);
    expect(s[0]!.failed).toBe('Neptune stayed behind.');
  });

  it('does not judge a thief that starts outside the radius on its way in; it judges the way out (Rev 2)', () => {
    // The hole starts 196.6 units out (the allowed 30 au, 60 km/s launch of the mission starts its
    // hole about 196.6 au from the Sun against a 150 au radius), coming in; Neptune is not yet
    // bound to it. Then it passes the Sun and leaves with Neptune bound.
    const inbound = (t: number, d: number) => snap(t, [sun, { id: 'hole', mass: 10, pos: [d, 0, 0], vel: [-1, 0, 0] }, { id: 'neptune', mass: 1e-4, pos: [30, 0, 0], vel: [0, 0.18, 0] }]);
    const s = stream(def, [inbound(0, 196.6), inbound(10, 150), inbound(100, 40), at(200, 60, Math.sqrt(10)), at(300, 101, Math.sqrt(10))]);
    expect(s.slice(0, 4).map((x) => x.failed)).toEqual([null, null, null, null]);
    expect(s.slice(0, 4).map((x) => x.met)).toEqual([false, false, false, false]);
    expect(s[4]!.met).toBe(true);
  });
});
