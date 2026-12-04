// Contract: the song. Plain JSON, no classes, no undefined-vs-missing games: what is saved, sent
// to the engine, put in a share link and edited by the studio is this one shape. Frozen (see
// music.ts). Song data is never mutated in place: an edit makes a new Song (src/state).

import { type ChordQuality, type ScaleId } from './music';

export const SONG_VERSION = 1;
export const MAX_TRACKS = 8;
export const MAX_SECTIONS = 32;
export const MAX_SECTION_BARS = 16;
export const CLIP_BARS = [1, 2, 4, 8] as const;

/**
 * One note. `t` and `d` are whole ticks from the start of the clip (6 = a 16th step).
 * `p` is a MIDI pitch, or for a drum track the lane index (DRUM_LANES in dsp.ts).
 * `v` is the velocity, 1..127; a drum hit at 110 or more is an accent.
 */
export interface Note {
  t: number;
  d: number;
  p: number;
  v: number;
}

/** A pattern of 1, 2, 4 or 8 bars. It loops when its section is longer and is cut when shorter. */
export interface Clip {
  id: string;
  name: string;
  bars: number;
  notes: Note[];
}

/** What a track is for. The composer, the visualizer and the track colours go by it. */
export const TRACK_ROLES = ['drums', 'bass', 'chords', 'arp', 'lead', 'pad', 'keys', 'fx'] as const;
export type TrackRole = (typeof TRACK_ROLES)[number];

/** Which instrument plays the track: the drum machine, the subtractive synth or the FM synth. */
export const INSTRUMENT_KINDS = ['drums', 'sub', 'fm'] as const;
export type InstrumentKind = (typeof INSTRUMENT_KINDS)[number];

export const ARP_MODES = ['up', 'down', 'upDown', 'asPlayed', 'random'] as const;
export type ArpMode = (typeof ARP_MODES)[number];
/** Ticks per arpeggio step: 32nd, 16th triplet, 16th, 8th triplet, 8th, quarter. */
export const ARP_RATES = [3, 4, 6, 8, 12, 24] as const;

/**
 * The arpeggiator turns the notes a clip holds into a run. When `on`, at every multiple of
 * `rate` ticks from the section start the engine looks at the clip notes sounding then, orders
 * them (by pitch, or by start for asPlayed), repeats them over `octaves` octaves upward, and
 * plays entry k, where k counts steps since the earliest of those notes began (so a new chord
 * restarts the run). That expanded list, low to high, is the "up" run. "down" is the up run
 * reversed (highest octave first, down to the lowest note); "upDown" goes up then back down
 * without repeating the top and bottom notes. Each arpeggio note lasts gate * rate ticks (gate
 * is 0..1), and never less than the engine's 1 ms minimum. Swing applies to the result.
 */
export interface ArpSettings {
  on: boolean;
  mode: ArpMode;
  rate: number;
  octaves: number;
  gate: number;
}

/** The mixer strip. Field x is parameter "mix.x" in MIX_PARAMS (params.ts), which gives its range. */
export interface TrackMix {
  gain: number;
  pan: number;
  mute: boolean;
  solo: boolean;
  lowCut: number;
  chorus: number;
  delay: number;
  reverb: number;
  duck: number;
}

export interface Track {
  id: string;
  name: string;
  role: TrackRole;
  kind: InstrumentKind;
  /** Name of the preset the parameters came from; display only. */
  preset: string;
  /** Instrument parameters by ParamSpec id. A missing id means the default. */
  params: Record<string, number>;
  mix: TrackMix;
  arp: ArpSettings;
  clips: Clip[];
}

/** A chord of the progression. `at` and `len` are in 16th steps from the section start. */
export interface ChordEvent {
  at: number;
  len: number;
  /** Pitch class of the root, 0 = C. */
  root: number;
  quality: ChordQuality;
}

/**
 * A part of the song: intro, verse, chorus. `clips` says which clip each track plays (track id
 * to clip id); a track with no entry is silent. `chords` is the progression the composer writes
 * against and the studio shows; the engine does not read it.
 */
export interface Section {
  id: string;
  name: string;
  bars: number;
  clips: Record<string, string>;
  chords: ChordEvent[];
}

export interface SongKey {
  /** Pitch class of the tonic, 0 = C. */
  root: number;
  scale: ScaleId;
}

export interface Song {
  v: typeof SONG_VERSION;
  id: string;
  title: string;
  bpm: number;
  swing: number;
  key: SongKey;
  /** When true the editors offer only notes of the key. */
  keyLock: boolean;
  /** Seeds everything random in playback (random arpeggios), so a song always renders the same. */
  seed: number;
  tracks: Track[];
  /** Played in order. */
  sections: Section[];
  /** Effects rack and engine effect parameters by ParamSpec id. A missing id means the default. */
  fx: Record<string, number>;
  viz: { scene: string; palette: number };
}

/** Length of the whole song in ticks. */
export function songTicks(song: Song): number {
  let bars = 0;
  for (const s of song.sections) bars += s.bars;
  return bars * 96;
}
