// Tests for the oscillators and noise (plan T01, Checks: PolyBlepOsc, SineOsc).
// Before changing anything here, know that the alias checks classify every spectral component
// that is not within 20 Hz of a harmonic of the fundamental as an alias, measured with a
// Blackman-Harris window whose own sidelobes sit near -92 dB.

import { describe, expect, it } from 'vitest';
import { Noise, OSC_LATENCY, PolyBlepOsc, Rng, SineOsc, magnitudes, peakHz, type OscShape } from '../../../src/dsp/core';
import { SR, aliasReport, cents, render } from './helpers';

const SHAPES: readonly OscShape[] = ['saw', 'pulse', 'triangle', 'sine'];

function osc(shape: OscShape, hz: number, pw = 0.5): PolyBlepOsc {
  const o = new PolyBlepOsc(SR);
  o.setShape(shape);
  o.setFreq(hz);
  o.setPulseWidth(pw);
  return o;
}

describe('PolyBlepOsc', () => {
  it('tunes within 1 cent at 55, 440 and 3520 Hz in every shape', () => {
    for (const shape of SHAPES) {
      for (const hz of [55, 440, 3520]) {
        const o = osc(shape, hz);
        const s = render(262144 + OSC_LATENCY, () => o.next());
        const f = peakHz(s, SR, hz * 0.8, hz * 1.2);
        expect(Math.abs(cents(f, hz)), `${shape} ${hz} Hz measured ${f}`).toBeLessThan(1);
      }
    }
  });

  it('keeps every alias of a 3520 Hz saw at least 50 dB below the fundamental', () => {
    const o = osc('saw', 3520);
    const r = aliasReport(render(131072, () => o.next()), 3520);
    expect(r.worstAliasDb - r.fundamentalDb, `worst alias at ${r.worstAliasHz} Hz`).toBeLessThan(-50);
  });

  it('keeps aliases of pulse and triangle at 3520 Hz, and of a saw at 7040 Hz, 50 dB down too', () => {
    for (const [shape, hz] of [['pulse', 3520], ['triangle', 3520], ['saw', 7040], ['pulse', 5000]] as const) {
      const o = osc(shape, hz, 0.3);
      const r = aliasReport(render(131072, () => o.next()), hz);
      expect(r.worstAliasDb - r.fundamentalDb, `${shape} ${hz}: worst alias at ${r.worstAliasHz} Hz`).toBeLessThan(-50);
    }
  });

  it('has even harmonics at least 40 dB down at pulse width 0.5', () => {
    const f0 = 375; // 375 Hz is exactly bin 512 of a 65536-point transform at 48 kHz
    const o = osc('pulse', f0, 0.5);
    const mags = magnitudes(render(65536 + 4096, () => o.next()), 65536, 'blackmanHarris');
    const bin = (hz: number) => Math.round((hz * 65536) / SR);
    const fund = mags[bin(f0)]!;
    for (let h = 2; h * f0 < 20000; h += 2) {
      const k = bin(h * f0);
      let m = 0;
      for (let j = k - 3; j <= k + 3; j++) m = Math.max(m, mags[j]!);
      expect(20 * Math.log10(m / fund), `harmonic ${h}`).toBeLessThan(-40);
    }
    // And the odd ones are there, at 1/h.
    expect(mags[bin(3 * f0)]! / fund).toBeCloseTo(1 / 3, 2);
  });

  /** Largest |output| over a run, free or synced to a master at 0.61 of the pitch. */
  function peakOut(shape: OscShape, hz: number, pw: number, synced: boolean): number {
    const o = osc(shape, hz, pw);
    const m = osc('saw', hz * 0.61);
    let worst = 0;
    for (let i = 0; i < 20000; i++) {
      m.next();
      if (synced && m.wrapped) o.syncTo(m.wrapFraction);
      const y = o.next();
      if (!Number.isFinite(y)) throw new Error(`${shape} ${hz} Hz pw ${pw}: ${y} at ${i}`);
      worst = Math.max(worst, Math.abs(y));
    }
    return worst;
  }

  it('stays within -1.2..1.2 for saw, triangle and sine at every pitch, synced or not', () => {
    for (const shape of ['saw', 'triangle', 'sine'] as const) {
      for (const hz of [20, 55, 440, 3520, 9000, 20000]) {
        for (const synced of [false, true]) expect(peakOut(shape, hz, 0.5, synced), `${shape} ${hz} Hz`).toBeLessThanOrEqual(1.2);
      }
    }
  });

  it('keeps the pulse within -1.2..1.2 up to 440 Hz at widths 0.1..0.9, and within the band-limited bound above', () => {
    for (const hz of [20, 55, 220, 440]) {
      for (const pw of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        for (const synced of [false, true]) expect(peakOut('pulse', hz, pw, synced), `pulse ${hz} Hz pw ${pw}`).toBeLessThanOrEqual(1.2);
      }
    }
    // Narrow pulses a few samples wide: the Gibbs ripples of their two edges add (measured 1.22
    // at 1 kHz, width 0.1).
    for (const pw of [0.1, 0.5, 0.9]) expect(peakOut('pulse', 1000, pw, false), `pulse 1000 Hz pw ${pw}`).toBeLessThanOrEqual(1.25);
    // A band-limited pulse whose harmonics are all above the cutoff is its DC plus a sine of
    // amplitude (4 / pi) sin(pi w): up to about 1.45. The 64-tap kernel's ripple adds a little.
    for (const hz of [3520, 9000, 13240, 20000]) {
      for (const pw of [0.05, 0.3, 0.5, 0.95]) expect(peakOut('pulse', hz, pw, false), `pulse ${hz} Hz pw ${pw}`).toBeLessThanOrEqual(1.5);
    }
    expect(peakOut('pulse', 440, 0.05, false)).toBeLessThanOrEqual(1.25);
  });

  it('keeps a hard-synced oscillator alias floor at least 40 dB down', () => {
    for (const [shape, ratio] of [['saw', 2.37], ['pulse', 3.1], ['triangle', 1.73], ['sine', 2.6]] as const) {
      const f0 = 220;
      const master = osc('saw', f0);
      const slave = osc(shape, f0 * ratio, 0.4);
      const s = render(131072, () => {
        master.next();
        if (master.wrapped) slave.syncTo(master.wrapFraction);
        return slave.next();
      });
      const r = aliasReport(s, f0);
      // The synced output repeats at the master's period, so its fundamental is f0; compare the
      // aliases with the strongest harmonic, which may be above f0.
      const mags = magnitudes(s, 65536, 'blackmanHarris');
      let strongest = 0;
      for (let h = 1; h * f0 < 20000; h++) strongest = Math.max(strongest, mags[Math.round((h * f0 * 65536) / SR)]!);
      const ref = 20 * Math.log10(strongest);
      expect(r.worstAliasDb - ref, `${shape}: worst alias at ${r.worstAliasHz} Hz`).toBeLessThan(-40);
    }
  });

  it('reports wraps with the sub-sample fraction', () => {
    const o = osc('saw', 1000); // 48 samples per cycle, so the phase wraps exactly
    let wraps = 0;
    for (let i = 0; i < 4800; i++) {
      o.next();
      if (o.wrapped) {
        wraps++;
        expect(o.wrapFraction).toBeGreaterThanOrEqual(0);
        expect(o.wrapFraction).toBeLessThan(1);
      }
    }
    expect(wraps).toBe(99);
    const q = osc('saw', 1100);
    for (let i = 0; i < 1000; i++) {
      q.next();
      if (q.wrapped) expect(q.phase / (1100 / SR)).toBeCloseTo(q.wrapFraction, 9);
    }
  });

  it('delays its output by OSC_LATENCY samples and starts at the reset phase', () => {
    const o = osc('sine', 1000);
    o.reset(0.25);
    for (let i = 0; i < OSC_LATENCY; i++) expect(o.next()).toBe(0);
    expect(o.next()).toBeCloseTo(1, 9);
  });
});

describe('SineOsc', () => {
  it('nextPm(0) equals next()', () => {
    const a = new SineOsc(SR);
    const b = new SineOsc(SR);
    a.setFreq(437.3);
    b.setFreq(437.3);
    for (let i = 0; i < 10000; i++) expect(b.nextPm(0)).toBe(a.next());
  });

  it('has total harmonic distortion below -90 dB', () => {
    const f0 = 375 * 3; // exactly on a bin
    const o = new SineOsc(SR);
    o.setFreq(f0);
    const mags = magnitudes(render(65536, () => o.next()), 65536, 'blackmanHarris');
    const bin = (hz: number) => Math.round((hz * 65536) / SR);
    const fund = mags[bin(f0)]!;
    let harm = 0;
    for (let h = 2; h * f0 < SR / 2; h++) {
      let m = 0;
      for (let j = bin(h * f0) - 3; j <= bin(h * f0) + 3; j++) m = Math.max(m, mags[j]!);
      harm += m * m;
    }
    expect(10 * Math.log10(harm / (fund * fund))).toBeLessThan(-90);
    expect(fund).toBeCloseTo(1, 3);
  });

  it('phase-modulates by cycles', () => {
    const o = new SineOsc(SR);
    o.setFreq(0);
    expect(o.nextPm(0.25)).toBeCloseTo(1, 12);
    expect(o.nextPm(0.5)).toBeCloseTo(0, 12);
    expect(o.nextPm(-0.25)).toBeCloseTo(-1, 12);
  });
});

describe('Noise', () => {
  it('is repeatable per seed, white within -1..1, pink bounded and darker than white', () => {
    const a = new Noise(new Rng(5));
    const b = new Noise(new Rng(5));
    for (let i = 0; i < 1000; i++) expect(a.white()).toBe(b.white());
    const n = new Noise(new Rng(9));
    const white = render(131072, () => n.white());
    const pink = render(131072, () => n.pink());
    for (let i = 0; i < white.length; i++) {
      expect(Math.abs(white[i]!)).toBeLessThanOrEqual(1);
      expect(Math.abs(pink[i]!)).toBeLessThan(1.5);
    }
    const mp = magnitudes(pink, 131072);
    const band = (m: Float64Array, lo: number, hi: number) => {
      let s = 0;
      for (let k = Math.round((lo * 131072) / SR); k < Math.round((hi * 131072) / SR); k++) s += m[k]! * m[k]!;
      return s;
    };
    // Pink: equal power per octave, so 100-200 Hz and 6.4-12.8 kHz carry about the same.
    const ratio = 10 * Math.log10(band(mp, 100, 200) / band(mp, 6400, 12800));
    expect(Math.abs(ratio)).toBeLessThan(3);
  });
});

describe('PolyBlepOsc regressions from the 2026-12-03 review', () => {
  it('a moving pulse-width edge receives the oscillator band limit', () => {
    const osc = new PolyBlepOsc(48000);
    osc.setFreq(20);
    osc.setShape('pulse');
    const samples: number[] = [];
    for (let i = 0; i < 800; i++) {
      osc.setPulseWidth(0.201 + 0.1 * Math.min(1, Math.max(0, (i - 560) / 40)));
      samples.push(osc.next());
    }
    // A falling edge at a fixed width of 0.2 is band limited. During the smooth ramp the width
    // sweeps back past the phase, an edge with no oscillator wrap in the window.
    const jumps = samples.map((s, i) => (i > 0 ? Math.abs(s - samples[i - 1]!) : 0));
    const fixed = Math.max(...jumps.slice(480, 550));
    const moving = Math.max(...jumps.slice(580, 655));
    expect(fixed).toBeLessThan(1.99);
    expect(moving).toBeLessThan(1.99);
  });

  it('pulse-width modulation leaves no unfiltered edge (one second of a 6 Hz sweep)', () => {
    // The first version tested a crossing against the new width only, so a falling edge was
    // skipped whenever the width moved past the phase within one sample: this exact run had 9
    // full-scale one-sample jumps (largest 2.41) before the fix and none after (largest 1.61).
    const osc = new PolyBlepOsc(SR);
    osc.setShape('pulse');
    osc.setFreq(221);
    let prev = 0;
    let worst = 0;
    for (let i = 0; i < SR; i++) {
      osc.setPulseWidth(0.5 + 0.4 * Math.sin((2 * Math.PI * 6 * i) / SR));
      const y = osc.next();
      if (i > 100) worst = Math.max(worst, Math.abs(y - prev));
      prev = y;
    }
    expect(worst).toBeLessThan(1.9);
  });
});
