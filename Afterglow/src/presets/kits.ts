/** Each kit balances twelve live drum voices. Room gate times are in milliseconds. */
import { type Preset } from './index';

export const drumKits: readonly Preset[] = [
  {
    id: 'bare-skins', name: 'Bare skins', kind: 'drums', roles: ['drums'],
    blurb: 'A dry kick and a little room around the snare leave the beat clear.',
    params: {
      'kit.gain': -1.4,
      'kick.drive': 0.05, 'kick.click': 0.22, 'snare.snap': 0.42,
      'room.level': -10, 'hatOpen.decay': 0.38,
    },
  },
  {
    id: 'long-floor', name: 'Long floor', kind: 'drums', roles: ['drums'],
    blurb: 'A long low kick fills the space under a spare beat.',
    params: {
      'kit.gain': -3.7,
      'kick.tune': 39, 'kick.decay': 1.16, 'kick.punch': 0.73, 'kick.sweep': 56, 'kick.drive': 0.29,
      'snare.tune': 161, 'clap.spread': 15, 'tomLow.tune': 72, 'room.gate': 230,
    },
  },
  {
    id: 'cut-paper', name: 'Cut paper', kind: 'drums', roles: ['drums'],
    blurb: 'A tight bright snare and clipped hats sharpen a quick pattern.',
    params: {
      'kit.gain': -1.1,
      'kick.tune': 57, 'kick.decay': 0.38, 'kick.sweep': 24,
      'snare.tune': 237, 'snare.snap': 0.91, 'snare.tone': 0.71, 'snare.decay': 0.18,
      'hatClosed.tone': 0.8, 'hatClosed.decay': 0.045, 'clap.spread': 6, 'room.level': -9,
    },
  },
  {
    id: 'shut-door', name: 'Shut door', kind: 'drums', roles: ['drums'],
    blurb: 'A large room snaps shut behind the backbeat and toms.',
    params: {
      'kit.gain': -6.6,
      'room.size': 0.94, 'room.gate': 145, 'room.level': 0, 'room.snare': 0.84, 'room.clap': 0.77, 'room.toms': 0.74,
      'snare.tune': 174, 'snare.decay': 0.24, 'clap.spread': 14, 'kick.decay': 0.48,
    },
  },
  {
    id: 'dust-cloth', name: 'Dust cloth', kind: 'drums', roles: ['drums'],
    blurb: 'Soft wires and worn cymbals sit behind a rounded kick.',
    params: {
      'kit.gain': -2.8,
      'kick.tune': 46, 'kick.punch': 0.33, 'kick.click': 0.1, 'kit.drive': 0.43,
      'snare.tone': 0.28, 'snare.snap': 0.24, 'hatClosed.tone': 0.21, 'hatOpen.tone': 0.18,
      'clap.tone': 770, 'crash.tone': 0.22, 'room.level': -13,
    },
  },
  {
    id: 'stone-yard', name: 'Stone yard', kind: 'drums', roles: ['drums'],
    blurb: 'A driven kick and low metal make a hard, dark beat.',
    params: {
      'kit.gain': -4.8,
      'kick.tune': 43, 'kick.drive': 0.67, 'kick.punch': 0.82, 'kick.sweep': 23, 'kit.drive': 0.29,
      'snare.tune': 142, 'snare.snap': 0.76, 'snare.decay': 0.23,
      'hatClosed.tune': -5, 'hatOpen.tune': -6, 'tomLow.tune': 67, 'cowbell.tune': 419, 'room.gate': 100,
    },
  },
];
