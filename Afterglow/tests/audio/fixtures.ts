// A small hard-coded song for the audio host's tests and its dev page (dev/audio.ts): a kick on
// every beat with a backbeat and hats, a bass line, and a held chord through the arpeggiator.
//
// Before changing: the tests count note-ons and section lengths from this song; keep its shape
// (two sections, A of 2 bars and B of 1 bar, three tracks in this order) or update them together.

import { type Note, type Song, type Track, type TrackMix } from '../../src/contracts';

const mix = (gain: number): TrackMix => ({ gain, pan: 0, mute: false, solo: false, lowCut: 20, chorus: 0, delay: 0.1, reverb: 0.15, duck: 0 });
const arpOff = { on: false, mode: 'up' as const, rate: 6, octaves: 1, gate: 0.5 };

function drumNotes(bars: number): Note[] {
  const notes: Note[] = [];
  for (let beat = 0; beat < bars * 4; beat++) {
    const t = beat * 24;
    notes.push({ t, d: 6, p: 0, v: 120 });
    if (beat % 2 === 1) notes.push({ t, d: 6, p: 1, v: 100 });
    notes.push({ t: t + 12, d: 6, p: 4, v: 80 });
  }
  return notes;
}

export interface TestSongOptions {
  bpm?: number;
  swing?: number;
  /** Bars of section A (B is always 1 bar). */
  barsA?: number;
  /** How many times the A/B pair repeats (a longer song for timing checks). */
  repeat?: number;
}

/** The dev song. Options make longer or swung variants for tests and the render-time check. */
export function testSong(opts: TestSongOptions = {}): Song {
  const barsA = opts.barsA ?? 2;
  const drums: Track = {
    id: 'trk-drums',
    name: 'Drums',
    role: 'drums',
    kind: 'drums',
    preset: '',
    params: {},
    mix: mix(-4),
    arp: arpOff,
    clips: [{ id: 'clp-beat', name: 'Beat', bars: 1, notes: drumNotes(1) }],
  };
  const bassLine = [45, 45, 57, 45, 43, 43, 55, 43];
  const bass: Track = {
    id: 'trk-bass',
    name: 'Bass',
    role: 'bass',
    kind: 'sub',
    preset: '',
    params: {},
    mix: { ...mix(-6), duck: 0.6 },
    arp: arpOff,
    clips: [{ id: 'clp-bass', name: 'Line', bars: 2, notes: bassLine.map((p, i) => ({ t: i * 24, d: 18, p, v: 100 })) }],
  };
  const chords: Track = {
    id: 'trk-arp',
    name: 'Arp',
    role: 'arp',
    kind: 'fm',
    preset: '',
    params: {},
    mix: mix(-10),
    arp: { on: true, mode: 'up', rate: 6, octaves: 2, gate: 0.6 },
    clips: [
      {
        id: 'clp-chord',
        name: 'Chord',
        bars: 2,
        notes: [
          { t: 0, d: 96, p: 57, v: 90 },
          { t: 0, d: 96, p: 60, v: 90 },
          { t: 0, d: 96, p: 64, v: 90 },
          { t: 96, d: 96, p: 53, v: 90 },
          { t: 96, d: 96, p: 57, v: 90 },
          { t: 96, d: 96, p: 60, v: 90 },
        ],
      },
    ],
  };
  const sectionA = (i: number) => ({
    id: `sec-a${i}`,
    name: 'Verse',
    bars: barsA,
    clips: { 'trk-drums': 'clp-beat', 'trk-bass': 'clp-bass', 'trk-arp': 'clp-chord' },
    chords: [
      { at: 0, len: 16, root: 9, quality: 'min' as const },
      { at: 16, len: 16, root: 5, quality: 'maj' as const },
    ],
  });
  const sectionB = (i: number) => ({
    id: `sec-b${i}`,
    name: 'Turn',
    bars: 1,
    clips: { 'trk-drums': 'clp-beat', 'trk-bass': 'clp-bass' },
    chords: [{ at: 0, len: 16, root: 0, quality: 'maj' as const }],
  });
  const sections = [];
  for (let i = 0; i < (opts.repeat ?? 1); i++) sections.push(sectionA(i), sectionB(i));
  return {
    v: 1,
    id: 'song-dev',
    title: 'Audio host test',
    bpm: opts.bpm ?? 120,
    swing: opts.swing ?? 0,
    key: { root: 9, scale: 'minor' },
    keyLock: false,
    seed: 7,
    tracks: [drums, bass, chords],
    sections,
    fx: {},
    viz: { scene: 'grid', palette: 2 },
  };
}
