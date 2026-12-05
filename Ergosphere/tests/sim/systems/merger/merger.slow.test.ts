// A whole inspiral through the merger system on the real core (plan T25's first check): an
// equal pair without spin started 20 orbits before hand-over is taken over once, peaks once and
// leaves one remnant, and the wave history follows it all the way. Also what it costs.
import { describe, expect, it } from 'vitest';
import { GW_STRIDE } from '../../../../src/contracts/gw';
import { type SimEvent } from '../../../../src/contracts/sim';
import { HANDOVER_RADII } from '../../../../src/physics/merger/index';
import { GW_SAMPLES_PER_ORBIT } from '../../../../src/sim/systems/gw/engine';
import { gwOf, hosted, mergerOf, pairScene, runLogged } from './scenes';

type Of<T extends SimEvent['type']> = Extract<SimEvent, { type: T }>;
const eventsOf = <T extends SimEvent['type']>(events: readonly SimEvent[], type: T): Of<T>[] => events.filter((e): e is Of<T> => e.type === type);

describe('an equal pair without spin from 20 orbits before hand-over', () => {
  const m = 60;
  const scene = pairScene(30, 30, 20);
  const { core, merger } = hosted(scene);
  let epochs = 0;
  let lastEpoch = -1;
  let coarsest = 0;
  let finest = Infinity;
  let worstSampling = Infinity;
  const began = performance.now();
  const log = runLogged(core, 40000 * m, 10 * m, (snap) => {
    const g = gwOf(snap);
    if (g.epoch !== lastEpoch) epochs++;
    lastEpoch = g.epoch;
    coarsest = Math.max(coarsest, g.dt);
    finest = Math.min(finest, g.dt);
    // Samples per orbit of whatever is radiating most now.
    if (g.waveOmega > 0) worstSampling = Math.min(worstSampling, (4 * Math.PI) / (g.waveOmega * g.dt));
    return mergerOf(snap).last !== null && mergerOf(snap).active.length === 0;
  }, true);
  const wallMs = performance.now() - began;

  it('hands over once, peaks once and leaves one remnant with the fits\' values', () => {
    const order = log.events.filter((e) => e.type !== 'notice').map((e) => e.type);
    expect(order).toEqual(['merger-start', 'merger-peak', 'remnant']);
    const start = eventsOf(log.events, 'merger-start')[0]!;
    const made = eventsOf(log.events, 'remnant')[0]!;
    const { t0, wave } = merger().latest!;
    const last = mergerOf(log.last).last!;
    console.log(`20 orbits: handed over at ${(t0 / m).toFixed(0)} M, peak ${(wave.peakTime / m).toFixed(0)} M later after ${(wave.sample(wave.peakTime).phase / (2 * Math.PI)).toFixed(1)} modelled orbits; ${log.steps} steps in ${wallMs.toFixed(0)} ms (${(log.last.t / m).toFixed(0)} M of simulation time); energy matched ${last.energyMatched}, scale ${wave.energy.scale.toFixed(3)}`);
    // Hofmann et al. 2016, equation 11 (0.68646) and Barausse et al. 2012, equation 12 (p0 =
    // 0.04827): the same published values as in merger.test.ts.
    expect(Math.abs(Math.hypot(...made.info.chi) - 0.686)).toBeLessThan(0.002);
    expect(Math.abs(made.info.radiated / m - 0.048)).toBeLessThan(0.003);
    expect(made.info).toEqual(start.predicted);
    // Mass-energy: what went in is the remnant plus what was radiated, to the fit's own number.
    const books = mergerOf(log.last).books;
    expect(made.info.mass + books.radiatedMass).toBeCloseTo(m, 9);
    expect(log.last.n).toBe(1);
    // The model's wave carries the energy the fit leaves for it: its share of the books closes.
    expect(last.energyMatched).toBe(true);
    expect(Math.abs(wave.energy.model / wave.energy.target - 1)).toBeLessThan(1e-6);
    expect(wave.energy.inspiral + wave.energy.model).toBeCloseTo(made.info.radiated, 6);
    // It was taken over where plan T24 says: at twelve total masses.
    const before = log.snapshots.filter((snap) => snap.t <= t0).at(-1)!;
    const sep = Math.hypot(before.state[0]! - before.state[12]!, before.state[1]! - before.state[13]!, before.state[2]! - before.state[14]!);
    expect(sep / m).toBeGreaterThan(HANDOVER_RADII - 0.05);
    expect(sep / m).toBeLessThan(HANDOVER_RADII + 0.6);
    // About 20 orbits were simulated first.
    const { orbits } = turned(log.snapshots.filter((snap) => snap.t <= t0));
    console.log(`20 orbits: ${orbits.toFixed(2)} orbits simulated before hand-over`);
    expect(Math.abs(orbits - 20)).toBeLessThan(1);
  });

  it('keeps the wave history at 32 or more samples an orbit throughout, refining as the pair speeds up', () => {
    console.log(`20 orbits: the history's grid was chosen ${epochs} times, from ${(coarsest / m).toFixed(3)} M to ${(finest / m).toFixed(3)} M a sample; fewest samples an orbit ${worstSampling.toFixed(1)}`);
    expect(worstSampling).toBeGreaterThanOrEqual(GW_SAMPLES_PER_ORBIT / 2 - 0.5);
    expect(coarsest / finest).toBeGreaterThan(8);
    expect(epochs).toBeLessThan(20);
    const g = gwOf(log.last);
    expect(g.q2.every(Number.isFinite)).toBe(true);
    // The end of the history is the ringdown, already silent: the last samples are far below the peak.
    let peak = 0;
    for (let i = 0; i < g.q2.length; i++) peak = Math.max(peak, Math.abs(g.q2[i]!));
    let tail = 0;
    for (let i = g.q2.length - 10 * GW_STRIDE; i < g.q2.length; i++) tail = Math.max(tail, Math.abs(g.q2[i]!));
    expect(tail).toBeLessThan(1e-4 * peak);
  });
});

/** Orbits turned by body 0 about body 1 over a list of two-body snapshots. */
function turned(snaps: readonly { readonly state: Float64Array }[]): { orbits: number } {
  let angle = 0;
  let lastAngle = NaN;
  for (const snap of snaps) {
    const here = Math.atan2(snap.state[1]! - snap.state[13]!, snap.state[0]! - snap.state[12]!);
    if (!Number.isNaN(lastAngle)) {
      let d = here - lastAngle;
      if (d < -Math.PI) d += 2 * Math.PI;
      if (d > Math.PI) d -= 2 * Math.PI;
      angle += d;
    }
    lastAngle = here;
  }
  return { orbits: angle / (2 * Math.PI) };
}
