// The rack and mixer panel share these controls. Keep the declaration order stable for the panel.
import { type ParamSpec } from '../../contracts/params';

function spec(id: string, label: string, group: string, min: number, max: number, def: number,
  hint: string, unit: ParamSpec['unit'] = '', curve: ParamSpec['curve'] = 'lin',
  options?: readonly string[]): ParamSpec {
  return { id, label, group, min, max, def, hint, curve, unit, options };
}

export const controls = {
  rate: spec('chorus.rate', 'Rate', 'Chorus', 0.08, 2, 0.36, 'Sets the speed of the pitch drift.', 'Hz', 'exp'),
  depth: spec('chorus.depth', 'Depth', 'Chorus', 0, 1, 0.64, 'Sets how far the delayed voices drift.'),
  chorusMode: spec('chorus.mode', 'Mode', 'Chorus', 0, 2, 2, 'Selects one voice or blends both voices.', '', 'enum', ['I', 'II', 'I+II']),
  chorusTone: spec('chorus.tone', 'Tone', 'Chorus', 0, 1, 0.66, 'Brightens the delayed voices.'),
  chorusLevel: spec('chorus.level', 'Return', 'Chorus', 0, 1, 0.55, 'Sets the chorus return level.'),

  time: spec('delay.time', 'Time', 'Delay', 0, 6, 2, 'Sets echo spacing in note lengths.', '', 'enum', ['1/16', '1/8 triplet', '1/8', 'Dotted 1/8', '1/4', 'Dotted 1/4', '1/2']),
  feedback: spec('delay.feedback', 'Feedback', 'Delay', 0, 0.95, 0.37, 'Sets how much of each echo repeats.'),
  delayTone: spec('delay.tone', 'Tone', 'Delay', 0, 1, 0.55, 'Opens the filters in the repeat path.'),
  wobble: spec('delay.wobble', 'Wobble', 'Delay', 0, 1, 0.15, 'Adds slow drift and flutter to each echo.'),
  delayMode: spec('delay.mode', 'Mode', 'Delay', 0, 1, 0, 'Sends repeats straight ahead or across the stereo field.', '', 'enum', ['Stereo', 'Ping-pong']),
  delayLevel: spec('delay.level', 'Return', 'Delay', 0, 1, 0.48, 'Sets the echo return level.'),

  size: spec('reverb.size', 'Size', 'Reverb', 0, 1, 0.56, 'Sets the spacing of the reflections.'),
  decay: spec('reverb.decay', 'Decay', 'Reverb', 0.3, 12, 2.2, 'Sets how long the tail takes to fall by 60 dB.', 's', 'exp'),
  damp: spec('reverb.damp', 'Damping', 'Reverb', 0, 1, 0.42, 'Makes high frequencies fade faster in the tail.'),
  predelay: spec('reverb.predelay', 'Pre-delay', 'Reverb', 0, 150, 13, 'Sets the gap before the reflections begin.', 'ms'),
  lowCut: spec('reverb.lowCut', 'Low cut', 'Reverb', 20, 900, 110, 'Removes bass from the reverb input.', 'Hz', 'exp'),
  reverbLevel: spec('reverb.level', 'Return', 'Reverb', 0, 1, 0.52, 'Sets the reverb return level.'),

  amount: spec('comp.amount', 'Amount', 'Compressor', 0, 1, 0.25, 'Lowers the threshold and increases compression.'),
  attack: spec('comp.attack', 'Attack', 'Compressor', 1, 80, 18, 'Sets how quickly the compressor catches peaks.', 'ms', 'exp'),
  release: spec('comp.release', 'Release', 'Compressor', 30, 800, 170, 'Sets how quickly gain returns after a loud passage.', 'ms', 'exp'),

  drive: spec('tape.drive', 'Drive', 'Tape', 0, 1, 0.18, 'Adds tape colour and rounds the peaks.'),
  tapeTone: spec('tape.tone', 'Tone', 'Tape', 0, 1, 0.62, 'Sets how much treble the tape retains.'),

  gain: spec('master.gain', 'Gain', 'Master', -24, 12, 0, 'Sets the level entering the limiter.', 'dB'),
};

export const FX_PARAMS: readonly ParamSpec[] = Object.values(controls);
