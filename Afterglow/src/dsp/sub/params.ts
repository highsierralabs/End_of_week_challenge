// The subtractive synth's parameter table: what the panel draws, what presets are keyed by, and
// the musical meaning of every number the voice code reads.
// Before changing anything here, know that presets (T12) store these ids and values: renaming an
// id, or changing a range, curve or the meaning of a value, changes the sound of saved songs.
// The mappings each hint promises (octaves per unit, cents, seconds) are implemented in voice.ts
// and synth.ts; keep the two in step.

import { type ParamSpec } from '../../contracts';

const WAVES = ['Saw', 'Pulse', 'Triangle', 'Sine'] as const;

/** Envelope times: exponential knobs from 1 ms to 10 s, as the plan asks. */
function time(id: string, label: string, group: string, def: number, hint: string): ParamSpec {
  return { id, label, group, min: 0.001, max: 10, def, curve: 'exp', unit: 's', hint };
}

export const SUB_PARAMS: readonly ParamSpec[] = [
  // Oscillator 1
  { id: 'osc1.shape', label: 'Shape', group: 'Oscillator 1', min: 0, max: 3, def: 0, curve: 'enum', options: WAVES, hint: 'Waveform of the first oscillator.' },
  { id: 'osc1.octave', label: 'Octave', group: 'Oscillator 1', min: -2, max: 2, def: 0, curve: 'int', hint: 'Moves the first oscillator and the sub by whole octaves.' },
  { id: 'osc1.pw', label: 'Width', group: 'Oscillator 1', min: 0.05, max: 0.95, def: 0.5, curve: 'lin', hint: 'Pulse width of the first oscillator; 0.5 is a square wave.' },

  // Oscillator 2
  { id: 'osc2.shape', label: 'Shape', group: 'Oscillator 2', min: 0, max: 3, def: 0, curve: 'enum', options: WAVES, hint: 'Waveform of the second oscillator.' },
  { id: 'osc2.semi', label: 'Semitones', group: 'Oscillator 2', min: -24, max: 24, def: 0, curve: 'int', unit: 'st', hint: 'Tunes the second oscillator by semitones; 7 is a fifth, 12 an octave.' },
  { id: 'osc2.detune', label: 'Detune', group: 'Oscillator 2', min: -50, max: 50, def: 7, curve: 'lin', unit: 'ct', hint: 'Fine tuning of the second oscillator; a few cents makes two waves beat and sound wide.' },
  { id: 'osc2.pw', label: 'Width', group: 'Oscillator 2', min: 0.05, max: 0.95, def: 0.5, curve: 'lin', hint: 'Pulse width of the second oscillator; 0.5 is a square wave.' },
  { id: 'osc2.sync', label: 'Sync', group: 'Oscillator 2', min: 0, max: 1, def: 0, curve: 'bool', hint: 'Restarts the second oscillator with every cycle of the first, for a hard, tearing tone.' },
  { id: 'osc2.env', label: 'Env to pitch', group: 'Oscillator 2', min: 0, max: 48, def: 0, curve: 'lin', unit: 'st', hint: 'The filter envelope raises the second oscillator by up to this much; sweeps a synced tone.' },

  // Mixer (ids avoid the mix. prefix, which the engine routes to the track strip)
  { id: 'level.osc1', label: 'Osc 1', group: 'Mixer', min: 0, max: 1, def: 1, curve: 'lin', hint: 'Level of the first oscillator.' },
  { id: 'level.osc2', label: 'Osc 2', group: 'Mixer', min: 0, max: 1, def: 0.85, curve: 'lin', hint: 'Level of the second oscillator.' },
  { id: 'level.sub', label: 'Sub', group: 'Mixer', min: 0, max: 1, def: 0, curve: 'lin', hint: 'Level of the sub oscillator, which follows the first oscillator one or two octaves down.' },
  { id: 'level.noise', label: 'Noise', group: 'Mixer', min: 0, max: 1, def: 0, curve: 'lin', hint: 'Level of white noise, for breath and percussive attacks.' },
  { id: 'sub.octave', label: 'Sub octave', group: 'Mixer', min: 0, max: 1, def: 0, curve: 'enum', options: ['1 down', '2 down'], hint: 'How far below the first oscillator the sub sounds.' },
  { id: 'sub.shape', label: 'Sub shape', group: 'Mixer', min: 0, max: 1, def: 0, curve: 'enum', options: ['Square', 'Sine'], hint: 'Square for a buzzy bottom, sine for pure weight.' },

  // Filter
  { id: 'filter.cutoff', label: 'Cutoff', group: 'Filter', min: 30, max: 18000, def: 2400, curve: 'exp', unit: 'Hz', hint: 'Where the low-pass filter starts to cut the highs.' },
  { id: 'filter.res', label: 'Resonance', group: 'Filter', min: 0, max: 1, def: 0.2, curve: 'lin', hint: 'Boosts the cutoff frequency; near the top the filter sings on its own.' },
  { id: 'filter.drive', label: 'Drive', group: 'Filter', min: 0, max: 1, def: 0.15, curve: 'lin', hint: 'Overdrives the filter input for a thicker, grittier tone.' },
  { id: 'filter.env', label: 'Env amount', group: 'Filter', min: -1, max: 1, def: 0.3, curve: 'lin', hint: 'How far the filter envelope moves the cutoff: 1 is up 8 octaves, negative values sweep down.' },
  { id: 'filter.key', label: 'Key track', group: 'Filter', min: 0, max: 1, def: 0.5, curve: 'lin', hint: 'How much the cutoff follows the note: 1 keeps high and low notes equally bright.' },
  { id: 'filter.vel', label: 'Velocity', group: 'Filter', min: 0, max: 1, def: 0.25, curve: 'lin', hint: 'How much softer notes close the filter: 1 is up to 3 octaves darker.' },
  { id: 'filter.slope', label: 'Slope', group: 'Filter', min: 0, max: 1, def: 0, curve: 'enum', options: ['24 dB', '12 dB'], hint: '24 dB is steep and round; 12 dB keeps more buzz, good for brass and strings.' },

  // Filter envelope
  time('fenv.a', 'Attack', 'Filter envelope', 0.004, 'Time for the filter envelope to rise to the top.'),
  time('fenv.d', 'Decay', 'Filter envelope', 0.7, 'Time for the filter envelope to fall to the sustain level.'),
  { id: 'fenv.s', label: 'Sustain', group: 'Filter envelope', min: 0, max: 1, def: 0.35, curve: 'lin', hint: 'Filter envelope level while the key is held.' },
  time('fenv.r', 'Release', 'Filter envelope', 0.5, 'Time for the filter envelope to fall after the key is let go.'),
  { id: 'fenv.pw', label: 'Env to width', group: 'Filter envelope', min: -1, max: 1, def: 0, curve: 'lin', hint: 'The filter envelope moves the pulse width of both oscillators.' },

  // Amp envelope
  time('aenv.a', 'Attack', 'Amp envelope', 0.004, 'Time for the volume to rise to the top.'),
  time('aenv.d', 'Decay', 'Amp envelope', 1, 'Time for the volume to fall to the sustain level.'),
  { id: 'aenv.s', label: 'Sustain', group: 'Amp envelope', min: 0, max: 1, def: 0.8, curve: 'lin', hint: 'Volume while the key is held.' },
  time('aenv.r', 'Release', 'Amp envelope', 0.35, 'Time for the volume to fade after the key is let go.'),
  { id: 'amp.vel', label: 'Velocity', group: 'Amp envelope', min: 0, max: 1, def: 0.5, curve: 'lin', hint: 'How much softer notes play quieter.' },

  // LFO
  { id: 'lfo.rate', label: 'Rate', group: 'LFO', min: 0.05, max: 30, def: 4.5, curve: 'exp', unit: 'Hz', hint: 'Speed of the low-frequency oscillator.' },
  { id: 'lfo.shape', label: 'Shape', group: 'LFO', min: 0, max: 4, def: 1, curve: 'enum', options: ['Sine', 'Triangle', 'Saw', 'Square', 'Random'], hint: 'Waveform of the low-frequency oscillator.' },
  { id: 'lfo.delay', label: 'Delay', group: 'LFO', min: 0, max: 4, def: 0.3, curve: 'lin', unit: 's', hint: 'The modulation fades in over this time after each note starts.' },
  { id: 'lfo.pitch', label: 'Vibrato', group: 'LFO', min: 0, max: 2, def: 0, curve: 'lin', unit: 'st', hint: 'How far the LFO bends the pitch either way.' },
  { id: 'lfo.pw', label: 'To width', group: 'LFO', min: 0, max: 1, def: 0, curve: 'lin', hint: 'How much the LFO moves the pulse width; slow and deep makes pads shimmer.' },
  { id: 'lfo.cutoff', label: 'To cutoff', group: 'LFO', min: 0, max: 1, def: 0, curve: 'lin', hint: 'How far the LFO moves the cutoff: 1 is 3 octaves either way.' },
  { id: 'lfo.amp', label: 'Tremolo', group: 'LFO', min: 0, max: 1, def: 0, curve: 'lin', hint: 'How much the LFO moves the volume.' },

  // Voice
  { id: 'voice.mode', label: 'Mode', group: 'Voice', min: 0, max: 2, def: 0, curve: 'enum', options: ['Poly', 'Mono', 'Unison'], hint: 'Poly plays chords on 8 voices; mono plays one note; unison stacks several voices on one note.' },
  { id: 'voice.unison', label: 'Voices', group: 'Voice', min: 2, max: 6, def: 4, curve: 'int', hint: 'How many voices unison stacks on one note.' },
  { id: 'voice.detune', label: 'Detune', group: 'Voice', min: 0, max: 50, def: 15, curve: 'lin', unit: 'ct', hint: 'How far the outer unison voices are tuned apart, in cents either way.' },
  { id: 'voice.spread', label: 'Spread', group: 'Voice', min: 0, max: 1, def: 0.5, curve: 'lin', hint: 'How wide the voices are spread across the stereo field.' },
  { id: 'voice.glide', label: 'Glide', group: 'Voice', min: 0, max: 1, def: 0, curve: 'lin', unit: 's', hint: 'Time to slide from one note to the next.' },
  { id: 'voice.legato', label: 'Legato', group: 'Voice', min: 0, max: 1, def: 1, curve: 'bool', hint: 'In mono and unison, overlapping notes slide without restarting the envelopes.' },
  { id: 'voice.drift', label: 'Drift', group: 'Voice', min: 0, max: 1, def: 0.35, curve: 'lin', hint: 'Slow random detuning of every oscillator, as analog circuits wander: 1 is up to 6 cents.' },
  { id: 'osc.reset', label: 'Phase reset', group: 'Voice', min: 0, max: 1, def: 0, curve: 'bool', hint: 'Starts every note at the same point of the wave, for a punchier, repeatable attack.' },
  { id: 'out.gain', label: 'Volume', group: 'Voice', min: -24, max: 12, def: 0, curve: 'lin', unit: 'dB', hint: 'Output level of the synth.' },
];

/** Index of a parameter in SUB_PARAMS; throws at module load if the id is missing. */
function idx(id: string): number {
  const i = SUB_PARAMS.findIndex((p) => p.id === id);
  if (i < 0) throw new Error(`sub: no parameter ${id}`);
  return i;
}

export const P = {
  osc1Shape: idx('osc1.shape'),
  osc1Octave: idx('osc1.octave'),
  osc1Pw: idx('osc1.pw'),
  osc2Shape: idx('osc2.shape'),
  osc2Semi: idx('osc2.semi'),
  osc2Detune: idx('osc2.detune'),
  osc2Pw: idx('osc2.pw'),
  osc2Sync: idx('osc2.sync'),
  osc2Env: idx('osc2.env'),
  levelOsc1: idx('level.osc1'),
  levelOsc2: idx('level.osc2'),
  levelSub: idx('level.sub'),
  levelNoise: idx('level.noise'),
  subOctave: idx('sub.octave'),
  subShape: idx('sub.shape'),
  cutoff: idx('filter.cutoff'),
  res: idx('filter.res'),
  drive: idx('filter.drive'),
  filterEnv: idx('filter.env'),
  filterKey: idx('filter.key'),
  filterVel: idx('filter.vel'),
  filterSlope: idx('filter.slope'),
  fenvA: idx('fenv.a'),
  fenvD: idx('fenv.d'),
  fenvS: idx('fenv.s'),
  fenvR: idx('fenv.r'),
  fenvPw: idx('fenv.pw'),
  aenvA: idx('aenv.a'),
  aenvD: idx('aenv.d'),
  aenvS: idx('aenv.s'),
  aenvR: idx('aenv.r'),
  ampVel: idx('amp.vel'),
  lfoRate: idx('lfo.rate'),
  lfoShape: idx('lfo.shape'),
  lfoDelay: idx('lfo.delay'),
  lfoPitch: idx('lfo.pitch'),
  lfoPw: idx('lfo.pw'),
  lfoCutoff: idx('lfo.cutoff'),
  lfoAmp: idx('lfo.amp'),
  mode: idx('voice.mode'),
  unison: idx('voice.unison'),
  uniDetune: idx('voice.detune'),
  spread: idx('voice.spread'),
  glide: idx('voice.glide'),
  legato: idx('voice.legato'),
  drift: idx('voice.drift'),
  oscReset: idx('osc.reset'),
  outGain: idx('out.gain'),
} as const;

/** Musical constants the hints promise. */
export const FILTER_ENV_OCTAVES = 8;
export const FILTER_VEL_OCTAVES = 3;
export const LFO_CUTOFF_OCTAVES = 3;
export const DRIFT_CENTS = 6;
/** The largest pulse-width offset modulation can add (full LFO or envelope swing). */
export const PW_MOD_RANGE = 0.45;
/** Key tracking pivots on C4: at that note the cutoff is the knob's value. */
export const KEY_TRACK_PIVOT = 60;

export const MODE_POLY = 0;
export const MODE_MONO = 1;
export const MODE_UNISON = 2;
