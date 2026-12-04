// The one list of what makes sound: an instrument for every InstrumentKind, and the effects rack.
// The engine, the audio host, the panels and the presets all read it. Owned by T00 (the
// orchestrator): a DSP task exports its InstrumentDef or FxRackDef and is registered here, and
// nothing else in the studio imports an instrument module to make sound.

import { type DspRegistry } from '../contracts';
import { DRUMS_DEF } from './drums';
import { FM_DEF } from './fm';
import { FX_DEF } from './fx';
import { SUB_DEF } from './sub';

export const REGISTRY: DspRegistry = {
  instruments: {
    drums: DRUMS_DEF,
    sub: SUB_DEF,
    fm: FM_DEF,
  },
  fx: FX_DEF,
};
