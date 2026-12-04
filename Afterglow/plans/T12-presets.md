---
id: T12
title: Presets and kits
status: done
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

- [x] measurement helper
- [x] sub presets (28)
- [x] fm presets (12)
- [x] drum kits (6)
- [x] rack settings (5)
- [x] level matching, tests green

## Decision log

- 2026-12-03. The public index exports the two catalog types, both lists and the three lookup functions. Explicit ids survive display-name edits. Role sorting preserves catalog order within both groups. The catalog imports only data at runtime, so opening a picker does not construct DSP.
- 2026-12-03. The 48 kHz renders use full velocity, tempo 120 and seed 1241. Bass plays A1 then A2, chords use a short A minor triad, and arps play four gated sixteenths. Pads use the open voicing A2–C4–E5 so key-dependent stereo placement is exercised. Leads hold A4, keys and effects hold C4. Kits play the same one-second groove plus isolated hits on all twelve lanes. The five racks share one A3 input with each send at 35%.
- 2026-12-03. Match stereo RMS over the playing phrase including gaps. Check peak on individual full-velocity notes at the role pitch and A4, both octaves for bass, and every isolated drum lane. Release is the last sample at or above −90 dBFS after note-off. For kits it includes the cymbal tails. Attack measures 10–90% of held peak in 5 ms bins, with zero meaning both crossings fell in one bin. Kit attack is measured on its kick.
- 2026-12-03. The 4,096-sample Hann spectra use a weighted DC correction, stereo power for energy fractions, and magnitude for the centroid. The two windows start at 12 and 300 ms (255 ms for the kit backbeat). Width is one minus the phrase's stereo correlation. Duplicate checks give same-kind patches a common A4 or kit groove and compare log centroids, low-energy fractions, envelope times and width.
- 2026-12-03. Output trims brought the chord RMS spread from 8.5 to 0.14 dB. Gated-room hit peak moved from +2.4 to −4.9 dBFS after trimming the kit and room. Loose coil rose from −25.6 to −20.6 dBFS phrase RMS. All eight final role spreads were below 1.4 dB, including secondary tags and cross-instrument matches. Rack RMS spanned 2.3 dB on the fixed input.
- 2026-12-03. `npm run check:task -- T12` passed with zero owned type errors, clean lint and 141 passing tests in two files. To print both the full measurements and role spreads, run `npx vitest run --pool=threads --configLoader native --silent=false tests/presets`.

**Measured preset library, 2026-12-03**

Columns 1 and 2 give the initial and final levels in dBFS. Rack rows have a single measurement because their settings passed on the first render. Attack and release use milliseconds, centroids use Hz, and <120% is the early energy percentage below 120 Hz. All figures describe the test performances above.

```text
ID                Peak 1  Peak 2  RMS 1  RMS 2  Atk   Rel   Centroids  <120%  Width
well-bottom        -10.0   -11.0  -15.1  -16.1    0   131       61/62   99.9  0.000
pocket-spring       -5.6    -4.5  -17.6  -16.5    5    89      185/91   86.9  0.000
split-tooth         -6.6    -9.1  -13.7  -16.2   10   101     340/293   87.8  0.000
rubber-heel         -1.7    -7.0  -10.9  -16.2   15   161     236/119   69.2  0.000
double-shadow       -6.3    -8.9  -13.6  -16.2   20   242     175/160   75.0  0.000
latch               -7.3    -8.3  -15.2  -16.2   10    91      117/98   94.3  0.000
wire-song           -6.5    -7.0  -16.4  -16.9  325   301   3538/2474    0.0  0.000
hollow-reed         -7.5   -11.2  -13.1  -16.8    5   221   2842/2675    0.0  0.000
saw-flare           -8.4    -7.4  -17.8  -16.8   55   161   5834/2632    0.1  0.000
high-perch         -10.4    -9.9  -17.3  -16.8   25   261   1397/1387    0.0  0.000
broad-wing          -5.1    -4.8  -17.2  -16.9  315   281   5017/3961    0.0  0.551
horn-call           -6.1    -9.3  -13.6  -16.8   30   352   4195/3680    0.0  0.000
wool-cloud          -7.0    -7.5  -13.6  -14.1  380  1102     845/626    0.0  0.113
silk-thread         -2.1   -10.1   -6.2  -14.1  485   912   3037/2010    0.0  0.118
buried-light        -7.4    -8.8  -12.7  -14.1  550  1302     315/306    1.2  0.086
sky-dust            -5.1    -6.3  -12.9  -14.1  370  1181   5761/5125    0.0  0.117
copper-fold         -2.7    -8.2   -8.6  -14.1  525   851    804/2071    0.2  0.112
corner-brass        -4.9   -10.4  -11.3  -16.8    5   131   4000/1414    0.0  0.029
pin-drop           -10.7    -8.1  -19.4  -16.8    0    77    1428/893    0.0  0.032
felt-pick           -9.7    -8.3  -18.2  -16.8    5   109     389/344    0.0  0.025
sunlit-steps        -4.2   -10.2  -10.9  -16.9  130   481   4036/3462    0.0  0.069
little-clapper      -6.2   -10.7  -12.3  -16.8    0   147    1407/990    0.0  0.034
wick                -7.5    -8.7  -17.3  -18.5    0    58   1837/1539    0.6  0.064
bead-run            -6.2    -8.4  -16.3  -18.5    0    46   1832/1312    0.1  0.064
tin-stitch          -7.7    -4.4  -22.1  -18.8    0    43   2261/1590    0.1  0.061
updraft             -7.4    -6.6  -21.4  -20.6  345   451    719/3692    3.3  0.000
loose-coil         -11.6    -6.6  -25.6  -20.6    5   150     353/211    0.0  0.000
tide-line           -7.9    -7.3  -21.2  -20.6  270   751   3943/5737    0.7  0.000
felt-tines          -7.1   -10.6  -14.8  -18.2    0   655     393/274    0.0  0.000
bright-hammers      -5.0    -9.8  -13.5  -18.3    0   632     929/405    0.0  0.000
glass-seed          -5.3    -8.2  -15.4  -18.4    5  1578     786/443    0.0  0.000
belfry              -3.6    -8.4  -13.6  -18.3    0  2014    1834/674    2.7  0.000
wood-knot           -5.7    -5.4  -18.6  -18.4    0   120     509/261    0.0  0.000
slow-fans           -9.2    -9.2  -18.3  -18.3    0  1192     565/301    0.0  0.000
thumb-string        -4.7    -7.4  -13.5  -16.2    0   100      147/56   93.5  0.003
knuckle             -4.0    -8.0  -12.3  -16.3    0   177      641/58   95.4  0.003
folded-horn         -5.6   -12.5  -10.0  -16.9   30   651   2245/1684    0.0  0.000
rush-pipe           -7.1   -10.7  -13.2  -16.8    0   667   3424/2235    0.0  0.000
bridge-string       -6.6    -4.7  -21.6  -19.6    0   227    1321/264    0.0  0.000
silver-mist         -5.1    -8.8  -10.4  -14.0  435  1655     763/716    0.0  0.074
bare-skins          -3.2    -4.6  -14.7  -16.1    0  2935  1838/10365   99.9  0.030
long-floor          -3.0    -6.7  -12.4  -16.1    0  2741    978/9892   96.9  0.055
cut-paper           -3.1    -4.2  -15.2  -16.3    0  2935   727/10599  100.0  0.037
shut-door            2.4    -4.9   -8.6  -15.5    0  2623  1935/10286   99.9  1.089
dust-cloth          -4.2    -6.4  -13.3  -15.8    0  2935  1754/10771   99.9  0.021
stone-yard          -3.0    -7.1  -11.3  -15.8    0  2741   961/10317   97.2  0.026
clear-desk             -    -9.6      -  -15.0   15  1499   1982/1770    0.0  0.018
open-water             -    -8.4      -  -15.9   15  4558   2055/1879    0.0  0.034
creased-tape           -    -9.4      -  -14.9   15  2627   1947/1835    0.0  0.046
unlit-hall             -    -9.3      -  -14.5   20  6025   1997/1717    0.0  0.035
close-grip             -    -9.3      -  -16.8    5   644   2007/1969    0.0  0.021
```
