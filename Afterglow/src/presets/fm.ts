/** FM patches name each operator explicitly because its job depends on the routing algorithm. */
import { type Preset } from './index';

export const fmPresets: readonly Preset[] = [
  {
    id: 'felt-tines', name: 'Felt tines', kind: 'fm', roles: ['keys'],
    blurb: 'A soft tine strike gives way to a round electric piano tone.',
    params: {
      'out.gain': -5.7,
      'op2.level': 0.21, 'op2.d': 0.83, 'op3.level': 0.21, 'op3.ratio': 2,
      'op4.level': 0.13, 'op1.d': 4.2, 'op1.s': 0.23, 'out.tone': 4600,
    },
  },
  {
    id: 'bright-hammers', name: 'Bright hammers', kind: 'fm', roles: ['keys'],
    blurb: 'A bell at the front of the piano note brings a melody forward.',
    params: {
      'out.gain': -7,
      'op2.ratio': 2, 'op2.level': 0.46, 'op3.ratio': 4, 'op3.level': 0.52,
      'op4.ratio': 9, 'op4.level': 0.41, 'op3.d': 1.35, 'op1.s': 0.21,
    },
  },
  {
    id: 'glass-seed', name: 'Glass seed', kind: 'fm', roles: ['keys'],
    blurb: 'A glass bell rings above a sparse accompaniment.',
    params: {
      'out.gain': -5.2,
      'algo': 5, 'op2.ratio': 3, 'op2.fine': -27, 'op2.level': 0.57,
      'op3.ratio': 8, 'op3.fine': 38, 'op4.ratio': 5,
      'op1.d': 5, 'op1.r': 1.35, 'op2.d': 3.1, 'op2.r': 0.93, 'op3.r': 0.65,
    },
  },
  {
    id: 'belfry', name: 'Belfry', kind: 'fm', roles: ['keys'],
    blurb: 'Low tubular bells toll in the spaces between chords.',
    params: {
      'out.gain': -7,
      'algo': 7, 'op2.ratio': 2, 'op2.fine': 43, 'op2.level': 0.79,
      'op3.fine': -67, 'op3.level': 0.71, 'op3.d': 2.1,
      'op4.ratio': 5, 'feedback': 0.28, 'op1.d': 6, 'op1.r': 1.7, 'op2.r': 1.4,
    },
  },
  {
    id: 'wood-knot', name: 'Wood knot', kind: 'fm', roles: ['keys'],
    blurb: 'A woody mallet strike gives a short tune a clear outline.',
    params: {
      'out.gain': -2,
      'algo': 2, 'op2.ratio': 4, 'op2.level': 0.43, 'op2.d': 0.13, 'op2.s': 0,
      'op3.ratio': 9, 'op3.level': 0.21, 'op3.d': 0.09, 'op4.level': 0,
      'op1.d': 0.93, 'op1.s': 0.012, 'op1.r': 0.16, 'out.tone': 6500,
    },
  },
  {
    id: 'slow-fans', name: 'Slow fans', kind: 'fm', roles: ['keys'],
    blurb: 'A struck bar hangs in the air with a soft tremolo.',
    params: {
      'algo': 6, 'op2.ratio': 4, 'op2.level': 0.3, 'op2.d': 0.65,
      'op3.ratio': 10, 'op3.level': 0.15, 'op4.level': 0,
      'op1.d': 6.2, 'op1.s': 0.29, 'op1.r': 1, 'lfo.rate': 4, 'lfo.amp': 0.56,
    },
  },
  {
    id: 'thumb-string', name: 'Thumb string', kind: 'fm', roles: ['bass'],
    blurb: 'A string pluck gives each low note a firm start.',
    params: {
      'out.gain': -5,
      'algo': 2, 'op2.ratio': 2, 'op2.level': 0.53, 'op2.d': 0.27, 'op2.s': 0,
      'op3.level': 0.19, 'op3.d': 0.34, 'op4.level': 0.14,
      'op1.d': 0.95, 'op1.s': 0.025, 'op1.r': 0.12, 'out.tone': 3100,
    },
  },
  {
    id: 'knuckle', name: 'Knuckle', kind: 'fm', roles: ['bass'],
    blurb: 'A wiry slap rides on a solid held bass note.',
    params: {
      'out.gain': -6.2,
      'algo': 4, 'op2.ratio': 2, 'op2.level': 0.55, 'op2.d': 0.46, 'op2.s': 0.035,
      'op3.ratio': 6, 'op3.level': 0.82, 'op4.ratio': 9, 'op4.level': 0.65,
      'op1.s': 0.61, 'op1.r': 0.13, 'out.tone': 6300,
    },
  },
  {
    id: 'folded-horn', name: 'Folded horn', kind: 'fm', roles: ['lead'],
    blurb: 'A slow bloom of overtones turns a held note brassy.',
    params: {
      'out.gain': -9.1,
      'algo': 2, 'op2.ratio': 2, 'op2.level': 0.73, 'op2.a': 0.075, 'op2.s': 0.62,
      'op3.ratio': 1, 'op3.level': 0.44, 'op3.a': 0.065, 'op3.s': 0.71,
      'op4.s': 0.24, 'op1.a': 0.042, 'op1.s': 0.74, 'feedback': 0.23,
    },
  },
  {
    id: 'rush-pipe', name: 'Rush pipe', kind: 'fm', roles: ['lead'],
    blurb: 'A thin reedy line quivers over sustained chords.',
    params: {
      'out.gain': -5.9,
      'algo': 0, 'op2.ratio': 2, 'op2.level': 0.68, 'op2.s': 0.79,
      'op3.ratio': 4, 'op3.level': 0.28, 'op3.s': 0.43, 'op4.level': 0.12,
      'op1.s': 0.68, 'lfo.pitch': 14, 'lfo.rate': 6.1, 'out.tone': 5100,
    },
  },
  {
    id: 'bridge-string', name: 'Bridge string', kind: 'fm', roles: ['keys'],
    blurb: 'A taut plucked string adds a bright, quick answer to a phrase.',
    params: {
      'out.gain': -0.3,
      'algo': 4, 'op2.ratio': 3, 'op2.level': 0.47, 'op2.d': 0.36, 'op2.s': 0,
      'op3.ratio': 2, 'op3.level': 0.6, 'op4.ratio': 11,
      'op1.d': 1.15, 'op1.s': 0.016, 'op1.r': 0.27,
    },
  },
  {
    id: 'silver-mist', name: 'Silver mist', kind: 'fm', roles: ['pad'],
    blurb: 'Detuned metal partials drift in behind a held chord.',
    params: {
      'out.gain': -5.9,
      'algo': 3, 'op1.a': 0.55, 'op1.s': 0.72, 'op1.r': 1.25,
      'op2.ratio': 2, 'op2.fine': -16, 'op2.a': 0.72, 'op2.level': 0.48, 'op2.s': 0.71, 'op2.r': 1.15,
      'op3.ratio': 5, 'op3.fine': 43, 'op3.a': 0.85, 'op3.s': 0.62, 'op3.r': 1.4,
      'op4.ratio': 3, 'op4.s': 0.44, 'op4.level': 0.28, 'out.width': 0.95, 'lfo.amp': 0.17, 'lfo.rate': 0.56,
    },
  },
];
