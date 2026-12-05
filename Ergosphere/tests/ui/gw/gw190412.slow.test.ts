// The wave panel against a real GW190412 run (plan T27 Rev 6): the scenario played headless
// through the worker's core with the merger and wave systems (plan T25 Rev 5), the trace and the
// spectrogram worked out from every history exactly as the page does, now with the harmonics the
// history carries (CCR-11).
//
// The one thing to know before changing anything: the (3,3) wave of an unequal pair has 3/2 the
// frequency of the (2,2) wave, three cycles an orbit against two (Blanchet 2014, arXiv:1310.1528v6,
// section 9.5: the mode h_lm oscillates at m times the orbital phase). T25 Rev 5 measured the
// model's (3,3) at 0.248 of the (2,2) in the ringdown. So the spectrogram must show a second ridge
// at 1.5 times the main one, of order a quarter as strong (-12 dB), with a dip between the two.
// The history's spacing gives the newest wave cycle 32 samples; older cycles, re-sampled finely,
// span more and sit at lower bins. Only columns whose main ridge is at least 4 cycles a 128-sample
// window are counted: below that the two ridges are too close for any window this panel uses.
// A history with the harmonics gets the 256-sample window (spectrogram.ts), which puts them four
// bins or more apart.
import { describe, expect, it } from 'vitest';
import { type GwHistory, GW_STRIDE3, strainAt } from '../../../src/contracts/gw';
import { scenarios } from '../../../src/sim/systems/merger/scenarios';
import { HARMONIC_WINDOW_SAMPLES, type Spectrogram, WINDOW_SAMPLES, computeSpectrogram, createSpectrogramWorkspace, ridgeFrequency, windowFor } from '../../../src/ui/gw/spectrogram';
import { createTraceBuffers, strainCoefficients, traceInto } from '../../../src/ui/gw/trace';
import { gwOf, hosted, mergerOf, runLogged } from '../../sim/systems/merger/scenes';

/** A column's amplitude at frequency `f` (cycles per sample), interpolated between bins on decibels as the drawing does. */
function ampAt(s: Spectrogram, c: number, f: number): number {
  const kf = f * s.n;
  const k0 = Math.floor(kf);
  if (k0 < 0 || k0 + 1 >= s.bins) return 0;
  const t = kf - k0;
  const a = Math.max(s.amp[c * s.bins + k0]!, 1e-300);
  const b = Math.max(s.amp[c * s.bins + k0 + 1]!, 1e-300);
  return Math.exp(Math.log(a) * (1 - t) + Math.log(b) * t);
}

/** The largest and smallest amplitude of a column between two frequencies (cycles per sample), scanning in tenths of a bin. */
function scan(s: Spectrogram, c: number, f0: number, f1: number): { max: number; at: number; min: number } {
  const out = { max: 0, at: f0, min: Infinity };
  for (let f = f0; f <= f1; f += 0.1 / s.n) {
    const a = ampAt(s, c, f);
    if (a > out.max) { out.max = a; out.at = f; }
    out.min = Math.min(out.min, a);
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : Number.NaN;
};

describe('the wave panel during GW190412 (Rev 6)', () => {
  it('shows the (3,3) overtone as a second ridge at 1.5 times the main one', () => {
    const def = scenarios.find((s) => s.id === 'gw190412')!;
    const scene = def.build();
    const total = scene.bodies[0]!.mass + scene.bodies[1]!.mass;
    const { core } = hosted(scene);
    const trace = createTraceBuffers(4096);
    // As the engine does: the longer window for a history with the harmonics.
    const wsShort = createSpectrogramWorkspace(4096, WINDOW_SAMPLES);
    const wsLong = createSpectrogramWorkspace(4096, HARMONIC_WINDOW_SAMPLES);
    const coeffs = strainCoefficients(scene.observer);
    let lastHistory: unknown = null;
    let withHarmonics = 0;
    let updates = 0;
    let costs = 0;
    let worst = 0;
    const ratio: number[] = [];
    const dip: number[] = [];
    const pitch: number[] = [];
    let biggest: GwHistory | null = null;
    runLogged(core, 100000 * total, 25 * total, (snap) => {
      const gw = gwOf(snap);
      const merger = mergerOf(snap);
      if (gw !== lastHistory) {
        lastHistory = gw;
        const began = performance.now();
        traceInto(gw, coeffs, trace);
        const ws = windowFor(gw) === HARMONIC_WINDOW_SAMPLES ? wsLong : wsShort;
        computeSpectrogram(trace.plus, trace.count, ws);
        const ms = performance.now() - began;
        costs += ms;
        worst = Math.max(worst, ms);
        updates++;
        if (gw.i3 && gw.j2) {
          withHarmonics++;
          if (!biggest || gw.count >= biggest.count) biggest = gw;
          const spec = ws.out;
          const first = gw.count - trace.count;
          for (let c = 0; c < spec.cols; c++) {
            // Only windows that lie wholly where the history carries the harmonics (a non-zero
            // octupole at both ends), that are loud (within 20 dB of the loudest), and whose main
            // ridge is at bin 4 or above (see the header).
            const start = Math.round(spec.centre[c]! - 0.5 * (spec.n - 1)) + first;
            let carries = true;
            for (const s of [start, start + spec.n - 1]) {
              let m = 0;
              for (let j = 0; j < GW_STRIDE3; j++) m = Math.max(m, Math.abs(gw.i3[s * GW_STRIDE3 + j]!));
              if (!(m > 0)) carries = false;
            }
            if (!carries) continue;
            let colMax = 0;
            for (let k = 0; k < spec.bins; k++) colMax = Math.max(colMax, spec.amp[c * spec.bins + k]!);
            if (colMax < 0.1 * spec.max) continue;
            const f2 = ridgeFrequency(spec, c);
            if (!(f2 * WINDOW_SAMPLES >= 4)) continue;
            const a2 = ampAt(spec, c, f2);
            const o = scan(spec, c, 1.3 * f2, 1.7 * f2);
            const gap = scan(spec, c, 1.1 * f2, o.at).min;
            ratio.push(o.max / a2);
            dip.push(gap / o.max);
            pitch.push(o.at / f2);
          }
        }
      }
      return merger.last !== null && merger.active.length === 0;
    });
    const r = median(ratio);
    const d = median(dip);
    const p = median(pitch);
    const ridged = dip.filter((x) => x < 0.89).length;
    console.log(`gw190412 panel: ${updates} history updates, ${withHarmonics} with the harmonics; trace + spectrogram ${(costs / Math.max(1, updates)).toFixed(3)} ms mean, ${worst.toFixed(3)} ms worst (Node, no drawing)`);
    console.log(`gw190412 spectrogram, ${ratio.length} columns (all histories) inside the harmonics with the main ridge at bin 4 or above: second ridge at ${p.toFixed(3)} times the main (median), ${r.toFixed(3)} as strong (${(20 * Math.log10(r)).toFixed(1)} dB), dip between them ${(20 * Math.log10(d)).toFixed(1)} dB below the second ridge (median); ${ridged} columns with a dip of 1 dB or more`);

    // Cost of the two ways to read the largest history with harmonics: coefficients (this file's
    // choice) against the contract's `strainAt` per sample. Both warmed up first.
    const h = biggest as GwHistory | null;
    expect(h).not.toBeNull();
    const perSample = () => {
      let sink = 0;
      for (let k = 0; k < h!.count; k++) sink += strainAt(h!, scene.observer, h!.t0 + (k === h!.count - 1 ? k - 1e-9 : k) * h!.dt).plus;
      return sink;
    };
    for (let i = 0; i < 20; i++) { traceInto(h!, coeffs, trace); perSample(); }
    const reps = 100;
    let t0 = performance.now();
    for (let i = 0; i < reps; i++) traceInto(h!, coeffs, trace);
    const byCoeffs = (performance.now() - t0) / reps;
    let sink = 0;
    t0 = performance.now();
    for (let i = 0; i < reps; i++) sink += perSample();
    const byStrainAt = (performance.now() - t0) / reps;
    console.log(`gw190412 trace of ${h!.count} samples, warm: coefficients ${byCoeffs.toFixed(3)} ms, strainAt per sample ${byStrainAt.toFixed(3)} ms (${(byStrainAt / byCoeffs).toFixed(1)} times; checksum ${Number.isFinite(sink) ? 'finite' : 'not finite'})`);

    expect(withHarmonics).toBeGreaterThan(10);
    expect(ratio.length).toBeGreaterThan(20);
    // Three cycles an orbit against two (Blanchet 2014, section 9.5): 1.5, within the
    // spectrogram's resolution (a bin is a quarter of the main ridge's frequency or less here).
    expect(p).toBeGreaterThan(1.4);
    expect(p).toBeLessThan(1.6);
    // Of order a quarter (T25 Rev 5: 0.248 in the ringdown; less earlier, where the (3,3) grows
    // with the orbital speed): between a tenth and a half.
    expect(r).toBeGreaterThan(0.1);
    expect(r).toBeLessThan(0.5);
    // A ridge, not a shoulder: in most columns the amplitude falls by 1 dB or more between the two.
    expect(d).toBeLessThan(0.89);
    // Wide margin on the cost (plan: under 2 ms to draw the panel).
    expect(costs / Math.max(1, updates)).toBeLessThan(5);
  });
});
