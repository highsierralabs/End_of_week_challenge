// Does the studio allocate while a song plays, the drum machine apart? The engine with the real
// subtractive synth, FM synth and rack, and a silent stand-in for the drum machine, in its own
// process (see alloc.ts for why one configuration per process). With alloc-studio this attributes
// what is left of the studio's garbage directly, where before it was inferred by subtraction from
// parts measured at different densities. Prints; asserts nothing yet.
import { expect, it } from 'vitest';
import { MAX_BLOCK, type DspRegistry, type Instrument } from '../../src/contracts';
import { Engine } from '../../src/dsp/engine';
import { REGISTRY } from '../../src/dsp/registry';
import { busySong } from '../dsp/engine/helpers';
import { line, measureAlloc } from './alloc';

function silentInstrument(): Instrument {
  return {
    setParam() {},
    setTempo() {},
    noteOn() {},
    noteOff() {},
    allNotesOff() {},
    reset() {},
    process(l, r, from, to) {
      for (let i = from; i < to; i++) {
        l[i] = 0;
        r[i] = 0;
      }
    },
  };
}

it('prints the studio heap growth per block with the drum machine silenced', async () => {
  const song = busySong();
  const registry: DspRegistry = { ...REGISTRY, instruments: { ...REGISTRY.instruments, drums: { kind: 'drums', label: 'silent', params: [], create: silentInstrument } } };
  const engine = new Engine(48000, registry);
  engine.handle({ type: 'song', song });
  engine.handle({ type: 'play' });
  const l = new Float32Array(MAX_BLOCK);
  const r = new Float32Array(MAX_BLOCK);
  const reading = await measureAlloc(() => engine.process(l, r));
  console.log(line(`studio without drums, ${song.tracks.length} tracks`, reading));
  expect(reading.clean).toBeGreaterThan(0);
});
