---
id: T09
title: Composer
status: in-progress
owner: Astra
owns:
  - src/composer/
  - tests/composer/
depends: [T00]
updated: 2026-12-03
---

# T09 Composer

## Goal

Write music a visitor is glad to have: pure functions from a seed, a style, a key and a chord
progression to notes (architecture §6). The studio uses it to start a new song, to write one
part again and to vary a part; the demo songs (T13) start from it. A visitor with no training
should get something that sounds like a deliberate 1980s-style synth track, not like random
notes in a scale. This is the most musical task in the build: spend your effort on what makes a
part sound written (repetition with variation, strong beats on chord tones, a motif that returns,
a bass that locks to the kick, fills that announce a change, sections that build).

All output is original. Do not encode any existing song's melody, riff or bass line. The common
vocabulary of the genre (four-on-the-floor kicks, backbeat snares, eighth-note octave basses,
progressions such as i-VI-III-VII) is free to use.

## Approach

- A seeded generator of your own in `rng.ts` (small, same algorithm as you like; do not import
  `src/dsp/core`, which may not exist yet) with `fork(label: string)` so each part has its own
  stream and changing one part does not change the others.
- **Styles** as data (`styles.ts`), at least five, named with plain genre words, for example
  `outrun` (driving, 108 to 124 bpm), `dreamwave` (slow, lush, 80 to 96), `darksynth` (heavy,
  minor and phrygian, 96 to 112), `nightdrive` (mid-tempo, moody, 96 to 110), `arcade`
  (bright, major, fast arpeggios, 120 to 138). A style gives tempo range, swing, likely scales,
  a pool of progressions as scale degrees with qualities and harmonic rhythm, drum-pattern
  families, bass behaviours, arpeggio settings, lead density and register, and which roles it uses.
- **Progression**: `composeProgression(opts): ChordEvent[]` picks from the style's pool, in the
  key, for a section of 4, 8 or 16 bars (4-bar loops repeated with a turnaround in the last bar
  some of the time). Chord qualities come from the scale; sevenths, sus and add9 colour by style.
- **Drums**: kick, snare or clap, hats with accents and the odd open hat, toms and crash for
  fills; intensity 0..1 thins or thickens; `fill: true` writes a fill in the last bar (or half
  bar); velocities are musical (accents at 110 and above, ghost notes around 50 to 70).
- **Bass**: follows chord roots; behaviours by style (steady eighths, octave bounce, off-beat
  sixteenths, long notes with pickups); approach notes into the next chord; mono (no overlaps);
  register about MIDI 28 to 52.
- **Chords**: voiced within about MIDI 52 to 76 with smooth voice leading (nearest inversion
  to the previous chord); rhythms by style (held, stabs, off-beat pulses).
- **Arp source**: held chord tones for a track whose arpeggiator is on (the engine makes the
  run), plus the `ArpSettings` to use.
- **Pad**: long, wide, quiet versions of the chords, top notes moving by step.
- **Lead**: a 1- or 2-bar motif built on chord tones on strong beats with passing and neighbour
  tones between, repeated and varied across the section (AABA or AA'BA'' shapes), with rests so
  it breathes, ending on a stable tone; mono; register about MIDI 60 to 88; in the key.
- **Song sketch**: `composeSong(opts): SongSketch` makes a whole arrangement: title, bpm, swing,
  key, roles, and sections such as intro, verse, build, chorus, break, chorus, outro, each with
  its bars, chords, energy and the notes for each role (or none: an intro has no lead, a break
  drops the drums). Parts recur: every chorus uses the same lead and progression, and a section
  that repeats shares its notes by reference so T13 can share clips. Fills come before changes.
- **Variation**: `varyPart(role, notes, opts): Note[]` changes a part a little or a lot
  (`amount` 0..1) while keeping its character, in key and against the chords.

## Interfaces (`src/composer/index.ts`)

```ts
export type StyleId = 'outrun' | 'dreamwave' | 'darksynth' | 'nightdrive' | 'arcade'; // add more if you like
export const STYLES: Record<StyleId, StyleInfo>;   // StyleInfo has at least { id, label, blurb, bpm: [lo, hi] }
export interface PartContext { seed: number; style: StyleId; key: SongKey; chords: ChordEvent[]; bars: number; energy: number /* 0..1 */; }
export function composeProgression(opts: { seed: number; style: StyleId; key: SongKey; bars: number }): ChordEvent[];
export function composeDrums(ctx: PartContext & { fill?: boolean }): Note[];   // pitches are DRUM_LANES indices
export function composeBass(ctx: PartContext): Note[];
export function composeChords(ctx: PartContext): Note[];
export function composeArp(ctx: PartContext): { notes: Note[]; arp: ArpSettings };
export function composePad(ctx: PartContext): Note[];
export function composeLead(ctx: PartContext & { motifSeed?: number }): Note[];
export function composePart(role: TrackRole, ctx: PartContext): Note[];      // dispatch by role
export function varyPart(role: TrackRole, notes: Note[], ctx: PartContext & { amount: number }): Note[];
export interface SketchSection { name: string; bars: number; energy: number; chords: ChordEvent[]; parts: Partial<Record<TrackRole, Note[]>>; }
export interface SongSketch { title: string; style: StyleId; bpm: number; swing: number; key: SongKey; roles: TrackRole[]; arp: Partial<Record<TrackRole, ArpSettings>>; sections: SketchSection[]; }
export function composeSong(opts: { seed: number; style: StyleId; key?: SongKey; bpm?: number; bars?: number /* rough total */ }): SongSketch;
export function suggestTitle(seed: number, style: StyleId): string;   // two or three evocative words, original, no real names
```

Notes returned for a part of `bars` bars lie in `0 <= t < bars * 96`, sorted by `t`.

## Checks (tests under `tests/composer/`)

For every style and 50 seeds each:

- Determinism: same options, same output (deep equal); a different seed changes the output; changing the seed of one part does not change another part.
- Every melodic pitch is in the key or is a tone of the chord under it; on beats 1 and 3 the bass plays the chord root or fifth at least 80% of the time; leads land on chord tones on strong beats at least 70% of the time.
- Ranges per role as stated above; bass and lead never overlap themselves; velocities 1..127; `t`, `d` integers; notes inside the part; sorted.
- Drums: a kick on beat 1 of every bar except in fills and breaks; backbeat present when energy is at least 0.4; density rises with energy; a fill changes the last bar only.
- Chords: 3 to 5 voices, consecutive chords share or move by at most a few semitones per voice on average (voice leading), no voice crossing below the bass register.
- Lead: at least 15% of each 4 bars is rest; the motif recurs (bars 1 and 3 of a 4-bar phrase share at least half their rhythm).
- `composeSong`: total length within 25% of the request, the first section is sparser than the densest, at least one section repeats, repeated sections share note arrays by reference, every section's chords cover it exactly with no gaps or overlaps.
- `varyPart` with amount 0 returns equal notes; with amount 1 changes at least 30% of them and stays in key.
- `suggestTitle` gives varied titles of 1 to 3 words from 100 seeds.

Also write `tests/composer/print.test.ts` (or a function used by one) that prints one 8-bar
sketch per style as text (a tiny piano-roll or note names per bar), so a reviewer can read what
the composer writes without hearing it. Read those printouts yourself and revise until each part
looks like music you would be content to hear.

`npm run check:task -- T09` passes.

## Progress

- [ ] rng, theory helpers, styles
- [ ] progression
- [ ] drums
- [ ] bass
- [ ] chords, pad, arp
- [ ] lead
- [ ] song sketch
- [ ] vary, titles
- [ ] tests green, printouts read

## Decision log
