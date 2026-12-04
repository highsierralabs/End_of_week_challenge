/** Rack settings are sparse song overrides. Return levels assume the track has a send open. */
import { type FxPreset } from './index';

export const rackSettings: readonly FxPreset[] = [
  {
    id: 'clear-desk', name: 'Clear desk', blurb: 'A short room and light compression keep the arrangement clear.',
    fx: { 'reverb.decay': 0.95, 'reverb.level': 0.34, 'delay.feedback': 0.23, 'tape.drive': 0.06, 'comp.amount': 0.16 },
  },
  {
    id: 'open-water', name: 'Open water', blurb: 'Wide chorus and alternating echoes give held chords space.',
    fx: {
      'chorus.depth': 0.88, 'chorus.level': 0.78, 'delay.mode': 1, 'delay.time': 3, 'delay.feedback': 0.48,
      'reverb.size': 0.82, 'reverb.decay': 3.4, 'reverb.level': 0.71, 'reverb.lowCut': 185,
    },
  },
  {
    id: 'creased-tape', name: 'Creased tape', blurb: 'Dark repeats drift against a gently driven master.',
    fx: { 'delay.wobble': 0.76, 'delay.tone': 0.28, 'delay.feedback': 0.51, 'tape.drive': 0.53, 'tape.tone': 0.36 },
  },
  {
    id: 'unlit-hall', name: 'Unlit hall', blurb: 'A long dark tail opens behind each dry attack.',
    fx: {
      'reverb.size': 0.91, 'reverb.decay': 4.6, 'reverb.damp': 0.83, 'reverb.predelay': 37,
      'reverb.lowCut': 172, 'reverb.level': 0.73, 'chorus.level': 0.26, 'delay.level': 0.32,
    },
  },
  {
    id: 'close-grip', name: 'Close grip', blurb: 'A short room and firm compression hold a busy beat together.',
    fx: {
      'comp.amount': 0.62, 'comp.attack': 23, 'comp.release': 95, 'reverb.decay': 0.49, 'reverb.size': 0.24,
      'reverb.predelay': 4, 'delay.time': 0, 'delay.feedback': 0.17, 'duck.release': 0.68,
    },
  },
];
