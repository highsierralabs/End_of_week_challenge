// Long runs for the merger physics: hundreds of simulated orbits to hand-over for `skipTo`, and
// the first detected merger from its last orbits through the model to the ringing remnant
// (plan T24, Checks). Slow tests print what they measured; times are printed, not asserted.
import { describe, expect, it } from 'vitest';
import { SIM_TIME_S } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { mergerWaveform, skipTo } from '../../../src/physics/merger';
import { inspiralToHandOver } from './helpers';

describe('skip to the last N orbits, long', () => {
  it('lands within an orbit for hundreds of orbits', () => {
    for (const [m1, m2, wanted] of [[30, 30, 300], [40, 10, 150], [10, 10, 1000]] as const) {
      const t0 = performance.now();
      const state = skipTo({ m1, m2 }, wanted);
      const t1 = performance.now();
      const run = inspiralToHandOver(m1, m2, state, 24, 3 * wanted);
      const t2 = performance.now();
      const total = m1 + m2;
      console.log(`skipTo ${m1}+${m2}, ${wanted} orbits: starts at ${(state.separation / total).toFixed(2)} M (${state.exact ? 'integrated' : 'estimate'}, ${(t1 - t0).toFixed(0)} ms); forward run took ${run.orbits.toFixed(2)} orbits, ${(run.time / total).toFixed(0)} M (${(t2 - t1).toFixed(0)} ms)`);
      expect(state.exact).toBe(true);
      expect(run.reached).toBe(true);
      expect(Math.abs(run.orbits - wanted)).toBeLessThan(1);
      expect(Math.abs(state.orbits - wanted)).toBeLessThan(0.1);
    }
  });
});

describe('GW150914 from its last orbits to the ringing remnant', () => {
  it('runs the whole chain and reports its length against the observed 0.2 s', () => {
    const event = KNOWN_HOLES.find((h) => h.id === 'gw150914')!.merger!;
    const m1 = event.primary.mass.value;
    const m2 = event.secondary.mass.value;
    const z = event.redshift.value;
    const total = m1 + m2;
    const seconds = SIM_TIME_S * (1 + z);
    const start = skipTo({ m1, m2 }, 12);
    const run = inspiralToHandOver(m1, m2, start);
    const wf = mergerWaveform({ m1, m2, pos: run.pos, vel: run.vel });
    const measured = mergerWaveform({ m1, m2, pos: run.pos, vel: run.vel, omegaDot: run.omegaDot });
    expect(run.reached).toBe(true);
    expect(wf.rateMatched).toBe(true);
    expect(wf.energy.matched).toBe(true);
    // The wave's frequency in the detector: twice the orbital frequency over 2 pi, stretched by 1 + z.
    const hertz = (t: number): number => wf.omegaAt(t) / Math.PI / seconds;
    // Abbott et al. 2016, abstract: "the signal sweeps upwards in frequency from 35 to 250 Hz",
    // and its figure 1 shows that taking about 0.2 s. Plan T07 found Peters' formula gives
    // 0.16 s from 35 Hz. Find 35 Hz in the model by bisection.
    expect(hertz(0)).toBeLessThan(35);
    let lo = 0;
    let hi = wf.peakTime;
    for (let it = 0; it < 60; it++) {
      const mid = 0.5 * (lo + hi);
      if (hertz(mid) < 35) lo = mid;
      else hi = mid;
    }
    const from35 = (wf.peakTime - lo) * seconds;
    console.log(`GW150914: hand-over at ${hertz(0).toFixed(1)} Hz in the detector, ${(wf.peakTime * seconds).toFixed(3)} s before the peak; from 35 Hz to the peak the model takes ${from35.toFixed(3)} s (observed about 0.2 s; Peters' formula 0.16 s)`);
    console.log(`GW150914: peak frequency of the wave ${hertz(wf.peakTime).toFixed(0)} Hz, ringing at ${(wf.ringdown.frequency / seconds).toFixed(0)} Hz, decay time ${(wf.ringdown.tau * seconds * 1000).toFixed(1)} ms; remnant ${wf.remnant.mass.toFixed(1)} Msun, spin ${wf.remnant.spin.toFixed(3)}; energy scale ${wf.energy.scale.toFixed(3)}; simulated orbits ${run.orbits.toFixed(2)}, modelled orbits ${(wf.sample(wf.peakTime).phase / (2 * Math.PI)).toFixed(2)}`);
    console.log(`GW150914 with the rate measured over the last eight simulated orbits (${(measured.omegaDot0 / wf.omegaDot0).toFixed(3)} of Peters'): peak ${(measured.peakTime * seconds).toFixed(3)} s after hand-over, energy scale ${measured.energy.scale.toFixed(3)}`);
    expect(Math.abs(measured.omegaDot0 / wf.omegaDot0 - 1)).toBeLessThan(0.15);
    // The model is quicker than nature, as the notes say: the chirp is the lowest-order law,
    // which is Peters' own 0.16 s. It must be of the observed order.
    expect(from35).toBeGreaterThan(0.14);
    expect(from35).toBeLessThan(0.22);
    // It ends ringing near 250 Hz (the discovery paper's merger frequency).
    expect(Math.abs(wf.ringdown.frequency / seconds - 250)).toBeLessThan(15);
    expect(wf.remnant.mass + wf.energy.total).toBeCloseTo(total, 9);
  });
});
