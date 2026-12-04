/**
 * Each style describes how the players subdivide the same pulse. Progression
 * entries are zero-based scale degrees, one per bar of a four- or eight-bar phrase.
 */
import { type ArpSettings, type ChordQuality, type ScaleId, type TrackRole } from '../contracts';

export type StyleId = 'outrun' | 'dreamwave' | 'darksynth' | 'nightdrive' | 'arcade';
export interface StyleInfo {
  id: StyleId;
  label: string;
  blurb: string;
  bpm: [number, number];
  swing: [number, number];
  scales: ScaleId[];
  cycles: number[][];
  colours: ChordQuality[];
  turnaround: number;
  kicks: number[][];
  backbeat: 'snare' | 'clap';
  bass: 'octaves' | 'sustain' | 'pedal' | 'syncopated' | 'eighths';
  comp: 'pulse' | 'hold' | 'stab';
  arp: ArpSettings;
  leadCentre: number;
  leadDensity: number;
  roles: TrackRole[];
}

export const STYLES: Record<StyleId, StyleInfo> = {
  outrun: {
    id: 'outrun', label: 'Outrun', blurb: 'Octave bass under a driving four-beat kick.',
    bpm: [108, 124], swing: [0, 0.06], scales: ['minor', 'dorian'],
    cycles: [[0, 5, 2, 6], [0, 2, 5, 3], [0, 6, 3, 5], [0, 0, 5, 6, 0, 2, 3, 4],
      [5, 3, 0, 0, 5, 6, 4, 4]], colours: ['sus2', 'add9'], turnaround: 0.55,
    kicks: [[0, 4, 8, 12], [0, 4, 8, 12, 14]], backbeat: 'snare', bass: 'octaves', comp: 'pulse',
    arp: { on: true, mode: 'up', rate: 6, gate: 0.62, octaves: 2 },
    leadCentre: 77, leadDensity: 0.65, roles: ['drums', 'bass', 'chords', 'arp', 'lead', 'pad'],
  },
  dreamwave: {
    id: 'dreamwave', label: 'Dreamwave', blurb: 'Slow claps, suspended chords and space between phrases.',
    bpm: [80, 96], swing: [0.12, 0.24], scales: ['major', 'lydian', 'minor'],
    cycles: [[0, 0, 3, 4], [3, 3, 0, 5], [0, 5, 3, 3], [0, 2, 3, 3, 5, 2, 1, 4],
      [3, 3, 2, 5, 1, 1, 0, 0]], colours: ['maj9', 'min7', 'add9', 'sus2'], turnaround: 0.3,
    kicks: [[0, 8], [0, 8, 11]], backbeat: 'clap', bass: 'sustain', comp: 'hold',
    arp: { on: true, mode: 'down', rate: 12, gate: 0.8, octaves: 1 },
    leadCentre: 75, leadDensity: 0.18, roles: ['drums', 'bass', 'keys', 'pad', 'lead', 'arp'],
  },
  darksynth: {
    id: 'darksynth', label: 'Darksynth', blurb: 'Clipped low pulses and a heavy snare.',
    bpm: [96, 112], swing: [0, 0.04], scales: ['phrygian', 'minor', 'harmonicMinor'],
    cycles: [[0, 1, 0, 6], [0, 0, 5, 4], [0, 3, 1, 0], [0, 0, 1, 0, 5, 5, 1, 4],
      [0, 5, 0, 6, 0, 3, 1, 1]], colours: ['sus4', 'min7'], turnaround: 0.65,
    kicks: [[0, 6, 8, 14], [0, 3, 8, 10]], backbeat: 'snare', bass: 'pedal', comp: 'stab',
    arp: { on: true, mode: 'down', rate: 6, gate: 0.45, octaves: 1 },
    leadCentre: 70, leadDensity: 0.42, roles: ['drums', 'bass', 'arp', 'chords', 'lead', 'pad'],
  },
  nightdrive: {
    id: 'nightdrive', label: 'Nightdrive', blurb: 'A loping bass answers the backbeat.',
    bpm: [96, 110], swing: [0.16, 0.31], scales: ['dorian', 'minor', 'mixolydian'],
    cycles: [[0, 3, 5, 4], [0, 2, 3, 3], [0, 0, 3, 6], [0, 3, 0, 3, 2, 5, 1, 4],
      [5, 5, 2, 3, 0, 0, 6, 3]], colours: ['min7', 'dom7', 'maj7'], turnaround: 0.5,
    kicks: [[0, 7, 8], [0, 6, 8, 14]], backbeat: 'clap', bass: 'syncopated', comp: 'pulse',
    arp: { on: true, mode: 'upDown', rate: 12, gate: 0.56, octaves: 1 },
    leadCentre: 74, leadDensity: 0.46, roles: ['drums', 'bass', 'keys', 'arp', 'lead', 'pad'],
  },
  arcade: {
    id: 'arcade', label: 'Arcade', blurb: 'Bright stabs and a quick climbing arpeggio.',
    bpm: [120, 138], swing: [0, 0.08], scales: ['major', 'mixolydian', 'lydian'],
    cycles: [[0, 4, 5, 3], [0, 1, 4, 0], [3, 4, 2, 5], [0, 4, 1, 4, 5, 2, 3, 4],
      [3, 4, 0, 2, 3, 1, 4, 0]], colours: ['sus4', 'add9'], turnaround: 0.75,
    kicks: [[0, 4, 8, 14], [0, 6, 8, 12]], backbeat: 'snare', bass: 'eighths', comp: 'stab',
    arp: { on: true, mode: 'upDown', rate: 6, gate: 0.65, octaves: 2 },
    leadCentre: 79, leadDensity: 0.85, roles: ['drums', 'bass', 'chords', 'arp', 'lead', 'pad'],
  },
};
