// These measurements time and measure the warmed stereo instrument at the engine's block size.
// The sustained patch keeps all four operators sounding on each of the eight held notes.

import { expect, it } from 'vitest';
import { getHeapSpaceStatistics, setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { FM_DEF } from '../../../src/dsp/fm';
import { RATE } from './render';

function heldVoices(defaultPatch: boolean) {
  const s = FM_DEF.create(RATE, 0);
  if (!defaultPatch) {
    for (let op = 1; op <= 4; op++) s.setParam('op' + op + '.s', 0.6);
    s.setParam('lfo.pitch', 12);
    s.setParam('lfo.amp', 0.15);
  }
  for (const pitch of [48, 52, 55, 59, 62, 65, 69, 74]) s.noteOn(pitch, 1);
  return s;
}

it('prints the time to render ten seconds of eight held voices at 48 kHz', () => {
  const l = new Float32Array(128), r = new Float32Array(128);
  for (const defaultPatch of [false, true]) {
    const s = heldVoices(defaultPatch);
    for (let i = 0; i < 512; i++) s.process(l, r, 0, 128);
    const start = process.hrtime.bigint();
    for (let i = 0; i < 10 * RATE; i += 128) s.process(l, r, 0, 128);
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    console.log('FM eight voices, 10 s,', defaultPatch ? 'default:' : 'sustained operators:',
      ms.toFixed(1), 'ms,', (ms * 1000 / (10 * RATE * 8)).toFixed(3), 'us/voice-sample');
    expect(l.some(v => Math.abs(v) > 0.01)).toBe(true);
  }
});

it('keeps young-generation growth below one byte per block with idle and sustained voices', () => {
  // Match the engine probe. The V8 statistics call itself contributes a small fixed overhead.
  setFlagsFromString('--expose-gc');
  const collect = runInNewContext('gc') as () => void;
  const young = () => getHeapSpaceStatistics().find(space => space.space_name === 'new_space')!.space_used_size;
  const blocks = 20000;
  const l = new Float32Array(128), r = new Float32Array(128);
  for (const playing of [false, true]) {
    const s = playing ? heldVoices(false) : FM_DEF.create(RATE, 0);
    for (let i = 0; i < blocks; i++) s.process(l, r, 0, 128);
    collect();
    const before = young();
    for (let i = 0; i < blocks; i++) s.process(l, r, 0, 128);
    const bytes = (young() - before) / blocks;
    console.log('FM young-generation growth:', playing ? 'eight held' : 'idle', bytes.toFixed(2), 'B/block');
    expect(bytes).toBeLessThan(1);
  }
});
