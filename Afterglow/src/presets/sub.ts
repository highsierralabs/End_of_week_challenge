/** Subtractive patches use the instrument's native units. Envelope times are in seconds. */
import { type Preset } from './index';

export const subPresets: readonly Preset[] = [
  {
    id: 'well-bottom', name: 'Well bottom', kind: 'sub', roles: ['bass'],
    blurb: 'A round low note for leaving space under a busy part.',
    params: {
      'out.gain': -1,
      'osc1.shape': 3, 'osc2.shape': 2, 'level.osc2': 0.26,
      'filter.cutoff': 560, 'filter.env': 0.06,
      'voice.mode': 1, 'aenv.r': 0.13,
    },
  },
  {
    id: 'pocket-spring', name: 'Pocket spring', kind: 'sub', roles: ['bass'],
    blurb: 'A bright plucked edge settles into a short bass pulse.',
    params: {
      'out.gain': 1.1,
      'osc1.shape': 1, 'osc1.pw': 0.42, 'level.osc2': 0.45, 'level.sub': 0.16,
      'filter.cutoff': 340, 'filter.env': 0.56, 'filter.res': 0.34, 'fenv.d': 0.21, 'fenv.s': 0.02,
      'aenv.d': 0.7, 'aenv.s': 0.025, 'aenv.r': 0.11, 'voice.mode': 1,
    },
  },
  {
    id: 'split-tooth', name: 'Split tooth', kind: 'sub', roles: ['bass'],
    blurb: 'A narrow pulse and a synced overtone cut through the kick.',
    params: {
      'out.gain': -2.5,
      'osc1.shape': 1, 'osc1.pw': 0.36, 'osc2.sync': 1, 'osc2.semi': 7, 'osc2.env': 10,
      'level.osc2': 0.55, 'filter.cutoff': 1600, 'filter.env': 0.12,
      'voice.mode': 1, 'fenv.d': 0.19, 'aenv.r': 0.1,
    },
  },
  {
    id: 'rubber-heel', name: 'Rubber heel', kind: 'sub', roles: ['bass'],
    blurb: 'A sliding resonant sweep gives syncopated bass lines a bounce.',
    params: {
      'out.gain': -5.3,
      'osc1.shape': 1, 'osc1.pw': 0.48, 'level.osc2': 0.15, 'level.sub': 0.29, 'sub.shape': 1,
      'filter.cutoff': 360, 'filter.res': 0.68, 'filter.env': 0.38, 'fenv.d': 0.34, 'fenv.s': 0.08,
      'voice.mode': 1, 'voice.glide': 0.07, 'aenv.r': 0.16,
    },
  },
  {
    id: 'double-shadow', name: 'Double shadow', kind: 'sub', roles: ['bass'],
    blurb: 'Two drifting saws beat against a steady low sine.',
    params: {
      'out.gain': -2.6,
      'osc2.detune': -22, 'level.sub': 0.62, 'sub.shape': 1,
      'filter.cutoff': 780, 'filter.drive': 0.36, 'filter.env': 0.08,
      'voice.mode': 1, 'aenv.a': 0.014, 'aenv.r': 0.24,
    },
  },
  {
    id: 'latch', name: 'Latch', kind: 'sub', roles: ['bass'],
    blurb: 'An octave jumps out at the start of each bass note.',
    params: {
      'out.gain': -1,
      'osc1.shape': 2, 'osc2.shape': 1, 'osc2.semi': 12, 'osc2.pw': 0.22, 'level.osc2': 0.65,
      'filter.cutoff': 360, 'filter.env': 0.75, 'fenv.d': 0.09, 'fenv.s': 0.03,
      'osc.reset': 1, 'voice.mode': 1, 'aenv.a': 0.001, 'aenv.r': 0.09,
    },
  },
  {
    id: 'wire-song', name: 'Wire song', kind: 'sub', roles: ['lead'],
    blurb: 'A saw slides between notes and grows into a gentle vibrato.',
    params: {
      'out.gain': -0.5,
      'voice.mode': 1, 'voice.glide': 0.095, 'lfo.pitch': 0.18, 'lfo.delay': 0.52,
      'osc2.detune': -8, 'filter.cutoff': 4600, 'filter.env': 0.14,
      'aenv.a': 0.019, 'aenv.r': 0.3,
    },
  },
  {
    id: 'hollow-reed', name: 'Hollow reed', kind: 'sub', roles: ['lead'],
    blurb: 'A square wave leaves a hollow space in a sustained melody.',
    params: {
      'out.gain': -3.7,
      'osc1.shape': 1, 'level.osc2': 0.18, 'osc2.semi': 12,
      'filter.cutoff': 6700, 'filter.env': 0.05, 'filter.res': 0.32,
      'voice.mode': 1, 'aenv.r': 0.22,
    },
  },
  {
    id: 'saw-flare', name: 'Saw flare', kind: 'sub', roles: ['lead'],
    blurb: 'A swept sync tone puts a bright edge on short hooks.',
    params: {
      'out.gain': 1,
      'osc2.sync': 1, 'osc2.semi': 12, 'osc2.env': 23, 'level.osc1': 0.48,
      'filter.cutoff': 4900, 'fenv.d': 0.46, 'fenv.s': 0.12,
      'voice.mode': 1, 'aenv.r': 0.16,
    },
  },
  {
    id: 'high-perch', name: 'High perch', kind: 'sub', roles: ['lead'],
    blurb: 'A soft triangle whistle carries a faint high overtone.',
    params: {
      'out.gain': 0.5,
      'osc1.shape': 2, 'osc1.octave': 1, 'osc2.shape': 3, 'osc2.semi': 24, 'level.osc2': 0.3,
      'filter.cutoff': 3700, 'filter.env': 0.06, 'lfo.pitch': 0.065,
      'voice.mode': 1, 'aenv.a': 0.035, 'aenv.r': 0.26,
    },
  },
  {
    id: 'broad-wing', name: 'Broad wing', kind: 'sub', roles: ['lead'],
    blurb: 'Spread saw voices carry a wide sustained hook.',
    params: {
      'out.gain': 0.3,
      'voice.mode': 2, 'voice.unison': 3, 'voice.detune': 18, 'voice.spread': 0.9,
      'osc2.semi': 12, 'level.osc2': 0.4, 'filter.cutoff': 4200,
      'filter.slope': 1, 'aenv.a': 0.025, 'aenv.r': 0.28,
    },
  },
  {
    id: 'horn-call', name: 'Horn call', kind: 'sub', roles: ['lead'],
    blurb: 'A rising filter shapes the front of a brassy melody.',
    params: {
      'out.gain': -3.2,
      'osc1.shape': 1, 'osc1.pw': 0.31, 'osc2.detune': 4,
      'filter.cutoff': 1900, 'filter.slope': 1, 'filter.env': 0.45,
      'fenv.a': 0.085, 'fenv.d': 0.55, 'fenv.s': 0.45, 'aenv.a': 0.045, 'voice.mode': 1,
    },
  },
  {
    id: 'wool-cloud', name: 'Wool cloud', kind: 'sub', roles: ['pad'],
    blurb: 'Slow paired saws soften the edges of a held chord.',
    params: {
      'out.gain': -0.5,
      'osc2.detune': -10, 'filter.cutoff': 1100, 'filter.env': 0.13, 'filter.res': 0.12,
      'aenv.a': 0.62, 'aenv.r': 1.1, 'voice.spread': 0.87,
    },
  },
  {
    id: 'silk-thread', name: 'Silk thread', kind: 'sub', roles: ['pad'],
    blurb: 'Moving pulse widths give long string chords a gentle shimmer.',
    params: {
      'out.gain': -8,
      'osc1.shape': 1, 'osc2.shape': 1, 'osc1.pw': 0.36, 'osc2.pw': 0.62,
      'lfo.rate': 0.39, 'lfo.pw': 0.42, 'filter.slope': 1, 'filter.cutoff': 2600,
      'aenv.a': 0.49, 'aenv.r': 0.91, 'voice.spread': 1,
    },
  },
  {
    id: 'buried-light', name: 'Buried light', kind: 'sub', roles: ['pad'],
    blurb: 'A dark low chord supports a brighter melody.',
    params: {
      'out.gain': -1.4,
      'osc1.shape': 2, 'osc2.semi': -12, 'level.osc2': 0.62,
      'filter.cutoff': 570, 'filter.env': 0.07, 'filter.drive': 0.23,
      'aenv.a': 0.76, 'aenv.r': 1.3, 'voice.spread': 0.78,
    },
  },
  {
    id: 'sky-dust', name: 'Sky dust', kind: 'sub', roles: ['pad'],
    blurb: 'Air moves across the top of a slowly opening chord.',
    params: {
      'out.gain': -1.2,
      'level.noise': 0.32, 'osc2.semi': 12, 'level.osc2': 0.54,
      'filter.slope': 1, 'filter.cutoff': 3850, 'lfo.rate': 0.23, 'lfo.cutoff': 0.53,
      'aenv.a': 0.57, 'aenv.r': 1.18, 'voice.spread': 0.95,
    },
  },
  {
    id: 'copper-fold', name: 'Copper fold', kind: 'sub', roles: ['pad'],
    blurb: 'A mellow brass chord swells into its upper harmonics.',
    params: {
      'out.gain': -5.5,
      'osc1.shape': 1, 'osc1.pw': 0.38, 'osc2.detune': 11,
      'filter.cutoff': 680, 'filter.env': 0.52, 'filter.slope': 1, 'fenv.a': 0.72, 'fenv.s': 0.63,
      'aenv.a': 0.51, 'aenv.r': 0.85, 'voice.spread': 0.85,
    },
  },
  {
    id: 'corner-brass', name: 'Corner brass', kind: 'sub', roles: ['chords'],
    blurb: 'Short brass stabs answer the bass on an offbeat.',
    params: {
      'out.gain': -5.5,
      'osc2.detune': -5, 'filter.cutoff': 1250, 'filter.env': 0.55, 'filter.slope': 1,
      'fenv.a': 0.028, 'fenv.d': 0.32, 'fenv.s': 0.12, 'aenv.r': 0.13,
    },
  },
  {
    id: 'pin-drop', name: 'Pin drop', kind: 'sub', roles: ['chords', 'arp'],
    blurb: 'A sharp saw pluck leaves room between broken chords.',
    params: {
      'out.gain': 2.6,
      'level.osc2': 0.35, 'osc2.semi': 12, 'filter.cutoff': 1950, 'filter.env': 0.48,
      'fenv.d': 0.17, 'fenv.s': 0.02, 'aenv.d': 0.62, 'aenv.s': 0.018, 'aenv.r': 0.105,
    },
  },
  {
    id: 'felt-pick', name: 'Felt pick', kind: 'sub', roles: ['chords'],
    blurb: 'A muted triangle pluck tucks under a vocal line.',
    params: {
      'out.gain': 1.4,
      'osc1.shape': 2, 'osc2.shape': 1, 'osc2.pw': 0.42, 'level.osc2': 0.21,
      'filter.cutoff': 830, 'filter.env': 0.26, 'fenv.d': 0.15, 'fenv.s': 0.06,
      'aenv.d': 0.85, 'aenv.s': 0.025, 'aenv.r': 0.14,
    },
  },
  {
    id: 'sunlit-steps', name: 'Sunlit steps', kind: 'sub', roles: ['chords'],
    blurb: 'Bright open saw chords lift a chorus.',
    params: {
      'out.gain': -6,
      'osc2.detune': 13, 'filter.cutoff': 4900, 'filter.slope': 1,
      'filter.res': 0.16, 'aenv.a': 0.022, 'aenv.r': 0.48, 'voice.spread': 0.8,
    },
  },
  {
    id: 'little-clapper', name: 'Little clapper', kind: 'sub', roles: ['chords'],
    blurb: 'A high sine rings above a struck pulse chord.',
    params: {
      'out.gain': -4.5,
      'osc1.shape': 1, 'osc1.pw': 0.42, 'osc2.shape': 3, 'osc2.semi': 19,
      'filter.cutoff': 2800, 'fenv.d': 0.23, 'fenv.s': 0.09,
      'aenv.d': 0.96, 'aenv.s': 0.015, 'aenv.r': 0.19,
    },
  },
  {
    id: 'wick', name: 'Wick', kind: 'sub', roles: ['arp'],
    blurb: 'A narrow pulse keeps a quick rising figure distinct.',
    params: {
      'out.gain': -1.2,
      'osc1.shape': 1, 'osc1.pw': 0.26, 'level.osc2': 0.22,
      'filter.cutoff': 3500, 'filter.env': 0.17, 'aenv.d': 0.52, 'aenv.s': 0.02, 'aenv.r': 0.075,
    },
    arp: { on: true, rate: 6, gate: 0.55 },
  },
  {
    id: 'bead-run', name: 'Bead run', kind: 'sub', roles: ['arp'],
    blurb: 'Short octave pairs trace an up and down pattern.',
    params: {
      'out.gain': -2.2,
      'osc1.shape': 2, 'osc2.shape': 1, 'osc2.semi': 12, 'osc2.pw': 0.33,
      'filter.cutoff': 2900, 'filter.env': 0.24, 'aenv.d': 0.74, 'aenv.s': 0.035, 'aenv.r': 0.055,
    },
    arp: { on: true, mode: 'upDown', rate: 6, gate: 0.64 },
  },
  {
    id: 'tin-stitch', name: 'Tin stitch', kind: 'sub', roles: ['arp'],
    blurb: 'A bright synced tick marks each sixteenth.',
    params: {
      'out.gain': 3.3,
      'osc2.sync': 1, 'osc2.env': 16, 'osc2.semi': 7, 'level.osc1': 0.58,
      'filter.cutoff': 4300, 'fenv.d': 0.12, 'fenv.s': 0.05, 'aenv.d': 0.43, 'aenv.s': 0.04, 'aenv.r': 0.05,
    },
    arp: { on: true, rate: 6, gate: 0.44 },
  },
  {
    id: 'updraft', name: 'Updraft', kind: 'sub', roles: ['fx'],
    blurb: 'Filtered noise rises into a section change.',
    params: {
      'out.gain': 0.8,
      'level.osc1': 0, 'level.osc2': 0, 'level.noise': 0.98,
      'filter.cutoff': 460, 'filter.env': 0.67, 'filter.res': 0.42, 'fenv.a': 0.74, 'fenv.s': 0.95,
      'aenv.a': 0.38, 'aenv.r': 0.45,
    },
  },
  {
    id: 'loose-coil', name: 'Loose coil', kind: 'sub', roles: ['fx'],
    blurb: 'A falling pitched knock punctuates the end of a fill.',
    params: {
      'out.gain': 5,
      'level.osc1': 0.1, 'osc2.shape': 3, 'osc2.semi': -12, 'osc2.env': 30,
      'filter.cutoff': 1350, 'filter.env': 0.38, 'fenv.d': 0.29, 'fenv.s': 0,
      'aenv.d': 0.95, 'aenv.s': 0.025, 'aenv.r': 0.18,
    },
  },
  {
    id: 'tide-line', name: 'Tide line', kind: 'sub', roles: ['fx'],
    blurb: 'A slow wash of noise fills the gap between phrases.',
    params: {
      'out.gain': 0.6,
      'level.osc1': 0.08, 'osc1.shape': 2, 'level.osc2': 0, 'level.noise': 0.96,
      'filter.cutoff': 2600, 'filter.slope': 1, 'filter.env': 0.09, 'lfo.rate': 0.48, 'lfo.cutoff': 0.62,
      'aenv.a': 0.28, 'aenv.r': 0.75,
    },
  },
];
