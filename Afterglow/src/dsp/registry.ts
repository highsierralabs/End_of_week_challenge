// The one list of what makes sound: an instrument for every InstrumentKind, and the effects rack.
// The engine, the audio host, the panels and the presets all read it. Owned by T00 (the
// orchestrator): a DSP task exports its InstrumentDef or FxRackDef and is registered here.
//
// Until the real modules land, each slot holds a placeholder: a plain decaying tone for every
// instrument and a rack that passes the dry signal through a clipper, so the engine and the host
// can be heard and tested end to end.

import { type DspRegistry, type FxRack, type FxRackDef, type Instrument, type InstrumentDef, type InstrumentKind, midiToHz } from '../contracts';

const TAU = Math.PI * 2;

/** Placeholder instrument: up to eight decaying sine voices; a drum lane is a short low or high blip. */
function placeholderInstrument(kind: InstrumentKind, sampleRate: number): Instrument {
  const VOICES = 8;
  const phase = new Float64Array(VOICES);
  const step = new Float64Array(VOICES);
  const level = new Float64Array(VOICES);
  const decay = new Float64Array(VOICES);
  const held = new Uint8Array(VOICES);
  const pitchOf = new Int16Array(VOICES).fill(-1);
  let next = 0;
  const slow = Math.exp(-1 / (0.6 * sampleRate));
  const fast = Math.exp(-1 / (0.05 * sampleRate));
  return {
    setParam() {},
    setTempo() {},
    noteOn(pitch, velocity) {
      const v = next;
      next = (next + 1) % VOICES;
      const hz = kind === 'drums' ? 60 + pitch * 90 : midiToHz(pitch);
      phase[v] = 0;
      step[v] = (TAU * hz) / sampleRate;
      level[v] = 0.3 * velocity;
      decay[v] = kind === 'drums' ? fast : slow;
      held[v] = kind === 'drums' ? 0 : 1;
      pitchOf[v] = pitch;
    },
    noteOff(pitch) {
      for (let v = 0; v < VOICES; v++) if (pitchOf[v] === pitch && held[v]) { held[v] = 0; decay[v] = fast; }
    },
    allNotesOff() {
      for (let v = 0; v < VOICES; v++) { held[v] = 0; decay[v] = fast; }
    },
    reset() {
      level.fill(0);
      held.fill(0);
    },
    process(outL, outR, from, to) {
      for (let i = from; i < to; i++) {
        let s = 0;
        for (let v = 0; v < VOICES; v++) {
          const l = level[v]!;
          if (l < 1e-5) continue;
          s += Math.sin(phase[v]!) * l;
          phase[v] = phase[v]! + step[v]!;
          level[v] = l * decay[v]!;
        }
        outL[i] = s;
        outR[i] = s;
      }
    },
  };
}

function placeholderDef(kind: InstrumentKind, label: string): InstrumentDef {
  return { kind, label, params: [], create: (sampleRate) => placeholderInstrument(kind, sampleRate) };
}

/** Placeholder rack: no send effects, and a hard clip as the master chain. */
const placeholderRack: FxRackDef = {
  params: [],
  create(): FxRack {
    return {
      params: [],
      setParam() {},
      setTempo() {},
      processSends() {},
      processMaster(l, r, from, to) {
        for (let i = from; i < to; i++) {
          l[i] = Math.max(-1, Math.min(1, l[i]!));
          r[i] = Math.max(-1, Math.min(1, r[i]!));
        }
      },
      gainReduction: () => 0,
      reset() {},
    };
  },
};

export const REGISTRY: DspRegistry = {
  instruments: {
    drums: placeholderDef('drums', 'Drum machine'),
    sub: placeholderDef('sub', 'Analog synth'),
    fm: placeholderDef('fm', 'FM synth'),
  },
  fx: placeholderRack,
};
