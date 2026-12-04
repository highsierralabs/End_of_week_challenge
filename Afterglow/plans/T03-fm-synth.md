---
id: T03
title: FM synth
status: done
owner: Astra
owns:
  - src/dsp/fm/
  - tests/dsp/fm/
depends: [T00, T01]
updated: 2026-12-03
---

# T03 FM synth

## Goal

The studio's second voice: a four-operator FM (phase modulation) synth for the glassy electric
pianos, bells, mallets, plucked basses and digital brass that the 1980s added to the analog
sound (architecture §4). It implements `Instrument` and exports an `InstrumentDef` with
`kind: 'fm'`. Built only from `src/dsp/core` (T01).

## Approach

- 8 voices, preallocated. Each voice has four sine operators (`SineOsc.nextPm` or your own phase
  accumulators). An operator has: frequency ratio (coarse 0.5, 1 to 16 in steps, plus fine
  detune in cents) or a fixed frequency in Hz, output level, its own envelope (attack, decay,
  sustain, release; exponential), velocity sensitivity, and key scaling of level (higher notes
  quieter and shorter, as struck things are).
- Eight algorithms (which operators modulate which, and which are heard), chosen to cover the
  useful ground: a 4-stack, two 2-stacks, three modulators into one carrier, one modulator into
  three carriers, a 3-stack plus a carrier, a 2-stack plus two carriers, four carriers (additive),
  and a stack with a branch. Operator 4 has feedback (0..1, averaged over two samples to keep it
  stable). Document each algorithm as a small ASCII diagram in the source and expose their
  routing as data (`FM_ALGORITHMS`) so the panel can draw it later.
- Modulation index scaling so that level 1 is a strong but musical index (about 4 pi peak phase
  deviation in radians is harsh; pick and document).
- Global: an LFO (vibrato and tremolo amounts, rate, delay), a gentle output low-pass ("tone")
  to tame aliasing on bright patches, stereo: carriers spread or a light per-voice pan from key
  position (`out.width`), output gain so one full-velocity note at defaults peaks near -6 dBFS,
  soft clip at the output.
- Aliasing: modulators at high ratios alias. Reduce it honestly: scale the modulation index down
  as the carrier frequency times the ratio approaches Nyquist (key scaling of index), and 2x
  oversample the voice sum with a small half-band filter if the measured alias level needs it.
- Voice allocation and stealing as a poly synth (reuse same pitch, free, oldest released, oldest;
  2 ms fade on steal). `allNotesOff` releases, `reset` silences.
- Aim for under 0.8 microseconds per voice-sample. Measure and print it.

### Parameter table (`FM_PARAMS`, about 40 entries)

Groups in panel order: `Algorithm`, `Operator 1` ... `Operator 4`, `LFO`, `Output`. Ids
`algo`, `feedback`, and for n in 1..4: `opN.ratio`, `opN.fine`, `opN.level`, `opN.a`, `opN.d`,
`opN.s`, `opN.r`, `opN.vel`, `opN.key`; `lfo.rate`, `lfo.delay`, `lfo.pitch`, `lfo.amp`;
`out.tone`, `out.width`, `out.gain`. Defaults make a classic bright electric piano with a bell
attack. Labels 12 characters or fewer; every spec has a `hint`.

## Interfaces

`src/dsp/fm/index.ts` exports `FM_DEF: InstrumentDef`, `FM_PARAMS`, and
`FM_ALGORITHMS: readonly { carriers: readonly number[]; mods: readonly (readonly [from: number, to: number])[] }[]`.

## Checks (tests under `tests/dsp/fm/`)

- Tuning: with the additive algorithm and one operator at ratio 1, A4 is within 1 cent; ratio 2 gives 880 Hz.
- A modulator at ratio 1 and rising level adds sidebands at integer multiples (spectrum check) and the measured index tracks the level; with level 0 the output is a pure sine (harmonics below -80 dB).
- Every algorithm produces sound, and algorithms differ from one another for the same settings.
- Feedback on operator 4 from 0 to 1 moves it from a sine toward a saw-like spectrum without going unstable (finite, bounded) at any pitch.
- Envelopes: a percussive setting (sustain 0) decays to silence and frees the voice; key scaling shortens high notes.
- Alias check: the default patch at C7 has no inharmonic component above -45 dB relative to the fundamental.
- One note at defaults peaks between -9 and -3 dBFS; an 8-note chord stays under 1.6.
- Determinism, robustness fuzz (as T02: 20 000 random calls, never NaN, never beyond 4), `from`/`to` honoured, block-size independence.
- Table integrity as T02.
- Speed printed.

`npm run check:task -- T03` passes.

## Progress

- [x] parameter table and algorithms
- [x] operators and envelopes
- [x] voice allocation
- [x] LFO, tone, stereo, alias control
- [x] tests green, speed noted (17 tests in three files, `npm run check:task -- T03` PASS on 2026-12-03)

## Decision log

- The 49 controls include `opN.hz` for fixed-frequency mode. Ratio index 0 means 0.5×, indices 1 through 16 give the corresponding multiple, and index 17 selects fixed Hz. Fine tuning applies in both modes.
- Algorithm indices 0 through 7 follow the plan order. Graph endpoints use the panel's one-based operator numbers. The DSP derives its six possible edge weights and four carrier weights from those graphs and interpolates routing changes over 5 ms.
- Each fully open edge gives four radians of peak deviation at low frequencies. Two-sample feedback on operator 4 reaches 1.6 radians at full operator level. The 1:1 test recovers the index from the second-to-first harmonic ratio to within 0.01 radian at levels 0.1, 0.2 and 0.3.
- The default piano uses two pairs. Operators 1 and 2 supply the sustained body. The quicker third-harmonic carrier and its seventh-harmonic modulator supply the strike. All operators start at zero phase, so each key strike is repeatable without a random draw.
- Key scaling above C4 reduces level by up to 3 dB per octave and halves decay and release times per octave at full scaling. Envelope times use the core ADSR's seconds. A held zero-sustain carrier retires at −100 dB after its attack, because the core ADSR only idles automatically on release.
- An edge's index tapers at both endpoints above 0.065 times the sample rate. An operator's level fades from 0.38 to 0.46 times the sample rate to leave room for vibrato. Native-rate rendering met the alias target. Across four 2,048-sample windows of default C7 at 44.1 and 48 kHz, the worst inharmonic bin was −94.2 dB relative to the fundamental.
- Carrier weights use the inverse square root of the carrier count. Stereo placement follows key position with equal-power gains. The output knee starts at 0.85 and approaches 1.5. At 48 kHz, full-velocity default A4 peaked at −6.02 dBFS on the louder channel and the eight-note test chord peaked at 1.322.
- Each slot saves 2 ms of the outgoing waveform, including any unconsumed earlier fade, and crossfades it into the replacement. Release age counts from note-off. Reset clears the slots, fades, filters and LFO phase and retains the selected patch for transport restarts.
- One shared sine LFO runs in Hz. Each note fades in its own modulation depth, preserving the attack of a new note in a held chord. Pitch, operator levels, panning and output controls slew through live edits.
- On 2026-12-03 the warmed Node timing test rendered ten seconds at 48 kHz with eight sustained voices, four active operators per voice, vibrato and tremolo in 1,627.1 ms (0.424 µs per voice-sample). The event-stream test produced byte-identical stereo output at block sizes 1, 7 and 128.
