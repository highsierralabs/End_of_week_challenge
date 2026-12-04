// Speed report for the subtractive synth (plan T02, Checks: speed; Revision 2 target 0.10
// microseconds per voice-sample for the default patch and the PWM pad). Moved here from
// robust.test.ts on 2026-12-03 under AGENTS.md's rule that timings live in slow tests.
// Before changing anything here, know that the plan's Decision log quotes these three workloads;
// keep them the same so the numbers stay comparable. The assertion is a wide margin (about four
// times what Revision 2 measured), there to catch a return of per-sample boxing, not to grade the
// machine.

import { describe, expect, it } from 'vitest';
import { SR, make } from './helpers';

describe('speed', () => {
  it('prints the time to render 10 s of an 8-voice chord', () => {
    const run = (patch: Record<string, number>, label: string): number => {
      const s = make(patch);
      const L = new Float32Array(128);
      const R = new Float32Array(128);
      const blocks = Math.round((10 * SR) / 128);
      const chord = (): void => {
        for (const p of [48, 52, 55, 59, 62, 64, 67, 71]) s.noteOn(p, 0.9);
      };
      chord();
      for (let i = 0; i < blocks / 4; i++) s.process(L, R, 0, 128); // warm up the JIT
      s.reset();
      chord();
      const t0 = performance.now();
      for (let i = 0; i < blocks; i++) s.process(L, R, 0, 128);
      const ms = performance.now() - t0;
      const ns = (ms * 1e6) / (8 * blocks * 128);
      console.log(`speed: ${label}: ${ms.toFixed(0)} ms for 10 s of 8 voices, ${ns.toFixed(0)} ns per voice-sample`);
      expect(s.activeVoices()).toBe(8);
      return ns;
    };
    // A pad with a slow filter sweep (cutoff moves every tick) and PWM, and the default patch.
    const pad = run({ 'osc1.shape': 1, 'osc2.shape': 1, 'lfo.pw': 0.5, 'lfo.rate': 0.5, 'fenv.a': 3, 'fenv.d': 5, 'fenv.s': 0.5, 'aenv.a': 0.5 }, 'PWM pad, filter sweeping');
    const def = run({}, 'default patch');
    const full = run({ 'level.sub': 0.8, 'level.noise': 0.2, 'osc2.sync': 1, 'lfo.cutoff': 0.4 }, 'every source, sync, LFO on cutoff');
    for (const ns of [pad, def, full]) expect(ns).toBeLessThan(400);
  });
});
