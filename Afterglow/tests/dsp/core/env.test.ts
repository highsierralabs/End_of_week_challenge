// Tests for the envelopes and the LFO (plan T01, Checks: Adsr, DecayEnv).
// Before changing anything here, know the time definitions under test: attack = time to reach
// 99% from 0, decay and release = time for the remaining distance to fall 60 dB.

import { describe, expect, it } from 'vitest';
import { Adsr, DecayEnv, Lfo, Rng, type LfoShape } from '../../../src/dsp/core';
import { SR } from './helpers';

describe('Adsr', () => {
  it('reaches 99% in the attack time (within 15%)', () => {
    for (const a of [0.005, 0.1, 1]) {
      const e = new Adsr(SR);
      e.set(a, 0.5, 0.5, 0.5);
      e.gate(true);
      let n = 0;
      while (e.next() < 0.99 && n < SR * 10) n++;
      expect(Math.abs(n / SR / a - 1), `attack ${a}`).toBeLessThan(0.15);
    }
  });

  it('decays to and holds the sustain level', () => {
    const e = new Adsr(SR);
    e.set(0.01, 0.1, 0.4, 0.3);
    e.gate(true);
    for (let i = 0; i < SR * 0.01 + SR * 0.1 + 10; i++) e.next();
    expect(e.value).toBeCloseTo(0.4, 2);
    for (let i = 0; i < SR; i++) e.next();
    expect(e.value).toBeCloseTo(0.4, 9);
    expect(e.idle).toBe(false);
  });

  it('falls 60 dB in the release time (within 20%) and is idle afterwards', () => {
    for (const r of [0.05, 0.5, 2]) {
      const e = new Adsr(SR);
      e.set(0.001, 0.01, 0.8, r);
      e.gate(true);
      for (let i = 0; i < SR * 0.2; i++) e.next();
      const start = e.value;
      e.gate(false);
      let n = 0;
      while (e.next() > start * 0.001 && n < SR * 10) n++;
      expect(Math.abs(n / SR / r - 1), `release ${r}`).toBeLessThan(0.2);
      for (let i = 0; i < r * SR; i++) e.next();
      expect(e.idle).toBe(true);
      expect(e.value).toBe(0);
    }
  });

  it('retriggers mid-release without a jump larger than the per-sample attack slope', () => {
    const e = new Adsr(SR);
    e.set(0.02, 0.1, 0.6, 0.4);
    // The steepest step a fresh attack takes (its first one, from 0).
    e.gate(true);
    const firstStep = e.next();
    e.reset();
    e.gate(true);
    for (let i = 0; i < SR * 0.3; i++) e.next();
    e.gate(false);
    for (let i = 0; i < SR * 0.1; i++) e.next();
    let prev = e.value;
    expect(prev).toBeGreaterThan(0.05);
    e.gate(true);
    let maxStep = 0;
    for (let i = 0; i < SR * 0.05; i++) {
      const y = e.next();
      maxStep = Math.max(maxStep, Math.abs(y - prev));
      prev = y;
    }
    expect(maxStep).toBeLessThanOrEqual(firstStep + 1e-12);
    expect(prev).toBeGreaterThan(0.6);
  });

  it('is idle before any gate and after reset', () => {
    const e = new Adsr(SR);
    expect(e.idle).toBe(true);
    expect(e.next()).toBe(0);
    e.gate(false);
    expect(e.idle).toBe(true);
    e.gate(true);
    e.next();
    expect(e.idle).toBe(false);
    e.reset();
    expect(e.idle).toBe(true);
  });
});

describe('DecayEnv', () => {
  it('is 60 dB down at the decay time (within 10%) and then goes idle', () => {
    for (const d of [0.05, 0.3, 2]) {
      const e = new DecayEnv(SR);
      e.setDecay(d);
      e.trigger(0.8);
      expect(e.next()).toBeCloseTo(0.8 * Math.exp(-Math.log(1000) / (d * SR)), 9);
      let n = 1;
      while (e.next() > 0.8e-3 && n < SR * 10) n++;
      expect(Math.abs(n / SR / d - 1), `decay ${d}`).toBeLessThan(0.1);
      for (let i = 0; i < d * SR; i++) e.next();
      expect(e.idle).toBe(true);
    }
  });

  it('ramps linearly over the attack time', () => {
    const e = new DecayEnv(SR);
    e.setAttack(0.01);
    e.setDecay(1);
    e.trigger(1);
    const half = Math.round(0.005 * SR);
    let y = 0;
    for (let i = 0; i < half; i++) y = e.next();
    expect(y).toBeCloseTo(0.5, 2);
    for (let i = 0; i < half; i++) y = e.next();
    expect(y).toBeCloseTo(1, 2);
    expect(e.idle).toBe(false);
  });
});

describe('Lfo', () => {
  it('stays within -1..1 in every shape and runs at its rate', () => {
    const shapes: LfoShape[] = ['sine', 'triangle', 'saw', 'square', 'random'];
    for (const shape of shapes) {
      const l = new Lfo(SR, new Rng(1));
      l.setShape(shape);
      l.setRate(4);
      let wraps = 0;
      let prevPhase = 0;
      // One second plus a little, so the fourth wrap is not lost to rounding at exactly 1.0.
      for (let i = 0; i < SR + 100; i++) {
        const y = l.next();
        expect(Math.abs(y)).toBeLessThanOrEqual(1);
        if (l.phase < prevPhase) wraps++;
        prevPhase = l.phase;
      }
      expect(wraps, shape).toBe(4);
    }
  });

  it('starts sine at 0 rising and square high, and random is repeatable per seed', () => {
    const l = new Lfo(SR, new Rng(1));
    l.setRate(1);
    l.reset(0);
    expect(l.next()).toBe(0);
    expect(l.next()).toBeGreaterThan(0);
    l.setShape('square');
    expect(l.next()).toBe(1);
    const a = new Lfo(SR, new Rng(8));
    const b = new Lfo(SR, new Rng(8));
    a.setShape('random');
    b.setShape('random');
    a.setRate(50);
    b.setRate(50);
    const seen = new Set<number>();
    for (let i = 0; i < SR; i++) {
      const y = a.next();
      expect(b.next()).toBe(y);
      seen.add(y);
    }
    expect(seen.size).toBeGreaterThan(40);
  });
});

describe('Adsr regressions from the 2026-12-03 review', () => {
  it('zero-sustain ADSR flushes its feedback state while held', () => {
    const env = new Adsr(48000);
    env.set(0.001, 0.001, 0, 0.1);
    env.gate(true);
    for (let i = 0; i < 48000; i++) env.next();
    expect(env.value).toBe(0);
  });
});
