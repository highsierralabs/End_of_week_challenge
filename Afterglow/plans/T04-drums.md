---
id: T04
title: Drum machine
status: planned
owner: Opus
owns:
  - src/dsp/drums/
  - tests/dsp/drums/
depends: [T00, T01]
updated: 2026-12-03
---

# T04 Drum machine

## Goal

Twelve synthesized drum voices that sound like the drum machines of the 1980s: a kick with
weight and click, a snare that cracks, the big gated-room snare the decade is known for, a clap,
tight and open hats, booming toms, a cowbell, crash and ride (architecture §4). No samples:
every sound is oscillators, noise, filters and envelopes from `src/dsp/core` (T01). It implements
`Instrument` and exports an `InstrumentDef` with `kind: 'drums'`; a note's pitch is the lane
index in `DRUM_LANES` (`src/contracts/dsp.ts`).

## Approach

One voice per lane (retriggering restarts it without a click: a 1 ms fade of the old tail or a
phase-continuous restart), except the open hat, which the closed hat chokes.

- **kick**: a sine (or triangle shaped toward sine) with a fast pitch envelope from a click
  frequency down to the body frequency, an amplitude envelope, a short noise or impulse click,
  and optional drive (soft clip). Parameters: tune, pitch sweep amount and time (`punch`), decay,
  click, drive, level.
- **snare**: two detuned body oscillators (about 180 and 330 Hz) with a short pitch drop, plus
  band-passed and high-passed noise for the wires with its own decay. Parameters: tune, tone
  (body against noise), snap (noise brightness and attack), decay, level.
- **clap**: band-passed noise shaped by three or four quick bursts 8 to 12 ms apart and a longer
  tail. Parameters: tone, spread (burst spacing), decay, level.
- **rim**: a very short, bright, resonant click (two high sines or a ringing band-pass).
- **hatClosed / hatOpen**: six detuned square oscillators at inharmonic ratios (the classic
  metallic source) through band-pass and high-pass filters, plus a little noise; short decay for
  closed, long for open; closed chokes open. Parameters: tune, tone, decay, level.
- **tomLow / tomMid / tomHigh**: a sine with a pitch drop and a touch of noise; each its own tune and decay.
- **cowbell**: two square oscillators (about 540 and 800 Hz) through a band-pass with a two-stage decay.
- **crash / ride**: the metallic oscillator bank plus noise, longer envelopes, different filtering; the ride has a defined ping.
- **Gated room** (`room.*`): a small dense reverb (a few `Comb`s and `Allpass`es, or a short
  feedback delay network) fed by snare, clap and toms only, each with its own send amount,
  followed by a gate that holds for `room.gate` ms and then closes fast. With `room.gate` at
  maximum the gate stays open (a plain room). Parameters: `room.size`, `room.gate`, `room.level`,
  `room.snare`, `room.clap`, `room.toms`.
- Per lane: `level`, `pan`, and what its sound needs (`tune`, `decay`, `tone`, ...). Velocity
  scales level and, where natural, brightness and click. A velocity of 110/127 or more is an
  accent and should feel like one.
- A master `kit.drive` (gentle saturation of the summed kit) and `kit.gain`. One full-velocity
  kick at defaults peaks near -4 dBFS; a full bar of everything stays under 1.5 (soft clip).
- Seeded noise: the same seed and calls give identical output.
- Idle lanes cost nothing (skip when the envelope is idle).

### Parameter table (`DRUM_PARAMS`, about 60 entries)

One group per lane, labelled with `DRUM_LANE_LABELS`, in lane order, then `Room`, then `Kit`.
Ids are `<lane>.<name>` (`kick.tune`, `kick.decay`, `snare.snap`, `hatOpen.decay`, ...),
`room.*`, `kit.*`. Defaults are a good general-purpose analog kit. Labels 12 characters or
fewer; every spec has a `hint`.

## Interfaces

`src/dsp/drums/index.ts` exports `DRUMS_DEF: InstrumentDef` and `DRUM_PARAMS`.

## Checks (tests under `tests/dsp/drums/`)

- Every lane: `noteOn(lane, 1)` gives sound that starts within 2 ms, peaks between -14 and -2 dBFS at defaults, and decays to below -80 dB within 6 s (crash and ride) or 2.5 s (the others) with the room off, after which the instrument is idle.
- Character by spectrum: the kick's energy is mostly below 150 Hz and its pitch falls during the first 80 ms; the hats have less than 5% of their energy below 2 kHz; the snare has both a body peak between 120 and 400 Hz and noise above 3 kHz; the cowbell has two clear partials; toms are ordered low, mid, high by pitch.
- The closed hat chokes a ringing open hat within 20 ms.
- Velocity: 0.5 is quieter than 1 by 4 to 12 dB on every lane.
- Each lane's tune and decay parameters move the measured pitch and length in the right direction.
- Room: with `room.snare` up the snare's tail is longer and wider (left differs from right), and with a short `room.gate` it ends abruptly (the level falls more than 30 dB within 30 ms of the gate closing); the kick never reaches the room.
- Retrigger: 32 kicks 60 ms apart produce no sample-to-sample jump above 0.7.
- Pan: `kick.pan` at -1 puts it left.
- Determinism, robustness fuzz (20 000 random `setParam`, `noteOn` on every lane including out-of-range lane numbers, never NaN, never beyond 4), `from`/`to` honoured, block-size independence.
- Table integrity: unique ids, label, group, hint, default in range.
- Speed printed: ms for 10 s of a busy pattern.

`npm run check:task -- T04` passes.

## Progress

- [ ] parameter table
- [ ] kick, snare, clap, rim
- [ ] hats, cowbell, crash, ride (metallic bank)
- [ ] toms
- [ ] gated room
- [ ] tests green, speed noted

## Decision log
