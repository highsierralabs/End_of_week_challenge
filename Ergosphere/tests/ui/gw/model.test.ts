// What the wave panel shows (plan T27): the observer placed from the camera, the live numbers
// of the strongest pair, and the remnant card with the published values of plan T09's table.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { C_M_S, G_SI, L_SUN_W, SIM_TIME_S } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { mergerTime, mergerTimeCircular } from '../../../src/physics/orbits/peters';
import { scenarios } from '../../../src/sim/systems/merger/scenarios';
import { GW_SYSTEM_ID } from '../../../src/sim/systems/gw/wire';
import {
  JOULES_PER_SIM_MASS,
  MILKY_WAY_ESCAPE_KMS,
  WATTS_PER_SIM_POWER,
  angleBetween,
  anglesOf,
  chirpMass,
  gwExtraOf,
  knownHoleOf,
  lightDelaySeconds,
  liveNumbers,
  observerDirection,
  observerFromCamera,
  orbitAxis,
  remnantCard,
  strongestPair,
} from '../../../src/ui/gw/model';
import { circularPair, fakeGw, fakeMerger, fakeSnapshot, fakeSummary } from './fixtures';

describe('the pair that radiates (Rev 2)', () => {
  it('leaves a probe out, whose mass the worker does not count', () => {
    // A probe of 50 solar masses (a cosmetic mass, heavier than either hole) flying past the pair.
    const probe = { id: 'ship', kind: 'probe' as const, mass: 50, pos: [0, 400, 300] as Vec3, vel: [0.3, 0, 0] as Vec3 };
    const pair = strongestPair(fakeSnapshot([...circularPair(30, 20, 600), probe]))!;
    expect(pair.ids).toEqual(['primary', 'secondary']);
    expect(orbitAxis(pair)[2]).toBeCloseTo(1, 12);
  });
});

describe('the observer', () => {
  it('"from the camera" gives the camera\'s angle to the orbital axis', () => {
    const snap = fakeSnapshot(circularPair(30, 20, 600));
    const pair = strongestPair(snap)!;
    const axis = orbitAxis(pair);
    expect(axis[2]).toBeCloseTo(1, 12);
    const cameras: Vec3[] = [[0, 0, 5000], [3000, 0, 3000], [-100, 2000, 1], [10, -10, -4000], [500, 700, -300]];
    for (const cam of cameras) {
      const o = observerFromCamera(cam, pair.centre);
      const toCamera: Vec3 = [cam[0] - pair.centre[0], cam[1] - pair.centre[1], cam[2] - pair.centre[2]];
      expect(o.inclination).toBeCloseTo(angleBetween(toCamera, axis), 12);
      // And the observer's direction points back at the camera.
      const d = observerDirection(o);
      const n = Math.hypot(...toCamera);
      for (let c = 0; c < 3; c++) expect(d[c]!).toBeCloseTo(toCamera[c]! / n, 12);
      expect(o.azimuth).toBeGreaterThanOrEqual(0);
      expect(o.azimuth).toBeLessThan(2 * Math.PI);
    }
  });

  it('is face on for a camera at the source, not NaN', () => {
    expect(anglesOf([0, 0, 0])).toEqual({ inclination: 0, azimuth: 0 });
  });

  it('knows the light-travel time: 440 Mpc is about 1.4 billion years', () => {
    const hole = KNOWN_HOLES.find((h) => h.id === 'gw150914')!;
    const scene = scenarios.find((s) => s.id === 'gw150914')!.build();
    const years = lightDelaySeconds(scene.observer.distance) / 31_557_600;
    // 440 Mpc is 1.435e9 light years (1 pc = 3.2616 ly, IAU); the blurb of T09's table says "about 1.4 billion".
    expect(hole.distance.value).toBe(440);
    expect(years / 1e9).toBeCloseTo(1.435, 2);
  });
});

describe('the live numbers', () => {
  const m1 = 35.6;
  const m2 = 30.6;
  const a = 40 * (m1 + m2);
  const omega = Math.sqrt((m1 + m2) / (a * a * a));

  it('give frequency, period, separation, chirp mass, time to merger and power', () => {
    const snap = fakeSnapshot(circularPair(m1, m2, a), 0, { [GW_SYSTEM_ID]: fakeGw(2 * omega, 1e-6) });
    const n = liveNumbers(snap, gwExtraOf(snap), fakeMerger());
    expect(n.pair?.holes).toBe(true);
    expect(n.waveHz).toBeCloseTo(omega / (Math.PI * SIM_TIME_S), 9);
    expect(n.orbitalPeriodS! / ((2 * Math.PI * SIM_TIME_S) / omega)).toBeCloseTo(1, 12);
    expect(n.separationRg).toBeCloseTo(40, 9);
    // The chirp mass by its definition, written out: (m1 m2)^(3/5) (m1 + m2)^(-1/5).
    expect(n.chirpMass).toBeCloseTo(Math.pow(m1 * m2, 3 / 5) * Math.pow(m1 + m2, -1 / 5), 12);
    expect(chirpMass(10, 10)).toBeCloseTo(20 * Math.pow(0.25, 0.6), 12);
    // Peters' time for a circular orbit, from plan T07's implementation.
    expect(n.timeToMergerBy).toBe('peters');
    expect(n.timeToMergerS! / (mergerTimeCircular(a, m1, m2) * SIM_TIME_S)).toBeCloseTo(1, 6);
    // c^5 / G is about 3.63e52 W (from CODATA's G and the defined c, independently of the sim's units).
    expect(WATTS_PER_SIM_POWER / (C_M_S ** 5 / G_SI)).toBeCloseTo(1, 9);
    expect(n.powerW).toBeCloseTo(1e-6 * WATTS_PER_SIM_POWER, -40);
    expect(n.powerLsun).toBeCloseTo(n.powerW / L_SUN_W, -10);
  });

  it('time a near-circular pair by its frequency, and count down with the clock (Rev 3)', () => {
    // A post-Newtonian circular orbit turns slower than Kepler's rate for its separation; the
    // Newtonian ellipse fitted to it is smaller than the orbit and its a^4 runs the clock fast.
    // Here the pair moves at 0.89 of the circular speed (osculating e about 0.21): the estimate must be Peters' circular
    // time at the Kepler separation of the actual angular rate, (M / omega^2)^(1/3).
    const M = m1 + m2;
    const r = 13 * M;
    const pair = circularPair(m1, m2, r);
    const slow = pair.map((b) => ({ ...b, vel: [b.vel[0] * 0.89, b.vel[1] * 0.89, b.vel[2] * 0.89] as [number, number, number] }));
    const n = liveNumbers(fakeSnapshot(slow), null, fakeMerger());
    const w = 0.89 * Math.sqrt(M / (r * r * r));
    expect(n.timeToMergerBy).toBe('peters');
    expect(n.timeToMergerS! / (mergerTimeCircular(Math.cbrt(M / (w * w)), m1, m2) * SIM_TIME_S)).toBeCloseTo(1, 6);
    // Peters (1964): a circular orbit shrinks as a^4 = a0^4 - 4 beta t, so the estimate made at
    // t falls by exactly t. Two snapshots of the same pair, 300 sim times apart.
    const T0 = mergerTimeCircular(r, m1, m2);
    const later = Math.pow(r ** 4 - (r ** 4 * 300) / T0, 0.25);
    const n0 = liveNumbers(fakeSnapshot(circularPair(m1, m2, r), 0), null, fakeMerger());
    const n1 = liveNumbers(fakeSnapshot(circularPair(m1, m2, later), 300), null, fakeMerger());
    expect((n0.timeToMergerS! - n1.timeToMergerS!) / SIM_TIME_S).toBeCloseTo(300, 6);
  });

  it('do not take an eccentric pair at a turning point for a circular one (Rev 4)', () => {
    // Codex review of 2026-12-05: equal holes at r = 48 M, the apoapsis of an orbit with
    // a = 32 M and e = 0.5, no radial speed. Inside 50 M the low radial speed alone used to pick
    // the circular estimate at the orbit's angular rate, which at apoapsis is sqrt(1 - e) of
    // Kepler's for that radius: 1,045,029 M against Peters' eccentric 29,311 M. The angular rate
    // must also be that of a circular orbit at that radius (Blanchet 2014, equation 373, T07's
    // pnCircularOmega) before the radial test counts.
    const mh = 10;
    const M = 2 * mh;
    const a = 32 * M;
    const e = 0.5;
    const r = a * (1 + e);
    // Vis-viva at apoapsis: v^2 = M (1 - e) / (a (1 + e)).
    const v = Math.sqrt((M * (1 - e)) / (a * (1 + e)));
    const bodies = [
      { id: 'primary', kind: 'blackhole' as const, mass: mh, pos: [r / 2, 0, 0] as Vec3, vel: [0, v / 2, 0] as Vec3 },
      { id: 'secondary', kind: 'blackhole' as const, mass: mh, pos: [-r / 2, 0, 0] as Vec3, vel: [0, -v / 2, 0] as Vec3 },
    ];
    const n = liveNumbers(fakeSnapshot(bodies), null, fakeMerger());
    const peters = mergerTime(a, e, mh, mh);
    console.log(`apoapsis at 48 M of a = 32 M, e = 0.5: panel ${(n.timeToMergerS! / SIM_TIME_S / M).toFixed(0)} M, Peters eccentric ${(peters / M).toFixed(0)} M`);
    expect(n.timeToMergerBy).toBe('peters');
    expect(n.timeToMergerS! / (peters * SIM_TIME_S)).toBeCloseTo(1, 6);
    // And at the periapsis of the same orbit, 16 M, where the radial speed is zero again.
    const rp = a * (1 - e);
    const vp = Math.sqrt((M * (1 + e)) / (a * (1 - e)));
    const peri = [
      { ...bodies[0]!, pos: [rp / 2, 0, 0] as Vec3, vel: [0, vp / 2, 0] as Vec3 },
      { ...bodies[1]!, pos: [-rp / 2, 0, 0] as Vec3, vel: [0, -vp / 2, 0] as Vec3 },
    ];
    const np = liveNumbers(fakeSnapshot(peri), null, fakeMerger());
    expect(np.timeToMergerS! / (peters * SIM_TIME_S)).toBeCloseTo(1, 6);
  });

  it('take the time to the peak from the merger model while it plays', () => {
    const snap = fakeSnapshot(circularPair(m1, m2, 8 * (m1 + m2)), 500);
    const s = fakeSummary();
    const merger = fakeMerger({ active: [{ ids: ['primary', 'secondary'], stage: 'pair', tHandOver: 100, tPeak: 900, tEnd: 1500, pos1: [0, 0, 0], pos2: [0, 0, 0], blend: 0, remnant: s.remnant, energyMatched: true }] });
    const n = liveNumbers(snap, fakeGw(0.01, 1e-3), merger);
    expect(n.timeToMergerBy).toBe('model');
    expect(n.timeToMergerS).toBeCloseTo(400 * SIM_TIME_S, 15);
    expect(n.stage).toBe('pair');
    expect(n.tPeak).toBe(900);
  });

  it('say nothing about a merger for a planet round a star, and stay finite with nothing orbiting', () => {
    const snap = fakeSnapshot(circularPair(1, 1e-3, 1e8, 'star'));
    const n = liveNumbers(snap, null, null);
    expect(n.pair?.holes).toBe(false);
    expect(n.timeToMergerS).toBeNull();
    expect(n.waveHz).toBe(0);
    // Kepler's third law for the bound pair, though no wave frequency is known.
    expect(n.orbitalPeriodS! / (2 * Math.PI * Math.sqrt(1e8 ** 3 / (1 + 1e-3)) * SIM_TIME_S)).toBeCloseTo(1, 9);
    const empty = liveNumbers(fakeSnapshot([]), null, null);
    expect(empty.pair).toBeNull();
    expect(Object.values(empty).every((v) => v === null || typeof v !== 'number' || Number.isFinite(v))).toBe(true);
  });
});

describe('the remnant card', () => {
  it('shows T24\'s numbers unmodified, in the visitor\'s units', () => {
    const s = fakeSummary();
    const c = remnantCard(s, null);
    expect(c.massesIn).toEqual(s.masses);
    expect(c.massOut).toBe(s.remnant.mass);
    expect(c.radiated).toBe(s.remnant.radiated);
    expect(c.spin).toBe(s.spin);
    expect(c.outsideCalibration).toBe(s.remnant.outsideCalibration);
    expect(c.energyMatched).toBe(true);
    // One solar mass times c squared is about 1.787e47 J (IAU nominal G M_sun over CODATA's G, times c^2).
    expect(JOULES_PER_SIM_MASS / 1.787e47).toBeCloseTo(1, 3);
    expect(c.radiatedJ).toBeCloseTo(s.remnant.radiated * JOULES_PER_SIM_MASS, -40);
    // A thousandth of c is 299.792458 km/s, under the Milky Way's 544 km/s (Smith et al. 2007).
    expect(c.kickKmS).toBeCloseTo(299.792458, 9);
    expect(c.beyondEscape).toBe(false);
    expect(remnantCard({ ...s, kickSpeed: 1e-2 }, null).beyondEscape).toBe(2997.92458 > MILKY_WAY_ESCAPE_KMS);
    // Berti, Cardoso and Will's M omega = 0.5293 for spin 0.68 is about 270 Hz for 63 solar masses (as emitted).
    expect(c.ringdownHz).toBeCloseTo(0.5293 / 63.04 / (2 * Math.PI * SIM_TIME_S), 9);
    expect(c.ringdownHz).toBeGreaterThan(260);
    expect(c.ringdownHz).toBeLessThan(280);
    expect(c.ringdownTauS).toBeCloseTo(12.21 * 63.04 * SIM_TIME_S, 12);
    expect(c.massRatio).toBeCloseTo(30.6 / 35.6, 12);
  });

  it('puts the published values of GW150914 from plan T09\'s table beside them', () => {
    const hole = knownHoleOf('gw150914', scenarios, KNOWN_HOLES);
    expect(hole?.id).toBe('gw150914');
    const c = remnantCard(fakeSummary(), hole);
    const record = KNOWN_HOLES.find((h) => h.id === 'gw150914')!.merger!;
    expect(c.published?.name).toBe('GW150914');
    // The very objects of the data table, with their uncertainties and sources (GWTC-1, table III).
    expect(c.published?.mass).toBe(record.remnant.mass);
    expect(c.published?.spin).toBe(record.remnant.spin);
    expect(c.published?.radiated).toBe(record.radiatedEnergy);
    expect(c.published?.peakStrain?.value).toBe(1.0e-21);
    expect(c.published?.mass.value).toBe(63.1);
    expect(knownHoleOf('merger-giants', scenarios, KNOWN_HOLES)).toBeNull();
    expect(knownHoleOf(null, scenarios, KNOWN_HOLES)).toBeNull();
  });
});
