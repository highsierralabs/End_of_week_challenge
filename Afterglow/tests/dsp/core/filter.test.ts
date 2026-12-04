// Tests for the filters (plan T01, Checks: Svf, Ladder, Biquad), plus OnePole and DcBlock.
// Before changing anything here, know that gains are measured by running sines through the
// filter, not computed from coefficients, so they test the code that actually runs.

import { describe, expect, it } from 'vitest';
import { Biquad, DcBlock, Ladder, OnePole, Rng, Svf, peakHz } from '../../../src/dsp/core';
import { SR, gainDb, render } from './helpers';

describe('OnePole', () => {
  it('is -3 dB at the cutoff as low-pass and as high-pass', () => {
    const a = new OnePole(SR);
    a.setCutoff(1000);
    expect(gainDb((x) => a.lp(x), 1000)).toBeCloseTo(-3.01, 1);
    const b = new OnePole(SR);
    b.setCutoff(1000);
    expect(gainDb((x) => b.hp(x), 1000)).toBeCloseTo(-3.01, 1);
    expect(gainDb((x) => b.hp(x), 20)).toBeLessThan(-30);
  });
});

describe('Svf', () => {
  it('low-pass is -3 dB at 1 kHz (q 0.707) and falls about 12 dB per octave', () => {
    const s = new Svf(SR);
    s.set(1000, Math.SQRT1_2);
    const lp = (x: number) => {
      s.process(x);
      return s.lp;
    };
    expect(Math.abs(gainDb(lp, 1000) + 3.01)).toBeLessThan(0.5);
    expect(Math.abs(gainDb(lp, 50))).toBeLessThan(0.1);
    const slope = gainDb(lp, 4000) - gainDb(lp, 2000);
    expect(slope).toBeGreaterThan(-13.5);
    expect(slope).toBeLessThan(-10.5);
  });

  it('gives high-pass, band-pass and notch from the same state', () => {
    const s = new Svf(SR);
    s.set(1000, Math.SQRT1_2);
    const out = (pick: 'hp' | 'bp' | 'notch' | 'bpNorm') => (x: number) => {
      s.process(x);
      return s[pick];
    };
    expect(gainDb(out('hp'), 1000)).toBeCloseTo(-3.01, 1);
    expect(gainDb(out('hp'), 100)).toBeLessThan(-38);
    s.set(1000, 4);
    expect(gainDb(out('bpNorm'), 1000)).toBeCloseTo(0, 1);
    expect(gainDb(out('bp'), 1000)).toBeCloseTo(20 * Math.log10(4), 1);
    expect(gainDb(out('notch'), 1000)).toBeLessThan(-40);
  });

  it('stays finite when the cutoff jumps between 50 Hz and 15 kHz every sample', () => {
    const s = new Svf(SR);
    const r = new Rng(3);
    for (const q of [0.5, 0.707, 5, 20]) {
      s.reset();
      let maxAbs = 0;
      for (let i = 0; i < SR * 2; i++) {
        s.set(i & 1 ? 15000 : 50, q);
        s.process(i % 100 < 50 ? 1 : -1 + 0.1 * r.bipolar());
        const m = Math.max(Math.abs(s.lp), Math.abs(s.bp), Math.abs(s.hp));
        if (!Number.isFinite(m)) throw new Error(`non-finite at ${i}, q ${q}`);
        if (m > maxAbs) maxAbs = m;
      }
      expect(maxAbs).toBeLessThan(100);
    }
  });
});

describe('Ladder', () => {
  it('falls 24 dB per octave above the cutoff (within 3 dB at two octaves)', () => {
    for (const fc of [250, 1000]) {
      const l = new Ladder(SR);
      l.set(fc, 0, 0);
      const pass = gainDb((x) => l.process(x), fc / 20);
      const twoOct = gainDb((x) => l.process(x), fc * 4) - pass;
      expect(Math.abs(twoOct + 48), `fc ${fc}: ${twoOct} dB`).toBeLessThan(3);
      const octave = gainDb((x) => l.process(x), fc * 8) - gainDb((x) => l.process(x), fc * 4);
      expect(Math.abs(octave + 24), `fc ${fc}: ${octave} dB per octave`).toBeLessThan(3);
    }
  });

  it('gives a 12 dB/oct tap from the second stage', () => {
    const l = new Ladder(SR);
    l.set(500, 0, 0);
    const tap = (x: number) => {
      l.process(x);
      return l.lp2;
    };
    const octave = gainDb(tap, 8000) - gainDb(tap, 4000);
    expect(Math.abs(octave + 12)).toBeLessThan(1.5);
  });

  it('does not thin the bass by more than 6 dB as resonance rises', () => {
    const base = new Ladder(SR);
    base.set(1000, 0, 0);
    const g0 = gainDb((x) => base.process(x), 100);
    for (const res of [0.5, 0.8, 0.9]) {
      const l = new Ladder(SR);
      l.set(1000, res, 0);
      const g = gainDb((x) => l.process(x), 100);
      expect(g0 - g, `resonance ${res}`).toBeLessThan(6);
    }
  });

  it('self-oscillates near resonance 1 within 3% of the cutoff', () => {
    for (const fc of [200, 1000, 5000]) {
      for (const res of [0.97, 1]) {
        const l = new Ladder(SR);
        l.set(fc, res, 0);
        let first = true;
        const s = render(SR * 3, () => {
          const y = l.process(first ? 0.1 : 0);
          first = false;
          return y;
        });
        let pk = 0;
        for (let i = SR * 2; i < s.length; i++) pk = Math.max(pk, Math.abs(s[i]!));
        expect(pk, `fc ${fc} res ${res} sustains`).toBeGreaterThan(0.05);
        const f = peakHz(s, SR, fc / 2, Math.min(SR / 2 - 100, fc * 2));
        expect(Math.abs(f / fc - 1), `fc ${fc} res ${res}: ${f} Hz`).toBeLessThan(0.03);
      }
    }
  });

  it('never goes NaN with drive 1 and a full-scale square for 5 seconds, even with cutoff swept every sample', () => {
    for (const res of [0, 0.7, 1]) {
      const l = new Ladder(SR);
      let maxAbs = 0;
      for (let i = 0; i < SR * 5; i++) {
        const fc = 30 * Math.pow(2, 9.5 * (0.5 + 0.5 * Math.sin(i * 0.0007)));
        l.set(i % 3 === 0 ? 20000 : fc, res, 1);
        const y = l.process(i % 109 < 55 ? 1 : -1);
        if (!Number.isFinite(y) || !Number.isFinite(l.lp2)) throw new Error(`non-finite at ${i}, res ${res}`);
        maxAbs = Math.max(maxAbs, Math.abs(y));
      }
      expect(maxAbs).toBeLessThan(10);
    }
  });

  it('clamps the cutoff safely near and above Nyquist and with junk values', () => {
    for (const fc of [23000, 24000, 30000, 1e9, Number.POSITIVE_INFINITY, Number.NaN, -5, 0]) {
      const l = new Ladder(SR);
      l.set(fc, 1, 1);
      for (let i = 0; i < SR; i++) {
        const y = l.process(i % 2 ? 1 : -1);
        if (!Number.isFinite(y)) throw new Error(`non-finite with cutoff ${fc}`);
      }
      l.set(1000, Number.NaN, Number.NaN);
      expect(Number.isFinite(l.process(0.5))).toBe(true);
    }
  });
});

describe('Biquad', () => {
  const sine = (b: Biquad, hz: number) => {
    b.reset();
    return gainDb((x) => b.process(x), hz);
  };

  it('matches the cookbook gain at the corner or centre within 0.2 dB for every kind', () => {
    const b = new Biquad(SR);
    const cases: [string, () => void, number, number][] = [
      ['lowpass q 2', () => b.setLowpass(1000, 2), 1000, 20 * Math.log10(2)],
      ['lowpass q 0.707', () => b.setLowpass(3000, Math.SQRT1_2), 3000, -3.01],
      ['highpass q 2', () => b.setHighpass(1000, 2), 1000, 20 * Math.log10(2)],
      ['bandpass', () => b.setBandpass(2000, 3), 2000, 0],
      ['peak +6', () => b.setPeak(1500, 1.5, 6), 1500, 6],
      ['peak -9', () => b.setPeak(800, 0.7, -9), 800, -9],
      ['low shelf +6 at corner', () => b.setLowShelf(500, 6), 500, 3],
      ['low shelf +6 below', () => b.setLowShelf(500, 6), 20, 6],
      ['high shelf -8 at corner', () => b.setHighShelf(4000, -8), 4000, -4],
      ['high shelf -8 above', () => b.setHighShelf(4000, -8), 20000, -8],
    ];
    for (const [name, setup, hz, expected] of cases) {
      setup();
      expect(Math.abs(sine(b, hz) - expected), name).toBeLessThan(0.2);
      expect(Math.abs(b.magnitudeDb(hz) - expected), `${name} (magnitudeDb)`).toBeLessThan(0.2);
    }
  });
});

describe('DcBlock', () => {
  it('removes DC and passes audio', () => {
    const d = new DcBlock(SR);
    let y = 0;
    for (let i = 0; i < SR; i++) y = d.process(0.5);
    expect(Math.abs(y)).toBeLessThan(1e-3);
    expect(Math.abs(gainDb((x) => d.process(x), 200))).toBeLessThan(0.05);
  });
});
