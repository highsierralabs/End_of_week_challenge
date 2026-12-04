// This table defines the saved patch format and the values used to start each operator.
// Ratio indices 1 through 16 are literal multiples so preset authors can enter harmonic ratios directly.

import { type ParamSpec } from '../../contracts/params';

export const FIXED_RATIO = 17;
const ratios = ['Half', ...Array.from({ length: 16 }, (_, i) => String(i + 1)), 'Fixed Hz'];
const algorithms = ['Four stack', 'Two pairs', 'Three into one', 'One into three', 'Stack and sine', 'Pair and sines', 'Four sines', 'Split stack'];

export function operatorDefaults(i: number) {
  return {
    ratio: [1, 1, 3, 7][i]!, hz: 440, fine: 0,
    level: [0.95, 0.34, 0.36, 0.32][i]!,
    a: [0.003, 0.001, 0.0015, 0.001][i]!,
    d: [3.5, 1.2, 0.78, 0.34][i]!,
    s: [0.14, 0.025, 0, 0][i]!,
    r: [0.55, 0.24, 0.28, 0.17][i]!,
    vel: [0.85, 1, 0.95, 1][i]!,
    key: [0.12, 0.35, 0.26, 0.48][i]!,
  };
}

export type OperatorPatch = ReturnType<typeof operatorDefaults>;

function operatorSpecs(i: number): ParamSpec[] {
  const group = 'Operator ' + (i + 1);
  const defaults = operatorDefaults(i);
  function spec(key: keyof OperatorPatch, label: string, min: number, max: number, curve: ParamSpec['curve'],
    hint: string, unit?: ParamSpec['unit'], options?: readonly string[]): ParamSpec {
    return { id: 'op' + (i + 1) + '.' + key, group, label, min, max, curve, def: defaults[key], hint, unit, options };
  }
  return [
    spec('ratio', 'Ratio', 0, FIXED_RATIO, 'enum', 'Set the pitch multiple or choose fixed frequency.', undefined, ratios),
    spec('hz', 'Fixed pitch', 10, 16000, 'exp', 'Set the pitch in fixed frequency mode.', 'Hz'),
    spec('fine', 'Fine tune', -100, 100, 'lin', 'Detune this operator in cents.', 'ct'),
    spec('level', 'Level', 0, 1, 'lin', 'Set the volume of a carrier or the depth of a modulator.'),
    spec('a', 'Attack', 0.001, 10, 'exp', 'Set the time to reach full level.', 's'),
    spec('d', 'Decay', 0.01, 12, 'exp', 'Set how long the level takes to settle toward sustain.', 's'),
    spec('s', 'Sustain', 0, 1, 'lin', 'Set the level held after the attack and decay.'),
    spec('r', 'Release', 0.005, 10, 'exp', 'Set how long the sound rings after key release.', 's'),
    spec('vel', 'Velocity', 0, 1, 'lin', 'Let a lighter touch reduce this operator’s level.'),
    spec('key', 'Key scaling', 0, 1, 'lin', 'Make notes above middle C quieter and shorter.'),
  ];
}

export const FM_PARAMS: readonly ParamSpec[] = [
  { id: 'algo', label: 'Routing', group: 'Algorithm', min: 0, max: 7, def: 1, curve: 'enum', options: algorithms, hint: 'Choose how the four operators connect.' },
  { id: 'feedback', label: 'Feedback', group: 'Algorithm', min: 0, max: 1, def: 0.08, curve: 'lin', hint: 'Feed operator four back into itself to brighten its sound.' },
  ...[0, 1, 2, 3].flatMap(operatorSpecs),
  { id: 'lfo.rate', label: 'Rate', group: 'LFO', min: 0.1, max: 16, def: 5.2, curve: 'exp', unit: 'Hz', hint: 'Set the modulation speed.' },
  { id: 'lfo.delay', label: 'Fade in', group: 'LFO', min: 0, max: 3, def: 0.3, curve: 'lin', unit: 's', hint: 'Fade modulation in from the start of each note.' },
  { id: 'lfo.pitch', label: 'Vibrato', group: 'LFO', min: 0, max: 100, def: 0, curve: 'lin', unit: 'ct', hint: 'Set how far pitch moves either side of the note.' },
  { id: 'lfo.amp', label: 'Tremolo', group: 'LFO', min: 0, max: 1, def: 0, curve: 'lin', hint: 'Set how deeply the sound pulses.' },
  { id: 'out.tone', label: 'Tone', group: 'Output', min: 200, max: 20000, def: 12500, curve: 'exp', unit: 'Hz', hint: 'Soften the upper harmonics with a gentle low-pass filter.' },
  { id: 'out.width', label: 'Width', group: 'Output', min: 0, max: 1, def: 0.35, curve: 'lin', hint: 'Spread low keys to the left and high keys to the right.' },
  { id: 'out.gain', label: 'Level', group: 'Output', min: -48, max: 6, def: -2.25, curve: 'lin', unit: 'dB', hint: 'Set the level sent to the mixer.' },
];
