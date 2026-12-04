// Each patch prepares its pitch-dependent values when a control changes. A MIDI key can sound
// in only one slot at a time, so its four envelopes can follow it across voice steals and reuse.

import { midiToHz } from '../../contracts/music';
import { Adsr, centsToRatio, clamp } from '../core';
import { FIXED_RATIO, type OperatorPatch } from './params';

const frequencies = Float64Array.from({ length: 128 }, (_, pitch) => midiToHz(pitch));

class TunedKey {
  readonly env: Adsr;
  hz = 0;
  band = 0;
  audible = 0;
  keyGain = 0;

  constructor(rate: number) {
    this.env = new Adsr(rate);
  }
}

export class TunedPatch {
  readonly keys: TunedKey[];

  constructor(private readonly rate: number, readonly params: OperatorPatch) {
    this.keys = Array.from({ length: 128 }, () => new TunedKey(rate));
    this.tuneFrequencies();
    this.tuneEnvelopes();
  }

  set(id: keyof OperatorPatch, value: number): void {
    this.params[id] = value;
    if (id === 'ratio' || id === 'hz' || id === 'fine') this.tuneFrequencies();
    else if (id !== 'vel' && id !== 'level') this.tuneEnvelopes();
  }

  private tuneFrequencies(): void {
    const p = this.params;
    const ratio = p.ratio === 0 ? 0.5 : p.ratio;
    const detune = centsToRatio(p.fine);
    for (let pitch = 0; pitch < this.keys.length; pitch++) {
      const key = this.keys[pitch]!;
      const hz = (ratio === FIXED_RATIO ? p.hz : frequencies[pitch]! * ratio) * detune;
      key.hz = hz;
      // Leave room for a full semitone of vibrato and taper an edge at both of its endpoints.
      key.audible = clamp((0.46 - hz / this.rate) / 0.08, 0, 1);
      const bandwidth = Math.min(1, (0.065 * this.rate) / hz);
      key.band = bandwidth * bandwidth;
    }
  }

  private tuneEnvelopes(): void {
    const p = this.params;
    for (let pitch = 0; pitch < this.keys.length; pitch++) {
      const key = this.keys[pitch]!;
      const octaves = Math.max(0, (pitch - 60) / 12);
      key.keyGain = 2 ** (-0.5 * p.key * octaves);
      const keyTime = 2 ** (-p.key * octaves);
      key.env.set(p.a, p.d * keyTime, p.s, p.r * keyTime);
    }
  }
}
