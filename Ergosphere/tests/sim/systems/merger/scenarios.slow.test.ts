// The merging pairs of the catalog run to the end on the real core (plan T25's checks): every
// statement the texts make about what happens is measured here and printed. Each scene takes
// between a few and a few dozen orbits; together they are too long for the ordinary suite.
import { describe, expect, it } from 'vitest';
import { strainAt } from '../../../../src/contracts/gw';
import { type Body, type Scene } from '../../../../src/contracts/scene';
import { OFF_CHI, OFF_MASS, OFF_POS, OFF_VEL, indexOfBody, numOf, vecOf, type SimEvent, type SimSnapshot } from '../../../../src/contracts/sim';
import { C_M_S, DAY_S, G_SI, SIM_TIME_S } from '../../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../../src/data/blackholes';
import { elementsFromState, mergerTime, semiMajorAxis } from '../../../../src/physics/orbits';
import { scenarios } from '../../../../src/sim/systems/merger/scenarios';
import { GW150914_ORBITS, GW190412_INCLINATION, GW190412_ORBITS, KICK_SPIN, KICK_START_ANGLE, PRECESSION, START_ORBITS, gw190412Pair, orbitAxis, startOf } from '../../../../src/sim/systems/merger/scenes';
import { higherStrain, qnm } from '../../../../src/physics/merger/index';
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
  /** The first hole's spin in the snapshot that reported the hand-over: held still from then on, so the spin the model was given. */
  readonly spinAtHandOver: readonly [number, number, number];
}

/** Run a scenario until its merger has rung down. */
function play(id: string, change?: (scene: Scene) => Scene): Played {
  const def = scenarios.find((s) => s.id === id)!;
  const scene = change ? change(def.build()) : def.build();
  const total = scene.bodies[0]!.mass + scene.bodies[1]!.mass;
  const { core, merger } = hosted(scene);
  let peakAmplitude = 0;
  let spinAtHandOver: readonly [number, number, number] = [0, 0, 0];
  const began = performance.now();
  const log = runLogged(core, 100000 * total, 25 * total, (snap) => {
    if (snap.events.some((e) => e.type === 'merger-start')) spinAtHandOver = vecOf(snap, indexOfBody(snap, 'primary'), OFF_CHI);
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
  const [b0, b1] = scene.bodies as readonly [Body, Body];
  const simulated = id === 'gw190412' && b0.kind === 'blackhole' ? startOf(b0.mass, b1.mass, GW190412_ORBITS, b0.chi).orbits : startOf(b0.mass, b1.mass, id === 'gw150914' ? GW150914_ORBITS : START_ORBITS).orbits;
  const modelled = latest.wave.sample(latest.wave.peakTime).phase / (2 * Math.PI);
  return { scene, log, latest, orbits: simulated + modelled, peakAmplitude, wallMs, spinAtHandOver };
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

describe('GW150914 from three orbits before hand-over to the ringdown', () => {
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
    // Rev 6 (visitor QA): the label no longer says "Larger hole" once the two are one.
    expect(p.log.last.meta.map((b) => b.name)).toEqual(['Merged hole']);
    // The books.
    const books = mergerOf(p.log.last).books;
    expect(last.remnant.mass + books.radiatedMass).toBeCloseTo(35.6 + 30.6, 9);
    for (let c = 0; c < 3; c++) expect(Math.abs(p.log.last.diag.momentum[c]! + books.radiatedMomentum[c]!)).toBeLessThan(1e-10);
  });

  it('takes about fourteen orbits and about a second, and about 19 s of a visit, as its text says', () => {
    expect(def.blurb).toContain('about fourteen orbits before the end');
    expect(p.orbits).toBeGreaterThan(13);
    expect(p.orbits).toBeLessThan(15.5);
    // Visitor QA (Rev 3): the merger within 15 to 20 s of a visit at the scene's warp.
    console.log(`gw150914: peak after ${(last.tPeak * SIM_TIME_S / def.warp).toFixed(1)} s of a visit at warp ${def.warp}`);
    expect((last.tPeak * SIM_TIME_S) / def.warp).toBeGreaterThan(15);
    expect((last.tPeak * SIM_TIME_S) / def.warp).toBeLessThan(20);
    expect(def.blurb).toContain('takes about a second');
    const seconds = last.tPeak * SIM_TIME_S;
    expect(seconds).toBeGreaterThan(0.85);
    expect(seconds).toBeLessThan(1.25);
    // "For the first three orbits that is the simulation itself".
    expect(def.blurb).toContain('For the first three orbits');
    expect(Math.abs(p.orbits - p.latest.wave.sample(p.latest.wave.peakTime).phase / (2 * Math.PI) - GW150914_ORBITS)).toBeLessThan(0.3);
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

describe('GW190412 from three and a half orbits before hand-over to the ringdown (Rev 5)', () => {
  const p = play('gw190412');
  const def = scenarios.find((s) => s.id === 'gw190412')!;
  const record = KNOWN_HOLES.find((h) => h.id === 'gw190412')!;
  const last = mergerOf(p.log.last).last!;

  it('inspirals, is handed over once and rings down to the published remnant', () => {
    describeRun('gw190412', p);
    expectOneMerger(p);
    const m = record.merger!;
    const inside = (value: number, q: { value: number; plus?: number; minus?: number }): boolean => value <= q.value + (q.plus ?? 0) && value >= q.value - (q.minus ?? 0);
    console.log(`gw190412: remnant ${last.remnant.mass.toFixed(2)} (published ${m.remnant.mass.value} -${m.remnant.mass.minus} +${m.remnant.mass.plus}), spin ${last.spin.toFixed(3)} (published ${m.remnant.spin.value} -${m.remnant.spin.minus} +${m.remnant.spin.plus}), kick ${(last.kickSpeed / KM_S).toFixed(0)} km/s, outside calibration ${last.remnant.outsideCalibration}, higher modes ${(100 * (last.higherShare ?? 0)).toFixed(1)} percent of the energy`);
    expect(inside(last.remnant.mass, m.remnant.mass)).toBe(true);
    expect(inside(last.spin, m.remnant.spin)).toBe(true);
    const books = mergerOf(p.log.last).books;
    expect(last.remnant.mass + books.radiatedMass).toBeCloseTo(m.primary.mass.value + m.secondary.mass.value, 9);
    for (let c = 0; c < 3; c++) expect(Math.abs(p.log.last.diag.momentum[c]! + books.radiatedMomentum[c]!)).toBeLessThan(1e-10);
  });

  it('takes three and a half simulated orbits and merges within 15 to 20 s of a visit', () => {
    const [b0, b1] = p.scene.bodies as readonly [Body, Body];
    const wait = startOf(b0.mass, b1.mass, GW190412_ORBITS, b0.kind === 'blackhole' ? b0.chi : undefined);
    const seconds = last.tPeak * SIM_TIME_S;
    console.log(`gw190412: hand-over after ${(wait.timeToHandOver * SIM_TIME_S / def.warp).toFixed(1)} s of a visit (${wait.orbits.toFixed(2)} orbits); ${p.orbits.toFixed(1)} orbits to the peak, after ${seconds.toFixed(3)} s, ${(seconds / def.warp).toFixed(1)} s of a visit at warp ${def.warp}; tilt ${(gw190412Pair().tilt1 * 180 / Math.PI).toFixed(2)} deg`);
    expect(Math.abs(p.orbits - p.latest.wave.sample(p.latest.wave.peakTime).phase / (2 * Math.PI) - GW190412_ORBITS)).toBeLessThan(0.3);
    expect(seconds / def.warp).toBeGreaterThan(15);
    expect(seconds / def.warp).toBeLessThan(20);
    expect(def.blurb).toContain('about 37 solar masses spinning at about 0.68');
    expect(Math.round(last.remnant.mass)).toBe(37);
    expect(last.spin).toBeCloseTo(0.68, 2);
  });

  it('carries an overtone a fifth above the chirp, about a quarter as strong in the ringing and a little sharper, with about an eighth of the energy', () => {
    const wave = p.latest.wave;
    // In the chirp: the (3,3) wave at exactly 1.5 times the (2,2) wave's frequency.
    const chirp = wave.modesAt(0.5 * wave.attachTime);
    expect(chirp.map((m) => `${m.l}${m.m}`)).toEqual(['22', '33', '21', '44']);
    expect(chirp[1]!.omega / chirp[0]!.omega).toBeCloseTo(1.5, 12);
    expect(def.blurb).toContain('one and a half times the main pitch, a musical fifth above it');
    // In the ringing: the remnant's tones as the summary gives them (Berti, Cardoso and Will's
    // fits, plan T24's qnm.ts) and Kamaretsos et al.'s ratio for these masses (0.248).
    const rings = last.rings!;
    expect(rings.map((r) => `${r.l}${r.m}`)).toEqual(['22', '33', '21', '44']);
    const pitch = rings[1]!.omega / rings[0]!.omega;
    console.log(`gw190412: the remnant rings in (2,2) at M omega ${(rings[0]!.omega * last.remnant.mass).toFixed(4)}, (3,3) at ${(rings[1]!.omega * last.remnant.mass).toFixed(4)} (${pitch.toFixed(4)} times), (3,3) ${rings[1]!.ratio.toFixed(3)} as strong; overtones carry ${(100 * last.higherShare!).toFixed(1)} percent of the energy`);
    expect(rings[1]!.omega).toBeCloseTo(qnm(last.remnant.mass, last.spin, 3, 3, 0).omega, 12);
    expect(pitch).toBeGreaterThan(1.5);
    expect(pitch).toBeLessThan(1.65);
    expect(def.blurb).toContain('about a quarter as strong as the main one and a little sharper than a fifth');
    expect(rings[1]!.ratio).toBeCloseTo(0.25, 2);
    expect(def.blurb).toContain('The overtones carry about an eighth of the energy');
    expect(last.higherShare!).toBeGreaterThan(0.1);
    expect(last.higherShare!).toBeLessThan(0.15);
  });

  it('puts the modes in extras.merger for readers that will play or draw them, loud from the side and silent down the axis', () => {
    const { core } = hosted(p.scene);
    const total = p.scene.bodies[0]!.mass + p.scene.bodies[1]!.mass;
    let seen = 0;
    let side = 0;
    let axis = 0;
    let quad = 0;
    runLogged(core, 100000 * total, 25 * total, (snap) => {
      const extra = mergerOf(snap);
      const now = extra.active[0];
      if (now && now.stage === 'pair' && now.modes && now.i3 && now.j2) {
        seen++;
        expect(now.modes.length).toBe(4);
        expect(now.modes[1]!.amplitude).toBeGreaterThan(0);
        expect(now.modes[1]!.omega / now.modes[0]!.omega).toBeGreaterThan(1.49);
        // The observer of the scene, 60 degrees off the axis, against one straight down the
        // orbit's axis at hand-over, where the (3,3) and (2,1) patterns vanish.
        const obs = p.scene.observer;
        const h = higherStrain(now.i3, now.j2, obs.inclination, obs.azimuth, 1);
        side = Math.max(side, Math.hypot(h.plus, h.cross));
        const [, , ax] = p.latest.wave.basis;
        const down = higherStrain(now.i3, now.j2, Math.acos(Math.max(-1, Math.min(1, ax[2]))), Math.atan2(ax[1], ax[0]), 1);
        axis = Math.max(axis, Math.hypot(down.plus, down.cross));
        quad = Math.max(quad, now.modes[0]!.amplitude);
      }
      return extra.last !== null && extra.active.length === 0;
    });
    console.log(`gw190412: ${seen} snapshots with the modes; largest higher-mode strain x distance ${side.toExponential(3)} at 60 degrees, ${axis.toExponential(3)} down the axis; (2,2) amplitude up to ${quad.toExponential(3)}`);
    expect(seen).toBeGreaterThan(10);
    expect(side).toBeGreaterThan(0.05 * quad);
    expect(axis).toBeLessThan(1e-6 * side);
    expect(p.scene.observer.inclination).toBeCloseTo(GW190412_INCLINATION, 15);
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

  it('superkick: the spins turn a quarter turn, the remnant leaves along the orbit\'s axis at about 3,300 km/s, and the momentum books balance', () => {
    const p = play('merger-superkick');
    describeRun('merger-superkick', p);
    expectOneMerger(p);
    const last = mergerOf(p.log.last).last!;
    const speed = last.kickSpeed / KM_S;
    // The fit's largest value for these spins is chi V11 = 0.9 x 3677.76 = 3,310 km/s (Gerosa
    // and Kesden 2016, equations 44 to 47). Rev 3: the spins turn on the way in (plan T07 Rev 6),
    // and the scene starts them where the turn brings them along the line at hand-over.
    const best = KICK_SPIN * 3677.76;
    // "about a quarter turn on the way in", and "they lie along it again at the merger": the spin
    // as the model holds it against the line between the holes at hand-over.
    const start = p.scene.bodies[0]!.kind === 'blackhole' ? p.scene.bodies[0]!.chi : [0, 0, 0];
    const [toFirst, , handAxis] = p.latest.wave.basis;
    const spinAt = p.spinAtHandOver;
    const turned = Math.acos((spinAt[0] * start[0] + spinAt[1] * start[1] + spinAt[2] * start[2]) / (KICK_SPIN * KICK_SPIN)) * 180 / Math.PI;
    const alongLine = Math.abs(spinAt[0] * toFirst[0] + spinAt[1] * toFirst[1] + spinAt[2] * toFirst[2]) / KICK_SPIN;
    console.log(`merger-superkick: ${speed.toFixed(0)} km/s, ${(100 * speed / best).toFixed(1)} percent of the fit's best ${best.toFixed(0)}; spins turned ${turned.toFixed(1)} deg by hand-over, |cos| of their angle to the line ${alongLine.toFixed(4)}`);
    expect(turned).toBeGreaterThan(70);
    expect(turned).toBeLessThan(115);
    expect(alongLine).toBeGreaterThan(0.95);
    expect(speed).toBeLessThanOrEqual(best * 1.001);
    expect(speed).toBeGreaterThan(0.95 * best);
    expect(Math.abs(speed / 3300 - 1)).toBeLessThan(0.05);
    // Straight out of the plane the orbit has at hand-over, which the turning spins have barely tilted.
    const kick = last.remnant.kick;
    expect(Math.abs(kick[0] * handAxis[0] + kick[1] * handAxis[1] + kick[2] * handAxis[2]) / last.kickSpeed).toBeGreaterThan(0.999);
    const axis = orbitAxis(p.scene);
    expect(axis[0] * handAxis[0] + axis[1] * handAxis[1] + axis[2] * handAxis[2]).toBeGreaterThan(0.999);
    expect(KICK_START_ANGLE).toBe(0);
    // The remnant moves at the kick (the pair was at rest), and the worker's momentum plus the waves' is still zero.
    const i = indexOfBody(p.log.last, 'primary');
    expect(Math.hypot(...vecOf(p.log.last, i, OFF_VEL)) / last.kickSpeed).toBeCloseTo(1, 9);
    const books = mergerOf(p.log.last).books;
    const momentum = p.log.last.diag.momentum;
    for (let c = 0; c < 3; c++) expect(Math.abs(momentum[c]! + books.radiatedMomentum[c]!)).toBeLessThan(1e-10);
    expect(Math.hypot(...momentum)).toBeGreaterThan(0.5);
    expect(last.remnant.outsideCalibration).toBe(false);
  });

  it('superkick: "started three eighths of a turn further round, the same pair would give hardly any kick"', () => {
    const turn = (3 / 8) * 2 * Math.PI;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const p = play('merger-superkick', (scene) => ({
      ...scene,
      bodies: scene.bodies.map((b) => (b.kind === 'blackhole' ? { ...b, chi: [c * b.chi[0] - s * b.chi[1] + 0, s * b.chi[0] + c * b.chi[1] + 0, b.chi[2]] as const } : b)),
    }));
    const speed = mergerOf(p.log.last).last!.kickSpeed / KM_S;
    console.log(`merger-superkick with the spins started 135 deg further round: ${speed.toFixed(0)} km/s, ${(100 * speed / (KICK_SPIN * 3677.76)).toFixed(1)} percent of the fit's best`);
    expect(speed).toBeLessThan(0.15 * KICK_SPIN * 3677.76);
  });

  it('precessing spins: the plane tips by up to about 26 degrees and swings round nearly twice in about 3.3 s, the waves\' strength swells and fades by about a fifth, then one merger', () => {
    const def = scenarios.find((s) => s.id === 'merger-precession')!;
    const scene = def.build();
    const total = PRECESSION.m1 + PRECESSION.m2;
    const { core } = hosted(scene);
    const inc = scene.observer.inclination;
    const toObserver = [Math.sin(inc) * Math.cos(scene.observer.azimuth), Math.sin(inc) * Math.sin(scene.observer.azimuth), Math.cos(inc)];
    const dot = (u: readonly number[], w: readonly number[]): number => u[0]! * w[0]! + u[1]! * w[1]! + u[2]! * w[2]!;
    // Total angular momentum to lowest order, J = L_N + S1 + S2 with S = chi m^2 (Kidder 1995,
    // equation 2.8): the orbit's axis turns about it.
    const mu = (PRECESSION.m1 * PRECESSION.m2) / total;
    let basis: [number[], number[]] | null = null;
    let tilt = 0;
    let turned = 0;
    let lastAngle: number | null = null;
    let low = Infinity;
    let high = 0;
    let handOver: number | null = null;
    let steps = 0;
    const began = performance.now();
    const log = runLogged(core, 60000 * total, 5 * total, (snap) => {
      steps += snap.diag.steps;
      if (handOver === null && snap.events.some((e) => e.type === 'merger-start')) handOver = snap.t;
      if (handOver !== null) return mergerOf(snap).last !== null && mergerOf(snap).active.length === 0;
      const a = indexOfBody(snap, 'primary');
      const b = indexOfBody(snap, 'secondary');
      const r = [0, 1, 2].map((k) => vecOf(snap, a, OFF_POS)[k]! - vecOf(snap, b, OFF_POS)[k]!);
      const v = [0, 1, 2].map((k) => vecOf(snap, a, OFF_VEL)[k]! - vecOf(snap, b, OFF_VEL)[k]!);
      const h = [r[1]! * v[2]! - r[2]! * v[1]!, r[2]! * v[0]! - r[0]! * v[2]!, r[0]! * v[1]! - r[1]! * v[0]!];
      const l = h.map((x) => x / Math.hypot(...h));
      if (!basis) {
        const c1 = vecOf(snap, a, OFF_CHI);
        const c2 = vecOf(snap, b, OFF_CHI);
        const j = [0, 1, 2].map((k) => mu * h[k]! + PRECESSION.m1 ** 2 * c1[k]! + PRECESSION.m2 ** 2 * c2[k]!);
        const jHat = j.map((x) => x / Math.hypot(...j));
        const e1 = [1 - jHat[0]! * jHat[0]!, -jHat[0]! * jHat[1]!, -jHat[0]! * jHat[2]!];
        const e1Hat = e1.map((x) => x / Math.hypot(...e1));
        basis = [e1Hat, [jHat[1]! * e1Hat[2]! - jHat[2]! * e1Hat[1]!, jHat[2]! * e1Hat[0]! - jHat[0]! * e1Hat[2]!, jHat[0]! * e1Hat[1]! - jHat[1]! * e1Hat[0]!]];
      }
      tilt = Math.max(tilt, Math.acos(Math.min(1, l[2]!)));
      const angle = Math.atan2(dot(l, basis[1]), dot(l, basis[0]));
      if (lastAngle !== null) {
        let d = angle - lastAngle;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        turned += d;
      }
      lastAngle = angle;
      // The quadrupole wave's strength towards the observer, for a circular orbit whose axis is
      // at angle iota to the line of sight: |h| goes as sqrt(((1 + cos^2 iota) / 2)^2 + cos^2 iota),
      // the two polarizations of the textbook pattern (contracts/gw.ts).
      const ci = dot(l, toObserver);
      const f = Math.hypot((1 + ci * ci) / 2, ci);
      low = Math.min(low, f);
      high = Math.max(high, f);
      return false;
    });
    const seconds = (handOver ?? NaN) * SIM_TIME_S;
    const mean = (low + high) / 2;
    const last = mergerOf(log.last).last;
    console.log(`merger-precession: hand-over after ${seconds.toFixed(3)} s (${(seconds / def.warp).toFixed(1)} s of a visit at warp ${def.warp}); orbit's axis tilted up to ${(tilt * 180 / Math.PI).toFixed(1)} deg, turned ${(Math.abs(turned) / (2 * Math.PI)).toFixed(2)} times about J; wave strength towards the observer ${low.toFixed(3)} to ${high.toFixed(3)} (${(100 * (high - mean) / mean).toFixed(1)} percent either way); ${steps} steps in ${(performance.now() - began).toFixed(0)} ms; remnant spin ${last?.spin.toFixed(3)}, kick ${((last?.kickSpeed ?? NaN) / KM_S).toFixed(0)} km/s`);
    // Plan T07 Rev 6 measured the axis of a misaligned 30 + 20 pair from 20 M tilting up to 26.6 degrees.
    expect(tilt * 180 / Math.PI).toBeGreaterThan(22);
    expect(tilt * 180 / Math.PI).toBeLessThan(30);
    // "swings round nearly twice".
    expect(Math.abs(turned) / (2 * Math.PI)).toBeGreaterThan(1.5);
    expect(Math.abs(turned) / (2 * Math.PI)).toBeLessThan(2);
    // "about three and a third seconds of the holes' own time, half a minute here".
    expect(seconds).toBeGreaterThan(3.1);
    expect(seconds).toBeLessThan(3.6);
    expect(seconds / def.warp).toBeGreaterThan(25);
    expect(seconds / def.warp).toBeLessThan(40);
    // "about a fifth either way".
    expect((high - mean) / mean).toBeGreaterThan(0.15);
    expect((high - mean) / mean).toBeLessThan(0.25);
    // "and then the two become one".
    expect(log.events.filter((e) => e.type !== 'notice').map((e) => e.type)).toEqual(['merger-start', 'merger-peak', 'remnant']);
    expect(Array.from(log.last.state).every(Number.isFinite)).toBe(true);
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
    // To the end of the ringdown: the radiated mass leaves over it (Rev 3), not all at the peak.
    const log = runLogged(core, 100000 * total, 25 * total, (snap) => mergerOf(snap).last !== null && mergerOf(snap).active.length === 0);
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
    // "which at this slowed speed would be more than an hour" (Rev 6: warp 0.05).
    const def = scenarios.find((s) => s.id === 'merger-three-holes')!;
    expect(def.blurb).toContain('would be more than an hour');
    expect(minutes / def.warp / 60).toBeGreaterThan(1);
    // Rev 6 (visitor QA: the first merger came after about 46 s of a visit at warp 0.02): the
    // inner pair's peak within 15 to 20 s of a visit at the scene's warp.
    const last = mergerOf(p.log.last).last!;
    console.log(`merger-three-holes: peak after ${((last.tPeak * SIM_TIME_S) / def.warp).toFixed(1)} s of a visit at warp ${def.warp}`);
    expect((last.tPeak * SIM_TIME_S) / def.warp).toBeGreaterThan(15);
    expect((last.tPeak * SIM_TIME_S) / def.warp).toBeLessThan(20);
    // The books hold with a third body there.
    const books = mergerOf(p.log.last).books;
    const momentum = p.log.last.diag.momentum;
    for (let c = 0; c < 3; c++) expect(Math.abs(momentum[c]! + books.radiatedMomentum[c]!)).toBeLessThan(1e-8);
  });
});
