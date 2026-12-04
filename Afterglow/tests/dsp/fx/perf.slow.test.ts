// Measure the same stereo block through each stage and the complete rack. The heap window
// starts after collection and ends before the next forced collection so temporary boxes count.
import { getHeapSpaceStatistics, setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import { MAX_BLOCK } from '../../../src/contracts/dsp';
import { Rng } from '../../../src/dsp/core';
import { Chorus, FX_DEF, GlueCompressor, Limiter, PlateReverb, TapeDelay, TapeSaturator } from '../../../src/dsp/fx';
import { SR } from './signals';

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;
const newSpace = () => getHeapSpaceStatistics().find(s => s.space_name === 'new_space')!.space_used_size;

function fixture() {
  const rng = new Rng(9);
  const x = Float32Array.from({ length: MAX_BLOCK }, () => rng.bipolar() * 1.1);
  const y = Float32Array.from({ length: MAX_BLOCK }, () => rng.bipolar() * 1.1);
  const l = x.slice();
  const r = y.slice();
  const rack = FX_DEF.create(SR, 5);
  function dry() {
    l.set(x);
    r.set(y);
  }
  function run() {
    dry();
    rack.processSends(x, y, y, x, x, y, l, r, 0, MAX_BLOCK);
    rack.processMaster(l, r, 0, MAX_BLOCK);
  }
  return { x, y, l, r, dry, run };
}

function repeat(block: () => void, blocks: number) {
  for (let i = 0; i < blocks; i++) block();
}

it('prints isolated and end-to-end costs per ten seconds of stereo audio', () => {
  const { x, y, l, r, dry, run } = fixture();
  function time(label: string, block: () => void) {
    repeat(block, 1000);
    const start = performance.now();
    repeat(block, 10 * SR / MAX_BLOCK);
    console.log(label, (performance.now() - start).toFixed(1), 'ms / 10 s');
  }
  for (const fx of [new Chorus(SR, 5), new TapeDelay(SR, 5), new PlateReverb(SR, 5)]) {
    time(fx.constructor.name, () => {
      dry();
      fx.process(x, y, l, r, 0, MAX_BLOCK);
    });
  }
  for (const fx of [new GlueCompressor(SR), new TapeSaturator(SR), new Limiter(SR)]) {
    time(fx.constructor.name, () => {
      dry();
      fx.process(l, r, 0, MAX_BLOCK);
    });
  }
  time('Busy rack', run);
  x.fill(0);
  y.fill(0);
  repeat(run, 12000);
  time('Idle rack', run);
});

function growth(block: () => void) {
  gc();
  const before = newSpace();
  repeat(block, 20000);
  return (newSpace() - before) / 20000;
}

it('keeps rack heap growth at the measurement floor when busy and idle', () => {
  const { x, y, run } = fixture();
  repeat(run, 20000);
  const busy = growth(run);
  x.fill(0);
  y.fill(0);
  repeat(run, 20000);
  const idle = growth(run);
  const floor = growth(() => {});
  console.log(`Young generation, B/block: busy ${busy.toFixed(2)}, idle ${idle.toFixed(2)}, empty loop ${floor.toFixed(2)}`);
  expect(busy).toBeLessThan(1);
  expect(idle).toBeLessThan(1);
}, 90000);
