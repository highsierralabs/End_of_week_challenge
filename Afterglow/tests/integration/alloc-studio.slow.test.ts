// Does the whole studio allocate while a song plays? The engine with the real registry and
// nothing else, in its own process, as it runs in the AudioWorklet (see alloc.ts for why).
// The outbox is not drained inside a window: drain makes the messages it returns, by contract.
// Prints; asserts nothing yet.
import { expect, it } from 'vitest';
import { MAX_BLOCK } from '../../src/contracts';
import { Engine } from '../../src/dsp/engine';
import { REGISTRY } from '../../src/dsp/registry';
import { busySong } from '../dsp/engine/helpers';
import { line, measureAlloc } from './alloc';

it('prints the studio heap growth per block while the busy song plays', async () => {
  const song = busySong();
  const engine = new Engine(48000, REGISTRY);
  engine.handle({ type: 'song', song });
  engine.handle({ type: 'play' });
  const l = new Float32Array(MAX_BLOCK);
  const r = new Float32Array(MAX_BLOCK);
  const reading = await measureAlloc(() => engine.process(l, r));
  console.log(line(`studio, busy song, ${song.tracks.length} tracks`, reading));
  expect(reading.clean).toBeGreaterThan(0);
});
