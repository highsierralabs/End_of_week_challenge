// What the whole studio costs, and where: the engine's busy eight-track song played through the
// real registry, then again with each part (each instrument kind, the rack) swapped for a silent
// stand-in. For every configuration it prints the share of real time one core spends.
//
// It prints and asserts nothing about speed yet: the numbers go to the owners of the parts, and
// thresholds are added once they have settled. Heap growth is NOT read here: measured across
// configurations in one process it gave figures that could not all be true (removing a part
// raised the reading). The alloc-*.slow.test.ts files measure it, one part per process.
//
// How to read it:
// - "share" of a part is (everything) minus (everything without that part). A silent instrument
//   also gives the rack less to do, so an instrument's share includes the rack work its sound
//   causes; with the rack at about 3% when busy, that is the size of the error.
// - It measures this machine in Node. A phone is several times slower.
import { expect, it } from 'vitest';
import { MAX_BLOCK, type DspRegistry, type FxRackDef, type Instrument, type InstrumentDef, type InstrumentKind } from '../../src/contracts';
import { Engine } from '../../src/dsp/engine';
import { REGISTRY } from '../../src/dsp/registry';
import { busySong } from '../dsp/engine/helpers';

const SAMPLE_RATE = 48000;
const WARM_BLOCKS = 8000;
const BLOCKS = 12000;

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
const silentDef = (kind: InstrumentKind): InstrumentDef => ({ kind, label: kind, params: [], create: silentInstrument });
const silentRack: FxRackDef = {
  params: [],
  create: () => ({ params: [], setParam() {}, setTempo() {}, processSends() {}, processMaster() {}, gainReduction: () => 0, reset() {} }),
};
const without = (kind: InstrumentKind): DspRegistry => ({ ...REGISTRY, instruments: { ...REGISTRY.instruments, [kind]: silentDef(kind) } });

/** Percent of real time one core spends playing the busy song through this registry. */
function measure(registry: DspRegistry): number {
  const engine = new Engine(SAMPLE_RATE, registry);
  engine.handle({ type: 'song', song: busySong() });
  engine.handle({ type: 'play' });
  const l = new Float32Array(MAX_BLOCK);
  const r = new Float32Array(MAX_BLOCK);
  // A first pass lets the optimizer finish; what it allocates while doing so is not the studio's.
  for (let i = 0; i < WARM_BLOCKS; i++) engine.process(l, r);
  engine.drain();
  const t0 = performance.now();
  for (let i = 0; i < BLOCKS; i++) engine.process(l, r);
  const ms = performance.now() - t0;
  const audioMs = (BLOCKS * MAX_BLOCK * 1000) / SAMPLE_RATE;
  return (ms / audioMs) * 100;
}

it('prints what the studio costs, by part', () => {
  const song = busySong();
  const kinds = song.tracks.map((t) => `${t.kind}${t.arp.on ? '+arp' : ''}`).join(', ');
  // One throwaway pass so the first configuration is not charged for warming the shared code.
  measure(REGISTRY);
  const all = measure(REGISTRY);
  const rows: [string, number][] = [
    ['without the rack', measure({ ...REGISTRY, fx: silentRack })],
    ['without sub', measure(without('sub'))],
    ['without fm', measure(without('fm'))],
    ['without drums', measure(without('drums'))],
    ['all instruments silent', measure({ instruments: { drums: silentDef('drums'), sub: silentDef('sub'), fm: silentDef('fm') }, fx: REGISTRY.fx })],
  ];
  const n = (x: number, d = 1): string => x.toFixed(d).padStart(7);
  const lines = [
    `studio cost: busy song at ${song.bpm} bpm, tracks: ${kinds}`,
    `configuration              % real time   share`,
    `everything                 ${n(all)}`,
    ...rows.map(([name, x]) => `${name.padEnd(26)} ${n(x)} ${n(all - x)}`),
  ];
  console.log(lines.join('\n'));
  // The only assertion: the measurement itself is sane.
  expect(Number.isFinite(all) && all > 0).toBe(true);
});
