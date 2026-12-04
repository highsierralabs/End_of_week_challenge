// Measure dynamics and distortion on isolated processors. Bin-centred tones resolve harmonics,
// while the non-bin-centred 5 kHz probe uses a low-sidelobe window to expose folded products.
import { expect, it } from 'vitest';
import { dbToGain, gainToDb, magnitudes, peak, rms } from '../../../src/dsp/core';
import { GlueCompressor, TapeSaturator, Limiter } from '../../../src/dsp/fx';
import { blocks, impulse, sine, SR } from './signals';

it('links stereo gain and reduces a level step progressively as amount rises', () => {
  function step(amount: number): number {
    const comp = new GlueCompressor(SR);
    comp.setParam('comp.amount', amount);
    comp.setParam('comp.attack', 12);
    const l = sine(SR, 1000, dbToGain(-6));
    for (let i = 0; i < SR / 2; i++) l[i] = l[i]! * dbToGain(-24);
    const dry = l.slice();
    const r = Float32Array.from(l, x => -x / 4);
    blocks(SR, (a, b) => comp.process(l, r, a, b));
    if (amount === 0) expect(l).toEqual(dry);
    expect(r).toEqual(Float32Array.from(l, x => -x / 4));
    const after = SR / 2 + Math.round(0.024 * SR);
    const reduction = gainToDb(rms(l.subarray(after, after + 480)) / rms(dry.subarray(after, after + 480)));
    if (amount === 1) {
      expect(comp.gainReduction()).toBeLessThan(-10);
      expect(reduction).toBeLessThan(gainToDb(rms(l.subarray(SR / 2, SR / 2 + 96)) / rms(dry.subarray(SR / 2, SR / 2 + 96))) - 4);
    }
    return reduction;
  }
  const bypass = step(0);
  const medium = step(0.65);
  const full = step(1);
  expect(bypass).toBe(0);
  expect(medium).toBeLessThan(-1);
  expect(full).toBeLessThan(medium - 3);
});

it('keeps clean tape transparent and adds mainly odd harmonics with a smaller even component', () => {
  const n = 16384;
  const bin = 191;
  const fx = new TapeSaturator(SR);
  function spectrum(drive: number): Float64Array {
    fx.reset();
    fx.setParam('tape.drive', drive);
    const l = sine(2 * n, SR * bin / n, dbToGain(-12));
    const r = l.slice();
    const dry = l.slice();
    blocks(l.length, (a, b) => fx.process(l, r, a, b));
    if (drive === 0) expect(l).toEqual(dry);
    return magnitudes(l, n);
  }
  const clean = spectrum(0);
  let harmonics = 0;
  for (let k = 2 * bin; k < clean.length; k += bin) harmonics += clean[k]! ** 2;
  expect(gainToDb(Math.sqrt(harmonics) / clean[bin]!)).toBeLessThan(-60);
  const hot = spectrum(1);
  expect(gainToDb(hot[2 * bin]! / hot[bin]!)).toBeGreaterThan(-60);
  expect(hot[3 * bin]!).toBeGreaterThan(hot[2 * bin]!);
  // At nominal mix levels the biased clip has both even and odd products. At full level
  // the cubic dominates the quadratic bias term.
  const l = sine(2 * n, SR * bin / n);
  const r = l.slice();
  blocks(l.length, (a, b) => fx.process(l, r, a, b));
  const loud = magnitudes(l, n);
  expect(loud[3 * bin]!).toBeGreaterThan(2 * loud[2 * bin]!);
  const over = sine(n, 120, 8);
  const other = over.slice();
  blocks(n, (a, b) => fx.process(over, other, a, b));
  expect(peak(over)).toBeLessThanOrEqual(dbToGain(-0.3));
});

it.each([44100, 48000])('holds full-drive 5 kHz folded products below -50 dBc at %i Hz', sr => {
  const fx = new TapeSaturator(sr);
  fx.setParam('tape.drive', 1);
  const n = 32768;
  const l = sine(2 * n, 5000, 1, sr);
  const r = l.slice();
  blocks(l.length, (a, b) => fx.process(l, r, a, b));
  const mags = magnitudes(l, n, 'blackmanHarris');
  const fundamental = Math.max(...mags.subarray(Math.round(5000 * n / sr) - 2, Math.round(5000 * n / sr) + 3));
  let maxAlias = 0;
  for (let k = 5; k < mags.length; k++) {
    const hz = k * sr / n;
    if (Math.abs(hz - Math.round(hz / 5000) * 5000) > 6 * sr / n) maxAlias = Math.max(maxAlias, mags[k]!);
  }
  const db = gainToDb(maxAlias / fundamental);
  console.log(`Tape 5 kHz at ${sr} Hz: worst non-harmonic bin ${db.toFixed(1)} dBc`);
  expect(db).toBeLessThan(-50);
});

it.each([44100, 48000])('preserves quiet samples exactly after look-ahead at %i Hz', sr => {
  const limiter = new Limiter(sr);
  const l = sine(10001, 461, 0.94, sr);
  const r = sine(l.length, 1387, 0.6, sr);
  const x = l.slice();
  const y = r.slice();
  blocks(l.length, (a, b) => limiter.process(l, r, a, b), 73);
  const delay = Math.round(sr * 0.0015);
  expect(peak(l.subarray(0, delay))).toBe(0);
  expect(l.subarray(delay)).toEqual(x.subarray(0, -delay));
  expect(r.subarray(delay)).toEqual(y.subarray(0, -delay));
  expect(limiter.gainReduction()).toBe(0);
});

it.each(['mix', 'impulse', 'dc', 'float maximum'])('limits %s to the specified sample ceiling', kind => {
  const limiter = new Limiter(SR);
  let l: Float32Array;
  if (kind === 'dc') l = new Float32Array(8192).fill(2);
  else if (kind === 'impulse' || kind === 'float maximum') l = impulse(8192, kind === 'impulse' ? 5 : 3.4028234663852886e38);
  else {
    l = sine(8192, 761, 6);
    const high = sine(l.length, 2463, 4);
    for (let i = 0; i < l.length; i++) l[i] = l[i]! + high[i]!;
  }
  const r = l.slice();
  for (let i = 0; i < r.length; i++) r[i] = -r[i]! * 0.5;
  blocks(l.length, (a, b) => limiter.process(l, r, a, b));
  expect(l.every(Number.isFinite) && r.every(Number.isFinite)).toBe(true);
  const max = Math.max(peak(l), peak(r));
  expect(max).toBeLessThanOrEqual(dbToGain(-0.3));
  expect(gainToDb(max)).toBeGreaterThan(-0.8);
});

it('begins reducing before a transient and releases after it', () => {
  const limiter = new Limiter(SR);
  const l = new Float32Array(SR).fill(0.2);
  l[1000] = 5;
  const r = l.slice();
  blocks(l.length, (a, b) => limiter.process(l, r, a, b));
  expect(l[999]).toBeCloseTo(0.2);
  expect(l[1036]).toBeLessThan(0.16);
  expect(l[1071]).toBeLessThan(0.06);
  expect(l[1072]).toBeCloseTo(dbToGain(-0.3), 5);
  expect(l[SR - 1]).toBeCloseTo(0.2, 3);
});

it('advances trim automation in silence and plays the last frame of a block after waking', () => {
  const limiter = new Limiter(SR);
  const l = new Float32Array(128);
  const r = l.slice();
  limiter.process(l, r, 0, 128);
  limiter.setParam('master.gain', -6);
  for (let i = 0; i < 200; i++) limiter.process(l, r, 0, 128);
  l[127] = 0.5;
  limiter.process(l, r, 0, 128);
  expect(peak(l)).toBe(0);
  limiter.process(l, r, 0, 128);
  const expected = new Float32Array(128);
  expected[limiter.latency - 1] = 0.5 * dbToGain(-6);
  expect(l).toEqual(expected);
  expect(peak(r)).toBe(0);
});
