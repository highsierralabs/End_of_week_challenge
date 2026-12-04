// Which DSP core primitives allocate when called once per sample? Each is called 128 times a
// block from a loop of its own, written out here with no shared wrapper, its result stored
// straight into a typed array, the way a voice uses it. 16 bytes per call is one boxed number:
// what a call returning a non-integer number costs when the optimizer does not inline it.
//
// Before changing: do not route the calls through a common helper that returns a number. The
// first version of this file did, and every row read 16 bytes per call, the helper's own boxed
// return, including a method that returns nothing. The "empty loop" row is the floor.
// The per-sample rows print and assert nothing (whether a call boxes is up to the optimizer and
// changes between windows); the block-method rows (plan T01, Revision 2) assert a wide margin.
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

// The block methods: one call per 128-frame block, each from its own closure, into a Float64Array,
// the way a voice uses them. Target: the floor (under 2 B per block). The assertion's 64 B is a
// wide margin that still catches one boxed number per sample (2 kB per block).
it('prints heap growth per block for each block method', async () => {
  const rows: string[] = [];
  const readings: AllocReading[] = [];
  const add = (label: string, r: AllocReading): void => {
    readings.push(r);
    rows.push(line(label, r));
  };
  const b = new Float64Array(N);
  const b2 = new Float64Array(N);
  const inc = new Float64Array(N);
  const pw = new Float64Array(N);
  const wraps = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    inc[i] = (220 / SR) * (1 + 0.01 * Math.sin(i * 0.05));
    pw[i] = 0.5 + 0.4 * Math.sin(i * 0.02);
  }

  add('empty block (floor)', await measureAlloc((k) => { for (let i = 0; i < N; i++) b[i] = (k + i) * 0.5; }, OPTS));

  const saw = new PolyBlepOsc(SR); saw.setFreq(220); saw.setShape('saw');
  add('PolyBlepOsc.render (saw)', await measureAlloc(() => saw.render(b, 0, N), OPTS));

  const pulse = new PolyBlepOsc(SR); pulse.setFreq(220); pulse.setShape('pulse');
  add('PolyBlepOsc.render (pulse)', await measureAlloc(() => pulse.render(b, 0, N), OPTS));

  const tri = new PolyBlepOsc(SR); tri.setFreq(3520); tri.setShape('triangle');
  add('PolyBlepOsc.render (tri 3520 Hz)', await measureAlloc(() => tri.render(b, 0, N), OPTS));

  const pwm = new PolyBlepOsc(SR); pwm.setShape('pulse');
  add('PolyBlepOsc.renderMod (inc, pw)', await measureAlloc(() => pwm.renderMod(b, 0, N, inc, pw, null, null), OPTS));

  const master = new PolyBlepOsc(SR); master.setFreq(150);
  const slave = new PolyBlepOsc(SR); slave.setFreq(520); slave.setShape('saw');
  add('PolyBlepOsc.renderMod (sync pair)', await measureAlloc(() => {
    master.renderMod(b2, 0, N, null, null, null, wraps);
    slave.renderMod(b, 0, N, null, null, wraps, null);
  }, OPTS));

  const sine = new SineOsc(SR); sine.setFreq(220);
  add('SineOsc.render', await measureAlloc(() => sine.render(b, 0, N), OPTS));
  const pmOsc = new SineOsc(SR); pmOsc.setFreq(220);
  add('SineOsc.renderPm', await measureAlloc(() => pmOsc.renderPm(b, 0, N, pw), OPTS));

  const noise = new Noise(new Rng(2));
  add('Noise.fill', await measureAlloc(() => noise.fill(b, 0, N), OPTS));
  const pink = new Noise(new Rng(3));
  add('Noise.fillPink', await measureAlloc(() => pink.fillPink(b, 0, N), OPTS));

  const adsr = new Adsr(SR); adsr.set(0.01, 0.05, 0.5, 0.05);
  add('Adsr.render (gated on and off)', await measureAlloc((k) => {
    if (k % 40 === 0) adsr.gate(true);
    if (k % 40 === 20) adsr.gate(false);
    adsr.render(b, 0, N);
  }, OPTS));

  const decay = new DecayEnv(SR); decay.setDecay(0.4); decay.setAttack(0.002);
  add('DecayEnv.render (retriggered)', await measureAlloc((k) => { if (k % 75 === 0) decay.trigger(1); decay.render(b, 0, N); }, OPTS));
  // The same render with no trigger inside the measurement (a 100 s decay never goes idle), to
  // tell the render's cost from the trigger's: rarely called code is not optimized, so its
  // arithmetic allocates.
  const slow = new DecayEnv(SR); slow.setDecay(100);
  add('DecayEnv.render (one long decay)', await measureAlloc((k) => { if (k === 0) slow.trigger(1); slow.render(b, 0, N); }, OPTS));

  const lfo = new Lfo(SR, new Rng(1)); lfo.setRate(30); lfo.setShape('random');
  add('Lfo.render (random, 30 Hz)', await measureAlloc(() => lfo.render(b, 0, N), OPTS));

  const smooth = new Smoother(SR, 10, 0);
  add('Smoother.render (moving)', await measureAlloc((k) => { if (k % 37 === 0) smooth.set((k / 37) % 2); smooth.render(b, 0, N); }, OPTS));

  const src = new PolyBlepOsc(SR); src.setFreq(220);
  const onePole = new OnePole(SR); onePole.setCutoff(800);
  add('OnePole.lpBlock', await measureAlloc(() => { src.render(b, 0, N); onePole.lpBlock(b, 0, N); }, OPTS));

  const svf = new Svf(SR); svf.set(1200, 0.8);
  add('Svf.processBlock (bpNorm)', await measureAlloc(() => { src.render(b, 0, N); svf.processBlock(b, 0, N, 'bpNorm'); }, OPTS));

  const ladder = new Ladder(SR); ladder.set(1200, 0.3, 0.2);
  add('Ladder.processBlock (rampTo per 16)', await measureAlloc((k) => {
    src.render(b, 0, N);
    for (let j = 0; j < N; j += 16) {
      ladder.rampTo(400 + 300 * ((k + j) % 7), 16);
      ladder.processBlock(b, j, j + 16, 'lp4');
    }
  }, OPTS));

  console.log(rows.join('\n'));
  for (const r of readings) expect(r.median).toBeLessThan(64);
});
