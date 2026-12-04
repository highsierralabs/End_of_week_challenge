// Every block method gives the same samples as its per-sample method (plan T01, Revision 2).
// Two instances are driven side by side: one sample at a time, and in blocks of uneven sizes
// (1, 7, 33, 128, ...) with parameter changes landing between blocks, at the same sample for both.
// Before changing anything here, know that the expected difference is exactly 0: the block loops
// repeat the per-sample arithmetic in the same order. A tolerance would hide a drift between them.

import { describe, expect, it } from 'vitest';
import { Adsr, DecayEnv, Ladder, Lfo, Noise, OnePole, PolyBlepOsc, Rng, SineOsc, Smoother, Svf, type LfoShape, type OscShape, type SvfMode } from '../../../src/dsp/core';
import { SR } from './helpers';

const SIZES = [1, 7, 33, 128, 5, 64, 100, 2];
const TOTAL = 6000;

/**
 * Render TOTAL samples both ways and return the largest difference. `event(o, i, k)` runs on both
 * instances at the start of the k-th block (sample i); `one` produces one sample per call; `block`
 * fills out[from, to).
 */
function compare<T>(
  make: () => T,
  one: (o: T, i: number) => number,
  block: (o: T, out: Float64Array | Float32Array, from: number, to: number) => void,
  event: (o: T, i: number, k: number) => void = () => {},
  f32 = false,
): number {
  const a = make();
  const b = make();
  const ref = f32 ? new Float32Array(TOTAL) : new Float64Array(TOTAL);
  const got = f32 ? new Float32Array(TOTAL) : new Float64Array(TOTAL);
  let i = 0;
  for (let k = 0; i < TOTAL; k++) {
    const end = Math.min(TOTAL, i + SIZES[k % SIZES.length]!);
    event(a, i, k);
    event(b, i, k);
    for (let j = i; j < end; j++) ref[j] = one(a, j);
    block(b, got, i, end);
    i = end;
  }
  let worst = 0;
  for (let j = 0; j < TOTAL; j++) {
    const d = Math.abs(ref[j]! - got[j]!);
    if (!(d <= worst)) worst = d; // NaN counts as a difference
  }
  return worst;
}

const SHAPES: readonly OscShape[] = ['saw', 'pulse', 'triangle', 'sine'];

describe('PolyBlepOsc', () => {
  it('render equals next, with frequency, shape and width changes between blocks', () => {
    for (const shape of SHAPES) {
      for (const hz of [55, 440, 3520, 12000]) {
        const make = (): PolyBlepOsc => {
          const o = new PolyBlepOsc(SR);
          o.setShape(shape);
          o.setFreq(hz);
          o.reset(0.3);
          return o;
        };
        const ev = (o: PolyBlepOsc, _i: number, k: number): void => {
          if (k % 3 === 0) o.setFreq(hz * (1 + 0.01 * (k % 5)));
          if (k % 4 === 0) o.setPulseWidth(0.1 + 0.05 * (k % 9));
        };
        for (const f32 of [false, true]) {
          expect(compare(make, (o) => o.next(), (o, out, f, t) => o.render(out, f, t), ev, f32), `${shape} ${hz} f32 ${f32}`).toBe(0);
        }
      }
    }
  });

  it('renderMod equals setPhaseIncrement and setPulseWidth per sample, then next', () => {
    const inc = new Float64Array(TOTAL);
    const pw = new Float64Array(TOTAL);
    for (let i = 0; i < TOTAL; i++) {
      inc[i] = (220 / SR) * (1 + 0.05 * Math.sin(i * 0.003)) * (i % 1000 < 3 ? 40 : 1); // vibrato, and a few out-of-range spikes
      pw[i] = 0.5 + 0.48 * Math.sin(i * 0.002) + (i % 777 === 0 ? 1 : 0); // a sweep, past both clamps
    }
    for (const shape of SHAPES) {
      const make = (): PolyBlepOsc => {
        const o = new PolyBlepOsc(SR);
        o.setShape(shape);
        return o;
      };
      const d = compare(
        make,
        (o, i) => {
          o.setPhaseIncrement(inc[i]!);
          o.setPulseWidth(pw[i]!);
          return o.next();
        },
        (o, out, f, t) => o.renderMod(out, f, t, inc, pw, null, null),
      );
      expect(d, shape).toBe(0);
    }
  });

  it('renderMod hard sync (master wraps into slave sync) equals the per-sample sync protocol', () => {
    for (const shape of SHAPES) {
      for (const ratio of [1.7, 3.3, 7.9]) {
        const pa = { m: new PolyBlepOsc(SR), s: new PolyBlepOsc(SR) };
        const pb = { m: new PolyBlepOsc(SR), s: new PolyBlepOsc(SR) };
        for (const p of [pa, pb]) {
          p.m.setFreq(180);
          p.s.setShape(shape);
          p.s.setFreq(180 * ratio);
          p.s.setPulseWidth(0.3);
        }
        const ref = new Float64Array(TOTAL);
        const refM = new Float64Array(TOTAL);
        for (let i = 0; i < TOTAL; i++) {
          refM[i] = pa.m.next();
          if (pa.m.wrapped) pa.s.syncTo(pa.m.wrapFraction);
          ref[i] = pa.s.next();
        }
        const got = new Float64Array(TOTAL);
        const gotM = new Float64Array(TOTAL);
        const wraps = new Float64Array(TOTAL);
        let i = 0;
        for (let k = 0; i < TOTAL; k++) {
          const end = Math.min(TOTAL, i + SIZES[k % SIZES.length]!);
          pb.m.renderMod(gotM, i, end, null, null, null, wraps);
          pb.s.renderMod(got, i, end, null, null, wraps, null);
          i = end;
        }
        let worst = 0;
        for (let j = 0; j < TOTAL; j++) worst = Math.max(worst, Math.abs(ref[j]! - got[j]!), Math.abs(refM[j]! - gotM[j]!));
        expect(worst, `${shape} x${ratio}`).toBe(0);
      }
    }
  });

  it('renderMod writes wraps as wrapFraction or -1, as wrapped reports', () => {
    const a = new PolyBlepOsc(SR);
    const b = new PolyBlepOsc(SR);
    a.setFreq(1000);
    b.setFreq(1000);
    const out = new Float64Array(500);
    const wraps = new Float64Array(500);
    b.renderMod(out, 0, 500, null, null, null, wraps);
    let count = 0;
    for (let i = 0; i < 500; i++) {
      a.next();
      expect(wraps[i]).toBe(a.wrapped ? a.wrapFraction : -1);
      if (a.wrapped) count++;
    }
    expect(count).toBeGreaterThan(5);
  });
});

describe('SineOsc and Noise', () => {
  it('SineOsc render equals next, renderPm equals nextPm', () => {
    const make = (): SineOsc => {
      const o = new SineOsc(SR);
      o.setFreq(330);
      return o;
    };
    const ev = (o: SineOsc, _i: number, k: number): void => o.setFreq(330 + 17 * (k % 7));
    expect(compare(make, (o) => o.next(), (o, out, f, t) => o.render(out, f, t), ev)).toBe(0);
    const pm = new Float64Array(TOTAL);
    for (let i = 0; i < TOTAL; i++) pm[i] = 1.7 * Math.sin(i * 0.031);
    expect(compare(make, (o, i) => o.nextPm(pm[i]!), (o, out, f, t) => o.renderPm(out, f, t, pm), ev)).toBe(0);
  });

  it('Noise fill equals white, fillPink equals pink, in Float32 and Float64 buffers', () => {
    for (const f32 of [false, true]) {
      expect(compare(() => new Noise(new Rng(9)), (o) => o.white(), (o, out, f, t) => o.fill(out, f, t), undefined, f32)).toBe(0);
      expect(compare(() => new Noise(new Rng(9)), (o) => o.pink(), (o, out, f, t) => o.fillPink(out, f, t), undefined, f32)).toBe(0);
    }
  });

  it('Rng fill equals next and fillBipolar equals bipolar', () => {
    expect(compare(() => new Rng(4), (o) => o.next(), (o, out, f, t) => o.fill(out, f, t))).toBe(0);
    expect(compare(() => new Rng(4), (o) => o.bipolar(), (o, out, f, t) => o.fillBipolar(out, f, t))).toBe(0);
  });
});

describe('envelopes, LFO and smoother', () => {
  it('Adsr render equals next through gates, retriggers, zero sustain and parameter changes', () => {
    for (const sustain of [0, 0.6, 1]) {
      const make = (): Adsr => {
        const e = new Adsr(SR);
        e.set(0.002, 0.01, sustain, 0.02);
        return e;
      };
      const ev = (e: Adsr, i: number, k: number): void => {
        if (k % 23 === 0) e.gate(true);
        if (k % 23 === 11) e.gate(false);
        if (i > 4000 && k % 5 === 0) e.set(0.001, 0.003, sustain, 0.005);
      };
      expect(compare(make, (e) => e.next(), (e, out, f, t) => e.render(out, f, t), ev), `sustain ${sustain}`).toBe(0);
    }
  });

  it('DecayEnv render equals next through triggers with and without attack', () => {
    for (const attack of [0, 0.004]) {
      const make = (): DecayEnv => {
        const e = new DecayEnv(SR);
        e.setAttack(attack);
        e.setDecay(0.03);
        return e;
      };
      const ev = (e: DecayEnv, _i: number, k: number): void => {
        if (k % 17 === 0) e.trigger(0.5 + 0.1 * (k % 5));
      };
      expect(compare(make, (e) => e.next(), (e, out, f, t) => e.render(out, f, t), ev), `attack ${attack}`).toBe(0);
    }
  });

  it('Lfo render equals next for every shape, random included', () => {
    for (const shape of ['sine', 'triangle', 'saw', 'square', 'random'] as LfoShape[]) {
      const make = (): Lfo => {
        const l = new Lfo(SR, new Rng(3));
        l.setShape(shape);
        l.setRate(37);
        return l;
      };
      const ev = (l: Lfo, _i: number, k: number): void => {
        if (k % 9 === 0) l.setRate(20 + (k % 50));
      };
      expect(compare(make, (l) => l.next(), (l, out, f, t) => l.render(out, f, t), ev), shape).toBe(0);
    }
  });

  it('Smoother render equals next while moving and once settled', () => {
    const make = (): Smoother => new Smoother(SR, 5, 0);
    const ev = (s: Smoother, _i: number, k: number): void => {
      if (k % 13 === 0) s.set((k % 3) - 1);
      if (k % 41 === 0) s.snap(0.25);
    };
    expect(compare(make, (s) => s.next(), (s, out, f, t) => s.render(out, f, t), ev)).toBe(0);
  });
});

describe('filters', () => {
  const input = new Float64Array(TOTAL);
  for (let i = 0; i < TOTAL; i++) input[i] = 0.9 * Math.sin(i * 0.07) + ((i * 7919) % 101) / 101 - 0.5;

  /** Filter-style compare: the block form filters a copy of the input in place. */
  function filt<T>(make: () => T, one: (o: T, x: number) => number, block: (o: T, buf: Float64Array, f: number, t: number) => void, event?: (o: T, i: number, k: number) => void): number {
    return compare(
      make,
      (o, i) => one(o, input[i]!),
      (o, out, f, t) => {
        out.set(input.subarray(f, t), f);
        block(o, out as Float64Array, f, t);
      },
      event,
    );
  }

  it('OnePole lpBlock and hpBlock equal lp and hp', () => {
    const make = (): OnePole => {
      const p = new OnePole(SR);
      p.setCutoff(700);
      return p;
    };
    const ev = (p: OnePole, _i: number, k: number): void => p.setCutoff(300 + 100 * (k % 20));
    expect(filt(make, (p, x) => p.lp(x), (p, b, f, t) => p.lpBlock(b, f, t), ev)).toBe(0);
    expect(filt(make, (p, x) => p.hp(x), (p, b, f, t) => p.hpBlock(b, f, t), ev)).toBe(0);
  });

  it('Svf processBlock equals process for every output, and leaves the same fields', () => {
    const read: Record<SvfMode, (s: Svf) => number> = { lp: (s) => s.lp, bp: (s) => s.bp, hp: (s) => s.hp, notch: (s) => s.notch, bpNorm: (s) => s.bpNorm };
    for (const mode of ['lp', 'bp', 'hp', 'notch', 'bpNorm'] as SvfMode[]) {
      const make = (): Svf => {
        const s = new Svf(SR);
        s.set(900, 3);
        return s;
      };
      const ev = (s: Svf, _i: number, k: number): void => s.set(200 + 300 * (k % 30), 0.5 + (k % 7));
      const d = filt(
        make,
        (s, x) => {
          s.process(x);
          return read[mode](s);
        },
        (s, b, f, t) => s.processBlock(b, f, t, mode),
        ev,
      );
      expect(d, mode).toBe(0);
    }
    const a = new Svf(SR);
    const b = new Svf(SR);
    const buf = new Float64Array(100);
    buf.set(input.subarray(0, 100));
    for (let i = 0; i < 100; i++) a.process(input[i]!);
    b.processBlock(buf, 0, 100, 'hp');
    expect([b.lp, b.bp, b.hp, b.notch, b.bpNorm]).toEqual([a.lp, a.bp, a.hp, a.notch, a.bpNorm]);
  });

  it('Ladder processBlock equals process, both taps, with drive, resonance and cutoff ramps', () => {
    for (const tap of ['lp4', 'lp2'] as const) {
      for (const drive of [0, 0.6]) {
        const make = (): Ladder => {
          const l = new Ladder(SR);
          l.set(1500, 0.85, drive);
          return l;
        };
        const ev = (l: Ladder, _i: number, k: number): void => {
          if (k % 5 === 0) l.rampTo(200 + 400 * (k % 17), 16 + (k % 40));
          if (k % 7 === 0) l.setResonance(0.2 + 0.1 * (k % 8));
          if (k % 11 === 0) l.setDrive(drive * (k % 3));
          if (k % 29 === 0) l.set(3000, 0.5, drive);
        };
        const d = filt(
          make,
          (l, x) => {
            const y = l.process(2 * x);
            return tap === 'lp2' ? l.lp2 : y;
          },
          (l, b, f, t) => {
            for (let i = f; i < t; i++) b[i] = 2 * b[i]!;
            l.processBlock(b, f, t, tap);
          },
          ev,
        );
        expect(d, `${tap} drive ${drive}`).toBe(0);
      }
    }
  });

  it('Ladder rampTo lands exactly on the cutoff set() would give', () => {
    const a = new Ladder(SR);
    const b = new Ladder(SR);
    a.set(300, 0.3, 0);
    b.set(4000, 0.3, 0);
    a.rampTo(4000, 16);
    const buf = new Float64Array(16);
    a.processBlock(buf, 0, 16); // zeros through: only the ramp moves
    // Same coefficient: the same response to the same input from the same (zero) state.
    a.reset();
    b.reset();
    for (let i = 0; i < 200; i++) {
      const x = Math.sin(i * 0.2);
      expect(a.process(x)).toBe(b.process(x));
    }
  });
});
