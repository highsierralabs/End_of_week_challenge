// Tuning, level, silence after release, filter and envelopes (plan T02, Checks 1 to 5).
// Before changing anything here, know that the measurements use patches with drift and LFO delay
// off (STILL) and, where pitch or envelope shape is read, a single sine or saw oscillator, so
// what is measured is the synth and not the beating of its detuned oscillators.

import { describe, expect, it } from 'vitest';
import { bandLevelDb, peakHz } from '../../../src/dsp/core';
import { SR, STILL, Tape, cents, envelope, make, midiHz, peakOf } from './helpers';

const ONE_SAW = { ...STILL, 'level.osc2': 0 };

describe('tuning', () => {
  it('plays A4 within 2 cents with drift 0', () => {
    const s = make(ONE_SAW);
    s.noteOn(69, 1);
    const t = new Tape(3).run(s, 3);
    const f = peakHz(t.slice(0.2, 3), SR, 300, 600);
    expect(Math.abs(cents(f, 440))).toBeLessThan(2);
  });

  it('plays every A from A1 to A6 within 2 cents', () => {
    for (let p = 33; p <= 93; p += 12) {
      const s = make({ ...ONE_SAW, 'filter.cutoff': 18000 });
      s.noteOn(p, 1);
      const t = new Tape(3).run(s, 3);
      const f0 = midiHz(p);
      const f = peakHz(t.slice(0.2, 3), SR, f0 * 0.8, f0 * 1.2);
      expect(Math.abs(cents(f, f0)), `pitch ${p}`).toBeLessThan(2);
    }
  });

  it('tunes oscillator 2 by semitones and cents, and osc 1 by octaves', () => {
    const s = make({ ...STILL, 'level.osc1': 0, 'osc2.semi': 7, 'osc2.detune': 0, 'osc2.shape': 3 });
    s.noteOn(57, 1);
    const t = new Tape(3).run(s, 3);
    expect(Math.abs(cents(peakHz(t.slice(0.2, 3), SR, 200, 500), midiHz(64)))).toBeLessThan(2);
    const s2 = make({ ...ONE_SAW, 'osc1.octave': -1, 'osc1.shape': 3 });
    s2.noteOn(69, 1);
    const t2 = new Tape(3).run(s2, 3);
    expect(Math.abs(cents(peakHz(t2.slice(0.2, 3), SR, 100, 400), 220))).toBeLessThan(2);
  });
});

describe('level', () => {
  it('peaks between -9 and -3 dBFS for one full-velocity note at the defaults', () => {
    for (const p of [36, 48, 60, 72, 84]) {
      const s = make();
      s.noteOn(p, 1);
      const t = new Tape(1.5).run(s, 1.5);
      const db = 20 * Math.log10(peakOf(t.L, t.R));
      expect(db, `pitch ${p}`).toBeGreaterThan(-9);
      expect(db, `pitch ${p}`).toBeLessThan(-3);
    }
  });

  it('keeps an 8-note chord finite and under 1.6, even with everything up', () => {
    for (const patch of [{}, { 'out.gain': 12, 'filter.res': 0.95, 'filter.drive': 1, 'level.sub': 1, 'level.noise': 1 }] as Record<string, number>[]) {
      const s = make(patch);
      for (const p of [36, 40, 43, 48, 52, 55, 59, 60]) s.noteOn(p, 1);
      const t = new Tape(2).run(s, 2);
      for (let i = 0; i < t.L.length; i++) {
        expect(Number.isFinite(t.L[i]!) && Number.isFinite(t.R[i]!)).toBe(true);
      }
      expect(peakOf(t.L, t.R)).toBeLessThan(1.6);
    }
  });

  it('goes silent after the release time and frees the voice', () => {
    for (const release of [0.05, 0.35, 1.5]) {
      const s = make({ 'aenv.r': release });
      s.noteOn(60, 1);
      s.noteOn(64, 0.7);
      const t = new Tape(2 + release + 0.5);
      t.run(s, 1);
      expect(s.activeVoices()).toBe(2);
      s.noteOff(60);
      s.noteOff(64);
      t.run(s, release + 0.01);
      expect(s.activeVoices(), `release ${release}`).toBe(0);
      t.run(s, 0.5);
      const tail = t.slice(1 + release + 0.01, 1 + release + 0.5);
      const tailR = t.slice(1 + release + 0.01, 1 + release + 0.5, true);
      const db = 20 * Math.log10(peakOf(tail, tailR) + 1e-30);
      expect(db, `release ${release}`).toBeLessThan(-100);
    }
  });

  it('plays softer notes quieter by the velocity amount', () => {
    const level = (vel: number, amount: number): number => {
      const s = make({ ...ONE_SAW, 'amp.vel': amount, 'filter.vel': 0, 'filter.cutoff': 18000, 'filter.env': 0 });
      s.noteOn(60, vel);
      return peakOf(new Tape(0.5).run(s, 0.5).L);
    };
    expect(level(0.5, 1) / level(1, 1)).toBeCloseTo(0.5, 1);
    expect(level(0.5, 0) / level(1, 0)).toBeCloseTo(1, 2);
  });
});

describe('filter', () => {
  const OPEN = { ...ONE_SAW, 'filter.res': 0, 'filter.drive': 0, 'filter.env': 0, 'filter.key': 0, 'filter.vel': 0 };

  it('closing the cutoff from 18 kHz to 200 Hz takes the highs down more than 40 dB', () => {
    const s = make({ ...OPEN, 'filter.cutoff': 18000 });
    s.noteOn(57, 1);
    const t = new Tape(2).run(s, 1);
    s.setParam('filter.cutoff', 200);
    t.run(s, 1);
    const open = bandLevelDb(t.slice(0.4, 1), SR, 2000, 20000);
    const closed = bandLevelDb(t.slice(1.4, 2), SR, 2000, 20000);
    expect(open - closed).toBeGreaterThan(40);
    // The move is smoothed: no sample jumps.
    let jump = 0;
    for (let i = SR; i < SR + 4800; i++) jump = Math.max(jump, Math.abs(t.L[i]! - t.L[i - 1]!));
    expect(jump).toBeLessThan(0.5);
  });

  it('opens with the envelope during the attack', () => {
    const s = make({ ...OPEN, 'filter.cutoff': 200, 'filter.env': 0.6, 'fenv.a': 0.005, 'fenv.d': 0.3, 'fenv.s': 0 });
    s.noteOn(57, 1);
    const t = new Tape(1.5).run(s, 1.5);
    const attack = bandLevelDb(t.slice(0.005, 0.05), SR, 2000, 20000);
    const late = bandLevelDb(t.slice(1, 1.5), SR, 2000, 20000);
    expect(attack - late).toBeGreaterThan(20);
  });

  it('a negative envelope amount closes the filter during the attack instead', () => {
    const s = make({ ...OPEN, 'filter.cutoff': 4000, 'filter.env': -0.6, 'fenv.a': 0.005, 'fenv.d': 0.3, 'fenv.s': 0 });
    s.noteOn(57, 1);
    const t = new Tape(1.5).run(s, 1.5);
    const attack = bandLevelDb(t.slice(0.005, 0.05), SR, 2000, 20000);
    const late = bandLevelDb(t.slice(1, 1.5), SR, 2000, 20000);
    expect(late - attack).toBeGreaterThan(20);
  });

  it('key tracking 1 keeps A2 and A5 similarly bright; 0 does not', () => {
    const brightness = (pitch: number, key: number): number => {
      const s = make({ ...OPEN, 'filter.cutoff': 1000, 'filter.key': key });
      s.noteOn(pitch, 1);
      const t = new Tape(1).run(s, 1);
      const x = t.slice(0.3, 1);
      const f0 = midiHz(pitch);
      return bandLevelDb(x, SR, 3 * f0, 8 * f0) - bandLevelDb(x, SR, 0.5 * f0, 1.5 * f0);
    };
    const tracked = Math.abs(brightness(45, 1) - brightness(81, 1));
    const fixed = Math.abs(brightness(45, 0) - brightness(81, 0));
    expect(tracked).toBeLessThan(3);
    expect(fixed).toBeGreaterThan(15);
  });

  it('sings at high resonance without losing the bass', () => {
    const bass = (res: number): number => {
      const s = make({ ...OPEN, 'filter.cutoff': 800, 'filter.res': res });
      s.noteOn(36, 1);
      const t = new Tape(1).run(s, 1);
      return bandLevelDb(t.slice(0.3, 1), SR, 40, 140);
    };
    expect(bass(0) - bass(0.9)).toBeLessThan(6);
    // At the top it rings on its own at the cutoff: a whisper of noise is enough to start it.
    const s = make({ ...OPEN, 'filter.cutoff': 1000, 'filter.res': 1, 'level.osc1': 0, 'level.noise': 0.01 });
    s.noteOn(60, 1);
    const t = new Tape(2).run(s, 2);
    expect(peakOf(t.slice(1, 2))).toBeGreaterThan(0.05);
    expect(Math.abs(cents(peakHz(t.slice(1, 2), SR, 300, 3000), 1000))).toBeLessThan(50);
  });
});

describe('envelopes', () => {
  const SINE = { ...STILL, 'level.osc2': 0, 'osc1.shape': 3, 'filter.cutoff': 18000, 'filter.env': 0, 'filter.key': 0, 'filter.drive': 0, 'filter.res': 0 };

  it('reach the top in the attack time and fall 60 dB in the release time, within 20%', () => {
    for (const [a, r] of [
      [0.05, 0.2],
      [0.2, 0.5],
      [1, 2],
    ] as const) {
      const s = make({ ...SINE, 'aenv.a': a, 'aenv.d': 1, 'aenv.s': 1, 'aenv.r': r });
      s.noteOn(81, 1);
      const hold = a + 0.5;
      const t = new Tape(hold + r * 1.5).run(s, hold);
      s.noteOff(81);
      t.run(s, r * 1.5);
      const win = 96; // 2 ms, a little under two periods of 880 Hz
      const env = envelope(t.L, win);
      let top = 0;
      for (const e of env) top = Math.max(top, e);
      const reach = env.findIndex((e) => e >= 0.99 * top);
      const attackS = ((reach + 0.5) * win) / SR;
      expect(attackS / a, `attack ${a}`).toBeGreaterThan(0.8);
      expect(attackS / a, `attack ${a}`).toBeLessThan(1.2);
      const off = Math.round((hold * SR) / win);
      let k = off;
      while (k < env.length && env[k]! > top * 1e-3) k++;
      const releaseS = ((k - off) * win) / SR;
      expect(releaseS / r, `release ${r}`).toBeGreaterThan(0.8);
      expect(releaseS / r, `release ${r}`).toBeLessThan(1.2);
    }
  });

  it('holds the sustain level while the key is down', () => {
    const s = make({ ...SINE, 'aenv.a': 0.01, 'aenv.d': 0.1, 'aenv.s': 0.5 });
    s.noteOn(81, 1);
    const t = new Tape(1).run(s, 1);
    const top = peakOf(t.slice(0, 0.05));
    const held = peakOf(t.slice(0.8, 1));
    expect(held / top).toBeCloseTo(0.5, 1);
  });
});
