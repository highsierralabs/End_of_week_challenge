// The FM measurements use the same instrument API and maximum block size as the sequencer.
// Each render continues from the previous sample so tests can isolate strikes, holds and releases.

import { MAX_BLOCK, type Instrument } from '../../../src/contracts/dsp';
import { FM_DEF } from '../../../src/dsp/fm';

export const RATE = 48000;

export function render(synth: Instrument, frames: number, block = MAX_BLOCK) {
  const left = new Float32Array(frames), right = new Float32Array(frames);
  for (let i = 0; i < frames; i += block) synth.process(left, right, i, Math.min(i + block, frames));
  return { left, right };
}

export function steady(rate = RATE): Instrument {
  const synth = FM_DEF.create(rate, 42);
  synth.setParam('algo', 6);
  synth.setParam('feedback', 0);
  synth.setParam('out.width', 0);
  synth.setParam('out.gain', 0);
  synth.setParam('out.tone', 20000);
  for (let i = 1; i <= 4; i++) {
    const prefix = 'op' + i + '.';
    synth.setParam(prefix + 'ratio', 1);
    synth.setParam(prefix + 'a', 0.001);
    synth.setParam(prefix + 's', 1);
    synth.setParam(prefix + 'key', 0);
    synth.setParam(prefix + 'vel', 0);
    synth.setParam(prefix + 'level', i === 1 ? 1 : 0);
  }
  return synth;
}

export function harmonic(mags: Float64Array, rate: number, hz: number): number {
  const k = Math.round(hz * (2 * mags.length) / rate);
  return Math.max(mags[k - 1]!, mags[k]!, mags[k + 1]!);
}
