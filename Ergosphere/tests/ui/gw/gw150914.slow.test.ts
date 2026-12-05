// The wave panel against a real GW150914 run (plan T27): the scenario played headless through
// the worker's core with the merger and wave systems (plan T25), the panel's trace, spectrogram
// and read-out worked out at every snapshot exactly as the page does.
//
// The one thing to know before changing anything: the published numbers are from plan T09's
// data table (GWTC-1 and the discovery paper); the chirp must lie in the ground detectors' band
// and the peak strain face on at the catalogued distance must be of the order of the published
// 1.0e-21 (about twice it, because the detectors were not face on: plan T24's note).
import { describe, expect, it } from 'vitest';
import { type Dimension, SIM_TIME_S } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { scenarios } from '../../../src/sim/systems/merger/scenarios';
import { computeSpectrogram, createSpectrogramWorkspace, ridgeFrequency } from '../../../src/ui/gw/spectrogram';
import { readout } from '../../../src/ui/gw/text';
import { createTraceBuffers, strainCoefficients, traceInto } from '../../../src/ui/gw/trace';
import { gwOf, hosted, mergerOf, runLogged } from '../../sim/systems/merger/scenes';

const format = (v: number, d: Dimension, digits = 4) => `${Number(v.toPrecision(digits))} ${d}`;

describe('the wave panel during GW150914', () => {
  it('shows a chirp in the ground band, a peak strain of order 1e-21 and the remnant card', () => {
    const def = scenarios.find((s) => s.id === 'gw150914')!;
    const scene = def.build();
    const known = KNOWN_HOLES.find((h) => h.id === def.knownHole)!;
    const total = scene.bodies[0]!.mass + scene.bodies[1]!.mass;
    const { core } = hosted(scene);
    const trace = createTraceBuffers(4096);
    const ws = createSpectrogramWorkspace(4096);
    const coeffs = strainCoefficients(scene.observer);
    let peak = 0;
    let ridgeMax = 0;
    let costs = 0;
    let frames = 0;
    let worst = 0;
    let lastHistory: unknown = null;
    // Rev 6: how many histories carried the harmonics (CCR-11); printed, not asserted.
    let withHarmonics = 0;
    let firstRemnantText: ReturnType<typeof readout> | null = null;
    const log = runLogged(core, 100000 * total, 25 * total, (snap) => {
      const gw = gwOf(snap);
      const merger = mergerOf(snap);
      if (gw !== lastHistory) {
        if (gw.i3 && gw.j2) withHarmonics++;
        const began = performance.now();
        traceInto(gw, coeffs, trace);
        computeSpectrogram(trace.plus, trace.count, ws);
        const ms = performance.now() - began;
        costs += ms;
        worst = Math.max(worst, ms);
        frames++;
        peak = Math.max(peak, trace.peakPlus);
        const spec = ws.out;
        // The strongest ridge of every column where the signal is loud (within 20 dB of the
        // loudest), so a quiet column's noise does not count.
        for (let c = 0; c < spec.cols; c++) {
          let colMax = 0;
          for (let k = 0; k < spec.bins; k++) colMax = Math.max(colMax, spec.amp[c * spec.bins + k]!);
          if (colMax < 0.1 * spec.max) continue;
          ridgeMax = Math.max(ridgeMax, ridgeFrequency(spec, c) / (gw.dt * SIM_TIME_S));
        }
        lastHistory = gw;
      }
      if (merger.last && !firstRemnantText) firstRemnantText = readout({ snapshot: snap, gw, merger, distance: scene.observer.distance, peak, known, format });
      return merger.last !== null && merger.active.length === 0;
    });
    const r = firstRemnantText as ReturnType<typeof readout> | null;
    const tSeconds = log.last.t * SIM_TIME_S;
    console.log(`gw150914 panel: ${frames} history updates, compute ${(costs / Math.max(1, frames)).toFixed(3)} ms mean, ${worst.toFixed(3)} ms worst (trace + spectrogram, no drawing); peak h+ face on at ${known.distance.value} Mpc ${peak.toExponential(3)} (published 1.0e-21 at the detectors); highest loud ridge ${ridgeMax.toFixed(0)} Hz; scene time ${tSeconds.toFixed(3)} s; ${withHarmonics} histories with the harmonics`);
    // Abbott et al. 2016, abstract: peak strain 1.0e-21 at the detectors, not face on. Face on
    // the quadrupole formula gives about twice it (T25 measured 1.75e-21, T24 1.87e-21).
    expect(peak).toBeGreaterThan(1.0e-21);
    expect(peak).toBeLessThan(3e-21);
    // The chirp sweeps through the ground detectors' band: the discovery paper's signal ran from
    // 35 to 250 Hz (Abbott et al. 2016, abstract); the ridge reaches into the hundreds of hertz.
    expect(ridgeMax).toBeGreaterThan(100);
    expect(ridgeMax).toBeLessThan(5e3);
    // The remnant card arrives, with the published values beside ours.
    expect(r).not.toBeNull();
    const rows = Object.fromEntries(r!.remnant!.rows.map((x) => [x.label, x]));
    expect(rows['Mass out']!.note).toMatch(/^published 63\.1/);
    const last = mergerOf(log.last).last!;
    expect(rows['Mass out']!.value).toBe(format(last.remnant.mass, 'mass', 4));
    // GWTC-1: 63.1 (+3.4, -3.0) solar masses.
    expect(last.remnant.mass).toBeGreaterThan(63.1 - 3.0);
    expect(last.remnant.mass).toBeLessThan(63.1 + 3.4);
    // Wide margin on the cost: it must leave room in a frame on any machine (plan: under 2 ms to draw).
    expect(costs / Math.max(1, frames)).toBeLessThan(5);
  });
});
