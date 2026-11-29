// The decisions behind the sound, free of Web Audio: modes and chords, how ink and position
// become pitch, the loose grid, how busy the score is, the foley mappings and voice stealing.
// Everything here is a pure function of its arguments, so it is unit-tested without a browser.

import { type InkTone } from './api';
import { pickWeighted } from './rng';

// ---------------------------------------------------------------------------------------------
// Small numeric helpers

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** A finite number, or the fallback: the engine never lets NaN reach an AudioParam. */
export const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
const mod = (a: number, n: number): number => ((a % n) + n) % n;

// ---------------------------------------------------------------------------------------------
// Voices

/** Who gives way first when every strip is taken: lower numbers are stolen first. */
export const PRIORITY = { ambient: 1, event: 2, gesture: 3, held: 4 } as const;
/** Voices at or above this priority are never stolen. */
export const UNSTEALABLE = PRIORITY.held;
/**
 * Channel strips on the mixing desk of each layer. A strip carries one voice at a time, so
 * these are the voice caps: 24 in all.
 */
export const STRIPS = { foley: 9, ui: 2, score: 13 } as const;
export type DeskName = keyof typeof STRIPS;
export const VOICE_CAP = STRIPS.foley + STRIPS.ui + STRIPS.score;

export interface VoiceSlot {
  readonly id: number;
  readonly priority: number;
  /** Context time the voice starts and ends; a held voice ends at Infinity until released. */
  readonly start: number;
  readonly end: number;
  /** The strip the voice sounds through. */
  readonly strip: number;
  /** True for a voice that was stolen and is fading out over its last few milliseconds. */
  readonly dying: boolean;
}

/** True if a voice stolen for a newcomer starting at `start` must be faded: it is sounding now. */
export const willFade = (v: VoiceSlot, start: number, now: number): boolean => v.start < start && v.start <= now;

export interface StripPlan {
  readonly strip: number;
  /** Ids of the voices to silence so the newcomer can have the strip. */
  readonly steal: readonly number[];
}

/**
 * Find a strip for a voice wanting [start, end) among the voices of one desk, or null if it
 * must be refused. A strip nobody needs in that span is taken as it is. Otherwise the strip
 * whose occupants matter least gives way: only voices the newcomer outranks or equals, and
 * never a held one; ties go to the strip with fewer occupants, then to the occupant furthest
 * through its life, since it has decayed most.
 *
 * A stolen voice that is already sounding at `now` fades over a few milliseconds when the
 * newcomer starts; one that was only scheduled is dropped whole, never to sound, which is
 * what keeps the work scheduled ahead from piling up. One more rule keeps renders exact: two
 * signals sum to the same bits in either order but three do not, so a strip is passed over if
 * taking it would leave more than one voice fading under the newcomer.
 */
export function planStrip(voices: readonly VoiceSlot[], strips: number, start: number, end: number, priority: number, now = start): StripPlan | null {
  const progress = (v: VoiceSlot): number => {
    const span = v.end - v.start;
    return Number.isFinite(span) && span > 0 ? (start - v.start) / span : 0;
  };
  let best: { strip: number; victims: VoiceSlot[]; top: number; progress: number } | null = null;
  for (let strip = 0; strip < strips; strip++) {
    const inWay = voices.filter((v) => v.strip === strip && v.end > start && v.start < end);
    if (inWay.length === 0) return { strip, steal: [] };
    const victims = inWay.filter((v) => !v.dying);
    const fading = inWay.length - victims.length + victims.filter((v) => willFade(v, start, now)).length;
    if (fading > 1) continue;
    if (victims.some((v) => v.priority > priority || v.priority >= UNSTEALABLE)) continue;
    const top = victims.reduce((m, v) => Math.max(m, v.priority), -1);
    const least = victims.reduce((m, v) => Math.min(m, progress(v)), Infinity);
    const better =
      best === null ||
      top < best.top ||
      (top === best.top && (victims.length < best.victims.length || (victims.length === best.victims.length && least > best.progress)));
    if (better) best = { strip, victims, top, progress: least };
  }
  return best ? { strip: best.strip, steal: best.victims.map((v) => v.id) } : null;
}

// ---------------------------------------------------------------------------------------------
// Modes, chords and the notes that may sound over them

export const MODES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
} as const satisfies Record<string, readonly number[]>;

export type ModeName = keyof typeof MODES;
export const MODE_NAMES = Object.keys(MODES) as ModeName[];

export interface Key {
  readonly mode: ModeName;
  /** MIDI note of the tonic in the bass register (41..57). */
  readonly tonic: number;
}

/** Semitones above the tonic of a scale degree (0 is the tonic; 7 is the octave; negatives go down). */
export function degreeSemitone(mode: ModeName, degree: number): number {
  const d = Math.round(degree);
  const octave = Math.floor(d / 7);
  return MODES[mode][d - octave * 7]! + 12 * octave;
}

interface ChordChoice {
  readonly degree: number;
  readonly weight: number;
}

/**
 * The chords each mode moves through, by scale degree of the root, with how much the score
 * likes to sit on them. The one diminished triad of every mode is left out.
 */
export const MODE_CHORDS: Record<ModeName, readonly ChordChoice[]> = {
  ionian: [{ degree: 0, weight: 3 }, { degree: 3, weight: 3 }, { degree: 5, weight: 2.5 }, { degree: 1, weight: 1.5 }, { degree: 4, weight: 1.5 }, { degree: 2, weight: 1 }],
  lydian: [{ degree: 0, weight: 3 }, { degree: 1, weight: 2.5 }, { degree: 5, weight: 2 }, { degree: 4, weight: 1.5 }, { degree: 2, weight: 1 }, { degree: 6, weight: 1 }],
  mixolydian: [{ degree: 0, weight: 3 }, { degree: 6, weight: 3 }, { degree: 3, weight: 2.5 }, { degree: 4, weight: 1.5 }, { degree: 1, weight: 1 }, { degree: 5, weight: 1 }],
  dorian: [{ degree: 0, weight: 3 }, { degree: 3, weight: 3 }, { degree: 6, weight: 2 }, { degree: 2, weight: 1.5 }, { degree: 4, weight: 1.5 }, { degree: 1, weight: 1 }],
  aeolian: [{ degree: 0, weight: 3 }, { degree: 5, weight: 3 }, { degree: 2, weight: 2 }, { degree: 6, weight: 2 }, { degree: 3, weight: 2 }, { degree: 4, weight: 1 }],
};

/**
 * The next chord: a weighted random choice among the mode's chords, never the one we are on,
 * leaning towards root movement by a fourth or fifth, and pulled home the longer the harmony
 * has been away from the tonic.
 */
export function nextChord(mode: ModeName, from: number, awayFromTonic: number, u: number): number {
  const choices = MODE_CHORDS[mode];
  const weights = choices.map((c) => {
    if (c.degree === from) return 0;
    const move = mod(c.degree - from, 7);
    const affinity = move === 3 || move === 4 ? 1.5 : move === 2 || move === 5 ? 1.2 : 0.8;
    const home = c.degree === 0 ? 1 + 0.6 * Math.max(0, awayFromTonic - 1) : 1;
    return c.weight * affinity * home;
  });
  return choices[pickWeighted(weights, u)]!.degree;
}

/** How long a chord lasts, in beats: 8, 12 or 16. */
export function chordBeats(u: number): number {
  return u < 0.45 ? 8 : u < 0.8 ? 12 : 16;
}

export type ToneRole = 'root' | 'third' | 'fifth' | 'colour';

export interface ChordTone {
  /** Semitones above the chord root, 0..11. */
  readonly interval: number;
  readonly weight: number;
  readonly role: ToneRole;
}

/**
 * The notes that belong over a chord: its triad, plus whichever of the second, fourth, sixth
 * and seventh above the root sit a whole tone or more from every triad note and form no
 * tritone with one. For a major triad that leaves the major pentatonic on its root, for a
 * minor triad the minor pentatonic: nothing drawn from this set can sound wrong.
 */
export function chordTones(mode: ModeName, degree: number): ChordTone[] {
  const root = degreeSemitone(mode, degree);
  const above = (steps: number): number => mod(degreeSemitone(mode, degree + steps) - root, 12);
  const tones: ChordTone[] = [
    { interval: 0, weight: 1, role: 'root' },
    { interval: above(2), weight: 0.9, role: 'third' },
    { interval: above(4), weight: 0.85, role: 'fifth' },
  ];
  const triad = tones.map((t) => t.interval);
  for (const [steps, weight] of [[1, 0.42], [3, 0.36], [5, 0.34], [6, 0.34]] as const) {
    const interval = above(steps);
    const clash = triad.some((t) => {
      const up = mod(interval - t, 12);
      return up === 0 || up === 1 || up === 6 || up === 11;
    });
    if (!clash) tones.push({ interval, weight, role: 'colour' });
  }
  return tones;
}

export interface LadderNote {
  readonly midi: number;
  readonly weight: number;
  readonly role: ToneRole;
}

/** Every note of a chord's set between two MIDI notes (inclusive), low to high. */
export function chordLadder(key: Key, degree: number, low: number, high: number, colours = true): LadderNote[] {
  const root = key.tonic + degreeSemitone(key.mode, degree);
  const tones = chordTones(key.mode, degree).filter((t) => colours || t.role !== 'colour');
  const out: LadderNote[] = [];
  for (let midi = Math.ceil(low); midi <= Math.floor(high); midi++) {
    const tone = tones.find((t) => t.interval === mod(midi - root, 12));
    if (tone) out.push({ midi, weight: tone.weight, role: tone.role });
  }
  return out;
}

const fold = (midi: number, low: number): number => low + mod(midi - low, 12);

/**
 * The pad's voicing of a chord, low to high: the root in the bass (within an octave above
 * `floor`), the fifth over it, the third a tenth up, and, once the piece has filled in, one
 * colour note on top: the ninth of a major chord, the seventh of a minor one.
 */
export function padVoicing(key: Key, degree: number, rich: boolean, floor = 38): number[] {
  const tones = chordTones(key.mode, degree);
  const bass = fold(key.tonic + degreeSemitone(key.mode, degree), floor);
  const notes = [bass, bass + tones[2]!.interval, bass + 12 + tones[1]!.interval];
  const colours = tones.filter((t) => t.role === 'colour');
  const colour = colours.find((t) => t.interval === 2) ?? colours.find((t) => t.interval === 10) ?? colours[0];
  if (rich && colour) notes.push(fold(bass + colour.interval, bass + 17));
  return notes;
}

/** The lowest note the pad's bass may take: light palettes sit a little higher. */
export const padFloor = (light: number): number => 36 + Math.round(4 * clamp01(light));

/** Quieter as notes rise, a little stronger in the bass: keeps the register even to the ear. */
export const pitchGain = (midi: number): number => clamp(1 + (64 - midi) * 0.02, 0.55, 1.5);

// ---------------------------------------------------------------------------------------------
// The palette chooses the key

export interface PaletteCharacter {
  /** -1 (all cool, vivid) .. +1 (all warm, vivid); greys sit at 0. */
  readonly warmth: number;
  readonly light: number;
  readonly chroma: number;
}

export const NEUTRAL_PALETTE: PaletteCharacter = { warmth: 0, light: 0.5, chroma: 0.5 };

/** Sanitised copy of an ink tone: every field a finite number in range. */
export function cleanInk(ink: Partial<InkTone> | null | undefined): InkTone {
  return {
    index: clamp(Math.round(num(ink?.index, 0)), 0, 15),
    hue: mod(num(ink?.hue, 0), 1),
    light: clamp01(num(ink?.light, 0.5)),
    chroma: clamp01(num(ink?.chroma, 0.5)),
  };
}

export function paletteCharacter(inks: readonly InkTone[]): PaletteCharacter {
  if (inks.length === 0) return NEUTRAL_PALETTE;
  let warmth = 0;
  let light = 0;
  let chroma = 0;
  for (const raw of inks) {
    const ink = cleanInk(raw);
    // Orange is the warm pole and its opposite the cool pole. 0.12 sits between where orange
    // falls on an HSL wheel (0.08) and on an OKLCH one (0.16), so either kind of hue reads right.
    warmth += ink.chroma * Math.cos(2 * Math.PI * (ink.hue - 0.12));
    light += ink.light;
    chroma += ink.chroma;
  }
  const n = inks.length;
  return { warmth: clamp(warmth / n, -1, 1), light: light / n, chroma: chroma / n };
}

/** Warm palettes lean to the major-sided modes, cool ones to the minor-sided. */
export function chooseMode(warmth: number, u: number): ModeName {
  const table: readonly (readonly [ModeName, number])[] =
    warmth > 0.18
      ? [['mixolydian', 0.4], ['ionian', 0.35], ['lydian', 0.25]]
      : warmth < -0.18
        ? [['dorian', 0.55], ['aeolian', 0.45]]
        : [['dorian', 0.35], ['mixolydian', 0.3], ['ionian', 0.2], ['aeolian', 0.15]];
  return table[pickWeighted(table.map((row) => row[1]), u)]![0];
}

/**
 * The tonic for the next piece, as a bass-register MIDI note. The first key is free; later
 * ones are near neighbours of the last (a fourth or fifth away most often). Light palettes
 * sit a little higher.
 */
export function chooseTonic(previous: number | null, light: number, u: number): number {
  let pc: number;
  if (previous === null) {
    const first = [0, 2, 3, 5, 7, 9, 10];
    pc = first[pickWeighted(first.map(() => 1), u)]!;
  } else {
    const moves = [7, 5, 2, 10, 3, 9];
    pc = mod(previous + moves[pickWeighted([3, 3, 1.5, 1.5, 1, 1], u)]!, 12);
  }
  const base = Math.round(lerp(41, 46, clamp01(light)));
  return fold(pc, base);
}

/** Beats per minute for a piece: 60 to 72. */
export const chooseTempo = (u: number): number => 60 + 12 * clamp01(u);

// ---------------------------------------------------------------------------------------------
// Ink and position to pitch

/** MIDI ranges for a drop's note: dark inks low, light inks high. */
export const DROP_BANDS = [[48, 59], [60, 71], [72, 83]] as const;

export function inkBand(light: number): 0 | 1 | 2 {
  return light < 0.36 ? 0 : light < 0.68 ? 1 : 2;
}

/**
 * Where an ink points on the wheel of chord notes, 0..1. A marbling palette is often a few
 * neighbouring hues, which read literally would all point at the same note. So the hue is read
 * against the palette: the palette's hues, in their order round the colour wheel, are spread
 * evenly over the notes, and an ink points where the palette hue nearest it does. With no
 * palette to go by (fewer than two hues) the hue is taken as it is.
 */
export function hueLean(hue: number, palette: readonly number[]): number {
  const h = mod(num(hue, 0), 1);
  const hues = [...new Set(palette.filter((p) => Number.isFinite(p)).map((p) => mod(p, 1)))].sort((a, b) => a - b);
  const n = hues.length;
  if (n < 2) return h;
  // Count from just after the widest gap, so that the order along the palette is kept.
  let first = 0;
  let widest = -1;
  for (let i = 0; i < n; i++) {
    const gap = (i + 1 < n ? hues[i + 1]! : hues[0]! + 1) - hues[i]!;
    if (gap > widest) {
      widest = gap;
      first = (i + 1) % n;
    }
  }
  let rank = 0;
  let nearest = 2;
  for (let i = 0; i < n; i++) {
    let d = Math.abs(h - hues[(first + i) % n]!);
    if (d > 0.5) d = 1 - d;
    if (d < nearest) {
      nearest = d;
      rank = i;
    }
  }
  return (rank + 0.5) / n;
}

/**
 * Lean a choice among `base.length` notes towards the one a hue points at: the notes sit
 * round the colour wheel, and those near the ink's hue weigh most.
 */
export function hueWeights(base: readonly number[], hue: number): number[] {
  const n = base.length;
  const pos = mod(hue, 1) * n;
  return base.map((w, k) => {
    let d = Math.abs(k + 0.5 - pos);
    if (d > n / 2) d = n - d;
    return w * (0.1 + Math.exp(-0.5 * (d / 0.6) ** 2));
  });
}

/** 0 for the smallest drop the bench makes (0.005 tray units), 1 for the largest (0.2). */
export const radiusNorm = (r: number): number => clamp01(Math.log(Math.max(r, 1e-4) / 0.005) / Math.log(40));
export const dropVelocity = (r: number): number => 0.32 + 0.6 * radiusNorm(r);
/** Seconds a drop's note rings: bigger drops and lower notes last longer. */
export const dropLength = (r: number, midi: number): number => (0.9 + 2.3 * radiusNorm(r)) * clamp(1 + (60 - midi) * 0.015, 0.75, 1.3);

/** How many notes a sprinkle of `count` droplets scatters: 1 to 6. */
export const scatterCount = (count: number): number => (count < 1 ? 0 : clamp(Math.round(1 + 0.75 * Math.log2(count)), 1, 6));

/** Index into a ladder of `length` notes for a position 0..1. */
export const ladderIndex = (position: number, length: number): number => (length <= 0 ? -1 : clamp(Math.floor(clamp01(position) * length), 0, length - 1));

/** A comb's place on its ladder: up and to the right is higher. */
export const strumPosition = (x: number, y: number): number => clamp01((x + (1 - y)) / 2);
/** A stylus's place on its ladder: the top of the tray is the top of the range. */
export const stylusPosition = (y: number): number => clamp01(1 - y);

/** How many notes roll when a rake or comb first bites: 3 to 6, more tines more notes. */
export const rollCount = (tines: number): number => clamp(2 + Math.floor(Math.log2(Math.max(2, tines))), 3, 6);

export interface FigureNote {
  readonly midi: number;
  /** When the note falls, in sixteenths after the figure starts. */
  readonly step: number;
  readonly velocity: number;
  readonly length: number;
  readonly bell: boolean;
}

/**
 * The reward when the print is shown: the tonic triad climbing from the fifth below, landing
 * a breath late on the tonic an octave up with its third, a low tonic underneath and one high
 * bell on top.
 */
export function revealFigure(key: Key): FigureNote[] {
  const triad = chordLadder(key, 0, 48, 96, false);
  const home = Math.max(0, triad.findIndex((n) => n.role === 'root' && n.midi >= 57));
  const at = (i: number): number => triad[clamp(home + i, 0, triad.length - 1)]!.midi;
  const top = at(3);
  return [
    { midi: at(-1), step: 0, velocity: 0.4, length: 1.5, bell: false },
    { midi: at(0), step: 2, velocity: 0.46, length: 1.6, bell: false },
    { midi: at(1), step: 4, velocity: 0.52, length: 1.7, bell: false },
    { midi: at(2), step: 6, velocity: 0.58, length: 1.9, bell: false },
    { midi: key.tonic < 46 ? key.tonic + 12 : key.tonic, step: 8.5, velocity: 0.55, length: 4.2, bell: false },
    { midi: top, step: 8.5, velocity: 0.7, length: 3.8, bell: false },
    { midi: at(4), step: 8.7, velocity: 0.42, length: 3.2, bell: false },
    { midi: Math.min(top + 12, 93), step: 9, velocity: 0.22, length: 2.4, bell: true },
  ];
}

// ---------------------------------------------------------------------------------------------
// Time: the loose grid

/**
 * Nudge an action at `now` onto a grid of spacing `step` that passes through `anchor`. If the
 * last grid line went by no more than `tolerance` of a step ago the action sounds at once (a
 * touch late, as a hand would be); otherwise it waits for the next line. Never before `now`.
 */
export function quantizeLoose(now: number, anchor: number, step: number, tolerance: number): number {
  if (!(step > 0)) return now;
  const pos = (now - anchor) / step;
  const k = Math.floor(pos + 1e-9);
  if (pos - k <= tolerance) return now;
  return Math.max(now, anchor + (k + 1) * step);
}

/** Which grid line a time belongs to, counted from the anchor. */
export const gridSlot = (time: number, anchor: number, step: number): number => (step > 0 ? Math.round((time - anchor) / step) : 0);

/** A little human error: up to `amount` seconds either way, never before `now`. */
export const humanize = (time: number, now: number, u: number, amount: number): number => Math.max(now, time + (u * 2 - 1) * amount);

// ---------------------------------------------------------------------------------------------
// How busy the score is

export interface Activity {
  /** How much has been done to this piece since the bath was last clear, 0..1. */
  readonly fill: number;
  /** How much is happening lately, 0..1; it drains away by itself. */
  readonly energy: number;
}

export const QUIET: Activity = { fill: 0, energy: 0 };

const ACTIVITY = {
  drop: { fill: 0.05, energy: 0.16 },
  sprinkle: { fill: 0.07, energy: 0.2 },
  /** Per tray unit of travel. */
  stroke: { fill: 0.06, energy: 0.22 },
  swirl: { fill: 0.05, energy: 0.18 },
} as const;

export type ActivityKind = keyof typeof ACTIVITY;

export function addActivity(a: Activity, kind: ActivityKind, amount = 1): Activity {
  const k = Math.max(0, num(amount, 0));
  return { fill: clamp01(a.fill + ACTIVITY[kind].fill * k), energy: clamp01(a.energy + ACTIVITY[kind].energy * k) };
}

/** Energy drains with a time constant of 14 seconds; what is on the bath stays there. */
export function decayActivity(a: Activity, dt: number): Activity {
  return { fill: a.fill, energy: a.energy * Math.exp(-Math.max(0, dt) / 14) };
}

/**
 * 0 (a bare or long-untouched bath: the pad and a rare note) .. 1 (busy). Recent work counts
 * most; a full bath keeps a little going, fading as the visitor stays away.
 */
export function density(a: Activity, idleSeconds: number): number {
  return clamp01(0.6 * a.energy + 0.4 * a.fill * Math.exp(-Math.max(0, idleSeconds) / 45));
}

/** How strongly each sixteenth of a four-beat bar attracts a note. */
export const METRIC = [1, 0.08, 0.4, 0.08, 0.75, 0.08, 0.4, 0.12, 0.9, 0.08, 0.4, 0.08, 0.75, 0.08, 0.45, 0.15] as const;

/**
 * Chance that the score plays a note of its own on a given sixteenth. `since` is how many
 * sixteenths have gone by with no note at all: the longer the silence, the likelier the next
 * note, so that "an occasional note" on a bare bath does not turn into a minute of none.
 */
export function stepProbability(stepInBar: number, d: number, since = 0): number {
  const overdue = Math.min(12, 1 + (Math.max(0, since) / 40) ** 2);
  return clamp(METRIC[mod(Math.round(stepInBar), 16)]! * (0.04 + 0.4 * clamp01(d)) * overdue, 0, 0.9);
}

/** The score's own melody wanders by step along a ladder and drifts back towards the middle. */
export function melodyStep(index: number, length: number, u: number): number {
  if (length <= 1) return 0;
  const lean = clamp(index / (length - 1) - 0.5, -0.5, 0.5);
  const weights = [0.14 * (1 + 1.6 * lean), 0.32 * (1 + 1.6 * lean), 0.06, 0.32 * (1 - 1.6 * lean), 0.16 * (1 - 1.6 * lean)];
  let next = index + ([-2, -1, 0, 1, 2] as const)[pickWeighted(weights, u)]!;
  if (next < 0) next = -next;
  if (next > length - 1) next = 2 * (length - 1) - next;
  return clamp(next, 0, length - 1);
}

// ---------------------------------------------------------------------------------------------
// Foley mappings

/** Stereo position for a tray x: the tray spans three quarters of the stereo field. */
export const panFor = (x: number): number => clamp((x - 0.5) * 1.5, -0.75, 0.75);

/** How a tool's speed (tray units a second) is felt: 0 at rest, half at 0.5, towards 1. */
export const speedCurve = (speed: number): number => {
  const s = Math.max(0, speed);
  return s / (s + 0.5);
};

export interface DropSound {
  /** Starting pitch of the bubble in hertz: big drops are low. */
  readonly freq: number;
  /** The pitch ends this many times higher than it started. */
  readonly rise: number;
  /** Seconds the bubble rings. */
  readonly length: number;
  /** Relative loudness, 0.25..1. */
  readonly level: number;
}

/** A drop as a Minnaert-style bubble: pitch falls and length grows with the radius. */
export function dropFoley(r: number): DropSound {
  const rn = radiusNorm(r);
  return { freq: 2400 * 2 ** (-2.3 * rn), rise: 1.25 + 0.5 * rn, length: 0.045 + 0.13 * rn, level: 0.25 + 0.75 * rn ** 0.8 };
}

export interface SprinklePlan {
  /** Droplets actually rendered. */
  readonly grains: number;
  /** Level of each rendered droplet. */
  readonly gain: number;
  /** 0..1: how much fine hiss stands in for the droplets that were thinned out. */
  readonly bed: number;
  /** Seconds the droplets fall over. */
  readonly seconds: number;
}

/**
 * Thin a sprinkle: up to 24 droplets are all rendered, beyond that their number grows only
 * with the logarithm of the count (200 droplets become 48, never more than 64), each a little
 * quieter past a dozen (so 200 droplets are a few decibels above 12, not twelve), and a faint
 * hiss carries the rest.
 */
export function sprinklePlan(count: number, spread: number): SprinklePlan {
  const n = Math.floor(num(count, 0));
  const seconds = clamp(num(spread, 0.3), 0.04, 2.5);
  if (n < 1) return { grains: 0, gain: 0, bed: 0, seconds };
  const grains = n <= 24 ? n : Math.min(64, Math.round(24 + 8 * Math.log2(n / 24)));
  return { grains, gain: Math.min(1, (grains / 12) ** -0.21), bed: n <= 24 ? 0 : clamp01(Math.log2(n / 24) / 4), seconds };
}

export interface StrokeSound {
  /** Relative level of the parted-water hiss, 0 when the tool is still. */
  readonly level: number;
  /** Centre of the hiss in hertz: faster is brighter. */
  readonly centre: number;
  /** Filter Q: many tines is a wider, fuller band. */
  readonly q: number;
  /** Relative level of the low gurgle. */
  readonly gurgle: number;
  /** Cutoff in hertz of the low-pass over the whole sound: it opens with speed, and never far. */
  readonly soften: number;
}

export function strokeFoley(speed: number, tines: number): StrokeSound {
  const sc = speedCurve(speed);
  const tn = clamp01(Math.log2(Math.max(1, tines)) / 6);
  return {
    level: sc ** 1.3 * (0.55 + 0.3 * tn),
    centre: 420 + 2100 * sc * (1 - 0.25 * tn),
    q: 1.6 - 1.0 * tn,
    gurgle: sc * (0.5 + 0.5 * tn),
    soften: 900 + 3300 * sc * (1 - 0.2 * tn),
  };
}
