// Contract: musical time, pitch, scales and chords. Frozen: a change here is a contract
// change request to the orchestrator (plans/T00-foundation.md), not an edit.

/** Musical time is counted in ticks. 6 ticks = one 16th-note step, 24 = one beat, 96 = one bar. */
export const TICKS_PER_STEP = 6;
export const STEPS_PER_BEAT = 4;
export const BEATS_PER_BAR = 4;
export const STEPS_PER_BAR = STEPS_PER_BEAT * BEATS_PER_BAR; // 16
export const TICKS_PER_BEAT = TICKS_PER_STEP * STEPS_PER_BEAT; // 24
export const TICKS_PER_BAR = TICKS_PER_BEAT * BEATS_PER_BAR; // 96

export const BPM_MIN = 60;
export const BPM_MAX = 200;
/** Swing is the fraction of a step by which every off 16th is delayed: 0 straight, 1/3 triplet feel. */
export const SWING_MAX = 0.5;

/** Seconds one tick lasts at a tempo. */
export function secondsPerTick(bpm: number): number {
  return 60 / bpm / TICKS_PER_BEAT;
}

/**
 * Swing warp. Maps a straight tick position to the swung position, still in ticks.
 * Each pair of 16th steps (12 ticks) is warped piecewise-linearly so that its midpoint (the off
 * 16th, tick 6 of the pair) lands at 6 + 6 * swing. Pair boundaries do not move, so bars keep
 * their length. Everything that schedules sound uses this one function.
 */
export function swingTick(tick: number, swing: number): number {
  if (swing <= 0) return tick;
  const pair = 2 * TICKS_PER_STEP;
  const base = Math.floor(tick / pair) * pair;
  const x = tick - base;
  const mid = TICKS_PER_STEP * (1 + swing);
  const y = x < TICKS_PER_STEP ? (x * mid) / TICKS_PER_STEP : mid + ((x - TICKS_PER_STEP) * (pair - mid)) / TICKS_PER_STEP;
  return base + y;
}

/** Pitch is a MIDI note number, 0..127, with 60 = C4 and 69 = A4 = 440 Hz. */
export function midiToHz(pitch: number): number {
  return 440 * Math.pow(2, (pitch - 69) / 12);
}

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/** "C4", "F#2". */
export function pitchName(pitch: number): string {
  return `${NOTE_NAMES[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;
}

/** Scales as semitone offsets from the root, ascending within one octave. */
export const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  minorPentatonic: [0, 3, 5, 7, 10],
  majorPentatonic: [0, 2, 4, 7, 9],
} as const satisfies Record<string, readonly number[]>;
export type ScaleId = keyof typeof SCALES;
export const SCALE_LABELS: Record<ScaleId, string> = {
  minor: 'Minor',
  major: 'Major',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  harmonicMinor: 'Harmonic minor',
  minorPentatonic: 'Minor pentatonic',
  majorPentatonic: 'Major pentatonic',
};

/** Chord qualities as semitone offsets from the chord root. */
export const CHORDS = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  dom7: [0, 4, 7, 10],
  add9: [0, 4, 7, 14],
  min9: [0, 3, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
} as const satisfies Record<string, readonly number[]>;
export type ChordQuality = keyof typeof CHORDS;
export const CHORD_SUFFIX: Record<ChordQuality, string> = {
  maj: '',
  min: 'm',
  dim: 'dim',
  aug: 'aug',
  sus2: 'sus2',
  sus4: 'sus4',
  maj7: 'maj7',
  min7: 'm7',
  dom7: '7',
  add9: 'add9',
  min9: 'm9',
  maj9: 'maj9',
};

/** True when the pitch belongs to the key. */
export function inScale(pitch: number, root: number, scale: ScaleId): boolean {
  const pc = (((pitch - root) % 12) + 12) % 12;
  return (SCALES[scale] as readonly number[]).includes(pc);
}

/** The nearest pitch in the key; a tie goes down. */
export function snapToScale(pitch: number, root: number, scale: ScaleId): number {
  for (let d = 0; d < 12; d++) {
    if (inScale(pitch - d, root, scale)) return pitch - d;
    if (inScale(pitch + d, root, scale)) return pitch + d;
  }
  return pitch;
}
