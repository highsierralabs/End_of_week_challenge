// Cost and allocation of `process` for a busy eight-track song, and of an empty `drain`.
// The cost (with the registry's real instruments and rack) is printed, not held to a budget: it depends on the
// machine and on what else runs. Allocation is measured as growth of V8's young generation across
// many blocks after a forced collection, with instruments that allocate nothing themselves, so
// the number belongs to the engine alone.

import { performance } from 'node:perf_hooks';
import { getHeapSpaceStatistics, setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { type DspRegistry, type Instrument, MAX_BLOCK } from '../../../src/contracts';
import { Engine } from '../../../src/dsp/engine';
import { REGISTRY } from '../../../src/dsp/registry';
import { busySong } from './helpers';

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;

function quietInstrument(): Instrument {
  return {
    setParam() {},
    setTempo() {},
    noteOn() {},
    noteOff() {},
    allNotesOff() {},
    reset() {},
    process(l, r, from, to) {
      for (let i = from; i < to; i++) {
        l[i] = 0.25;
        r[i] = 0.25;
      }
    },
  };
}

const QUIET: DspRegistry = {
  instruments: {
    drums: { kind: 'drums', label: 'Drums', params: [], create: quietInstrument },
    sub: { kind: 'sub', label: 'Sub', params: [], create: quietInstrument },
    fm: { kind: 'fm', label: 'FM', params: [], create: quietInstrument },
  },
  fx: REGISTRY.fx,
};

const newSpace = () => getHeapSpaceStatistics().find((s) => s.space_name === 'new_space')!.space_used_size;

/** Bytes of young-generation growth per block over `blocks` blocks, after a warm-up and a collection. */
function bytesPerBlock(registry: DspRegistry, play: boolean, blocks: number): number {
  const e = new Engine(48000, registry);
  e.handle({ type: 'song', song: busySong() });
  if (play) e.handle({ type: 'play' });
  const l = new Float32Array(MAX_BLOCK);
  const r = new Float32Array(MAX_BLOCK);
  for (let i = 0; i < 20000; i++) e.process(l, r);
  e.drain();
  gc();
  const before = newSpace();
  for (let i = 0; i < blocks; i++) e.process(l, r);
  return (newSpace() - before) / blocks;
}

describe('engine: cost', () => {
  it('runs 2000 blocks of a busy song at a stable cost', () => {
    const e = new Engine(48000, REGISTRY);
    e.handle({ type: 'song', song: busySong() });
    e.handle({ type: 'play' });
    const l = new Float32Array(MAX_BLOCK);
    const r = new Float32Array(MAX_BLOCK);
    for (let i = 0; i < 3000; i++) e.process(l, r);
    e.drain();
    const BLOCKS = 2000;
    const times = new Float64Array(BLOCKS);
    for (let i = 0; i < BLOCKS; i++) {
      const t0 = performance.now();
      e.process(l, r);
      times[i] = performance.now() - t0;
    }
    const sorted = Array.from(times).sort((a, b) => a - b);
    const mean = times.reduce((a, b) => a + b, 0) / BLOCKS;
    const half = (a: Float64Array) => a.reduce((x, y) => x + y, 0) / a.length;
    const first = half(times.subarray(0, BLOCKS / 2));
    const second = half(times.subarray(BLOCKS / 2));
    const budget = (MAX_BLOCK / 48000) * 1000;
    console.log(
      `engine process, busy 8-track song, registry instruments and rack, 128 frames at 48 kHz: mean ${mean.toFixed(4)} ms, ` +
        `median ${sorted[BLOCKS >> 1]!.toFixed(4)} ms, p99 ${sorted[Math.floor(BLOCKS * 0.99)]!.toFixed(4)} ms ` +
        `(${((mean / budget) * 100).toFixed(1)}% of ${budget.toFixed(2)} ms); halves ${first.toFixed(4)} / ${second.toFixed(4)} ms`,
    );
    // Stable: the second thousand blocks cost about what the first did (loose, for a shared machine).
    expect(second).toBeLessThan(first * 3 + 0.05);
  });

  it('does not allocate in process (engine alone, quiet instruments)', () => {
    // A first pass over both modes lets V8 finish optimizing; what it allocates while doing so is not ours.
    bytesPerBlock(QUIET, false, 20000);
    bytesPerBlock(QUIET, true, 20000);
    const stopped = bytesPerBlock(QUIET, false, 20000);
    const playing = bytesPerBlock(QUIET, true, 20000);
    const real = bytesPerBlock(REGISTRY, true, 20000);
    console.log(
      `engine young-generation growth per 128-frame block: stopped ${stopped.toFixed(2)} B, playing ${playing.toFixed(2)} B ` +
        `(quiet instruments); playing with the registry's instruments and rack ${real.toFixed(2)} B`,
    );
    // Nothing per block. While playing, V8 may box a velocity handed to Instrument.noteOn (about one
    // 16-byte number per note-on, fewer than one per block here); anything per block would show as more.
    expect(stopped).toBeLessThan(1);
    expect(playing).toBeLessThan(8);
  });

  it('an empty drain allocates nothing (review finding 23)', () => {
    // The worklet drains after every block; with nothing queued that must not make garbage.
    const e = new Engine(48000, QUIET);
    e.handle({ type: 'song', song: busySong() });
    e.drain();
    const DRAINS = 200000;
    for (let i = 0; i < DRAINS; i++) e.drain();
    gc();
    const before = newSpace();
    let same = 0;
    const first = e.drain();
    for (let i = 0; i < DRAINS; i++) if (e.drain() === first) same++;
    const perDrain = (newSpace() - before) / DRAINS;
    console.log(`engine empty drain: young-generation growth ${perDrain.toFixed(3)} B per call over ${DRAINS} calls`);
    expect(same).toBe(DRAINS);
    // An array per call would be at least 16 bytes each.
    expect(perDrain).toBeLessThan(1);
  });
});
