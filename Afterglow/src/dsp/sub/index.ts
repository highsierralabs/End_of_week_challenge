// The subtractive synth's public surface: the InstrumentDef the registry lists and the parameter
// table the panels and presets are drawn from.
// Before changing anything here, know that src/dsp/registry.ts (T00) imports SUB_DEF by this
// name, and presets (T12) are keyed by the ids in SUB_PARAMS.

import { type InstrumentDef } from '../../contracts';
import { SUB_PARAMS } from './params';
import { SubSynth } from './synth';

export { SUB_PARAMS } from './params';
export { SubSynth, VOICES } from './synth';

export const SUB_DEF: InstrumentDef = {
  kind: 'sub',
  label: 'Analog synth',
  params: SUB_PARAMS,
  create: (sampleRate: number, seed: number) => new SubSynth(sampleRate, seed),
};
