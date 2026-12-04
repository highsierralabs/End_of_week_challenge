// Contract checks for saved parameter values, malformed messages, buffer ownership and render cost.
// The timing case keeps all eight voices sounding and times the complete stereo instrument after warm-up.

import { expect, it } from 'vitest';
import { getHeapSpaceStatistics, setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { clampParam, fromNorm, toNorm } from '../../../src/contracts/params';
import { Rng } from '../../../src/dsp/core';
import { FM_ALGORITHMS, FM_DEF, FM_PARAMS } from '../../../src/dsp/fm';
import { RATE, render } from './render';

it('publishes complete, unique, bounded controls and eight acyclic operator graphs', () => {
  expect(FM_DEF.kind).toBe('fm');
  expect(FM_DEF.params).toBe(FM_PARAMS);
  expect(FM_PARAMS.length).toBe(49);
  expect(new Set(FM_PARAMS.map(p => p.id)).size).toBe(FM_PARAMS.length);
  expect([...new Set(FM_PARAMS.map(p => p.group))]).toEqual([
    'Algorithm', 'Operator 1', 'Operator 2', 'Operator 3', 'Operator 4', 'LFO', 'Output',
  ]);
  for (const spec of FM_PARAMS) {
    expect(spec.id.startsWith('mix.')).toBe(false);
    expect(spec.label.length).toBeGreaterThan(0);
    expect(spec.label.length).toBeLessThanOrEqual(12);
    expect(spec.hint?.trim()).toBeTruthy();
    expect(spec.max).toBeGreaterThan(spec.min);
    expect(clampParam(spec, spec.def)).toBe(spec.def);
    expect(fromNorm(spec, toNorm(spec, spec.def))).toBeCloseTo(spec.def, 9);
    if (spec.curve === 'exp') expect(spec.min).toBeGreaterThan(0);
    if (spec.curve === 'enum') {
      expect(spec.min).toBe(0);
      expect(spec.options?.length).toBe(spec.max + 1);
    }
  }
  expect(FM_ALGORITHMS).toHaveLength(8);
  for (const { carriers, mods } of FM_ALGORITHMS) {
    expect(carriers.length).toBeGreaterThan(0);
    expect(new Set([...carriers, ...mods.flat()])).toEqual(new Set([1, 2, 3, 4]));
    for (const [source, target] of mods) expect(source).toBeGreaterThan(target);
  }
});

it('overwrites only the requested frames and leaves time unchanged for an empty slice', () => {
  const a = FM_DEF.create(RATE, 0), b = FM_DEF.create(RATE, 0);
  a.noteOn(69, 1);
  b.noteOn(69, 1);
  const l = new Float32Array(128).fill(NaN), r = new Float32Array(128).fill(NaN);
  a.process(l, r, 13, 13);
  a.process(l, r, 13, 108);
  const ref = render(b, 95);
  for (const [out, expected] of [[l, ref.left], [r, ref.right]] as const) {
    expect(out.subarray(0, 13).every(Number.isNaN)).toBe(true);
    expect(out.subarray(108).every(Number.isNaN)).toBe(true);
    expect(out.subarray(13, 108)).toEqual(expected);
  }
});

it('clamps invalid controls, ignores unknown ids and bounds every sample in 20,000 calls', () => {
  const rng = new Rng(1203);
  const a = FM_DEF.create(RATE, 9), b = FM_DEF.create(RATE, 9);
  const l = new Float32Array(128), r = new Float32Array(128);
  const refL = new Float32Array(128), refR = new Float32Array(128);
  let changes = 0, matches = true, largest = 0;
  for (let i = 0; i < 20000; i++) {
    const action = rng.int(10);
    if (action < 6) {
      // Cycling through ids and excursions guarantees both bounds and NaN on every control.
      const spec = FM_PARAMS[changes % FM_PARAMS.length]!;
      const cycle = Math.floor(changes++ / FM_PARAMS.length) % 6;
      const value = [NaN, spec.min - 1000, spec.max + 1000, Infinity, -Infinity,
        spec.min + (spec.max - spec.min) * rng.next()][cycle]!;
      a.setParam(spec.id, value);
      b.setParam(spec.id, clampParam(spec, value));
    } else if (action < 9) {
      const key = rng.int(156) - 14, vel = 1.4 * rng.next();
      a.noteOn(key, vel);
      b.noteOn(key, vel);
    } else {
      const key = rng.int(128);
      a.noteOff(key);
      b.noteOff(key);
    }
    if (i % 101 === 0) {
      a.setParam('__proto__', NaN);
      a.noteOn(NaN, 1);
      a.noteOn(60, Infinity);
      a.noteOff(-Infinity);
      a.setTempo(NaN);
    }
    const end = 1 + rng.int(128);
    a.process(l, r, 0, end);
    b.process(refL, refR, 0, end);
    for (let j = 0; j < end; j++) {
      largest = Math.max(largest, Math.abs(l[j]!), Math.abs(r[j]!));
      if (l[j] !== refL[j] || r[j] !== refR[j]) matches = false;
    }
  }
  expect(changes).toBeGreaterThan(6 * FM_PARAMS.length);
  expect(matches).toBe(true);
  expect(largest).toBeGreaterThan(0.1);
  expect(largest).toBeLessThan(4);
});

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
