// These spectral tests measure the synthesized buffers, including the stereo output stage.
// A bin-centred A4 separates real sidebands from FFT leakage in the modulation-index measurement.

import { expect, it } from 'vitest';
import { midiToHz } from '../../../src/contracts/music';
import { bandLevelDb, gainToDb, magnitudes, peak, peakHz, rms, TAU } from '../../../src/dsp/core';
import { FM_ALGORITHMS, FM_DEF } from '../../../src/dsp/fm';
import { harmonic, RATE, render, steady } from './render';

it('tunes half, single and double ratios, fine cents and fixed Hz', () => {
  for (const [ratio, fine, pitch, hz] of [[0, 0, 69, 220], [1, 0, 69, 440], [2, 0, 69, 880],
    [1, 50, 69, 440 * 2 ** (50 / 1200)], [17, 0, 36, 713], [17, 0, 96, 713]]) {
    const s = steady();
    s.setParam('op1.ratio', ratio!);
    s.setParam('op1.fine', fine!);
    s.setParam('op1.hz', 713);
    s.noteOn(pitch!, 1);
    const measured = peakHz(render(s, 32768).left, RATE);
    expect(Math.abs(1200 * Math.log2(measured / hz!))).toBeLessThan(1);
  }
});

// Project an ideal PM cycle onto its first two harmonics. Their ratio gives an independent
// index estimate even when positive and negative sidebands overlap at a 1:1 frequency ratio.
function secondToFirst(index: number): number {
  let h1 = 0, h2 = 0;
  for (let i = 0; i < 512; i++) {
    const phase = TAU * i / 512;
    const y = Math.sin(phase + index * Math.sin(phase));
    h1 += y * Math.sin(phase);
    h2 += y * Math.sin(2 * phase);
  }
  return Math.abs(h2 / h1);
}

it('keeps an unmodulated sine clean and gives four radians of index per unit level', () => {
  const rate = 45056, size = 8192, bin = 80;
  let lastSecond = 0;
  for (const level of [0, 0.1, 0.2, 0.3]) {
    const s = steady(rate);
    s.setParam('algo', 1);
    s.setParam('op2.level', level);
    s.noteOn(69, 1);
    const spectrum = magnitudes(render(s, size + 1024).left, size, 'blackmanHarris');
    const fundamental = spectrum[bin]!;
    const second = spectrum[2 * bin]! / fundamental;
    let other = 0;
    for (let k = 1; k < spectrum.length; k++) {
      const nearest = Math.round(k / bin);
      if (nearest > 0 && Math.abs(k - nearest * bin) <= 4 && (level > 0 || nearest === 1)) continue;
      other = Math.max(other, spectrum[k]! / fundamental);
    }
    expect(gainToDb(other)).toBeLessThan(-80);
    if (level > 0) {
      let lo = 0, hi = 1.5;
      for (let i = 0; i < 25; i++) {
        const mid = (lo + hi) / 2;
        if (secondToFirst(mid) < second) lo = mid;
        else hi = mid;
      }
      expect(Math.abs((lo + hi) / 2 - 4 * level)).toBeLessThan(0.01);
      expect(second).toBeGreaterThan(lastSecond);
      expect(spectrum[3 * bin]! / fundamental).toBeGreaterThan(0.01);
    }
    lastSecond = second;
  }
});

it('gives each algorithm its advertised carriers and a distinct harmonic balance', () => {
  const profiles: number[][] = [];
  for (const [algo, graph] of FM_ALGORITHMS.entries()) {
    for (let op = 1; op <= 4; op++) {
      const s = steady();
      s.setParam('algo', algo);
      s.setParam('op1.level', 0);
      s.setParam('op' + op + '.level', 1);
      s.noteOn(60, 1);
      expect(rms(render(s, 2048).left) > 0.1).toBe(graph.carriers.includes(op));
    }
    const s = steady();
    s.setParam('algo', algo);
    for (const [i, level] of [0.72, 0.54, 0.43, 0.38].entries()) {
      s.setParam('op' + (i + 1) + '.level', level);
      s.setParam('op' + (i + 1) + '.ratio', i + 1);
    }
    s.noteOn(57, 1);
    const signal = render(s, 12288).left;
    expect(rms(signal)).toBeGreaterThan(0.05);
    const spectrum = magnitudes(signal, 8192, 'blackmanHarris');
    const profile = Array.from({ length: 20 }, (_, i) => harmonic(spectrum, RATE, 220 * (i + 1)));
    const norm = Math.hypot(...profile);
    profiles.push(profile.map(v => v / norm));
  }
  for (let i = 1; i < profiles.length; i++) for (let j = 0; j < i; j++) {
    expect(Math.hypot(...profiles[i]!.map((v, k) => v - profiles[j]![k]!))).toBeGreaterThan(0.1);
  }
});

it('turns feedback on the fourth operator into a rich harmonic series and stays bounded across the keyboard', () => {
  const s = steady();
  s.setParam('op1.level', 0);
  s.setParam('op4.level', 1);
  s.noteOn(57, 1);
  const before = magnitudes(render(s, 16384).left, 8192, 'blackmanHarris');
  s.setParam('feedback', 1);
  const after = magnitudes(render(s, 16384).left, 8192, 'blackmanHarris');
  let previous = harmonic(after, RATE, 220);
  for (let n = 2; n <= 8; n++) {
    expect(harmonic(before, RATE, 220 * n) / harmonic(before, RATE, 220)).toBeLessThan(0.0001);
    const partial = harmonic(after, RATE, 220 * n);
    expect(partial).toBeLessThan(previous);
    expect(partial / harmonic(after, RATE, 220)).toBeGreaterThan(0.025);
    previous = partial;
  }
  for (let pitch = 0; pitch < 128; pitch++) {
    s.reset();
    s.noteOn(pitch, 1);
    const { left, right } = render(s, 1536);
    expect(left.every(v => Number.isFinite(v) && Math.abs(v) < 1.6)).toBe(true);
    expect(right.every(v => Number.isFinite(v) && Math.abs(v) < 1.6)).toBe(true);
  }
});

it('keeps the default C7 strike and decay free of prominent inharmonic components', () => {
  const hz = midiToHz(96), size = 2048;
  let worst = -Infinity;
  for (const rate of [44100, 48000]) {
    const s = FM_DEF.create(rate, 0);
    s.noteOn(96, 1);
    const { left } = render(s, 24000);
    for (const start of [96, 2048, 8192, 16384]) {
      const mags = magnitudes(left.subarray(start, start + size), size, 'blackmanHarris');
      let spur = 0;
      for (let k = 0; k < mags.length; k++) {
        const harmonicBin = Math.round(k * rate / size / hz) * hz * size / rate;
        if (harmonicBin > 0 && Math.abs(k - harmonicBin) < 5) continue;
        spur = Math.max(spur, mags[k]!);
      }
      worst = Math.max(worst, gainToDb(spur / harmonic(mags, rate, hz)));
    }
  }
  console.log('FM C7 worst inharmonic bin:', worst.toFixed(1), 'dB relative to fundamental');
  expect(worst).toBeLessThan(-45);
});

it('gives the piano a velocity-sensitive bell attack, a quieter body and chord headroom', () => {
  function strike(velocity: number) {
    const s = FM_DEF.create(RATE, 0);
    s.noteOn(69, velocity);
    return render(s, RATE).right;
  }
  const hard = strike(1), soft = strike(0.3);
  function brightness(slice: Float32Array) {
    return bandLevelDb(slice, RATE, 1100, 16000) - bandLevelDb(slice, RATE, 350, 540);
  }
  const attack = hard.subarray(256, 2304), body = hard.subarray(24000, 26048);
  expect(peak(soft)).toBeLessThan(0.65 * peak(hard));
  expect(brightness(attack) - brightness(soft.subarray(256, 2304))).toBeGreaterThan(3);
  expect(brightness(attack) - brightness(body)).toBeGreaterThan(12);
  expect(rms(attack)).toBeGreaterThan(rms(body) * 1.8);
  const noteDb = gainToDb(peak(hard));
  expect(noteDb).toBeGreaterThan(-9);
  expect(noteDb).toBeLessThan(-3);
  const s = FM_DEF.create(RATE, 0);
  for (const key of [48, 55, 60, 64, 67, 71, 74, 79]) s.noteOn(key, 1);
  const chord = render(s, RATE);
  const chordPeak = Math.max(peak(chord.left), peak(chord.right));
  expect(Number.isFinite(rms(chord.left) + rms(chord.right))).toBe(true);
  expect(chordPeak).toBeLessThan(1.6);
  console.log('FM A4 peak:', noteDb.toFixed(2), 'dBFS, chord peak:', chordPeak.toFixed(3));
});
