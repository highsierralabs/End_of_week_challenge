---
id: T12
title: Presets and kits
status: planned
owner: Astra
owns:
  - src/presets/
  - tests/presets/
depends: [T00, T02, T03, T04, T05]
updated: 2026-12-03
---

# T12 Presets and kits

## Goal

The sounds a visitor picks from: named patches for the subtractive synth (T02) and the FM synth
(T03), kits for the drum machine (T04) and settings for the effects rack (T05). The instruments
can make almost anything; the presets decide what the studio actually sounds like, and the demo
songs (T13) and the composer's new songs are built from them. Nobody building this can hear it,
so every preset is designed from knowledge of how these sounds are made and then **measured**.

## Approach

- Data only: a preset is a record of parameter values keyed by `ParamSpec` id, containing only
  the ids that differ from the instrument's defaults. Read each instrument's real table
  (`SUB_PARAMS`, `FM_PARAMS`, `DRUM_PARAMS`, `FX_PARAMS` via `src/dsp/registry.ts` or the
  modules) before writing a value: the ids, ranges and curves there are the truth.
- **Subtractive synth, at least 28**, covering the genre's palette, each tagged with the roles
  it suits:
  - bass (6+): a round sub bass, a plucky filter-envelope bass, a hard sync or pulse bass, a
    rubbery resonant bass, a detuned saw "reese", an octave bass with a click;
  - lead (6+): a singing mono saw lead with glide and delayed vibrato, a hollow square lead, a
    bright sync lead, a soft triangle whistle, a thick unison lead, a brassy lead;
  - pad (5+): a slow warm saw pad, a pulse-width string pad, a dark low pad, a bright airy pad
    with slow filter LFO, a swelling brass-like pad;
  - chords and pluck (5+): a polysynth brass stab, a short pluck for arpeggios, a muted pluck,
    a bright "poly saw" chord sound, a bell-ish pulse pluck;
  - arp (3+): tight, bright, short sounds that sit well at 16ths;
  - fx (3+): a noise sweep riser, a falling zap or tom-like sound, a wind or surf noise pad.
- **FM synth, at least 12**: two electric pianos (soft and bright with bell), a glass bell, a
  tubular bell, a marimba or mallet, a vibraphone-like tone with tremolo, a plucked FM bass, a
  slap-like bass, a digital brass, a thin reedy lead, a harp or koto-like pluck, a metallic pad.
- **Drum kits, at least 6**: a clean analog kit, a punchy boomy kit with long kick, a tight
  bright kit with snappy snare, a big gated-room kit (room up, gate short), a soft lo-fi kit
  (lower tone, more drive), a hard kit for darker songs.
- **Rack settings, at least 5**: clean studio, wide and wet, tape worn (wobble, drive), dark hall,
  tight and punchy (more glue, short reverb).
- Names: plain, evocative, original, two words at most ("Night glass", "Rubber room"). No brand,
  product or artist names, no model numbers.
- Each preset has a one-line `blurb` saying what it is for.
- `defaultPreset(role)` gives the go-to sound for each `TrackRole` (what a new track gets).
- Design by measuring. Write a small analysis helper in `tests/presets/` (or
  `src/presets/measure.ts` if the studio will want it later) that renders a preset through its
  instrument (a held note or a short phrase at a typical pitch for its role: bass at A1 and A2,
  lead at A4, pads a chord) and reports peak and RMS level, attack time (10% to 90%), release
  time, spectral centroid over time, energy below 120 Hz, stereo width (1 - correlation). Print
  a table of all presets with these numbers. Use it to tune: basses should have a strong
  fundamental and a centroid that matches their description; pads slow attacks and width; plucks
  fast decay; leads presence at 1 to 4 kHz; nothing peaks above -3 dBFS for one note or sits
  below -24 dBFS RMS; similar presets must measurably differ.
- Level matching: adjust each preset's output gain parameter so presets in one category are
  within about 3 dB RMS of each other on their typical phrase, so swapping presets does not
  wreck a mix.

## Interfaces (`src/presets/index.ts`)

```ts
export interface Preset { id: string; name: string; kind: InstrumentKind; roles: TrackRole[]; blurb: string; params: Record<string, number>; arp?: Partial<ArpSettings>; }
export const PRESETS: readonly Preset[];
export function presetsFor(kind: InstrumentKind, role?: TrackRole): Preset[];  // those tagged with the role first
export function findPreset(id: string): Preset | undefined;
export function defaultPreset(role: TrackRole): Preset;
export interface FxPreset { id: string; name: string; blurb: string; fx: Record<string, number>; }
export const FX_PRESETS: readonly FxPreset[];
```

`id` is kebab-case and stable (songs do not store it, but demos and the composer refer to it).

## Checks (tests under `tests/presets/`)

- Every preset: unique id and name; `kind` matches a registry instrument; every parameter id exists in that instrument's table and the value is inside its range (after `clampParam` it is unchanged); at least one role; a blurb; no forbidden words (a short list of brand names to keep out, checked case-insensitively).
- Every preset renders: one note (or lane hits for kits) gives finite output, peak between -18 and -3 dBFS, and silence (below -90 dB) within 12 s of release.
- Category expectations from the measurements: basses have at least 40% of their energy below 250 Hz at A1; pads have attack over 80 ms; plucks fall 20 dB within 600 ms while held; leads have centroid above 900 Hz at A4; arps decay or are gated short.
- Level matching within each category (RMS spread under 4 dB on the test phrase).
- Any two presets of the same kind differ in their measured feature vector by a margin (no accidental duplicates).
- `defaultPreset` returns a preset for every role, of the kind `newTrack` uses for that role (drums: drums, keys: fm, others: sub).
- Each kit: every lane still sounds and the kick is the lowest voice.
- Each rack setting: every id exists in `FX_PARAMS` or `ENGINE_FX_PARAMS` and is in range.
- The measurement table is printed by one test (ASCII), and pasted into this plan's Decision log in short form.

`npm run check:task -- T12` passes.

## Progress

- [ ] measurement helper
- [ ] sub presets (28+)
- [ ] fm presets (12+)
- [ ] drum kits (6+)
- [ ] rack settings (5+)
- [ ] level matching, tests green

## Decision log
