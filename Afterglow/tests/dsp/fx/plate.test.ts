// The plate is measured from stereo impulse responses. A reverse energy integral estimates RT60,
// and locally averaged spectra distinguish persistent resonances from a single random FFT peak.
import { expect, it } from 'vitest';
import { bandLevelDb, gainToDb, magnitudes, peak, rms } from '../../../src/dsp/core';
import { PlateReverb } from '../../../src/dsp/fx';
import { correlation, impulse, SR, wet } from './signals';

function decayTime(l: Float32Array, r: Float32Array, sr: number): number {
  const energy = new Float64Array(l.length);
  let sum = 0;
  for (let i = l.length - 1; i >= 0; i--) {
    sum += l[i]! ** 2 + r[i]! ** 2;
    energy[i] = sum;
  }
  let n = 0;
  let t = 0;
  let db = 0;
  let tt = 0;
  let td = 0;
  for (let i = 0; i < l.length; i += 32) {
    const y = 10 * Math.log10(energy[i]! / sum);
    if (y < -45 || y > -10) continue;
    const x = i / sr;
    n++;
    t += x;
    db += y;
    tt += x * x;
    td += x * y;
  }
  return -60 * (n * tt - t * t) / (n * td - t * db);
}

it.each([
  [0.3, 0, 44100, 0.42], [0.3, 1, 48000, 1], [2.2, 0.56, 48000, 0.42],
  [2.2, 0.56, 44100, 0], [12, 1, 48000, 0.42], [12, 0, 44100, 1],
])('decays by 60 dB in %f seconds at size %f, %i Hz and damping %f', (decay, size, sr, damp) => {
    const plate = new PlateReverb(sr);
    plate.setParam('reverb.decay', decay);
    plate.setParam('reverb.size', size);
    plate.setParam('reverb.damp', damp);
    const [l, r] = wet(plate, impulse(Math.ceil(sr * (decay * 1.2 + 0.5))));
    const rt = decayTime(l, r, sr);
    console.log(`Plate decay ${decay} s: measured ${rt.toFixed(3)} s`);
    expect(Math.abs(rt / decay - 1)).toBeLessThan(0.2);
  });

it('has a dense, decorrelated stereo tail without persistent narrow spectral peaks', () => {
  const plate = new PlateReverb(SR, 15);
  const start = Math.round(SR * 0.18);
  const [l, r] = wet(plate, impulse(SR));
  const rho = correlation(l.subarray(start), r.subarray(start));
  console.log(`Plate stereo tail correlation: ${rho.toFixed(3)}`);
  expect(Math.abs(rho)).toBeLessThan(0.3);
  for (const channel of [l, r]) {
    const size = 2048;
    const power = new Float64Array(size / 2);
    for (let i = start; i + size <= channel.length; i += size / 2) {
      const window = channel.subarray(i, i + size);
      const level = rms(window);
      expect(peak(window) / level).toBeLessThan(6);
      const bins = magnitudes(window, size);
      for (let k = 0; k < power.length; k++) power[k] = power[k]! + (bins[k]! / level) ** 2;
    }
    let worst = 0;
    for (let k = 10; k < power.length - 10; k++) {
      let neighbours = 0;
      for (let offset = 2; offset <= 9; offset++) neighbours += power[k - offset]! + power[k + offset]!;
      worst = Math.max(worst, 10 * Math.log10(power[k]! / (neighbours / 16)));
    }
    console.log(`Plate peak above local spectrum: ${worst.toFixed(2)} dB`);
    expect(worst).toBeLessThan(12);
  }
});

it('delays the onset and retains distinct responses to left and right input', () => {
  const plate = new PlateReverb(SR, 19);
  const x = impulse(SR / 2);
  const zero = new Float32Array(x.length);
  plate.setParam('reverb.predelay', 0);
  const [leftIn] = wet(plate, x, zero);
  const onset = leftIn.findIndex(v => Math.abs(v) > 1e-5);
  expect(onset).toBeGreaterThan(0);
  plate.reset();
  const [rightIn] = wet(plate, zero, x);
  expect(Math.abs(correlation(leftIn, rightIn))).toBeLessThan(0.8);
  plate.reset();
  plate.setParam('reverb.predelay', 100);
  const [late] = wet(plate, x, zero);
  expect(Math.abs(late.findIndex(v => Math.abs(v) > 1e-5) - onset - SR / 10)).toBeLessThan(24);
});

it('damps high frequencies faster than low frequencies', () => {
  function tiltLoss(damp: number): number {
    const plate = new PlateReverb(SR);
    plate.setParam('reverb.damp', damp);
    const [l] = wet(plate, impulse(SR));
    function tilt(at: number): number {
      const tail = l.subarray(at, at + 8192);
      return bandLevelDb(tail, SR, 6000, 12000) - bandLevelDb(tail, SR, 200, 1000);
    }
    expect(gainToDb(rms(l.subarray(5000, 13192)))).toBeGreaterThan(-80);
    return tilt(33000) - tilt(5000);
  }
  expect(tiltLoss(1)).toBeLessThan(tiltLoss(0) - 10);
});
