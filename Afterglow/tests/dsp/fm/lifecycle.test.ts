// These tests exercise the voice pool and controls through scheduled note and parameter events.
// A separate single-voice check observes retirement directly, since a silent occupied slot and a free slot sound alike.

import { expect, it, vi } from 'vitest';
import { type Instrument } from '../../../src/contracts/dsp';
import { midiToHz } from '../../../src/contracts/music';
import { magnitudes, peak, peakHz, rms } from '../../../src/dsp/core';
import { FM_DEF } from '../../../src/dsp/fm';
import { ROUTES } from '../../../src/dsp/fm/algorithms';
import { operatorDefaults } from '../../../src/dsp/fm/params';
import { TunedPatch } from '../../../src/dsp/fm/tuning';
import { ModulationBlock, Voice } from '../../../src/dsp/fm/voice';
import { harmonic, RATE, render, steady } from './render';

it('retires decayed carriers even with a held modulator and shortens high keys', () => {
  const patches = [0, 1, 2, 3].map(operatorDefaults);
  Object.assign(patches[0]!, { a: 0.001, d: 0.3, s: 0, key: 1 });
  patches[1]!.s = 1;
  const tuned = patches.map(p => new TunedPatch(RATE, p));
  const mod = new ModulationBlock();
  mod.prepare(1);
  const times: number[] = [];
  for (const key of [60, 84]) {
    const v = new Voice(RATE);
    v.start(key, 1, 0, tuned, 0);
    let frames = 0, last = 0;
    while (v.pitch >= 0 && frames < RATE) {
      v.render(ROUTES[0]!, mod, 1);
      last = v.bufferL[0]!;
      frames++;
    }
    expect(v.pitch).toBe(-1);
    expect(Math.abs(last)).toBe(0);
    times.push(frames / RATE);
  }
  // The core decay covers 60 dB in the specified time. Retirement occurs at 100 dB down.
  expect(times[0]).toBeCloseTo(0.501, 3);
  expect(times[1]).toBeCloseTo(0.126, 3);
  const s = steady();
  s.setParam('op1.d', 0.1);
  s.setParam('op1.s', 0);
  s.noteOn(69, 1);
  const signal = render(s, RATE / 2).left;
  expect(peak(signal)).toBeGreaterThan(0.2);
  expect(peak(signal.subarray(RATE / 4))).toBe(0);
});

it('keeps release tails on transport stop, and reset clears tails and restores the configured sound', () => {
  const s = steady();
  s.setParam('op1.r', 0.3);
  s.setParam('lfo.pitch', 18);
  s.setParam('out.width', 0.9);
  s.noteOn(48, 1);
  s.noteOn(69, 1);
  const first = render(s, 8192);
  s.allNotesOff();
  const tail = render(s, RATE / 2);
  expect(rms(tail.left.subarray(0, 2048))).toBeGreaterThan(0.05);
  expect(peak(tail.left.subarray(22000))).toBe(0);
  for (let pitch = 48; pitch < 60; pitch++) {
    s.noteOn(pitch, 1);
    render(s, 13);
  }
  s.reset();
  const blank = render(s, 256);
  expect(peak(blank.left) + peak(blank.right)).toBe(0);
  s.reset();
  s.noteOn(48, 1);
  s.noteOn(69, 1);
  const after = render(s, 8192);
  expect(Buffer.from(after.left.buffer).equals(Buffer.from(first.left.buffer))).toBe(true);
  expect(Buffer.from(after.right.buffer).equals(Buffer.from(first.right.buffer))).toBe(true);
});

it('skips idle voice slots and stops rendering a held note once its carriers finish', () => {
  const s = steady();
  s.setParam('op1.s', 0);
  s.setParam('op1.d', 0.01);
  const visit = vi.spyOn(Voice.prototype, 'render');
  try {
    render(s, 128);
    expect(visit).toHaveBeenCalledTimes(0);
    s.noteOn(60, 1);
    render(s, 128);
    expect(visit).toHaveBeenCalledTimes(1);
    render(s, 4096);
    visit.mockClear();
    render(s, 1024);
    expect(visit).toHaveBeenCalledTimes(0);
  } finally {
    visit.mockRestore();
  }
});

const chord = [40, 45, 50, 55, 60, 65, 70, 75];
function fullPool(): Instrument {
  const s = steady();
  s.setParam('op1.level', 0.15);
  s.setParam('op1.r', 10);
  for (const pitch of chord) s.noteOn(pitch, 1);
  render(s, 1234);
  return s;
}

it('reuses matching pitches and steals the oldest release before the oldest held note', () => {
  for (const action of ['reuse', 'release', 'held']) {
    const s = fullPool();
    if (action === 'release') {
      s.noteOff(65);
      s.noteOff(50);
    }
    s.noteOn(action === 'reuse' ? 70 : 83, 1);
    const spectrum = magnitudes(render(s, 24576).left, 16384, 'blackmanHarris');
    const dropped = action === 'release' ? 65 : action === 'held' ? 40 : -1;
    for (const pitch of chord) {
      const amplitude = harmonic(spectrum, RATE, midiToHz(pitch));
      if (pitch === dropped) expect(amplitude).toBeLessThan(0.0001);
      else expect(amplitude).toBeGreaterThan(0.02);
    }
    if (action !== 'reuse') expect(harmonic(spectrum, RATE, midiToHz(83))).toBeGreaterThan(0.02);
  }
});

it('fades the outgoing waveform over two milliseconds on repeated steals', () => {
  const a = steady(), b = steady();
  for (const s of [a, b]) {
    s.setParam('op1.vel', 1);
    s.noteOn(57, 1);
    render(s, 1317);
  }
  a.noteOn(57, 1e-9);
  const faded = render(a, 144).left, continuation = render(b, 144).left;
  for (let i = 0; i < faded.length; i++) {
    expect(Math.abs(faded[i]! - continuation[i]! * Math.max(0, 1 - i / 96))).toBeLessThan(0.002);
  }
  const pool = fullPool();
  let prev = render(pool, 1).left[0]!, jump = 0;
  for (let i = 0; i < 20; i++) {
    pool.noteOn(42 + i, 1);
    for (const y of render(pool, 17).left) {
      jump = Math.max(jump, Math.abs(y - prev));
      prev = y;
    }
  }
  expect(jump).toBeLessThan(0.5);
});

it('fades vibrato in per strike and applies tremolo at the selected rate', () => {
  function lfo(delay: number, pitch: number, amp: number) {
    const s = steady();
    s.setParam('lfo.rate', 2);
    s.setParam('lfo.delay', delay);
    s.setParam('lfo.pitch', pitch);
    s.setParam('lfo.amp', amp);
    s.noteOn(69, 1);
    return render(s, RATE / 2).left;
  }
  const crest = (samples: Float32Array) => samples.subarray(6000 - 1024, 6000 + 1024);
  const trough = (samples: Float32Array) => samples.subarray(18000 - 1024, 18000 + 1024);
  const vibrato = lfo(0, 100, 0);
  expect(Math.abs(peakHz(crest(vibrato), RATE) - 466.16)).toBeLessThan(1.5);
  expect(Math.abs(peakHz(trough(vibrato), RATE) - 415.30)).toBeLessThan(1.5);
  expect(Math.abs(peakHz(crest(lfo(3, 100, 0)), RATE) - 441)).toBeLessThan(1.5);
  const tremolo = lfo(0, 0, 1);
  expect(rms(trough(tremolo))).toBeLessThan(rms(crest(tremolo)) * 0.03);
});

it('pans by key and smooths live output level, tone, operator and routing changes', () => {
  const s = steady();
  s.noteOn(93, 1);
  const mono = render(s, 2048);
  expect(mono.left).toEqual(mono.right);
  s.setParam('out.width', 1);
  const wide = render(s, 4096);
  expect(rms(wide.right)).toBeGreaterThan(3 * rms(wide.left));
  s.setParam('out.tone', 200);
  const dark = render(s, 4096);
  expect(rms(dark.right.subarray(2048))).toBeLessThan(0.15 * rms(wide.right));
  s.setParam('out.gain', -24);
  const quiet = render(s, 4096);
  expect(rms(quiet.right.subarray(2048)) / rms(dark.right.subarray(2048))).toBeCloseTo(10 ** (-24 / 20), 2);
  for (const [id, value] of [['algo', 0], ['out.gain', -48], ['op1.level', 0], ['out.tone', 200]] as const) {
    const a = steady(), b = steady();
    for (const synth of [a, b]) {
      synth.noteOn(69, 1);
      render(synth, 1979);
    }
    a.setParam(id, value);
    expect(Math.abs(render(a, 1).left[0]! - render(b, 1).left[0]!)).toBeLessThan(0.01);
  }
  const held = steady();
  held.noteOn(69, 1);
  render(held, 128);
  held.setParam('op1.level', 0);
  expect(peak(render(held, 8192).left.subarray(6144))).toBe(0);
  held.setParam('op1.level', 1);
  expect(peak(render(held, 2048).left)).toBeGreaterThan(0.25);
});

it('renders identically for matching event streams at block sizes 1, 7 and 128', () => {
  function sequence(block: number) {
    const s = FM_DEF.create(RATE, 991);
    s.setParam('lfo.pitch', 36);
    s.setParam('lfo.amp', 0.2);
    for (const pitch of chord) s.noteOn(pitch, 0.9);
    render(s, 1873, block);
    s.noteOff(45);
    s.noteOn(73, 1);
    s.setParam('algo', 7);
    s.setParam('op4.fine', 16);
    s.setParam('out.width', 1);
    const changing = render(s, 75, block);
    s.setParam('algo', 2);
    s.noteOn(73, 0.4);
    const held = render(s, 2345, block);
    s.allNotesOff();
    const tail = render(s, 1234, block);
    return Buffer.concat([changing, held, tail].flatMap(pair =>
      [Buffer.from(pair.left.buffer), Buffer.from(pair.right.buffer)]));
  }
  const baseline = sequence(128);
  for (const block of [128, 7, 1]) expect(sequence(block).equals(baseline)).toBe(true);
});
