// These measurements isolate the send returns. Echo spectra are taken at the same offset from
// each arrival, so a window or a changing return level cannot mimic progressive filtering.
import { expect, it } from 'vitest';
import { bandLevelDb, gainToDb, magnitudes, peak, rms } from '../../../src/dsp/core';
import { Chorus, TapeDelay } from '../../../src/dsp/fx';
import { blocks, correlation, impulse, sine, SR, wet } from './signals';

it('widens a 440 Hz tone with slow modulation sidebands', () => {
  const fx = new Chorus(SR, 73);
  const input = sine(2 ** 18 + SR, 440);
  const [l, r] = wet(fx, input);
  fx.reset();
  fx.setParam('chorus.depth', 0);
  const [plain] = wet(fx, input);
  const side = bandLevelDb(l, SR, 441.3, 448);
  expect(side).toBeGreaterThan(-30);
  expect(side - bandLevelDb(plain, SR, 441.3, 448)).toBeGreaterThan(25);
  expect(bandLevelDb(l, SR, 455, 500)).toBeLessThan(side - 25);
  expect(Math.abs(correlation(l, r))).toBeLessThan(0.6);
});

it('gives a fixed short delay at zero depth and no return at zero level', () => {
  const fx = new Chorus(SR);
  fx.setParam('chorus.depth', 0);
  const [l, r] = wet(fx, impulse(3000));
  const onset = l.findIndex(x => x !== 0);
  expect(onset).toBe(Math.round(SR * 0.0105));
  expect(r).toEqual(l);
  expect(peak(l.subarray(onset + 128))).toBe(0);
  fx.reset();
  fx.setParam('chorus.level', 0);
  const [muteL, muteR] = wet(fx, sine(SR, 440));
  expect(peak(muteL) + peak(muteR)).toBe(0);
});

it.each([44100, 48000])('places a tempo-synced echo and progressively filters its repeats at %i Hz', sr => {
  const fx = new TapeDelay(sr);
  fx.setTempo(120);
  fx.setParam('delay.time', 2);
  fx.setParam('delay.wobble', 0);
  fx.setParam('delay.feedback', 0.62);
  fx.setParam('delay.level', 1);
  const [l] = wet(fx, impulse(sr, 0.2));
  const spacing = sr / 4;
  expect(Math.abs(l.findIndex(x => x > 0.1) - spacing)).toBeLessThan(sr * 0.001);
  const mags = [1, 2, 3].map(n => magnitudes(l.subarray(n * spacing - 512, n * spacing + 512), 1024));
  for (let n = 1; n < 3; n++) {
    const previous = mags[n - 1]!;
    const now = mags[n]!;
    const mid = Math.round(800 * 1024 / sr);
    const high = Math.round(9000 * 1024 / sr);
    expect(Math.abs(now[mid]! / previous[mid]! - 0.62)).toBeLessThan(0.05);
    expect(gainToDb(now[high]! / now[mid]!)).toBeLessThan(gainToDb(previous[high]! / previous[mid]!) - 3);
  }
});

it('alternates mono echoes across the stereo field in ping-pong mode', () => {
  const fx = new TapeDelay(SR);
  fx.setParam('delay.mode', 1);
  fx.setParam('delay.wobble', 0);
  const [l, r] = wet(fx, impulse(SR));
  for (let n = 1; n <= 3; n++) {
    const start = SR / 4 * n;
    const a = peak(l.subarray(start, start + 128));
    const b = peak(r.subarray(start, start + 128));
    expect(n % 2 ? a : b).toBeGreaterThan(0.005);
    expect(n % 2 ? b : a).toBeLessThan(1e-6);
  }
});

it('crossfades time and tempo edits during a sustained tone', () => {
  const fx = new TapeDelay(SR);
  fx.setParam('delay.level', 1);
  const x = sine(2 * SR, 713, 0.85);
  const l = new Float32Array(x.length);
  const r = l.slice();
  blocks(x.length, (a, b) => {
    if (a === 32768) fx.setParam('delay.time', 4);
    if (a === 33024) fx.setTempo(173);
    fx.process(x, x, l, r, a, b);
  });
  let jump = 0;
  for (let i = 32000; i < x.length; i++) jump = Math.max(jump, Math.abs(l[i]! - l[i - 1]!));
  expect(jump).toBeLessThan(0.3);
  expect(rms(l.subarray(SR))).toBeGreaterThan(0.2);
});

it('keeps a two-second delay live and maximum feedback bounded for sixty seconds', () => {
  const fx = new TapeDelay(SR);
  fx.setTempo(60);
  fx.setParam('delay.time', 6);
  fx.setParam('delay.wobble', 0);
  fx.setParam('delay.level', 1);
  fx.setParam('delay.feedback', 0.95);
  const x = sine(128, 750, 10);
  const l = new Float32Array(128);
  const r = l.slice();
  let max = 0;
  blocks(60 * SR, (a, b) => {
    l.fill(0);
    r.fill(0);
    fx.process(x, x, l, r, 0, b - a);
    for (let i = 0; i < b - a; i++) max = Math.max(max, Math.abs(l[i]!), Math.abs(r[i]!));
    if (a + 128 <= 2 * SR) expect(max).toBe(0);
  });
  expect(max).toBeGreaterThan(1.5);
  expect(max).toBeLessThanOrEqual(3.9);
});
