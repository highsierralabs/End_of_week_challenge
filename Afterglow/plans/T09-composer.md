---
id: T09
title: Composer
status: done
owner: Astra
owns:
  - src/composer/
  - tests/composer/
depends: [T00]
updated: 2026-12-04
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

- [x] rng, theory helpers, styles
- [x] progression
- [x] drums
- [x] bass
- [x] chords, pad, arp
- [x] lead
- [x] song sketch
- [x] vary, titles
- [x] tests green, printouts read

## Decision log

- Each player forks a label from the original seed. The kick family is the one shared rhythmic decision, so bass attacks still meet the kick when either player changes its ornaments.
- Chord colours must fit the requested scale. When a pentatonic degree has no representable triad, the progression uses the next degree that has one. Empty editor harmony gets the tonic.
- Keyboard inversions minimize voice travel with the outer voices aligned when chord size changes. The pad also considers an open spacing and gives extra weight to a smooth top line.
- The lead repeats a two-bar call and answer, harmonizes its accents against the current chord, changes register in the second four bars, and leaves the first half of the break open for the pad.
- Variations edit the incoming notes by onset group so that a hand-written chord keeps its shared attack. Greater amounts affect more groups, while root anchors and monophonic releases are preserved.
- The default sketch is 64 bars. Requested lengths fit whole musical phrases between the three bars needed for an intro and a reprise and the contract maximum of 512. Sixteen-bar sections use two passes of an eight-bar clip. Every chorus reuses its note arrays.
- Read the seed-1986 eight-bar arrangements and full-ensemble studies for all five styles. The first reading led to real octave bounces at register limits, pickups aimed at the next sounding bass root, fewer dreamwave attacks, and two distinct fill endings. The second reading led to a two-bar chorus reaching a second harmony and a break that quotes only the answering phrase.
- The final score shows E2/E3 on the outrun offbeats, two long attacks per dreamwave call, E2/F2 against the darksynth Phrygian change, Em7 to A in the short nightdrive chorus, and an arcade half-bar turnaround to D-sharp diminished. Review covered written timing, pitch, articulation and instrumentation. The audio mix belongs to T13.
- To print the scores again, run `npx vitest run tests/composer/print.test.ts --pool=threads --configLoader native --reporter=verbose --silent=false --no-color`.
- The plain `npm run check:task -- T09` passed with 265 tests across two files, including 50 seeds in every style. TypeScript and ESLint reported zero T09 diagnostics.

## Revision 2 (2026-12-03): a deeper composer

Recorded by the orchestrator. The composer is the thinnest part of the build (about 670 lines),
and it is what a visitor's "New song" and, soon, "Write this part" will be judged by. The demo
builder (plans/T13-demos.md) reported that the sketches' intro and break assignments varied so
little across styles and seeds that every one of the six demos needed an entrance or a
transition arranged by hand.

Deepen it without changing its interface (`src/composer/index.ts`: every export keeps its name
and signature; new options are optional and additive) or its guarantees (seeded and repeatable,
in key, registers per role, pure):

- **Arrangement** (`composeSong`): several distinct section plans per style, chosen by the seed:
  intros that differ in kind (an arpeggio alone, bass and drums, a pad swell, the hook stated
  bare), builds that add roles or density bar by bar, breaks that differ (drums out, bass out,
  half-time, pad and lead only), a last chorus that is fuller than the first, outros that take
  roles away. Across seeds a style must produce visibly different shapes.
- **Drums**: more pattern families per style (half-time, tom grooves, sixteenth hats with
  open-hat lifts, layered claps), A and B variations inside a section, ghost notes, and fills of
  several kinds (snare roll, tom run, a stop, a crash on the downbeat that follows).
- **Bass**: more behaviours (syncopated octaves, sustained notes with pickups, approach runs
  into a change, answering the kick), chosen by style and section.
- **Lead**: motif development that reads as written: a motif stated, repeated, varied by
  sequence or by rhythm, and answered; phrases that end on stable tones; a register arc over a
  section; rests.
- **Chords, pads, arpeggio sources**: comping rhythms by style, voicings that keep the top line
  smooth, pads whose top note moves.
- **Progressions**: a larger pool per style, with eight-bar progressions and turnarounds, and
  the borrowed chords the genre uses.
- **`varyPart`**: variations that keep a part recognisable (the same motif, the same groove).

Checks: every existing test in `tests/composer/` still passes with no assertion weakened. New
tests for variety, per style over 50 seeds: at least four distinct section-activity layouts; at
least three distinct intro kinds and two break kinds; drum patterns of main sections fall into
at least three families; fills of at least three kinds; leads whose second phrase is a
variation of the first (shares rhythm or contour) in at least 70% of seeds. The printed scores
(one per style) reviewed by reading, as before, and two contrasting seeds per style printed
side by side to show the difference. The callers must still work: `tests/demos` (ordinary) and
`tests/app` pass unchanged; report any that fail rather than editing them.

Progress:

- [x] Arrangement plans and section entrances, builds, returns and exits.
- [x] Drum families, fills, bass behaviours and pickups.
- [x] Lead development, comping, pad top lines, arp voicings and progressions.
- [x] Recognisable variations on generated and hand-edited material.
- [x] Variety tests green. Read the five eight-bar scores and five side-by-side pairs.
- [x] App, compose UI and new-song caller tests pass.
- [ ] Six historical demo reconstruction tests need T13 integration. Details below.

### Revision 2 decision log

- Each style draws from four full-length forms with style-weighted entrances. Named choruses reuse the same section. The separately named final chorus retains every sounding part and its harmony by reference, adding the arp or pad held back at the first refrain. The three-bar minimum fits an intro and two identical choruses.
- The existing intro check reserves the lead track and the break check reserves the kit. A bare intro hook therefore plays on the keys or chords track. A drumless break can keep the bass, expose the arp or leave only pad and answering lead. Some forms also have a bass-free half-time section with a single snare accent on beat three.
- Kick and bass read the same groove. A half-time main pattern keeps quiet backbeats on two and four. A fill keeps the low tom and crash required by the existing tests, with a crescendo, descending toms or a unison stop defining its ending. A crash marks the returning chorus downbeat.
- Five cycles per style include two eight-bar paths. The optional `borrowedChords: true` on progression and sketch generation enables parallel-mode mixture at the turnaround. Defaults honour the strictly diatonic assertions in both the composer and demo score tests. No assertion was weakened.
- Lead calls share their attacks with the second phrase. A moved pickup, register shift and shorter answering figure develop the motif. Vary applies the same inflection at the same position in a two-bar cell and selects one position even in sparse clips. It fits positive-amount edits to the current role and harmony. Amount zero copies the incoming performance exactly.
- The first paired reading exposed a busy octave figure in dreamwave and a pad that could keep its top note through an entire pedal. The revised dreamwave bass can sustain through the half bar. The pad fans its first chord on a swell entrance and gives the upper voice a four-bar rise or fall. The arp retains the exact style settings expected by Write. It gets its variation from the held pitches and spacing.
- Read seed 1986 beside seed 0 for outrun, dreamwave, darksynth and nightdrive, and beside seed 6 for arcade. Each pair has a different entrance and drum orchestration. The outrun pair contrasts a bare keys-range hook with a kit and octave bass. The dreamwave pair contrasts two 45-tick bass notes under a layered clap with a fifth tucked between the bass anchors. These are score readings. No listening comparison was made.

The variety test reads emitted notes for seeds 0 through 49. A layout is the ordered sequence of sounding role sets, ignoring titles, lengths, pitches and velocities. Intro and break counts use role sets alone. The lead must share at least 70% of its four-bar onsets across phrases and actually differ in pitch, duration or timing. Each counted seed passes on both the generated progression and a held tonic.

| Style | Layouts | Intro kinds | Break kinds | Main drum families | Fill kinds | Related leads |
|---|---:|---:|---:|---:|---:|---:|
| Outrun | 42 | 3 | 3 | 3 | 3 | 50/50 |
| Dreamwave | 46 | 3 | 3 | 3 | 3 | 49/50 |
| Darksynth | 43 | 3 | 3 | 3 | 3 | 50/50 |
| Nightdrive | 47 | 3 | 3 | 3 | 3 | 50/50 |
| Arcade | 45 | 3 | 3 | 3 | 3 | 50/50 |

The T09 gate passed 278 tests in three files with clean lint and zero TypeScript diagnostics. The unchanged caller suite passed 120 of 126. Five archived scores differed at `tests/demos/scores.test.ts:72`, which compares an editorial rebuild from the current composer with a historical master. For Kiln steps, `tests/demos/arrangements.ts:35` copies all eight verse downbeats into a four-bar intro, so the builder rejects the overhanging notes before comparison. A separate check opened, repaired, encoded and decoded all six stored masters with exact equality. Reproducing their historical editorial inputs needs a versioned source score or the original generator in T13. No contract change is required.

## Revision 3 (2026-12-04): intros that build

### Progress

- [x] Reproduce the Arcade mastering failure and identify the sounding entrance.
- [x] Arrange the intro and check the rendered contrast over ten seeds per style.
- [x] Run the composer gate, its callers and the original mastering suite.

### Decision log

- Arcade seed 7 chose the eight-bar drums-and-bass pulse. Its intro already had only five drum hits and two bass attacks per bar, but both players started together and kept chorus-strength accents. The opening kick was velocity 119 and the bass was 110. The master measured −19.38 dBFS in the intro and −18.01 dBFS in the final chorus.
- Stage the pulse after the parts are written. Kick and closed hat establish the beat, then bass and backbeat enter halfway through. Both parts grow from 65% toward 90% of their written velocities, preserving the original accents. This applies wherever a style draws the pulse entrance.
- Use continuous 48 kHz stereo renders of full new songs. The seed-7 failure showed why counting onsets misses the weight of the bass and kit. Seeds 1 through 10 include the default and all three available entrances in every style.

The original mastering suite went from 10/11 to 11/11. Arcade's intro fell to −23.24 dBFS against the same −18.01 dBFS final chorus. The ordinary T09 gate passed 278/278 with zero TypeScript diagnostics and clean lint. The demo, compose UI and app suites passed 128/128.

The slow T09 gate passed all 50 full-song renders in 523.73 seconds. The table gives the smallest difference between intro and loudest section in each style.

| Style | Passed | Minimum contrast | Seed |
|---|---:|---:|---:|
| Outrun | 10/10 | 7.23 dB | 10 |
| Dreamwave | 10/10 | 11.54 dB | 2 |
| Darksynth | 10/10 | 5.77 dB | 1 |
| Nightdrive | 10/10 | 7.70 dB | 2 |
| Arcade | 10/10 | 4.28 dB | 4 |
