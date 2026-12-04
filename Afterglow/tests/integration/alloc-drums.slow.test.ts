// Does the drum machine allocate while it plays? Alone, in its own process (see alloc.ts for
// why). Two cases: silent, and a hit on a different lane every eight blocks (about 47 a second).
// The difference is what a hit costs. Prints both, and asserts each against a threshold.
import { expect, it } from 'vitest';
import { DRUM_LANES, MAX_BLOCK } from '../../src/contracts';
import { REGISTRY } from '../../src/dsp/registry';
import { line, measureAlloc } from './alloc';

const SAMPLE_RATE = 48000;
const EVERY = 8;

it('prints the drum machine heap growth per block, silent and playing', async () => {
  const def = REGISTRY.instruments.drums;
  const l = new Float32Array(MAX_BLOCK);
  const r = new Float32Array(MAX_BLOCK);

  const silent = def.create(SAMPLE_RATE, 1);
  const silentReading = await measureAlloc(() => silent.process(l, r, 0, MAX_BLOCK));

  const playing = def.create(SAMPLE_RATE, 1);
  let n = 0;
  const playingReading = await measureAlloc((i) => {
    if (i % EVERY === 0) {
      playing.noteOn(n % DRUM_LANES.length, 0.4 + 0.6 * ((n * 7) % 10) / 10);
      n++;
    }
    playing.process(l, r, 0, MAX_BLOCK);
  });

  const perHit = (playingReading.median - silentReading.median) * EVERY;
  console.log([
    line('drum machine, silent', silentReading),
    line('drum machine, playing', playingReading, `about ${perHit.toFixed(0)} B per hit`),
  ].join('\n'));
  // Each reading must stand on windows of its own: a sum would pass with one of them empty.
  expect(silentReading.clean).toBeGreaterThan(0);
  expect(playingReading.clean).toBeGreaterThan(0);
  // Thresholds, with a margin over what plan T04's second revision reached (0.98 B per block
  // silent, about 155 B per hit, from 52,013 B per block playing before it): the floor when
  // silent, and no return of the boxed numbers per sample in the voices and the room.
  expect(silentReading.median).toBeLessThan(4);
  expect(perHit).toBeLessThan(320);
});
