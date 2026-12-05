// The merging pairs of the catalog run to the end on the real core (plan T25's checks): every
// statement the texts make about what happens is measured here and printed. Each scene takes
// between a few and a few dozen orbits; together they are too long for the ordinary suite.
import { describe, expect, it } from 'vitest';
import { strainAt } from '../../../../src/contracts/gw';
import { type Scene } from '../../../../src/contracts/scene';
import { OFF_MASS, OFF_POS, OFF_VEL, indexOfBody, numOf, vecOf, type SimEvent, type SimSnapshot } from '../../../../src/contracts/sim';
import { C_M_S, DAY_S, G_SI, SIM_TIME_S } from '../../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../../src/data/blackholes';
import { elementsFromState, mergerTime, semiMajorAxis } from '../../../../src/physics/orbits';
import { scenarios } from '../../../../src/sim/systems/merger/scenarios';
import { KICK_SPIN, orbitAxis, startOf } from '../../../../src/sim/systems/merger/scenes';
import { gwOf, hosted, mergerOf, runLogged, type RunLog } from './scenes';

const KM_S = 1e3 / C_M_S;
type Of<T extends SimEvent['type']> = Extract<SimEvent, { type: T }>;
const eventsOf = <T extends SimEvent['type']>(events: readonly SimEvent[], type: T): Of<T>[] => events.filter((e): e is Of<T> => e.type === type);

interface Played {
  readonly scene: Scene;
  readonly log: RunLog;
  /** The model's waveform and when it took over. */
  readonly latest: NonNullable<ReturnType<ReturnType<typeof hosted>['merger']>['latest']>;
  /** Orbits from the start to the peak: the simulated ones and the model's. */
  readonly orbits: number;
  /** The largest face-on strain amplitude seen in the wave history at any snapshot, times the observer's distance. */
  readonly peakAmplitude: number;
  readonly wallMs: number;
}

/** Run a scenario until its merger has rung down. */
function play(id: string): Played {
  const def = scenarios.find((s) => s.id === id)!;
  const scene = def.build();
  const total = scene.bodies[0]!.mass + scene.bodies[1]!.mass;
  const { core, merger } = hosted(scene);
  let peakAmplitude = 0;
  const began = performance.now();
  const log = runLogged(core, 100000 * total, 25 * total, (snap) => {
    const g = gwOf(snap);
    // The newest part of the history, read as the strain panel does: face on, at distance 1.
    for (let k = Math.max(0, g.count - g.appended - 1); k < g.count; k++) {
      const h = strainAt(g, { distance: 1, inclination: 0, azimuth: 0 }, g.t0 + k * g.dt);
      peakAmplitude = Math.max(peakAmplitude, Math.hypot(h.plus, h.cross));
    }
    return mergerOf(snap).last !== null && mergerOf(snap).active.length === 0;
  });
  const wallMs = performance.now() - began;
  const latest = merger().latest!;
  const simulated = startOf(scene.bodies[0]!.mass, scene.bodies[1]!.mass).orbits;
  const modelled = latest.wave.sample(latest.wave.peakTime).phase / (2 * Math.PI);
  return { scene, log, latest, orbits: simulated + modelled, peakAmplitude, wallMs };
}

function describeRun(id: string, p: Played): void {
  const last = mergerOf(p.log.last).last!;
  const total = last.masses[0] + last.masses[1];
  console.log(`${id}: ${p.orbits.toFixed(1)} orbits to the peak (${(p.orbits - p.latest.wave.sample(p.latest.wave.peakTime).phase / (2 * Math.PI)).toFixed(1)} simulated), peak after ${(last.tPeak * SIM_TIME_S).toExponential(3)} s of the scene's time (${(last.tPeak / total).toFixed(0)} M); remnant ${last.remnant.mass.toPrecision(6)} solar masses, spin ${last.spin.toFixed(4)}, radiated ${(100 * last.remnant.radiated / total).toFixed(2)} percent, kick ${(last.kickSpeed / KM_S).toFixed(1)} km/s; peak power ${last.peakLuminosity.toExponential(3)} c^5/G; energy matched ${last.energyMatched} (scale ${p.latest.wave.energy.scale.toFixed(3)}), rate matched ${last.rateMatched}; ${p.log.steps} steps in ${p.wallMs.toFixed(0)} ms`);
}

function expectOneMerger(p: Played): void {
  expect(p.log.events.filter((e) => e.type !== 'notice').map((e) => e.type)).toEqual(['merger-start', 'merger-peak', 'remnant']);
  expect(eventsOf(p.log.events, 'remnant')[0]!.info.modelled).toBe(true);
  expect(Array.from(p.log.last.state).every(Number.isFinite)).toBe(true);
  expect(gwOf(p.log.last).q2.every(Number.isFinite)).toBe(true);
}

describe('GW150914 from four orbits before hand-over to the ringdown', () => {
  const p = play('gw150914');
  const def = scenarios.find((s) => s.id === 'gw150914')!;
  const record = KNOWN_HOLES.find((h) => h.id === 'gw150914')!;
  const last = mergerOf(p.log.last).last!;

  it('inspirals, is handed over once and rings down to the published remnant', () => {
    describeRun('gw150914', p);
    expectOneMerger(p);
    // GWTC-1 (Abbott et al. 2019), table III, 90 percent intervals, from plan T09's table:
    // remnant 63.1 (+3.4, -3.0) solar masses, spin 0.69 (+0.05, -0.04), radiated 3.1 (+0.4, -0.4).
    const m = record.merger!;
    const inside = (value: number, q: { value: number; plus?: number; minus?: number }): boolean => value <= q.value + (q.plus ?? 0) && value >= q.value - (q.minus ?? 0);
    expect(inside(last.remnant.mass, m.remnant.mass)).toBe(true);
    expect(inside(last.spin, m.remnant.spin)).toBe(true);
    expect(inside(last.remnant.radiated, m.radiatedEnergy!)).toBe(true);
    // Plan T24's own check for these masses: 63.04 solar masses, spin 0.683.
    expect(last.remnant.mass).toBeCloseTo(63.04, 1);
    expect(last.spin).toBeCloseTo(0.683, 2);
    expect(last.remnant.outsideCalibration).toBe(false);
    expect(last.energyMatched).toBe(true);
    // The books.
    const books = mergerOf(p.log.last).books;
    expect(last.remnant.mass + books.radiatedMass).toBeCloseTo(35.6 + 30.6, 9);
    for (let c = 0; c < 3; c++) expect(Math.abs(p.log.last.diag.momentum[c]! + books.radiatedMomentum[c]!)).toBeLessThan(1e-10);
  });

  it('takes about fifteen orbits and about a second, as its text says', () => {
    expect(def.blurb).toContain('about fifteen orbits before the end');
    expect(p.orbits).toBeGreaterThan(13.5);
    expect(p.orbits).toBeLessThan(17);
    expect(def.blurb).toContain('takes about a second');
    const seconds = last.tPeak * SIM_TIME_S;
    expect(seconds).toBeGreaterThan(0.85);
    expect(seconds).toBeLessThan(1.25);
    // "For the first four orbits that is the simulation itself".
    expect(Math.abs(p.orbits - p.latest.wave.sample(p.latest.wave.peakTime).phase / (2 * Math.PI) - 4)).toBeLessThan(0.3);
  });

  it('sweeps from 35 Hz to its peak in about ten cycles of the wave', () => {
    // In the detector the frequency is lower by 1 + z, z = 0.09 (GWTC-1). The discovery paper
    // (Abbott et al. 2016, PRL 116, 061102) describes the signal rising "from 35 to 250 Hz"
    // (abstract) over about 0.2 s, in about 8 cycles up to 150 Hz (its text beside figure 1,
    // quoted from memory: that count is not asserted, only printed against).
    const wave = p.latest.wave;
    const seconds = SIM_TIME_S * (1 + record.redshift!.value);
    const hertz = (t: number): number => wave.omegaAt(t) / Math.PI / seconds;
    expect(hertz(0)).toBeLessThan(35);
    let lo = 0;
    let hi = wave.peakTime;
    for (let it = 0; it < 60; it++) {
      const mid = 0.5 * (lo + hi);
      if (hertz(mid) < 35) lo = mid;
      else hi = mid;
    }
    const cycles = (wave.sample(wave.peakTime).phase - wave.sample(lo).phase) / Math.PI;
    console.log(`gw150914: taken over at ${hertz(0).toFixed(1)} Hz in the detector; from 35 Hz to the peak ${cycles.toFixed(1)} wave cycles in ${((wave.peakTime - lo) * seconds).toFixed(3)} s (observed: about 0.2 s, about 8 cycles to 150 Hz); peak at ${hertz(wave.peakTime).toFixed(0)} Hz`);
    // Plan T25's check: "of order ten".
    expect(cycles).toBeGreaterThan(5);
    expect(cycles).toBeLessThan(16);
  });

  it('peaks at about the observed power and a strain of order 1e-21 at its distance', () => {
    // GWTC-1, table III: peak luminosity 3.6 (+0.4, -0.4) e56 erg/s. One unit of power here is
    // c^5 / G, in erg/s 1e7 times its value in watts.
    const unit = (C_M_S ** 5 / G_SI) * 1e7;
    const published = record.merger!.peakLuminosity!;
    const ours = last.peakLuminosity * unit;
    console.log(`gw150914: peak power ${ours.toExponential(2)} erg/s (published ${published.value.toExponential(1)} +${published.plus!.toExponential(1)} -${published.minus!.toExponential(1)})`);
    expect(ours).toBeGreaterThan(published.value - 2 * published.minus!);
    expect(ours).toBeLessThan(published.value + 2 * published.plus!);
    // Abbott et al. 2016, abstract: "a peak gravitational-wave strain of 1.0 x 10^-21", in
    // detectors that were not face on to it. Face on at 440 Mpc the quadrupole formula gives
    // about twice that (plan T24's note); the history must carry it.
    const strain = p.peakAmplitude / p.scene.observer.distance;
    console.log(`gw150914: peak strain face on at the catalogued distance ${strain.toExponential(2)} (observed 1.0e-21)`);
    expect(strain).toBeGreaterThan(1e-21);
    expect(strain).toBeLessThan(3e-21);
    // And it is the model's own peak: 2 A / D.
    expect(Math.abs(p.peakAmplitude / (2 * p.latest.wave.strainPeakAmplitude) - 1)).toBeLessThan(0.02);
  });
});

describe('the other merging pairs', () => {
  it('two giants: fifteen orbits, a day and a half, about 400,000 solar masses radiated', () => {
    const p = play('merger-giants');
    describeRun('merger-giants', p);
    expectOneMerger(p);
    const last = mergerOf(p.log.last).last!;
    expect(p.orbits).toBeGreaterThan(13.5);
    expect(p.orbits).toBeLessThan(17);
    const days = (last.tPeak * SIM_TIME_S) / DAY_S;
    expect(days).toBeGreaterThan(1.3);
    expect(days).toBeLessThan(1.9);
    expect(Math.abs(last.remnant.radiated / 4e5 - 1)).toBeLessThan(0.06);
    expect(Math.hypot(...last.remnant.kick)).toBe(0);
  });

  it('ten to one: nearly forty orbits, a slow remnant, about 60 km/s, flagged', () => {
    const p = play('merger-ten-to-one');
    describeRun('merger-ten-to-one', p);
    expectOneMerger(p);
    const last = mergerOf(p.log.last).last!;
    expect(p.orbits).toBeGreaterThan(33);
    expect(p.orbits).toBeLessThan(42);
    expect(last.spin).toBeCloseTo(0.26, 2);
    expect(last.remnant.radiated / 55).toBeLessThan(0.01);
    expect(Math.abs(last.kickSpeed / KM_S - 60)).toBeLessThan(5);
    expect(last.remnant.outsideCalibration).toBe(true);
    // The heavier hole stays.
    expect(p.log.last.meta.map((b) => b.id)).toEqual(['primary']);
    // If the model's wave could not be given the fit's energy, the visitor was told.
    expect(eventsOf(p.log.events, 'notice').length).toBe(last.energyMatched ? 0 : 1);
  });

  it('superkick: the remnant leaves along the orbit\'s axis at about 3,200 km/s, and the momentum books balance', () => {
    const p = play('merger-superkick');
    describeRun('merger-superkick', p);
    expectOneMerger(p);
    const last = mergerOf(p.log.last).last!;
    const speed = last.kickSpeed / KM_S;
    // The fit's largest value for these spins is chi V11 = 0.9 x 3677.76 = 3,310 km/s (Gerosa
    // and Kesden 2016, equations 44 to 47); the scene aims at it to within a twelfth of an orbit.
    const best = KICK_SPIN * 3677.76;
    console.log(`merger-superkick: ${speed.toFixed(0)} km/s, ${(100 * speed / best).toFixed(1)} percent of the fit's best ${best.toFixed(0)}`);
    expect(speed).toBeLessThanOrEqual(best * 1.001);
    expect(speed).toBeGreaterThan(0.86 * best);
    expect(Math.abs(speed / 3200 - 1)).toBeLessThan(0.1);
    // Straight out of the plane.
    const axis = orbitAxis(p.scene);
    const kick = last.remnant.kick;
    expect(Math.abs(kick[0] * axis[0] + kick[1] * axis[1] + kick[2] * axis[2]) / last.kickSpeed).toBeGreaterThan(0.999);
    // The remnant moves at the kick (the pair was at rest), and the worker's momentum plus the waves' is still zero.
    const i = indexOfBody(p.log.last, 'primary');
    expect(Math.hypot(...vecOf(p.log.last, i, OFF_VEL)) / last.kickSpeed).toBeCloseTo(1, 9);
    const books = mergerOf(p.log.last).books;
    const momentum = p.log.last.diag.momentum;
    for (let c = 0; c < 3; c++) expect(Math.abs(momentum[c]! + books.radiatedMomentum[c]!)).toBeLessThan(1e-10);
    expect(Math.hypot(...momentum)).toBeGreaterThan(0.5);
    expect(last.remnant.outsideCalibration).toBe(false);
  });

  it('planet: its circle becomes an oval about five percent wider, with eccentricity about 0.05', () => {
    const def = scenarios.find((s) => s.id === 'merger-planet')!;
    const scene = def.build();
    const total = scene.bodies[0]!.mass + scene.bodies[1]!.mass;
    const { core } = hosted(scene);
    const about = (snap: SimSnapshot): { a: number; e: number } => {
      const i = indexOfBody(snap, 'planet');
      let mass = 0;
      const c = [0, 0, 0];
      const u = [0, 0, 0];
      for (let k = 0; k < snap.n; k++) {
        if (k === i) continue;
        const mk = numOf(snap, k, OFF_MASS);
        mass += mk;
        for (let d = 0; d < 3; d++) {
          c[d]! += mk * vecOf(snap, k, OFF_POS)[d]!;
          u[d]! += mk * vecOf(snap, k, OFF_VEL)[d]!;
        }
      }
      const x = vecOf(snap, i, OFF_POS);
      const v = vecOf(snap, i, OFF_VEL);
      const el = elementsFromState([x[0] - c[0]! / mass, x[1] - c[1]! / mass, x[2] - c[2]! / mass], [v[0] - u[0]! / mass, v[1] - u[1]! / mass, v[2] - u[2]! / mass], mass);
      return { a: semiMajorAxis(el), e: el.e };
    };
    const first = core.handle({ type: 'advance', until: 0, budgetMs: Infinity }) as SimSnapshot;
    const before = about(first);
    const log = runLogged(core, 100000 * total, 25 * total, (snap) => mergerOf(snap).last !== null);
    const after = about(log.last);
    const f = mergerOf(log.last).last!.remnant.radiated / total;
    console.log(`merger-planet: eccentricity ${before.e.toExponential(1)} -> ${after.e.toFixed(4)} (a sudden loss of ${(100 * f).toFixed(2)} percent predicts ${(f / (1 - f)).toFixed(4)}), semi-major axis x ${(after.a / before.a).toFixed(4)} (predicted ${((1 - f) / (1 - 2 * f)).toFixed(4)})`);
    expect(log.last.n).toBe(2);
    expect(before.e).toBeLessThan(5e-3);
    // e' = f / (1 - f) and a' / a = (1 - f) / (1 - 2 f), derived in merger.test.ts.
    expect(Math.abs(after.e - f / (1 - f))).toBeLessThan(5e-3);
    expect(Math.abs(after.a / before.a - (1 - f) / (1 - 2 * f))).toBeLessThan(5e-3);
    expect(after.e).toBeCloseTo(0.05, 2);
    expect(after.a / before.a).toBeCloseTo(1.05, 2);
  });

  it('three holes: the inner pair merges beside the third, which stays in orbit about three and a half minutes from a merger of its own', () => {
    const p = play('merger-three-holes');
    describeRun('merger-three-holes', p);
    expectOneMerger(p);
    expect(eventsOf(p.log.events, 'merger-start')[0]!.ids).toEqual(['primary', 'secondary']);
    expect(p.log.last.meta.map((b) => b.id).sort()).toEqual(['primary', 'third']);
    const ia = indexOfBody(p.log.last, 'primary');
    const ic = indexOfBody(p.log.last, 'third');
    const m1 = numOf(p.log.last, ia, OFF_MASS);
    const m2 = numOf(p.log.last, ic, OFF_MASS);
    const x = vecOf(p.log.last, ic, OFF_POS).map((v, c) => v - vecOf(p.log.last, ia, OFF_POS)[c]!);
    const v = vecOf(p.log.last, ic, OFF_VEL).map((u, c) => u - vecOf(p.log.last, ia, OFF_VEL)[c]!);
    const el = elementsFromState([x[0]!, x[1]!, x[2]!], [v[0]!, v[1]!, v[2]!], m1 + m2);
    // Still bound, on a slightly loosened orbit.
    expect(el.e).toBeLessThan(0.2);
    const minutes = (mergerTime(semiMajorAxis(el), el.e, m1, m2) * SIM_TIME_S) / 60;
    console.log(`merger-three-holes: the remnant and the third hole are left ${(semiMajorAxis(el) / (m1 + m2)).toFixed(1)} M apart with eccentricity ${el.e.toFixed(3)}; Peters' time to their merger ${minutes.toFixed(2)} minutes`);
    // "about three and a half minutes of their own time".
    expect(minutes).toBeGreaterThan(3);
    expect(minutes).toBeLessThan(4.2);
    // "which at this slowed speed would be hours".
    expect(minutes / scenarios.find((s) => s.id === 'merger-three-holes')!.warp / 60).toBeGreaterThan(2);
    // The books hold with a third body there.
    const books = mergerOf(p.log.last).books;
    const momentum = p.log.last.diag.momentum;
    for (let c = 0; c < 3; c++) expect(Math.abs(momentum[c]! + books.radiatedMomentum[c]!)).toBeLessThan(1e-8);
  });
});
