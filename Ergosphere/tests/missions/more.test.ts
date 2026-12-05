// The goals of plan T30 Rev 4 on synthetic snapshots: planets kept by the Sun, a year held, time
// inside a horizon, an orbit's plane tipping, a hole made lighter, and a score that rides along.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../src/contracts/math';
import { type SimEvent } from '../../src/contracts/sim';
import { startRun } from '../../src/missions/engine';
import { goal, holeLighter, keptBound, periodHeld, planeTilts, ringHz, status, timeInside } from '../../src/missions/goals';
import { MORE_MISSIONS, predictedRingHz, spinForPitch } from '../../src/missions/more';
import { type MissionDef } from '../../src/missions/types';
import { PROBE_SYSTEM_ID, type ProbeLost, type ProbeReadout } from '../../src/sim/systems/probe/types';
import { frame, snap, type FakeBody } from './fake';

const names = { sun: 'Sun', a: 'A', b: 'B', hole: 'Hole' };
/** A planet on a circle of radius r about a Sun of mass 1 at the origin, at angle phase. */
const onCircle = (id: string, r: number, phase = 0): FakeBody => {
  const v = Math.sqrt(1 / r);
  return { id, mass: 1e-6, pos: [r * Math.cos(phase), r * Math.sin(phase), 0], vel: [-v * Math.sin(phase), v * Math.cos(phase), 0] };
};
const sun: FakeBody = { id: 'sun', mass: 1, pos: [0, 0, 0] };
const intruder = (x: number, vx: number): FakeBody => ({ id: 'hole', kind: 'blackhole', mass: 10, pos: [x, 50, 0], vel: [vx, 0, 0] });

describe('keptBound', () => {
  const g = keptBound({ id: 'k', text: 'Keep them', bodies: ['a', 'b'], around: 'sun', intruder: 'hole', distance: 1000, names });
  it('waits until the intruder is far and leaving, then is met when every body is bound', () => {
    const t = g.create();
    expect(t.update(frame(snap(0, [sun, onCircle('a', 10), onCircle('b', 20), intruder(-2000, 1)]))).met).toBe(false);
    // Far but coming in: not yet judged.
    expect(t.update(frame(snap(1, [sun, onCircle('a', 10), onCircle('b', 20), intruder(-1500, 1)]))).met).toBe(false);
    const s = t.update(frame(snap(2, [sun, onCircle('a', 10), onCircle('b', 20), intruder(1500, 1)])));
    expect(s.met).toBe(true);
    expect(s.detail).toBe('All 2 still go round the Sun');
  });
  it('fails, naming them, when a body is unbound by then', () => {
    const t = g.create();
    const loose: FakeBody = { id: 'b', mass: 1e-6, pos: [20, 0, 0], vel: [0, 1, 0] };
    t.update(frame(snap(0, [sun, onCircle('a', 10), loose, intruder(-100, 1)])));
    const s = t.update(frame(snap(1, [sun, onCircle('a', 10), loose, intruder(1500, 1)])));
    expect(s.met).toBe(false);
    expect(s.failed).toBe('One planet was set loose: B.');
  });
  it('fails at once when a body is destroyed', () => {
    const t = g.create();
    const capture: SimEvent = { type: 'capture', t: 0, bodyId: 'a', holeId: 'hole', mass: 1e-6 };
    expect(t.update(frame(snap(0, [sun, onCircle('b', 20), intruder(0, 1)], [capture]))).failed).toBe('A was destroyed.');
  });
});

describe('periodHeld', () => {
  it('compares the year now with the year at the first look (Kepler: P grows as a^1.5)', () => {
    const t = periodHeld({ id: 'y', text: 'Hold', body: 'a', around: 'sun', within: 0.01, name: 'A' }).create();
    expect(t.update(frame(snap(0, [sun, onCircle('a', 10)]))).met).toBe(true);
    // A circle 0.5 percent wider has a year 0.75 percent longer: still within 1 percent.
    expect(t.update(frame(snap(1, [sun, onCircle('a', 10.05)]))).met).toBe(true);
    // 1 percent wider: 1.5 percent longer.
    expect(t.update(frame(snap(2, [sun, onCircle('a', 10.1)]))).met).toBe(false);
  });
});

describe('timeInside', () => {
  const ship = (inside: boolean, tau: number): ProbeReadout => ({ id: 'ship', inside, tau, holeMass: 10, radius: inside ? 15 : 30, remaining: null } as unknown as ProbeReadout);
  const extras = (s: ProbeReadout | null, lost: ProbeLost | null) => ({ [PROBE_SYSTEM_ID]: { ship: s, lost } });
  const bodies: FakeBody[] = [{ id: 'hole', kind: 'blackhole', mass: 10, pos: [0, 0, 0] }];
  it('counts the ship\'s own time from the horizon to the end of the ride', () => {
    const t = timeInside({ id: 'i', text: 'Live', need: (m) => 1.5 * m }).create();
    expect(t.update(frame(snap(0, bodies, [], extras(ship(false, 0), null)))).progress).toBe(0);
    expect(t.update(frame(snap(1, bodies, [], extras(ship(true, 100), null)))).met).toBe(false);
    const done = t.update(frame(snap(2, bodies, [], extras(null, { id: 'ship', holeId: 'hole', t: 2, tau: 116, tauAtHorizon: 99 }))));
    // 17 of the ship's time inside a hole of mass 10: 1.7 M, more than the 1.5 M asked.
    expect(done.met).toBe(true);
  });
  it('fails when the ride ends too soon, and stays decided', () => {
    const t = timeInside({ id: 'i', text: 'Live', need: (m) => 1.5 * m }).create();
    t.update(frame(snap(0, bodies, [], extras(ship(false, 0), null))));
    const lost = t.update(frame(snap(1, bodies, [], extras(null, { id: 'ship', holeId: 'hole', t: 1, tau: 110, tauAtHorizon: 99 }))));
    expect(lost.failed).toMatch(/short of/);
    expect(t.update(frame(snap(2, bodies, [], extras(null, null))))).toBe(lost);
  });
});

describe('planeTilts', () => {
  /** A pair whose orbital axis is tilted by `deg` degrees from +z towards +x. */
  const pair = (t: number, deg: number, events: SimEvent[] = []) => {
    const a = (deg * Math.PI) / 180;
    const axis: Vec3 = [Math.sin(a), 0, Math.cos(a)];
    // r along y, v along axis x r.
    const v: Vec3 = [axis[1] * 0 - axis[2] * 1, axis[2] * 0 - axis[0] * 0, axis[0] * 1 - axis[1] * 0];
    return snap(t, [{ id: 'p', mass: 1, pos: [0, 1, 0], vel: [-v[0], -v[1], -v[2]] }, { id: 's', mass: 1, pos: [0, 0, 0] }], events);
  };
  const start: SimEvent = { type: 'merger-start', t: 0, ids: ['p', 's'], predicted: { mass: 2, chi: [0, 0, 0], kick: [0, 0, 0], radiated: 0, outsideCalibration: false, modelled: true } };
  it('keeps the largest tilt and is judged when the merger starts', () => {
    const t = planeTilts({ id: 'w', text: 'Tip', a: 'p', b: 's', degrees: 20 }).create();
    t.update(frame(pair(0, 0)));
    const mid = t.update(frame(pair(1, 30)));
    expect(mid.met).toBe(false);
    expect(mid.detail).toBe('The orbit\'s plane has tipped by up to about 30 degrees');
    t.update(frame(pair(2, 10)));
    expect(t.update(frame(pair(3, 10, [start]))).met).toBe(true);
  });
  it('fails at the merger when the plane never tipped far enough', () => {
    const t = planeTilts({ id: 'w', text: 'Tip', a: 'p', b: 's', degrees: 20 }).create();
    t.update(frame(pair(0, 0)));
    t.update(frame(pair(1, 12)));
    expect(t.update(frame(pair(2, 12, [start]))).failed).toMatch(/only about 12 degrees/);
  });
});

describe('holeLighter', () => {
  const g = (fraction: number) => holeLighter({ id: 'l', text: 'Lighter', body: 'frag', hole: 'hole', bodyMass: 0.01, fraction }).create();
  const at = (events: SimEvent[]) => frame(snap(0, [{ id: 'hole', kind: 'blackhole', mass: 10, pos: [0, 0, 0] }], events));
  it('is met by a capture that takes mass from the hole, by more than the fraction asked', () => {
    expect(g(0).update(at([{ type: 'capture', t: 0, bodyId: 'frag', holeId: 'hole', mass: -0.003 }])).met).toBe(true);
    expect(g(0.5).update(at([{ type: 'capture', t: 0, bodyId: 'frag', holeId: 'hole', mass: -0.003 }])).failed).toMatch(/only about 30 percent/);
    expect(g(0).update(at([{ type: 'capture', t: 0, bodyId: 'frag', holeId: 'hole', mass: 0.008 }])).failed).toMatch(/heavier/);
    expect(g(0).update(at([{ type: 'escape', t: 0, bodyId: 'frag' }])).failed).toMatch(/got away/);
  });
});

describe('ringing pitch', () => {
  it('ringHz is plan T24\'s (2,2,0) frequency: about 200 Hz for 60 suns with no spin', () => {
    // A Schwarzschild hole's fundamental mode is M omega = 0.3737 (Leaver 1985; Berti, Cardoso and
    // Will 2006, table VIII; the value quoted from memory, not re-read for this test): f = 0.3737 /
    // (2 pi M), M = 60 suns = 2.955e-4 s, so about 201 Hz. Held to within 5 Hz.
    expect(ringHz({ mass: 60, chi: [0, 0, 0] })).toBeCloseTo(0.3737 / (2 * Math.PI * 60 * 4.925490947e-6), -1);
  });
  it('the recorded solution\'s spin search lands on the pitch the fits predict', () => {
    for (const hz of [320, 360, 400]) expect(Math.abs(predictedRingHz(60, 1, spinForPitch(60, hz), spinForPitch(60, hz)) / hz - 1)).toBeLessThan(0.01);
  });
});

describe('a score', () => {
  it('rides along with the attempt and is the tracker\'s last number at the win', () => {
    let n = 0;
    const m: MissionDef = {
      id: 's', title: 'S', group: 'orbits', order: 0, needs: [], brief: '', why: '', note: 'motion-kepler', hints: [], levers: [],
      build: () => { throw new Error('not built'); }, warp: () => 1, allow: [],
      goals: [goal('t', 'Reach t = 2', () => ({ update: (f) => status(f.snapshot.t / 2, f.snapshot.t >= 2) }))], bonus: [],
      timeLimit: () => 10, solution: { levers: {}, steps: () => [], within: 1, look: 1 },
      score: { label: 'Count', text: String, create: () => ({ update: () => (n++ === 0 ? null : n) }) },
    };
    const run = startRun(m, {});
    expect(run.update(frame(snap(0, []))).score).toBeNull();
    expect(run.update(frame(snap(1, []))).score).toBe(2);
    expect(run.update(frame(snap(2, []))).score).toBe(3);
  });
});

describe('briefs that quote the set-up (QA rev 2)', () => {
  const fmt = (v: number) => String(v);
  const mission = (id: string): MissionDef => MORE_MISSIONS.find((m) => m.id === id)!;

  it('"Hear it" says the mass and the pitch the slider gives, not the starting ones', () => {
    const m = mission('hear-it');
    // The starting levers give the brief as listed.
    expect(m.briefFor!({}, fmt)).toBe(m.brief);
    expect(m.brief).toContain('about 100,000 suns together');
    expect(m.brief).toContain('far too slow to hear');
    // Forty-one suns: the hint's mass for concert A, within hearing (the pitch is the fits', as the goal reads it).
    const set = m.briefFor!({ total: 41 }, fmt);
    expect(set).toContain('about 41 suns together');
    expect(set).toContain(`rings at about ${Math.round(predictedRingHz(41, 1, 0, 0)).toLocaleString('en-US')} Hz: within hearing`);
    expect(set).not.toContain('100,000');
    expect(m.briefFor!({ total: 1e6 }, fmt)).toContain('far too slow to hear');
    expect(m.briefFor!({ total: 3000 }, fmt)).toContain('still too low to hear');
  });

  it('"Ring the bell" says the pitch the levers give', () => {
    const m = mission('ring-the-bell');
    expect(m.briefFor!({}, fmt)).toBe(m.brief);
    const hz = predictedRingHz(60, 2, 0.5, 0);
    expect(m.briefFor!({ ratio: 2, spin1: 0.5, spin2: 0 }, fmt)).toContain(`As set, it rings at about ${Math.round(hz)} Hz.`);
  });
});
