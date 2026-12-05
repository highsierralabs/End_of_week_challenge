// The merger system on the real core (plan T25's checks): a pair that spirals together is taken
// over once, becomes one remnant with plan T24's fitted values, and the books of mass and
// momentum balance; while the model plays, the holes are where its illustration puts them and
// the wave history carries its wave.
import { describe, expect, it } from 'vitest';
import { GW_STRIDE, sampleQ2 } from '../../../../src/contracts/gw';
import { OFF_CHI, OFF_MASS, OFF_POS, OFF_VEL, indexOfBody, numOf, vecOf, type SimEvent, type SimSnapshot } from '../../../../src/contracts/sim';
import { C_M_S } from '../../../../src/contracts/units';
import { remnant as fittedRemnant } from '../../../../src/physics/merger/index';
import { MERGER_SYSTEM_ID } from '../../../../src/sim/core/core';
import { REMNANT_NAME, mergerSystemDef, remnantName } from '../../../../src/sim/systems/merger/engine';
import { SKIP_OPTION } from '../../../../src/sim/systems/merger/wire';
import { hole, planet, run, sceneOf } from '../../core/scenes';
import { eventTypes, gwOf, hosted, mergerCore, mergerOf, pairScene, runLogged } from './scenes';

const KM_S = 1e3 / C_M_S;

type Of<T extends SimEvent['type']> = Extract<SimEvent, { type: T }>;
const eventsOf = <T extends SimEvent['type']>(events: readonly SimEvent[], type: T): Of<T>[] => events.filter((e): e is Of<T> => e.type === type);

/** Total momentum of a snapshot's bodies: the Newtonian sum the worker's diagnostic reports. */
const momentumOf = (snap: SimSnapshot): readonly [number, number, number] => snap.diag.momentum;

describe('merger system: an equal pair without spin', () => {
  const m = 60;
  const scene = pairScene(30, 30, 3);
  const { core, merger } = hosted(scene);
  // Sliced finely enough to look at the pair while the model holds it.
  const log = runLogged(core, 4000 * m, 2 * m, (snap) => mergerOf(snap).last !== null && mergerOf(snap).active.length === 0, true);
  const start = eventsOf(log.events, 'merger-start');
  const peak = eventsOf(log.events, 'merger-peak');
  const made = eventsOf(log.events, 'remnant');

  it('is taken over once, peaks once and leaves one remnant, in that order', () => {
    expect(start.length).toBe(1);
    expect(peak.length).toBe(1);
    expect(made.length).toBe(1);
    const order = eventTypes(log.events).filter((t) => t !== 'notice');
    expect(order).toEqual(['merger-start', 'merger-peak', 'remnant']);
    expect(start[0]!.ids).toEqual(['a', 'b']);
    expect(peak[0]!.t).toBeGreaterThan(start[0]!.t);
    expect(made[0]!.t).toBe(peak[0]!.t);
    // The heavier hole (the first, for equal masses) keeps its id as the remnant.
    expect(made[0]!.id).toBe('a');
    expect(made[0]!.from).toEqual(['a', 'b']);
    expect(made[0]!.info.modelled).toBe(true);
    expect(log.last.n).toBe(1);
    expect(log.last.meta[0]!.id).toBe('a');
    expect(merger().held).toBe(0);
    // Nothing was refused and no system was switched off on the way.
    expect(eventsOf(log.events, 'refused')).toEqual([]);
    expect(eventsOf(log.events, 'system-disabled')).toEqual([]);
  });

  it('leaves a remnant with the published spin and mass', () => {
    const info = made[0]!.info;
    // Hofmann, Barausse and Rezzolla 2016 (arXiv:1605.01938), equation 11: the remnant of two
    // equal holes without spin has spin 0.68646 +- 0.00004 (from Scheel et al. 2009). Plan
    // T24's check allows 0.002.
    expect(Math.abs(info.chi[2] - 0.686)).toBeLessThan(0.002);
    expect(Math.hypot(info.chi[0], info.chi[1])).toBeLessThan(1e-12);
    // Barausse, Morozova and Rezzolla 2012 (arXiv:1206.3803), equation 12: such a pair radiates
    // 4 p0 nu... which for equal masses is p0 = 0.04827 +- 0.00039 of the total mass. Plan
    // T24's check allows 0.3 points round 4.8 percent.
    expect(Math.abs(info.radiated / m - 0.048)).toBeLessThan(0.003);
    expect(Math.hypot(...info.kick)).toBe(0);
    expect(info.outsideCalibration).toBe(false);
    // The live hole has those numbers.
    const i = indexOfBody(log.last, 'a');
    expect(numOf(log.last, i, OFF_MASS)).toBe(info.mass);
    expect(vecOf(log.last, i, OFF_CHI)).toEqual(info.chi);
    // And they are plan T24's fit for the state at hand-over, as predicted when the model took over.
    expect(start[0]!.predicted).toEqual(info);
    const wave = merger().latest!.wave;
    expect(info.mass).toBe(wave.remnant.mass);
  });

  it('balances the books of mass and momentum', () => {
    const books = mergerOf(log.last).books;
    const info = made[0]!.info;
    // Remnant plus radiated is what went in. The fit is the only inexact part, and it is the
    // same number on both sides: to rounding.
    expect(info.mass + books.radiatedMass).toBeCloseTo(m, 10);
    expect(books.radiatedMass).toBeCloseTo(info.radiated, 10);
    // The pair began at rest; with no kick the remnant is at rest where the centre of mass was.
    const i = indexOfBody(log.last, 'a');
    const p0 = [0, 0, 0];
    const p = momentumOf(log.last);
    for (let c = 0; c < 3; c++) expect(Math.abs(p[c]! + books.radiatedMomentum[c]! - p0[c]!)).toBeLessThan(1e-12 * m);
    expect(Math.hypot(...vecOf(log.last, i, OFF_POS))).toBeLessThan(1e-9 * m);
    expect(Math.hypot(...vecOf(log.last, i, OFF_VEL))).toBeLessThan(1e-12);
  });

  it('draws the two holes on plan T24\'s illustrative path while it holds them', () => {
    const { t0, wave } = merger().latest!;
    let looked = 0;
    let worst = 0;
    let lastBlend = 0;
    for (const snap of log.snapshots) {
      const active = mergerOf(snap).active[0];
      if (!active || active.stage !== 'pair') continue;
      const ia = indexOfBody(snap, 'a');
      const ib = indexOfBody(snap, 'b');
      const want = wave.illustrativePositions(snap.t - t0);
      const a = vecOf(snap, ia, OFF_POS);
      const b = vecOf(snap, ib, OFF_POS);
      for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(a[c]! - want.pos1[c]!), Math.abs(b[c]! - want.pos2[c]!));
      // The payload for the picture names the same places, and its blend only ever rises.
      expect(active.pos1).toEqual(a);
      expect(active.pos2).toEqual(b);
      expect(active.blend).toBeGreaterThanOrEqual(lastBlend);
      expect(active.blend).toBeLessThanOrEqual(1);
      lastBlend = active.blend;
      looked++;
    }
    console.log(`equal pair: ${looked} looks while held, worst distance from the illustrative path ${(worst / m).toExponential(2)} M`);
    expect(looked).toBeGreaterThan(10);
    expect(worst).toBeLessThan(1e-9 * m);
    expect(lastBlend).toBeGreaterThan(0);
  });

  it('carries the model\'s wave in the history, joined to the inspiral without a click', () => {
    const { t0, wave } = merger().latest!;
    const final = gwOf(log.last);
    // After hand-over the history IS the model: the pair is alone and its centre of mass at rest.
    // (Samples from before the grid was last refined are the cubic through older samples.)
    const s: number[] = [0, 0, 0, 0, 0, 0];
    let peakValue = 0;
    let worst = 0;
    let compared = 0;
    for (let k = 0; k < final.count; k++) {
      const t = final.t0 + k * final.dt;
      if (!(t > t0)) continue;
      const want = wave.sample(t - t0).q2;
      for (let c = 0; c < GW_STRIDE; c++) worst = Math.max(worst, Math.abs(final.q2[k * GW_STRIDE + c]! - want[c]!));
      peakValue = Math.max(peakValue, Math.hypot((final.q2[k * GW_STRIDE]! - final.q2[k * GW_STRIDE + 3]!) / 2, final.q2[k * GW_STRIDE + 1]!));
      compared++;
    }
    console.log(`equal pair: history against the model over ${compared} samples, worst difference ${(worst / peakValue).toExponential(2)} of the peak`);
    expect(compared).toBeGreaterThan(200);
    expect(worst).toBeLessThan(1e-3 * peakValue);
    // The largest amplitude of the rotating quadrupole in the history is the model's strain peak.
    expect(Math.abs(peakValue / wave.strainPeakAmplitude - 1)).toBeLessThan(0.01);

    // Across hand-over, in a snapshot taken a little after it: no step larger than twice its
    // neighbours' (plan T25's "no click"), and the rotating part's amplitude and phase run on.
    const soon = log.snapshots.find((snap) => snap.t > t0 + 60 * m)!;
    const g = gwOf(soon);
    const amplitude = (k: number): number => Math.hypot((g.q2[k * GW_STRIDE]! - g.q2[k * GW_STRIDE + 3]!) / 2, g.q2[k * GW_STRIDE + 1]!);
    const phase = (k: number): number => Math.atan2(-g.q2[k * GW_STRIDE + 1]!, -(g.q2[k * GW_STRIDE]! - g.q2[k * GW_STRIDE + 3]!) / 2);
    const at = Math.round((t0 - g.t0) / g.dt);
    expect(at).toBeGreaterThan(8);
    expect(at).toBeLessThan(g.count - 8);
    const jump = (k: number): number => {
      let sum = 0;
      for (let c = 0; c < GW_STRIDE; c++) sum += (g.q2[(k + 1) * GW_STRIDE + c]! - g.q2[k * GW_STRIDE + c]!) ** 2;
      return Math.sqrt(sum);
    };
    let most = 0;
    let least = Infinity;
    for (let k = at - 6; k < at + 6; k++) {
      most = Math.max(most, jump(k));
      least = Math.min(least, jump(k));
      expect(Math.abs(amplitude(k + 1) / amplitude(k) - 1)).toBeLessThan(0.02);
      let turned = phase(k + 1) - phase(k);
      if (turned < -Math.PI) turned += 2 * Math.PI;
      // The wave turns at twice the orbital frequency, forwards, by about the same angle every sample.
      expect(turned).toBeGreaterThan(0.5 * 2 * wave.omega0 * g.dt);
      expect(turned).toBeLessThan(2 * 2 * wave.omega0 * g.dt);
    }
    console.log(`equal pair: sample-to-sample steps across hand-over differ by a factor ${(most / least).toFixed(3)} at most`);
    expect(most / least).toBeLessThan(2);
    expect(sampleQ2(g, t0, s)).toBe(true);
  });

  it('rings down at the remnant\'s published frequency and decay time', () => {
    const { t0, wave } = merger().latest!;
    const g = gwOf(log.last);
    const last = mergerOf(log.last).last!;
    // Berti, Cardoso and Will 2006 (arXiv:gr-qc/0512160), table VIII, l = m = 2, n = 0:
    // M omega = 1.5251 - 1.1568 (1 - j)^0.1292 and Q = 0.7000 + 1.4187 (1 - j)^-0.4990, which
    // for the spin 0.68646 give M omega = 0.5293 and Q = 3.231 (tau = 2 Q / omega = 12.21 M).
    const mass = made[0]!.info.mass;
    expect(Math.abs(last.ringdownOmega * mass - 0.5293)).toBeLessThan(0.001);
    expect(Math.abs(last.ringdownTau / mass - 12.21)).toBeLessThan(0.02);
    // Read both off the history, between 3 and 7 decay times after the peak.
    const amplitude = (k: number): number => Math.hypot((g.q2[k * GW_STRIDE]! - g.q2[k * GW_STRIDE + 3]!) / 2, g.q2[k * GW_STRIDE + 1]!);
    const phase = (k: number): number => Math.atan2(-g.q2[k * GW_STRIDE + 1]!, -(g.q2[k * GW_STRIDE]! - g.q2[k * GW_STRIDE + 3]!) / 2);
    const tPeak = t0 + wave.peakTime;
    const k1 = Math.ceil((tPeak + 3 * last.ringdownTau - g.t0) / g.dt);
    const k2 = Math.floor((tPeak + 7 * last.ringdownTau - g.t0) / g.dt);
    expect(k2).toBeLessThan(g.count);
    let turned = 0;
    for (let k = k1; k < k2; k++) {
      let d = phase(k + 1) - phase(k);
      if (d < -Math.PI) d += 2 * Math.PI;
      turned += d;
    }
    const span = (k2 - k1) * g.dt;
    const omega = turned / span;
    const tau = span / Math.log(amplitude(k1) / amplitude(k2));
    console.log(`ringdown read off the history: M omega ${(omega * mass).toFixed(4)} (fit 0.5293), tau ${(tau / mass).toFixed(3)} M (fit 12.21)`);
    expect(Math.abs(omega * mass - 0.5293)).toBeLessThan(0.01);
    expect(Math.abs(tau / mass - 12.21)).toBeLessThan(0.4);
  });

  it('reports the finished merger for the remnant card, and nothing active', () => {
    const extra = mergerOf(log.last);
    expect(extra.active).toEqual([]);
    const last = extra.last!;
    expect(last.ids).toEqual(['a', 'b']);
    expect(last.remnantId).toBe('a');
    expect(last.masses).toEqual([30, 30]);
    expect(last.remnant).toEqual(made[0]!.info);
    expect(last.kickSpeed).toBe(0);
    expect(last.tPeak).toBe(peak[0]!.t);
    expect(last.tHandOver).toBe(start[0]!.t);
    expect(['speed', 'isco-frequency']).toContain(last.cause);
    // The peak power of an equal pair without spin is about 1e-3 c^5 / G: GW150914, close to
    // such a pair, peaked at 3.6 (+0.4, -0.4) e56 erg/s (GWTC-1, Abbott et al. 2019, table III,
    // as plan T09's table holds it), which is 0.99e-3 of c^5 / G = 3.63e59 erg/s. The model is
    // rougher than that: held here to within a factor of 1.6 (scenarios.slow.test.ts holds the
    // GW150914 scene itself to twice the published interval).
    console.log(`equal pair: peak power ${last.peakLuminosity.toExponential(3)} c^5/G (GW150914 observed about 0.99e-3); energy matched: ${last.energyMatched}, rate matched: ${last.rateMatched}`);
    expect(last.peakLuminosity).toBeGreaterThan(0.99e-3 / 1.6);
    expect(last.peakLuminosity).toBeLessThan(0.99e-3 * 1.6);
    // It crosses a message port.
    expect(structuredClone(extra)).toEqual(extra);
    // A pair whose wave could not be given the fit's energy says so to the visitor.
    const notices = eventsOf(log.events, 'notice');
    expect(notices.length).toBe(last.energyMatched ? 0 : 1);
  });

  it('lets the radiated mass leave along the model\'s energy curve, not all at the peak (Rev 3)', () => {
    // The mass the waves carry off leaves as the model radiates it: the holes' mass, and the
    // shadow drawn from it, fall smoothly from the pair's 60 to the remnant's. At every look the
    // live mass plus the books' radiated mass is what went in.
    const info = made[0]!.info;
    let previous = m;
    let largest = 0;
    let atPeak = -1;
    for (const snap of log.snapshots) {
      let live = 0;
      for (let k = 0; k < snap.n; k++) live += numOf(snap, k, OFF_MASS);
      expect(Math.abs(live + mergerOf(snap).books.radiatedMass - m)).toBeLessThan(1e-10 * m);
      expect(live).toBeLessThanOrEqual(previous + 1e-12 * m);
      largest = Math.max(largest, previous - live);
      previous = live;
      if (atPeak < 0 && snap.events.some((e) => e.type === 'merger-peak')) atPeak = (m - live) / info.radiated;
    }
    console.log(`equal pair: share of the radiated mass gone at the peak look ${atPeak.toFixed(3)}; largest drop between looks 2 M apart ${(100 * largest / m).toFixed(3)} percent of the mass (all ${(100 * info.radiated / m).toFixed(2)} percent at once before)`);
    // Some leaves before the peak and some after it ("about four fifths of it by the peak", the
    // notes say), and no look sees more than a tenth of it go.
    expect(atPeak).toBeGreaterThan(0.7);
    expect(atPeak).toBeLessThan(0.9);
    expect(largest).toBeLessThan(0.1 * info.radiated);
    // At the end the remnant has exactly the fit's mass.
    expect(numOf(log.last, indexOfBody(log.last, 'a'), OFF_MASS)).toBe(info.mass);
  });

  it('gives the same result for the same commands', () => {
    const again = runLogged(mergerCore(scene), 4000 * m, 2 * m, (snap) => mergerOf(snap).last !== null && mergerOf(snap).active.length === 0);
    expect(again.last.t).toBe(log.last.t);
    expect(Array.from(again.last.state)).toEqual(Array.from(log.last.state));
    expect(Array.from(gwOf(again.last).q2)).toEqual(Array.from(gwOf(log.last).q2));
    expect(again.events).toEqual(log.events);
  });
});

describe('merger system: kicks and momentum', () => {
  it('sends the remnant of an unequal pair off at the fit\'s speed, with the momentum accounted for', () => {
    // Mass ratio 0.36, where the kick without spin is largest: 175.2 +- 11 km/s (Gonzalez et
    // al. 2007, arXiv:gr-qc/0610154, abstract). The pair drifts, so the lost mass carries momentum too.
    const m1 = 30;
    const m2 = 0.36 * m1;
    const total = m1 + m2;
    const drift = [2e-3, -1e-3, 5e-4] as const;
    const still = pairScene(m1, m2, 2);
    const scene = sceneOf(still.bodies.map((b) => ({ ...b, vel: [b.vel[0] + drift[0], b.vel[1] + drift[1], b.vel[2] + drift[2]] })));
    const { core, merger } = hosted(scene);
    const before = run(core, 0);
    const p0 = momentumOf(before);
    for (let c = 0; c < 3; c++) expect(p0[c]).toBeCloseTo(total * drift[c]!, 12);
    const log = runLogged(core, 4000 * total, 5 * total, (snap) => mergerOf(snap).last !== null);
    const info = eventsOf(log.events, 'remnant')[0]!.info;
    const speed = Math.hypot(...info.kick);
    console.log(`mass ratio 0.36: kick ${(speed / KM_S).toFixed(1)} km/s`);
    expect(Math.abs(speed / KM_S - 175.2)).toBeLessThan(11);
    // The remnant moves at the centre of mass's velocity plus the kick.
    const i = indexOfBody(log.last, 'a');
    const v = vecOf(log.last, i, OFF_VEL);
    for (let c = 0; c < 3; c++) expect(v[c]! - drift[c]!).toBeCloseTo(info.kick[c]!, 12);
    expect(info.kick).toEqual(merger().latest!.wave.remnant.kick);
    // The worker's momentum plus what the waves took is what there was.
    const p = momentumOf(log.last);
    const books = mergerOf(log.last).books;
    for (let c = 0; c < 3; c++) expect(Math.abs(p[c]! + books.radiatedMomentum[c]! - p0[c]!)).toBeLessThan(1e-12 * total);
    // And it is not a small entry: the remnant alone has lost and gained momentum.
    expect(Math.hypot(p[0] - p0[0], p[1] - p0[1], p[2] - p0[2])).toBeGreaterThan(1e-3);
    // The run stops at the peak, with part of the radiated mass still to leave over the ringdown
    // (Rev 3): the live mass plus what has left is what went in.
    expect(numOf(log.last, i, OFF_MASS) + books.radiatedMass).toBeCloseTo(total, 10);
    expect(numOf(log.last, i, OFF_MASS)).toBeGreaterThan(info.mass);
  });

  describe('opposite in-plane spins: the kick the fit gives for the spins and the line at hand-over', () => {
    // Since plan T07 Rev 6 the spins turn about the orbit's axis on the way in (Kidder 1995,
    // equations 2.4a and 2.4b) and the spin-spin force moves the orbit's phase, so the kick
    // depends on where the spins point relative to the line between the holes at hand-over, not
    // at the start (Campanelli et al. 2007, ApJ 659, L5; Gonzalez et al. 2007, PRL 98, 231101).
    // Each case starts the spins at a different angle, two orbits before hand-over.
    const spin = 0.8;
    const cases = [0, 60, 120].map((deg) => {
      const a = (deg * Math.PI) / 180;
      const chi1 = [spin * Math.cos(a), spin * Math.sin(a), 0] as const;
      const chi2 = [-chi1[0], -chi1[1], 0] as const;
      const { core, merger } = hosted(pairScene(30, 30, 2, { chi1, chi2 }));
      let handed: SimSnapshot | null = null;
      const log = runLogged(core, 4000 * 60, 10 * 60, (snap) => {
        if (handed === null && eventsOf(snap.events, 'merger-start').length > 0) handed = snap;
        return mergerOf(snap).last !== null && mergerOf(snap).active.length === 0;
      }, true);
      return { deg, chi1, log, handed: handed! as SimSnapshot, wave: merger().latest!.wave };
    });

    it('turns the spins on the way in and holds them still while the model plays', () => {
      for (const c of cases) {
        // While held, the spins are the ones the fit was given: every look at the pair shows them.
        const at = vecOf(c.handed, indexOfBody(c.handed, 'a'), OFF_CHI);
        let looks = 0;
        for (const snap of c.log.snapshots) {
          const act = mergerOf(snap).active[0];
          if (!act || act.stage !== 'pair') continue;
          expect(vecOf(snap, indexOfBody(snap, 'a'), OFF_CHI)).toEqual(at);
          looks++;
        }
        expect(looks).toBeGreaterThan(10);
        // Length kept (Kidder's equations conserve it), direction turned about the axis.
        expect(Math.hypot(...at)).toBeCloseTo(spin, 9);
        const turned = Math.acos((at[0] * c.chi1[0] + at[1] * c.chi1[1] + at[2] * c.chi1[2]) / (spin * spin));
        console.log(`spins started at ${c.deg} deg: turned ${(turned * 180 / Math.PI).toFixed(1)} deg by hand-over`);
        expect(turned).toBeGreaterThan(0.3);
      }
    });

    it('gives each the fit\'s kick for the angle reached, straight along the axis, with the books closed', () => {
      for (const c of cases) {
        const info = eventsOf(c.log.events, 'remnant')[0]!.info;
        const speed = Math.hypot(...info.kick) / KM_S;
        // The hand-over configuration, read off the world: the two spins as held, the line from
        // the heavier hole (here 'a', the first of equal masses) to the other as the model's basis
        // records it, and the orbit's axis.
        const chiA = vecOf(c.handed, indexOfBody(c.handed, 'a'), OFF_CHI);
        const chiB = vecOf(c.handed, indexOfBody(c.handed, 'b'), OFF_CHI);
        const [toA, , axis] = c.wave.basis;
        const delta = [0, 1, 2].map((k) => (chiA[k]! - chiB[k]!) / 2);
        const along = delta[0]! * axis[0] + delta[1]! * axis[1] + delta[2]! * axis[2];
        const inPlane = [0, 1, 2].map((k) => delta[k]! - along * axis[k]!);
        const size = Math.hypot(...inPlane);
        const cosTheta = -(inPlane[0]! * toA[0] + inPlane[1]! * toA[1] + inPlane[2]! * toA[2]) / size;
        // Gerosa and Kesden 2016 (arXiv:1605.01067), equations 44 to 47, with Lousto and
        // Zlochower's V11 = 3677.76 km/s: for equal masses, eta = 1/4, the leading term is
        // 16 eta^2 |Delta_perp| V11 cos Theta = |Delta_perp| V11 cos Theta along the axis. The
        // other terms need spin along the axis, which the turning gives only a few thousandths of.
        const expected = size * 3677.76 * Math.abs(cosTheta);
        console.log(`spins started at ${c.deg} deg: at hand-over |Delta_perp| ${size.toFixed(4)}, cos Theta ${cosTheta.toFixed(3)}; kick ${speed.toFixed(0)} km/s, leading term ${expected.toFixed(0)} (best phase ${(spin * 3677.76).toFixed(0)})`);
        expect(Math.abs(speed - expected)).toBeLessThan(20);
        expect(speed).toBeLessThanOrEqual(spin * 3677.76 * 1.001);
        expect(Math.abs(info.kick[0] * axis[0] + info.kick[1] * axis[1] + info.kick[2] * axis[2]) / Math.hypot(...info.kick)).toBeGreaterThan(0.999);
        const i = indexOfBody(c.log.last, 'a');
        expect(Math.hypot(...vecOf(c.log.last, i, OFF_VEL)) / (speed * KM_S)).toBeCloseTo(1, 9);
        const p = momentumOf(c.log.last);
        const books = mergerOf(c.log.last).books;
        for (let k = 0; k < 3; k++) expect(Math.abs(p[k]! + books.radiatedMomentum[k]!)).toBeLessThan(1e-12 * 60);
        // The spins cancel, so the remnant spins nearly as that of a pair without spin, 0.686; the
        // fit's small correction to the angles of in-plane spins (Hofmann et al.'s equation 18)
        // takes half a hundredth off.
        expect(Math.abs(Math.hypot(...info.chi) - 0.686)).toBeLessThan(0.01);
      }
      // And the angle reached matters: the three starts give kicks spread over most of the range.
      const speeds = cases.map((c) => Math.hypot(...eventsOf(c.log.events, 'remnant')[0]!.info.kick) / KM_S);
      expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(1000);
    });
  });
});

describe('merger system: other bodies', () => {
  it('leaves a far planet on the wider, eccentric orbit the lost mass predicts', () => {
    // A circular orbit of radius r about mass M, when the mass drops at once to M (1 - f):
    // the speed is unchanged, v^2 = M / r, so the new energy -(M / r)(1/2 - f) gives the
    // semi-major axis a' = r (1 - f) / (1 - 2 f), and the unchanged angular momentum
    // M r = M (1 - f) a' (1 - e'^2) gives e' = f / (1 - f). (Vis-viva and Kepler's ellipse; no
    // number here is fitted.) With f = 0.04827 (Barausse et al. 2012): e' = 0.0507, a' / r = 1.0534.
    const m = 60;
    const r = 1100 * m;
    const scene = pairScene(30, 30, 2, { others: [planet('world', 1e-3, [r, 0, 0], [0, Math.sqrt(m / r), 0], 1e-2)] });
    const { core } = hosted(scene);
    const elements = (snap: SimSnapshot, central: number): { a: number; e: number } => {
      const i = indexOfBody(snap, 'world');
      // About the centre of mass of everything else, which is where the holes' pull comes from.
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
      const x = vecOf(snap, i, OFF_POS).map((p, d) => p - c[d]! / mass);
      const v = vecOf(snap, i, OFF_VEL).map((p, d) => p - u[d]! / mass);
      const dist = Math.hypot(...x);
      const v2 = v[0]! * v[0]! + v[1]! * v[1]! + v[2]! * v[2]!;
      const a = 1 / (2 / dist - v2 / central);
      const h2 = (x[1]! * v[2]! - x[2]! * v[1]!) ** 2 + (x[2]! * v[0]! - x[0]! * v[2]!) ** 2 + (x[0]! * v[1]! - x[1]! * v[0]!) ** 2;
      return { a, e: Math.sqrt(Math.max(0, 1 - h2 / (central * a))) };
    };
    const before = elements(run(core, 0), m);
    expect(before.e).toBeLessThan(1e-3);
    const log = runLogged(core, 4000 * m, 5 * m, (snap) => mergerOf(snap).last !== null);
    const info = eventsOf(log.events, 'remnant')[0]!.info;
    const f = info.radiated / m;
    const after = elements(log.last, info.mass);
    console.log(`planet at 1100 M: eccentricity ${before.e.toExponential(1)} -> ${after.e.toFixed(4)} (predicted ${(f / (1 - f)).toFixed(4)}), semi-major axis x ${(after.a / before.a).toFixed(4)} (predicted ${((1 - f) / (1 - 2 * f)).toFixed(4)})`);
    expect(Math.abs(after.e - f / (1 - f))).toBeLessThan(2e-3);
    expect(Math.abs(after.a / before.a - (1 - f) / (1 - 2 * f))).toBeLessThan(2e-3);
    expect(Math.abs(after.e - 0.0507)).toBeLessThan(2e-3);
    expect(log.last.n).toBe(2);
  });

  it('plays a merger beside a third hole, which feels the pair as two moving masses and then as one', () => {
    const m = 60;
    const r = 80 * m;
    const third = hole('c', 20, [r, 0, 0], [0, Math.sqrt((m + 20) / r), 0]);
    const scene = pairScene(30, 30, 2, { others: [third] });
    const { core, merger } = hosted(scene);
    const p0 = momentumOf(run(core, 0));
    const log = runLogged(core, 4000 * m, 5 * m, (snap) => mergerOf(snap).last !== null && mergerOf(snap).active.length === 0);
    expect(eventTypes(log.events).filter((t) => t !== 'notice')).toEqual(['merger-start', 'merger-peak', 'remnant']);
    expect(eventsOf(log.events, 'merger-start')[0]!.ids).toEqual(['a', 'b']);
    expect(log.last.n).toBe(2);
    expect(log.last.meta.map((b) => b.id).sort()).toEqual(['a', 'c']);
    expect(Array.from(log.last.state).every(Number.isFinite)).toBe(true);
    expect(gwOf(log.last).q2.every(Number.isFinite)).toBe(true);
    expect(merger().held).toBe(0);
    // Momentum: the pull of the third hole on the held pair is the other half of what the laws
    // of motion make the third hole feel from each of the two, so the total is kept as well as
    // the laws themselves keep it.
    const p = momentumOf(log.last);
    const books = mergerOf(log.last).books;
    const off = Math.hypot(p[0] + books.radiatedMomentum[0] - p0[0], p[1] + books.radiatedMomentum[1] - p0[1], p[2] + books.radiatedMomentum[2] - p0[2]);
    console.log(`third hole at 80 M: momentum books off by ${off.toExponential(2)} (total mass 80, speeds of order 0.1)`);
    expect(off).toBeLessThan(1e-9);
    // The third hole is still on an orbit round what is left.
    const ic = indexOfBody(log.last, 'c');
    const ia = indexOfBody(log.last, 'a');
    const d = Math.hypot(...vecOf(log.last, ic, OFF_POS).map((x, k) => x - vecOf(log.last, ia, OFF_POS)[k]!));
    expect(d).toBeGreaterThan(0.8 * r);
    expect(d).toBeLessThan(1.3 * r);
  });
});

describe('merger system: pairs that are not tidy inspirals', () => {
  it('flags a 10 to 1 pair as outside the fits\' calibration', () => {
    const { core, merger } = hosted(pairScene(50, 5, 1));
    const log = runLogged(core, 40000 * 55, 20 * 55, (snap) => mergerOf(snap).last !== null);
    const info = eventsOf(log.events, 'remnant')[0]!.info;
    expect(info.outsideCalibration).toBe(true);
    expect(info.modelled).toBe(true);
    // The heavier hole is the one that stays.
    expect(log.last.meta.map((b) => b.id)).toEqual(['a']);
    const wave = merger().latest!.wave;
    // The remnant is plan T24's fit for the state the model was given.
    // The basis holds unit vectors; since T24 Rev 3 the fit tapers to zero spin as the orbital
    // angular momentum goes to zero, so give it the hand-over orbit's real size (12 M, circular).
    const rh = 12 * 55;
    const vh = Math.sqrt(55 / rh);
    const again = fittedRemnant(50, 5, [0, 0, 0], [0, 0, 0], { pos: [rh * wave.basis[0][0], rh * wave.basis[0][1], rh * wave.basis[0][2]], vel: [vh * wave.basis[1][0], vh * wave.basis[1][1], vh * wave.basis[1][2]] });
    // The real hand-over orbit is near, not exactly, circular at 12 M: agreement to about 0.01.
    expect(Math.abs(info.mass - again.mass) / again.mass).toBeLessThan(1e-3);
    expect(Math.abs(Math.hypot(...info.chi) - again.spin)).toBeLessThan(0.01);
    const notices = eventsOf(log.events, 'notice');
    console.log(`10 to 1: energy matched ${wave.energy.matched} (scale ${wave.energy.scale.toFixed(3)}), radiated ${(info.radiated / 55 * 100).toFixed(2)} percent, kick ${(Math.hypot(...info.kick) / KM_S).toFixed(1)} km/s`);
    expect(notices.length).toBe(wave.energy.matched ? 0 : 1);
    if (!wave.energy.matched) expect(notices[0]!.reason).toMatch(/loudness is approximate/);
  });

  it('takes over two holes that fall together without an orbit, and says the fits do not cover it', () => {
    // From rest, 40 M apart: no angular momentum at all.
    const { core } = hosted(sceneOf([hole('a', 30, [800, 0, 0]), hole('b', 20, [-1200, 0, 0])]));
    const log = runLogged(core, 2000 * 50, 5 * 50, (snap) => mergerOf(snap).last !== null);
    const made = eventsOf(log.events, 'remnant');
    expect(made.length).toBe(1);
    expect(made[0]!.info.modelled).toBe(true);
    expect(made[0]!.info.outsideCalibration).toBe(true);
    expect(log.last.n).toBe(1);
    expect(Array.from(log.last.state).every(Number.isFinite)).toBe(true);
    expect(gwOf(log.last).q2.every(Number.isFinite)).toBe(true);
    // The centre of mass was at the origin and at rest; the remnant is there, plus its kick's drift.
    const i = indexOfBody(log.last, 'a');
    const since = log.last.t - made[0]!.t;
    const kick = made[0]!.info.kick;
    for (let c = 0; c < 3; c++) expect(Math.abs(vecOf(log.last, i, OFF_POS)[c]! - kick[c]! * since)).toBeLessThan(1e-6 * 50);
  });

  it('takes over a pair that is not bound once it is inside the last orbit a passing body can have', () => {
    // Two equal holes passing at 0.9 c, aimed 6 total masses apart: faster than escape until
    // they are 2.5 M apart, so plan T24's test would wait for contact; the laws of motion are
    // not to be trusted there.
    const m = 40;
    const b = 6 * m;
    const { core, merger } = hosted(sceneOf([hole('a', 20, [-30 * m, b / 2, 0], [0.45, 0, 0]), hole('b', 20, [30 * m, -b / 2, 0], [-0.45, 0, 0])]));
    const log = runLogged(core, 400 * m, 2 * m, (snap) => mergerOf(snap).last !== null);
    const start = eventsOf(log.events, 'merger-start');
    if (start.length === 0) {
      // The pair passed outside four total masses: then it must simply have flown on, two holes still.
      expect(log.last.n).toBe(2);
      console.log('unbound pass: the pair stayed outside the plunge radius and flew on');
      return;
    }
    const last = mergerOf(log.last).last!;
    console.log(`unbound pass: taken over for "${last.cause}", remnant flagged outside calibration: ${last.remnant.outsideCalibration}`);
    expect(['plunge', 'contact', 'speed', 'isco-frequency']).toContain(last.cause);
    expect(log.last.n).toBe(1);
    expect(merger().held).toBe(0);
    expect(Array.from(log.last.state).every(Number.isFinite)).toBe(true);
    // The core's own plain rule never fired.
    expect(eventsOf(log.events, 'remnant').every((e) => e.info.modelled)).toBe(true);
  });

  it('takes over two holes found passing faster than escape inside four total masses, for "plunge"', () => {
    // 3.5 total masses apart, passing at 0.8 c: v^2 = 0.64 is above 2 M / r = 0.57, so the pair
    // is not bound and plan T24's test would leave it until 2 M. The marginally bound orbit, the
    // last a passing body can have, is at 4 M (Bardeen, Press and Teukolsky 1972, through the
    // core's `plungeRadius`).
    const m = 40;
    const { core } = hosted(sceneOf([hole('a', 20, [1.75 * m, 0, 0], [0, 0.4, 0]), hole('b', 20, [-1.75 * m, 0, 0], [0, -0.4, 0])]));
    const log = runLogged(core, 400 * m, 2 * m, (snap) => mergerOf(snap).last !== null);
    const start = eventsOf(log.events, 'merger-start');
    expect(start.length).toBe(1);
    expect(start[0]!.t).toBeLessThan(0.5 * m);
    expect(start[0]!.predicted.outsideCalibration).toBe(true);
    const last = mergerOf(log.last).last!;
    expect(last.cause).toBe('plunge');
    expect(log.last.n).toBe(1);
    expect(eventsOf(log.events, 'remnant').every((e) => e.info.modelled)).toBe(true);
    expect(Array.from(log.last.state).every(Number.isFinite)).toBe(true);
  });

  it('leaves a hole a thousand times lighter to the core\'s capture rule', () => {
    // Below the contract's light ratio the small hole moves on the big one's geodesics and is
    // swallowed at the horizon: a capture, not a merger.
    const { core, merger } = hosted(sceneOf([hole('big', 100), hole('small', 0.05, [1500, 0, 0], [-0.05, 0.01, 0])]));
    const log = runLogged(core, 100 * 100, 100, (snap) => snap.n === 1);
    expect(eventsOf(log.events, 'merger-start')).toEqual([]);
    expect(eventsOf(log.events, 'remnant')).toEqual([]);
    const capture = eventsOf(log.events, 'capture');
    expect(capture.length).toBe(1);
    expect(capture[0]!.bodyId).toBe('small');
    expect(capture[0]!.holeId).toBe('big');
    expect(merger().held).toBe(0);
    expect(mergerOf(log.last).last).toBeNull();
  });
});

describe('merger system: commands', () => {
  it('has the id the core looks for, so the core\'s plain rule stands back', () => {
    expect(mergerSystemDef.id).toBe(MERGER_SYSTEM_ID);
    expect(MERGER_SYSTEM_ID).toBe('merger');
  });

  it('skips a wide pair ahead to a few orbits before its merger, leaving everything else alone', () => {
    // Two holes 40 M apart on a circular orbit, drifting, and a planet far away.
    const m = 60;
    const r = 40 * m;
    const v = Math.sqrt(m / r);
    const drift = 1e-3;
    const world = planet('world', 1e-3, [3000 * m, 0, 0], [0, 0.01, 0], 1e-2);
    const { core } = hosted(sceneOf([hole('a', 36, [(24 / m) * r, 0, 0], [drift, (24 / m) * v, 0]), hole('b', 24, [(-36 / m) * r, 0, 0], [drift, (-36 / m) * v, 0]), world]));
    const before = run(core, 50 * m);
    core.handle({ type: 'setOption', key: SKIP_OPTION, value: 4 });
    const after = run(core, 50 * m);
    const jump = mergerOf(after).jump!;
    expect(jump.ids).toEqual(['a', 'b']);
    expect(jump.exact).toBe(true);
    expect(Math.abs(jump.orbits - 4)).toBeLessThan(0.5);
    expect(jump.t).toBe(50 * m);
    const notice = eventsOf(after.events, 'notice');
    expect(notice.length).toBe(1);
    expect(notice[0]!.reason).toMatch(/^Skipped ahead: a and b were moved to about 4\.\d orbits before the model of their merger takes over\./);
    // The pair is closer, its centre of mass and that centre's velocity are what they were, and it still lies along the same line.
    const rel = (snap: SimSnapshot, off: number): number[] => vecOf(snap, indexOfBody(snap, 'a'), off).map((x, c) => x - vecOf(snap, indexOfBody(snap, 'b'), off)[c]!);
    const com = (snap: SimSnapshot, off: number): number[] => vecOf(snap, indexOfBody(snap, 'a'), off).map((x, c) => (36 * x + 24 * vecOf(snap, indexOfBody(snap, 'b'), off)[c]!) / m);
    const sepBefore = Math.hypot(...rel(before, OFF_POS));
    const sepAfter = Math.hypot(...rel(after, OFF_POS));
    expect(sepAfter).toBeCloseTo(jump.separation, 6);
    expect(sepAfter).toBeLessThan(0.5 * sepBefore);
    for (let c = 0; c < 3; c++) {
      expect(com(after, OFF_POS)[c]).toBeCloseTo(com(before, OFF_POS)[c]!, 6);
      expect(com(after, OFF_VEL)[c]).toBeCloseTo(com(before, OFF_VEL)[c]!, 12);
    }
    const cosine = rel(before, OFF_POS).reduce((sum, x, c) => sum + x * rel(after, OFF_POS)[c]!, 0) / (sepBefore * sepAfter);
    expect(cosine).toBeGreaterThan(0.999999);
    const iw = indexOfBody(after, 'world');
    expect(vecOf(after, iw, OFF_POS)).toEqual(vecOf(before, indexOfBody(before, 'world'), OFF_POS));
    expect(after.t).toBe(before.t);
    // The label is sent once.
    expect(mergerOf(run(core, 50 * m)).jump).toBeNull();
    // And the pair then merges after about that many orbits.
    let angle = 0;
    let lastAngle = Math.atan2(rel(after, OFF_POS)[1]!, rel(after, OFF_POS)[0]!);
    const log = runLogged(core, 6000 * m, 3 * m, (snap) => {
      if (eventsOf(snap.events, 'merger-start').length > 0) return true;
      const p = rel(snap, OFF_POS);
      const here = Math.atan2(p[1]!, p[0]!);
      let turned = here - lastAngle;
      if (turned < -Math.PI) turned += 2 * Math.PI;
      if (turned > Math.PI) turned -= 2 * Math.PI;
      angle += turned;
      lastAngle = here;
      return false;
    });
    expect(eventsOf(log.events, 'merger-start').length).toBe(1);
    console.log(`skip to 4 orbits: placed at ${(sepAfter / m).toFixed(2)} M, ${jump.orbits.toFixed(2)} orbits promised, ${(angle / (2 * Math.PI)).toFixed(2)} run before hand-over`);
    expect(Math.abs(angle / (2 * Math.PI) - 4)).toBeLessThan(1);
  });

  it('skips the pair that is named, and refuses what it cannot do', () => {
    const m = 60;
    const r = 40 * m;
    const v = Math.sqrt(m / r);
    const far = hole('c', 10, [4000 * m, 0, 0], [0, 0.005, 0]);
    const { core } = hosted(sceneOf([hole('a', 30, [r / 2, 0, 0], [0, v / 2, 0]), hole('b', 30, [-r / 2, 0, 0], [0, -v / 2, 0]), far, planet('world', 1e-3, [0, 9000 * m, 0])]));
    core.handle({ type: 'setOption', key: SKIP_OPTION, value: { orbits: 2, pair: ['b', 'a'] } });
    let snap = run(core, 0);
    // Equal masses: the first one named counts as the heavier.
    expect(mergerOf(snap).jump!.ids).toEqual(['b', 'a']);
    expect(eventsOf(snap.events, 'refused')).toEqual([]);
    for (const value of [-1, NaN, 'soon', { orbits: 3, pair: ['a', 'world'] }, { orbits: 3, pair: ['a', 'nobody'] }, { orbits: 3, pair: ['a', 'a'] }]) {
      core.handle({ type: 'setOption', key: SKIP_OPTION, value });
      snap = run(core, 0);
      expect(eventsOf(snap.events, 'refused').length, JSON.stringify(value)).toBe(1);
      expect(mergerOf(snap).jump).toBeNull();
    }
    // No pair in orbit at all.
    const lone = hosted(sceneOf([hole('a', 30), planet('world', 1e-3, [5000, 0, 0])]));
    lone.core.handle({ type: 'setOption', key: SKIP_OPTION, value: 5 });
    expect(eventsOf(run(lone.core, 0).events, 'refused').length).toBe(1);
    // Another option is not this system's to answer.
    lone.core.handle({ type: 'setOption', key: 'trails', value: false });
    expect(run(lone.core, 0).events).toEqual([]);
  });

  it('lets go of a pair when one of its holes is changed or removed under the model', () => {
    const m = 60;
    const scene = pairScene(30, 30, 1);
    const held = (): ReturnType<typeof hosted> => {
      const h = hosted(scene);
      runLogged(h.core, 3000 * m, 2 * m, (snap) => eventsOf(snap.events, 'merger-start').length > 0);
      expect(h.merger().held).toBe(1);
      return h;
    };
    // A new name is no reason to stop.
    const renamed = held();
    renamed.core.handle({ type: 'editBody', id: 'a', patch: { name: 'Alpha' } });
    expect(renamed.merger().held).toBe(1);
    // A new mass is.
    const changed = held();
    changed.core.handle({ type: 'editBody', id: 'b', patch: { mass: 31 } });
    expect(changed.merger().held).toBe(0);
    let snap = run(changed.core, changed.core.world.t);
    expect(eventsOf(snap.events, 'notice').some((e) => /interrupted/.test(e.reason))).toBe(true);
    expect(mergerOf(snap).active).toEqual([]);
    // The pair is still close, so the model takes it again with the new masses and finishes.
    const log = runLogged(changed.core, changed.core.world.t + 2000 * m, 5 * m, (s) => mergerOf(s).last !== null);
    expect(mergerOf(log.last).last!.masses).toEqual([31, 30]);
    expect(log.last.meta.map((b) => b.id)).toEqual(['b']);
    // Removing one leaves the other alone and unclaimed.
    const removed = held();
    removed.core.handle({ type: 'removeBody', id: 'a' });
    expect(removed.merger().held).toBe(0);
    snap = run(removed.core, removed.core.world.t + 50 * m);
    expect(snap.n).toBe(1);
    expect(Array.from(snap.state).every(Number.isFinite)).toBe(true);
    expect(mergerOf(snap).active).toEqual([]);
  });

  it('gives the remnant the disk of the hole that had one', () => {
    const base = pairScene(30, 20, 1);
    const disk = { mdot: 0.1, outer: 12, displayKelvin: 6500 };
    const scene = sceneOf(base.bodies.map((b) => (b.id === 'b' && b.kind === 'blackhole' ? { ...b, disk } : b)));
    const { core } = hosted(scene);
    const log = runLogged(core, 3000 * 50, 5 * 50, (snap) => mergerOf(snap).last !== null);
    expect(log.last.meta.map((b) => b.id)).toEqual(['a']);
    expect(log.last.meta[0]!.disk).toEqual(disk);
  });
});

describe('merger system: the remnant\'s name (Rev 6, visitor QA)', () => {
  it('is "Merged hole" when both holes had plain names, and the heavier hole\'s own name otherwise', () => {
    expect(REMNANT_NAME).toBe('Merged hole');
    expect(remnantName('Larger hole', 'Smaller hole')).toBe('Merged hole');
    expect(remnantName('Merged hole', 'Third hole')).toBe('Merged hole');
    expect(remnantName('Sagittarius A*', 'Second hole')).toBe('Sagittarius A*');
    expect(remnantName('First hole', 'Wanderer')).toBe('First hole');
  });

  it('is written to the remnant when the pair becomes one', () => {
    const scene = pairScene(30, 30, 1);
    const named = { ...scene, bodies: scene.bodies.map((b, i) => ({ ...b, name: i === 0 ? 'First hole' : 'Second hole' })) };
    const { core } = hosted(named);
    const log = runLogged(core, 4000 * 60, 5 * 60, (snap) => mergerOf(snap).last !== null);
    expect(log.last.meta.map((b) => b.name)).toEqual(['Merged hole']);
  });
});
