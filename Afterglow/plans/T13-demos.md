---
id: T13
title: Demo songs and the new-song builder
status: planned
owner: Astra
owns:
  - src/demos/
  - tests/demos/
depends: [T00, T06, T08, T09, T12]
updated: 2026-12-03
---

# T13 Demo songs and the new-song builder

## Goal

What a visitor hears first. Two things (architecture §6):

1. **The builder**: `buildSong(sketch: SongSketch, opts?): Song` turns a composer sketch (T09)
   into a complete, mixed `Song`: tracks with presets (T12), clips shared between sections that
   repeat, mixer settings, sends, pump, rack settings, a scene and palette. And
   `newSong(opts: { seed: number; style: StyleId; key?: SongKey; bpm?: number }): Song` =
   `buildSong(composeSong(opts))`. The studio's "New song" uses this.
2. **The demo songs**: at least six finished, original songs, each a different style, tempo, key
   and mood, each 1.5 to 3 minutes long with a real arrangement (intro, build, main section,
   break, return, outro), which a visitor opens, plays and takes apart.

Nobody building this can hear it. The songs are therefore made by a composer that follows known
musical practice, then **rendered through the real engine and measured**, and revised until the
measurements say the mix is balanced.

## Approach

- **Builder.** For each role in the sketch choose a preset by style (a table: for `outrun` the
  bass is a plucky bass, the lead a singing saw, and so on, with a few alternatives picked by the
  seed), set `kind` from the preset, `arp` from the sketch, and a mix by role and style: levels
  that put kick and bass forward, chords and pads behind, lead on top; pan (bass and kick centre,
  arp and chords a little apart); sends (lead to delay, pads and snare-heavy kits to reverb,
  chords to chorus); pump on bass, chords and pads. Rack settings by style from `FX_PRESETS`.
  Sections that share note arrays by reference in the sketch share one clip. Clip lengths are the
  smallest of 1, 2, 4, 8 bars that holds the part's period. Names: sections from the sketch,
  clips "A", "B", "Fill". The result passes `repairSong` unchanged.
- **Auto-mix by measurement** (`mixdown.ts`, pure, usable in tests and by the studio later):
  render each track alone for the loudest section through the engine (`renderSong` with the
  others muted), measure RMS and peak, and set gains so the tracks meet per-role targets
  relative to the kick (for example bass -3 dB, snare-bearing kit 0, chords -9, pad -12, arp
  -10, lead -6, keys -9), then check the full mix: master peak under the limiter ceiling with
  no more than 3 dB of limiter reduction on average, integrated level in a sensible range. The
  builder calls it when asked (`opts.automix`), and the demo songs are stored with its results
  baked in, so loading a demo costs nothing.
- **Demos.** Each demo is generated once by a script-like test or a small generator in this
  folder from a chosen seed and style, then edited by hand where the measurements or a reading
  of the notes say it needs it (a stronger chorus, a break without drums, a lead that enters
  late, a key change or a half-time section for variety), and stored as data
  (`src/demos/songs/<slug>.ts` exporting a `Song`, or compact JSON). Choose seeds by generating
  many candidates per style and scoring them (motif recurrence, chord-tone hits, density
  contrast between sections, range use), then reading the best few as note names before picking.
  Give each a short original title and a one-line description.
- Six demos at least, for example: a driving outrun song around 118 bpm in A minor; a slow
  dreamwave piece around 86 bpm in a major key with FM electric piano; a dark, heavy one in
  phrygian around 100 bpm; a bright arcade tune around 132 bpm; a mid-tempo night-drive song
  with a long break; one that shows off the FM bells and gated drums. Between them they should
  use every instrument, the arpeggiator, swing somewhere, and most presets' categories.
- The first demo in the list is the one a first-time visitor hears: make it the most
  immediately appealing, with the hook inside the first 20 seconds.

## Interfaces (`src/demos/index.ts`)

```ts
export interface DemoInfo { id: string; title: string; blurb: string; style: StyleId; bpm: number; song: Song; }
export const DEMOS: readonly DemoInfo[];
export function buildSong(sketch: SongSketch, opts?: { automix?: boolean; seed?: number }): Song;
export function newSong(opts: { seed: number; style: StyleId; key?: SongKey; bpm?: number; automix?: boolean }): Song;
export function automix(song: Song, registry: DspRegistry): Song;   // returns the song with measured gains
```

Loading the demo list must be cheap: no rendering at import time.

## Checks (tests under `tests/demos/`)

- Every demo passes `repairSong` unchanged, has a unique id and title, 6 to 8 tracks, at least 5 sections of which at least two differ in which tracks play, length between 90 and 200 seconds, every track assigned in at least one section, every clip used.
- Every demo rendered through the real engine and registry at 48 kHz (the whole song; this is the slow test, keep the total under two minutes): no NaN; master peak at or under the limiter ceiling; average limiter-plus-compressor reduction under 4 dB; RMS of the loudest section between -20 and -9 dBFS; no section silent; the intro quieter than the loudest section by at least 3 dB; left and right both active; DC offset negligible.
- Balance per demo in its loudest section, each track rendered alone: kick-bearing drums and bass within 6 dB of each other; lead not more than 3 dB above the drums; no track more than 20 dB below the loudest.
- Musical checks reused from the composer's tests on the stored notes: in key, registers per role, a kick on beat 1 of main sections.
- `newSong` for every style and 10 seeds each gives a valid song with the same properties (render only one per style to keep the test quick), is deterministic, and differs between seeds.
- A printed table per demo: title, style, bpm, key, length, tracks with presets, per-section track activity as a grid of X and dots, and the measured levels. Paste the short form into the Decision log.
- Share-link size of each demo printed (`encodeShare`), all under 12 kB.

`npm run check:task -- T13` passes.

## Progress

- [ ] builder (presets by style, mix by role, clip sharing)
- [ ] automix by measurement
- [ ] candidate search and six demos chosen, edited, stored
- [ ] render checks green; tables in the Decision log

## Decision log
