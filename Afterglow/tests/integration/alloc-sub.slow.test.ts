// Does the subtractive synth allocate while it plays? Alone, in its own process (see alloc.ts for why).
// Two cases: voices held with no note events in the window, and notes starting and ending.
// The difference is what a note event costs. Prints both, and asserts each against a threshold.
import { expect, it } from 'vitest';
import { MAX_BLOCK } from '../../src/contracts';
import { REGISTRY } from '../../src/dsp/registry';
import { line, measureAlloc } from './alloc';

const SAMPLE_RATE = 48000;
const EVERY = 16; // blocks between note events: about 23 a second

it('prints the subtractive synth heap growth per block, held and playing', async () => {
  const def = REGISTRY.instruments['sub'];
  const l = new Float32Array(MAX_BLOCK);
  const r = new Float32Array(MAX_BLOCK);

  const held = def.create(SAMPLE_RATE, 1);
  const heldReading = await measureAlloc((i) => {
    if (i === 0) for (const p of [45, 52, 57, 60, 64, 69]) held.noteOn(p, 0.8);
    held.process(l, r, 0, MAX_BLOCK);
  });

  const playing = def.create(SAMPLE_RATE, 1);
  const pitches = [45, 57, 60, 64, 67, 72, 76, 52];
  let n = 0;
  const playingReading = await measureAlloc((i) => {
    if (i % EVERY === 0) {
      if (n >= 4) playing.noteOff(pitches[(n - 4) % pitches.length]!);
      playing.noteOn(pitches[n % pitches.length]!, 0.4 + 0.6 * ((n * 7) % 10) / 10);
      n++;
    }
    playing.process(l, r, 0, MAX_BLOCK);
  });

  const perEvent = (playingReading.median - heldReading.median) * EVERY;
  console.log([
    line('subtractive synth, voices held', heldReading),
    line('subtractive synth, notes playing', playingReading, `about ${perEvent.toFixed(0)} B per note event`),
  ].join('\n'));
  // Each reading must stand on windows of its own: a sum would pass with one of them empty.
  expect(heldReading.clean).toBeGreaterThan(0);
  expect(playingReading.clean).toBeGreaterThan(0);
  // Thresholds, with a margin over what plan T02's second revision reached (0.98 B per block
  // held, about 16 B per note event, 18 at most across windows): the floor for held voices, and
  // no return of the iterator and boxed-number garbage a note event cost before (684 B).
  expect(heldReading.median).toBeLessThan(4);
  expect(perEvent).toBeLessThan(40);
});
