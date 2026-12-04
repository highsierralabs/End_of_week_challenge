// Exercise the public factory as the engine does, including several slices of one shared buffer.
// A split render uses identical sample-time automation, independent of its block boundaries.
import { expect, it } from 'vitest';
import { MAX_BLOCK, type FxRack } from '../../../src/contracts/dsp';
import { clampParam, fromNorm, toNorm } from '../../../src/contracts/params';
import { dbToGain, peak, Rng } from '../../../src/dsp/core';
import { Chorus, FX_DEF, FX_PARAMS, GlueCompressor, Limiter, PlateReverb, TapeDelay, TapeSaturator } from '../../../src/dsp/fx';
import { blocks, sine, SR } from './signals';

it('publishes unique, clamped controls in panel order with short labels and hints', () => {
  expect(FX_DEF.params).toBe(FX_PARAMS);
  expect(FX_DEF.create(SR, 0).params).toBe(FX_PARAMS);
  const ids = FX_PARAMS.map(p => p.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.join(' ')).toBe('chorus.rate chorus.depth chorus.mode chorus.tone chorus.level delay.time delay.feedback delay.tone delay.wobble delay.mode delay.level reverb.size reverb.decay reverb.damp reverb.predelay reverb.lowCut reverb.level comp.amount comp.attack comp.release tape.drive tape.tone master.gain');
  expect(Array.from(new Set(FX_PARAMS.map(p => p.group)))).toEqual(['Chorus', 'Delay', 'Reverb', 'Compressor', 'Tape', 'Master']);
  for (const p of FX_PARAMS) {
    expect(p.label.length).toBeGreaterThan(0);
    expect(p.label.length).toBeLessThanOrEqual(12);
    expect(p.hint?.endsWith('.')).toBe(true);
    expect(p.min).toBeLessThan(p.max);
    expect(clampParam(p, p.def)).toBe(p.def);
    expect(fromNorm(p, toNorm(p, p.def))).toBeCloseTo(p.def, 8);
    if (p.curve === 'exp') expect(p.min).toBeGreaterThan(0);
    if (p.curve === 'enum') expect(p.options?.length).toBe(p.max + 1);
  }
});

it('adds each independent return to the dry bus and runs the six processors in signal order', () => {
  const seed = 685;
  const n = SR;
  const rack = FX_DEF.create(SR, seed);
  const ch = new Chorus(SR, seed);
  const echo = new TapeDelay(SR, seed);
  const plate = new PlateReverb(SR, seed);
  const comp = new GlueCompressor(SR);
  const tape = new TapeSaturator(SR);
  const limiter = new Limiter(SR);
  const chorusL = sine(n, 270, 0.3);
  const chorusR = sine(n, 310, 0.3);
  const delayL = sine(n, 600, 0.3);
  const delayR = sine(n, 970, 0.3);
  const plateL = sine(n, 1540, 0.3);
  const plateR = sine(n, 2300, 0.3);
  const l = sine(n, 120, 1.2);
  const r = sine(n, 90, 1.3);
  const left = l.slice();
  const right = r.slice();
  rack.setParam('master.gain', 3);
  limiter.setParam('master.gain', 3);
  blocks(n, (start, end) => {
    ch.process(chorusL, chorusR, left, right, start, end);
    echo.process(delayL, delayR, left, right, start, end);
    plate.process(plateL, plateR, left, right, start, end);
    rack.processSends(chorusL, chorusR, delayL, delayR, plateL, plateR, l, r, start, end);
    comp.process(left, right, start, end);
    tape.process(left, right, start, end);
    limiter.process(left, right, start, end);
    rack.processMaster(l, r, start, end);
  });
  expect(l).toEqual(left);
  expect(r).toEqual(right);
  expect(rack.gainReduction()).toBeCloseTo(comp.gainReduction() + limiter.gainReduction(), 10);
  expect(rack.gainReduction()).toBeLessThan(-1);
});

it('honours both endpoints and leaves samples beyond each slice untouched', () => {
  const rack = FX_DEF.create(SR, 5);
  const input = new Float32Array(128).fill(0.8);
  const l = new Float32Array(128).fill(3);
  const r = new Float32Array(128).fill(-3);
  for (let n = 0; n < 200; n++) {
    rack.processSends(input, input, input, input, input, input, l, r, 9, 111);
    expect(l.subarray(0, 9).every(x => x === 3) && r.subarray(111).every(y => y === -3)).toBe(true);
    rack.processMaster(l, r, 9, 111);
  }
  for (const i of [0, 8, 111, 127]) {
    expect(l[i]).toBe(3);
    expect(r[i]).toBe(-3);
  }
  expect(Math.abs(l[30]!)).toBeLessThan(1);
});

it('produces the same wet return over different dry signals while all sends are busy', () => {
  const n = SR / 2;
  const x = sine(n, 317, 0.75);
  const y = sine(n, 521, 0.5);
  const dryL = sine(n, 789, 0.64);
  const dryR = sine(n, 870, 0.3);
  const l = dryL.slice();
  const r = dryR.slice();
  const wetL = new Float32Array(n);
  const wetR = new Float32Array(n);
  const withDry = FX_DEF.create(SR, 4);
  const withoutDry = FX_DEF.create(SR, 4);
  blocks(n, (a, b) => {
    withDry.processSends(x, y, y, x, x, y, l, r, a, b);
    withoutDry.processSends(x, y, y, x, x, y, wetL, wetR, a, b);
  });
  let error = 0;
  for (let i = 0; i < n; i++) {
    error = Math.max(error, Math.abs(l[i]! - dryL[i]! - wetL[i]!), Math.abs(r[i]! - dryR[i]! - wetR[i]!));
  }
  expect(peak(wetL)).toBeGreaterThan(0.1);
  expect(error).toBeLessThan(3e-7);
});

it('passes a quiet mix bit for bit at unity trim with compressor and tape bypassed', () => {
  const rack = FX_DEF.create(SR, 1);
  rack.setParam('comp.amount', 0);
  rack.setParam('tape.drive', 0);
  const l = sine(2048, 518, 0.9);
  const r = sine(2048, 239, 0.4);
  const x = l.slice();
  const y = r.slice();
  blocks(l.length, (a, b) => rack.processMaster(l, r, a, b));
  const latency = Math.round(0.0015 * SR);
  expect(l.subarray(latency)).toEqual(x.subarray(0, -latency));
  expect(r.subarray(latency)).toEqual(y.subarray(0, -latency));
  expect(rack.gainReduction()).toBe(0);
});

function render(rack: FxRack, step: number, sr: number, clampFirst = false): Float32Array {
  const n = 2 * sr + 183;
  const rng = new Rng(194);
  const noise = Float32Array.from({ length: n }, (_, i) => i % 792 < 131 ? rng.bipolar() * 6 : 0);
  const other = sine(n, 710, 1.8, sr);
  const l = noise.slice();
  const r = other.slice();
  const out = new Float32Array(2 * n);
  let event = 0;
  for (let start = 0; start < n; start += 859) {
    const p = FX_PARAMS[event % FX_PARAMS.length]!;
    const turn = Math.floor(event / FX_PARAMS.length);
    const span = p.max - p.min;
    const v = turn === 0 ? p.min - rng.next() * span : turn === 1 ? p.max + rng.next() * span
      : turn === 2 ? NaN : p.min + rng.next() * span;
    rack.setParam(p.id, clampFirst ? clampParam(p, v) : v);
    if (!clampFirst) {
      rack.setParam('duck.depth', 0.7);
      rack.setParam('unknown', Infinity);
    }
    rack.setTempo(event++ % 6 ? 30 + rng.next() * 230 : NaN);
    const end = Math.min(n, start + 859);
    for (let a = start; a < end; a += step) {
      const b = Math.min(end, a + step);
      rack.processSends(noise, other, other, noise, noise, other, l, r, a, b);
      rack.processMaster(l, r, a, b);
    }
  }
  out.set(l);
  out.set(r, n);
  return out;
}

it.each([44100, 48000])('renders deterministically across block splits and clamps automation at %i Hz', sr => {
  const rack = FX_DEF.create(sr, 32);
  const reference = render(rack, MAX_BLOCK, sr);
  expect(reference.every(x => Number.isFinite(x) && Math.abs(x) <= dbToGain(-0.3))).toBe(true);
  expect(peak(reference)).toBeGreaterThan(0.5);
  const replay = render(FX_DEF.create(sr, 32), MAX_BLOCK, sr);
  expect(replay).toEqual(reference);
  const split = render(FX_DEF.create(sr, 32), 17, sr, true);
  let error = 0;
  for (let i = 0; i < split.length; i++) error = Math.max(error, Math.abs(split[i]! - reference[i]!));
  expect(error).toBeLessThan(1e-4);
});

it('recovers from nonfinite audio and extreme finite bus levels', () => {
  const rack = FX_DEF.create(SR, 91);
  const x = new Float32Array(128);
  const l = x.slice();
  const r = x.slice();
  x.set([NaN, Infinity, -Infinity, 3.4028234663852886e38, -3.4028234663852886e38]);
  for (let i = 0; i < 120; i++) {
    l.set(x);
    r.set(x);
    rack.processSends(x, x, x, x, x, x, l, r, 0, 128);
    expect(l.every(Number.isFinite) && r.every(Number.isFinite)).toBe(true);
    rack.processMaster(l, r, 0, 128);
    expect(l.every(v => Number.isFinite(v) && Math.abs(v) <= dbToGain(-0.3))).toBe(true);
    expect(r.every(v => Number.isFinite(v) && Math.abs(v) <= dbToGain(-0.3))).toBe(true);
  }
});

it('clears history on reset and retains the selected patch and tempo', () => {
  const rack = FX_DEF.create(SR, 41);
  const fresh = FX_DEF.create(SR, 41);
  for (const fx of [rack, fresh]) {
    fx.setParam('delay.time', 1);
    fx.setTempo(149);
    fx.setParam('reverb.predelay', 27);
    fx.setParam('master.gain', 8);
  }
  function take(fx: FxRack): Float32Array {
    const x = sine(SR / 2, 432, 0.83);
    const l = x.slice();
    const r = x.slice();
    blocks(l.length, (a, b) => {
      fx.processSends(x, x, x, x, x, x, l, r, a, b);
      fx.processMaster(l, r, a, b);
    });
    return l;
  }
  take(rack);
  rack.reset();
  expect(rack.gainReduction()).toBe(0);
  expect(take(rack)).toEqual(take(fresh));
});

it('lets tails decay, returns the meter to zero and leaves an idle dry bus untouched', () => {
  const rack = FX_DEF.create(SR, 300);
  expect(rack.gainReduction()).toBe(0);
  const input = sine(128, 750, 3);
  const zeros = new Float32Array(128);
  const l = zeros.slice();
  const r = zeros.slice();
  let tail = 0;
  blocks(31 * SR, (a, b) => {
    const active = a < SR / 2;
    const src = active ? input : zeros;
    l.set(src);
    r.set(src);
    rack.processSends(src, src, src, src, src, src, l, r, 0, b - a);
    rack.processMaster(l, r, 0, b - a);
    if (a > SR && a < 1.1 * SR) tail = Math.max(tail, peak(l));
    if (a >= 30.5 * SR) expect(Math.max(peak(l), peak(r))).toBeLessThan(1e-7);
  });
  expect(tail).toBeGreaterThan(0.001);
  expect(rack.gainReduction()).toBe(0);
  l.fill(0.3125);
  r.fill(-0.625);
  for (let i = 0; i < 256; i++) rack.processSends(zeros, zeros, zeros, zeros, zeros, zeros, l, r, 0, 128);
  expect(l.every(x => x === 0.3125) && r.every(x => x === -0.625)).toBe(true);
});

it('prints the elapsed time for ten seconds through all six busy processors', () => {
  const rack = FX_DEF.create(SR, 5);
  const rng = new Rng(9);
  const x = Float32Array.from({ length: 128 }, () => rng.bipolar() * 1.1);
  const y = Float32Array.from({ length: 128 }, () => rng.bipolar() * 1.1);
  const l = x.slice();
  const r = y.slice();
  function run(): void {
    l.set(x);
    r.set(y);
    rack.processSends(x, y, y, x, x, y, l, r, 0, 128);
    rack.processMaster(l, r, 0, 128);
  }
  for (let i = 0; i < 500; i++) run();
  const start = performance.now();
  for (let i = 0; i < 10 * SR / MAX_BLOCK; i++) run();
  console.log(`Busy rack, 10 s stereo at 48 kHz, 128 frames: ${(performance.now() - start).toFixed(1)} ms`);
  expect(peak(l)).toBeGreaterThan(0.1);
});
