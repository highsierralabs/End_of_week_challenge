// Which DSP core primitives allocate when called once per sample? Each is called 128 times a
// block from a loop of its own, written out here with no shared wrapper, its result stored
// straight into a typed array, the way a voice uses it. 16 bytes per call is one boxed number:
// what a call returning a non-integer number costs when the optimizer does not inline it.
//
// Before changing: do not route the calls through a common helper that returns a number. The
// first version of this file did, and every row read 16 bytes per call, the helper's own boxed
// return, including a method that returns nothing. The "empty loop" row is the floor.
// Prints; asserts nothing yet.
import { expect, it } from 'vitest';
import { Adsr, DecayEnv, Ladder, Lfo, Noise, OnePole, PolyBlepOsc, Rng, SineOsc, Smoother, Svf } from '../../src/dsp/core';
import { type AllocReading, line, measureAlloc } from './alloc';

const SR = 48000;
const N = 128;
const out = new Float32Array(N);
const OPTS = { warm: 20000, blocks: 2000, windows: 5 };
const row = (label: string, r: AllocReading): string => line(label, r, `${(r.median / N).toFixed(1)} B per call`);

it('prints heap growth per call for each per-sample primitive', async () => {
  const rows: string[] = [];

  rows.push(row('empty loop (floor)', await measureAlloc((b) => { for (let i = 0; i < N; i++) out[i] = (b + i) * 0.5; }, OPTS)));

  const saw = new PolyBlepOsc(SR); saw.setFreq(220); saw.setShape('saw');
  rows.push(row('PolyBlepOsc.next (saw)', await measureAlloc(() => { for (let i = 0; i < N; i++) out[i] = saw.next(); }, OPTS)));

  const pulse = new PolyBlepOsc(SR); pulse.setFreq(220); pulse.setShape('pulse');
  rows.push(row('PolyBlepOsc.next (pulse)', await measureAlloc(() => { for (let i = 0; i < N; i++) out[i] = pulse.next(); }, OPTS)));

  const sine = new SineOsc(SR); sine.setFreq(220);
  rows.push(row('SineOsc.next', await measureAlloc(() => { for (let i = 0; i < N; i++) out[i] = sine.next(); }, OPTS)));

  const ladder = new Ladder(SR); ladder.set(1200, 0.3, 0.2);
  rows.push(row('Ladder.process', await measureAlloc(() => { for (let i = 0; i < N; i++) out[i] = ladder.process(out[i]! * 0.5); }, OPTS)));

  const svf = new Svf(SR); svf.set(1200, 0.8);
  rows.push(row('Svf.process then .lp', await measureAlloc(() => { for (let i = 0; i < N; i++) { svf.process(out[i]! * 0.5); out[i] = svf.lp; } }, OPTS)));

  const onePole = new OnePole(SR); onePole.setCutoff(800);
  rows.push(row('OnePole.lp', await measureAlloc(() => { for (let i = 0; i < N; i++) out[i] = onePole.lp(out[i]! * 0.5); }, OPTS)));

  const adsr = new Adsr(SR); adsr.set(0.01, 0.5, 0.7, 0.3); adsr.gate(true);
  rows.push(row('Adsr.next (sustaining)', await measureAlloc(() => { for (let i = 0; i < N; i++) out[i] = adsr.next(); }, OPTS)));

  const decay = new DecayEnv(SR); decay.setDecay(0.4);
  rows.push(row('DecayEnv.next (retriggered)', await measureAlloc((b) => { if (b % 75 === 0) decay.trigger(1); for (let i = 0; i < N; i++) out[i] = decay.next(); }, OPTS)));

  const lfo = new Lfo(SR, new Rng(1)); lfo.setRate(5); lfo.setShape('triangle');
  rows.push(row('Lfo.next', await measureAlloc(() => { for (let i = 0; i < N; i++) out[i] = lfo.next(); }, OPTS)));

  const noise = new Noise(new Rng(2));
  rows.push(row('Noise.white', await measureAlloc(() => { for (let i = 0; i < N; i++) out[i] = noise.white(); }, OPTS)));

  const smooth = new Smoother(SR, 10, 0);
  rows.push(row('Smoother.next (moving)', await measureAlloc((b) => { if (b % 37 === 0) smooth.set((b / 37) % 2); for (let i = 0; i < N; i++) out[i] = smooth.next(); }, OPTS)));

  console.log(rows.join('\n'));
  expect(rows.length).toBeGreaterThan(0);
});
