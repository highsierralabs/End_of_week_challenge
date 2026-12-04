// Speed report (plan T01, Checks: speed): a million samples of the hot primitives, printed, not
// asserted, because timings depend on the machine and on what else is running.
// Before changing anything here, know that the numbers go into the plan's Decision log; keep the
// workloads (modulated cutoff, saw at 440 Hz) the same so they stay comparable.

import { describe, expect, it } from 'vitest';
import { Ladder, PolyBlepOsc, SineOsc, Svf } from '../../../src/dsp/core';
import { SR } from './helpers';

const N = 1_000_000;

function time(name: string, run: () => number): void {
  run(); // warm up the JIT
  const t0 = performance.now();
  const sink = run();
  const ms = performance.now() - t0;
  console.log(`speed: ${name}: ${ms.toFixed(1)} ms per million samples`);
  expect(Number.isFinite(sink)).toBe(true);
}

describe('speed', () => {
  it('prints ms per million samples', () => {
    time('PolyBlepOsc saw 440 Hz', () => {
      const o = new PolyBlepOsc(SR);
      o.setFreq(440);
      let s = 0;
      for (let i = 0; i < N; i++) s += o.next();
      return s;
    });
    time('PolyBlepOsc saw 3520 Hz', () => {
      const o = new PolyBlepOsc(SR);
      o.setFreq(3520);
      let s = 0;
      for (let i = 0; i < N; i++) s += o.next();
      return s;
    });
    time('SineOsc', () => {
      const o = new SineOsc(SR);
      o.setFreq(440);
      let s = 0;
      for (let i = 0; i < N; i++) s += o.next();
      return s;
    });
    time('Ladder, set() every sample', () => {
      const l = new Ladder(SR);
      let s = 0;
      for (let i = 0; i < N; i++) {
        l.set(500 + 400 * Math.sin(i * 0.001), 0.8, 0.5);
        s += l.process((i & 63) < 32 ? 0.5 : -0.5);
      }
      return s;
    });
    time('Ladder, fixed cutoff', () => {
      const l = new Ladder(SR);
      l.set(800, 0.8, 0.5);
      let s = 0;
      for (let i = 0; i < N; i++) s += l.process((i & 63) < 32 ? 0.5 : -0.5);
      return s;
    });
    time('Svf, set() every sample', () => {
      const f = new Svf(SR);
      let s = 0;
      for (let i = 0; i < N; i++) {
        f.set(500 + 400 * Math.sin(i * 0.001), 2);
        f.process((i & 63) < 32 ? 0.5 : -0.5);
        s += f.lp;
      }
      return s;
    });
    time('Svf, fixed cutoff', () => {
      const f = new Svf(SR);
      f.set(800, 2);
      let s = 0;
      for (let i = 0; i < N; i++) {
        f.process((i & 63) < 32 ? 0.5 : -0.5);
        s += f.lp;
      }
      return s;
    });
  });
});
