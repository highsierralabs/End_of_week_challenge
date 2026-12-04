// The piano roll's rows: which pitches are rows, pitch to row and back, moving a pitch by rows
// (by scale degrees when key lock is on), and which part of the range to show first.
//
// Before changing it: rows run from the highest pitch (row 0, at the top) down to the lowest.
// With key lock on only the key's notes are rows, so every row is a right note; a note already in
// the clip that is out of key still gets a row of its own (marked out of key), so nothing a clip
// holds is ever hidden. Pure, tested in Node.

import { CHORDS, SCALES, inScale, snapToScale, type ChordEvent, type SongKey, type TrackRole } from '../../contracts';

export interface Row {
  pitch: number;
  inKey: boolean;
  /** The key's root, in any octave. */
  tonic: boolean;
  /** A black key on a piano (C#, D#, F#, G#, A#). */
  black: boolean;
}

export interface RowModel {
  readonly rows: readonly Row[];
  readonly key: SongKey;
  readonly keyLock: boolean;
  /** The row of an exact pitch, or -1. */
  indexOf(pitch: number): number;
  /** The row of the pitch, or of the nearest pitch that has a row (a tie goes to the lower pitch). */
  nearest(pitch: number): number;
  /** The pitch of a row, clamped to the ends. */
  pitchAt(row: number): number;
  /**
   * Whether a new note may be written on a row: always with key lock off; with it on, only on
   * the key's rows. A row kept only to show an out-of-key note the clip holds takes no new notes
   * (its existing notes stay editable).
   */
  canWrite(row: number): boolean;
}

const BLACK = new Set([1, 3, 6, 8, 10]);

export function pitchClass(pitch: number): number {
  return ((pitch % 12) + 12) % 12;
}

export function buildRows(key: SongKey, keyLock: boolean, extra: Iterable<number> = []): RowModel {
  const keep = new Set<number>();
  for (const p of extra) if (Number.isInteger(p) && p >= 0 && p <= 127) keep.add(p);
  const rows: Row[] = [];
  for (let p = 127; p >= 0; p--) {
    const inKey = inScale(p, key.root, key.scale);
    if (keyLock && !inKey && !keep.has(p)) continue;
    rows.push({ pitch: p, inKey, tonic: pitchClass(p - key.root) === 0, black: BLACK.has(pitchClass(p)) });
  }
  const index = new Int16Array(128).fill(-1);
  rows.forEach((r, i) => (index[r.pitch] = i));
  return {
    rows,
    key,
    keyLock,
    indexOf: (pitch) => (Number.isInteger(pitch) && pitch >= 0 && pitch <= 127 ? index[pitch]! : -1),
    nearest(pitch) {
      const p = Math.max(0, Math.min(127, Math.round(pitch)));
      for (let d = 0; d < 128; d++) {
        const lo = p - d >= 0 ? index[p - d]! : -1;
        if (lo >= 0) return lo;
        const hi = p + d <= 127 ? index[p + d]! : -1;
        if (hi >= 0) return hi;
      }
      return 0;
    },
    pitchAt: (row) => rows[Math.max(0, Math.min(rows.length - 1, Math.round(row)))]!.pitch,
    canWrite(row) {
      const r = rows[Math.max(0, Math.min(rows.length - 1, Math.round(row)))];
      return !!r && (!keyLock || r.inKey);
    },
  };
}

/** Index of an in-key pitch counted in scale degrees from the root of octave -1 (pitch = root). */
function degreeIndex(pitch: number, key: SongKey): number {
  const scale = SCALES[key.scale] as readonly number[];
  const rel = pitch - key.root;
  const octave = Math.floor(rel / 12);
  const deg = scale.indexOf(rel - octave * 12);
  return octave * scale.length + Math.max(0, deg);
}

function pitchOfDegree(index: number, key: SongKey): number {
  const scale = SCALES[key.scale] as readonly number[];
  const octave = Math.floor(index / scale.length);
  return key.root + octave * 12 + scale[index - octave * scale.length]!;
}

/**
 * Move a pitch by `steps`: semitones when key lock is off, scale degrees when it is on. An
 * out-of-key pitch moved up lands first on the key note above it (and down, below it). No steps
 * is no change, even for an out-of-key pitch under key lock: a move only in time keeps its pitch.
 */
export function shiftPitch(pitch: number, steps: number, key: SongKey, keyLock: boolean): number {
  if (!keyLock || steps === 0) return pitch + steps;
  let base = pitch;
  if (!inScale(base, key.root, key.scale)) {
    // Walk to the key note in the direction of travel; that move is the first step.
    const dir = steps > 0 ? 1 : -1;
    while (!inScale(base, key.root, key.scale)) base += dir;
    steps -= dir;
  }
  return pitchOfDegree(degreeIndex(base, key) + steps, key);
}

/**
 * Steps between two pitches as shiftPitch counts them (scale degrees when locked), so that
 * shiftPitch(from, pitchSteps(from, to)) is `to` whenever `to` is a key note. From an out-of-key
 * pitch the first step is the walk to the key note in the direction of travel, as in shiftPitch.
 * An out-of-key `to` is snapped to the key first; the same pitch is zero steps.
 */
export function pitchSteps(from: number, to: number, key: SongKey, keyLock: boolean): number {
  if (!keyLock) return to - from;
  if (to === from) return 0;
  const b = degreeIndex(snapToScale(to, key.root, key.scale), key);
  if (inScale(from, key.root, key.scale)) return b - degreeIndex(from, key);
  const dir = to > from ? 1 : -1;
  let base = from;
  while (!inScale(base, key.root, key.scale)) base += dir;
  const steps = dir + b - degreeIndex(base, key);
  // A target that snaps back past the start would reverse the move: stay put instead.
  return Math.sign(steps) === -dir ? 0 : steps;
}

/**
 * The largest move of at most |steps| (same sign) that keeps every pitch inside 0..127, so a
 * group of notes moves together and keeps its shape.
 */
export function clampShift(pitches: readonly number[], steps: number, key: SongKey, keyLock: boolean): number {
  let s = Math.trunc(steps);
  while (s !== 0) {
    if (pitches.every((p) => {
      const q = shiftPitch(p, s, key, keyLock);
      return q >= 0 && q <= 127;
    })) return s;
    s -= Math.sign(s);
  }
  return 0;
}

/** Rows per octave in this model: 12, or the scale's size when locked. */
export function rowsPerOctave(model: RowModel): number {
  return model.keyLock ? (SCALES[model.key.scale] as readonly number[]).length : 12;
}

/** The register a role usually plays in, for an empty clip: the pitch to centre the view on. */
export const ROLE_CENTRE: Readonly<Record<TrackRole, number>> = {
  drums: 60,
  bass: 40,
  chords: 62,
  arp: 67,
  lead: 74,
  pad: 60,
  keys: 64,
  fx: 72,
};

/** The pitch to centre the view on: the middle of the clip's notes, or the role's register. */
export function centrePitch(notes: readonly { p: number }[], role: TrackRole): number {
  if (!notes.length) return ROLE_CENTRE[role];
  let lo = 127;
  let hi = 0;
  for (const n of notes) {
    lo = Math.min(lo, n.p);
    hi = Math.max(hi, n.p);
  }
  return Math.round((lo + hi) / 2);
}

/** The first visible row (fractional) that puts `pitch` in the middle of `visibleRows` rows. */
export function topRowFor(model: RowModel, pitch: number, visibleRows: number): number {
  const centre = model.nearest(pitch);
  return clampTopRow(model, centre + 0.5 - visibleRows / 2, visibleRows);
}

export function clampTopRow(model: RowModel, top: number, visibleRows: number): number {
  const max = Math.max(0, model.rows.length - visibleRows);
  return Math.max(0, Math.min(max, top));
}

/** Pitch classes sounding in a chord. */
export function chordClasses(chord: Pick<ChordEvent, 'root' | 'quality'>): Set<number> {
  return new Set((CHORDS[chord.quality] as readonly number[]).map((o) => pitchClass(chord.root + o)));
}

/** Rows shorter than this (px) are too short for any name; a 10 px label needs about 10. */
export const ROW_NAME_MIN_PX = 10;
/** Rows at least this tall (px) name every pitch, key lock on or off: the 10 px label fits. */
export const ROW_NAME_ALL_PX = 12;

/**
 * Whether the keyboard strip names a row. Every row is named when the label fits, locked or not;
 * on rows too short for every name, only C and the key's root keep theirs, so the octave can be
 * read. (Key lock rows were always named; unlocked rows used to need 18 px, which a desk's 16 px
 * rows never reached, so only C and the root were named.)
 */
export function showRowName(rowH: number, tonic: boolean, pitch: number): boolean {
  if (rowH < ROW_NAME_MIN_PX) return false;
  return rowH >= ROW_NAME_ALL_PX || tonic || ((pitch % 12) + 12) % 12 === 0;
}
