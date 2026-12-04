// The registry, preset bank and instrument panel use this module as their FM entry point.
// Sines start at zero phase for a repeatable strike at every velocity.

import { type InstrumentDef } from '../../contracts/dsp';
import { FmInstrument } from './instrument';
import { FM_PARAMS } from './params';

export { FM_ALGORITHMS } from './algorithms';
export { FM_PARAMS } from './params';

export const FM_DEF: InstrumentDef = {
  kind: 'fm',
  label: 'FM synth',
  params: FM_PARAMS,
  create: (rate, _seed) => new FmInstrument(Number.isFinite(rate) && rate > 0 ? rate : 48000),
};
