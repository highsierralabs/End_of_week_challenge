// The drum machine's public surface: its InstrumentDef for the registry and its parameter table
// for panels and kit presets.
// Before changing anything here, know that src/dsp/registry.ts (T00) and the kit presets (T12)
// import these two names; renaming either breaks them.

import { type InstrumentDef } from '../../contracts';
import { DrumMachine } from './machine';
import { DRUM_PARAMS } from './params';

export { DRUM_PARAMS } from './params';
export { DrumMachine } from './machine';

export const DRUMS_DEF: InstrumentDef = {
  kind: 'drums',
  label: 'Drum machine',
  params: DRUM_PARAMS,
  create: (sampleRate: number, seed: number) => new DrumMachine(sampleRate, seed),
};
