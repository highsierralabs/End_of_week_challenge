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

- Revision 2 uses a shared 2,048-interval linearly interpolated sine table for the operators. The core ADSR and shared sine LFO still advance on every sample. The spectral checks passed at native rate.
- Render one operator across the event-bounded span before rendering its carriers. Walk the slots and routing graph once per span, reuse preallocated buffers, and keep sample-specific weights during a routing crossfade. Ignore a finished modulator's old buffer, including when its envelope ends partway through a span.
- Cache operator frequency step, gain and bandwidth on note-on and advance their smoothers only during a live edit. Keep the cached values on the operator. Hoisting mutable copies of gain and bandwidth into the sample loop caused V8 to box numbers after the fuzz workload.
- Share the full-depth vibrato ratio and tremolo gain once a note's fade-in ends. A fourth-order exponential over the one-semitone vibrato range avoids a power call for each voice. The two-sample feedback and filter still run at audio rate.
- The retirement test now steps the block renderer one frame at a time. Its assertions and every existing sound tolerance are unchanged. A separate test counts voice-render calls with idle slots and after carrier retirement.
- Revision 3 scans slots and operators by index on note events. V8 heap sampling attributed allocation to array iteration in both note handlers and to numeric operator setup on note-on.
- Prepare tuning and ADSR settings for all 128 pitches when a patch is created or the relevant controls change. Each instrument owns four envelopes per MIDI key because its allocator reuses a sounding key and renders the outgoing tail before resetting the envelope. This also covers melodies that change pitch on every strike.
- Seed operator smoothing from the current render values when a live edit starts a ramp. A strike can set its initial frequency, gain and bandwidth directly.
- Keep the ten-second timing and 20,000-block heap measurements together in `perf.slow.test.ts`. Their workloads and assertions moved intact.

## Revision 2 (2026-12-03): cost

Found at integration by the orchestrator, with all four real modules registered: the engine's
busy 8-track song takes 50.7% of real time on one desktop core in Node, and its three FM tracks
are 22.8 points of that. The first version measured 0.42 microseconds per voice-sample; a phone
core is several times slower, so FM alone would use most of a phone's audio budget.

- Target: **0.15 microseconds per voice-sample or less** for eight sustained voices of the
  default patch at 48 kHz (10 s in 580 ms or less in the existing speed test), and a voice that
  is idle or whose carriers have faded costs nothing.
- Measure first: where does the time go (sine evaluation, envelopes, oversampling and its
  filter, key-scaling maths, the LFO, per-sample parameter smoothing)? Likely cuts: a sine
  lookup table with linear interpolation in place of `Math.sin`; envelopes and LFO at control
  rate (every 16 samples) with linear interpolation; skipping operators whose level or envelope
  is zero; oversampling only when the measured alias level of the patch needs it; no per-sample
  `Math.pow` or `Math.exp`.
- The sound may change only within the existing tests' tolerances (tuning, alias level at C7,
  levels, determinism, block-size independence). Every test in `tests/dsp/fm/` still passes.
- Also check that `process` does not allocate (the engine's allocation test method).

Progress:

- [x] cost profiled by part
- [x] at or under 0.15 microseconds per voice-sample
- [x] allocation checked

### Measurements

The part profile sampled four ten-second renders of the existing eight-voice timing patch in Node at a requested 250 µs interval. TurboFan inlining was disabled for both profiles so the smaller functions appear separately. The table counts samples whose top frame belongs to each part. Key scaling ran during setup. Both renderers ran at native rate.

| Part | Before, samples | After, samples |
|---|---:|---:|
| Sine evaluation and oscillator phase/frequency, including the LFO sine | 4,301 | 1,259 |
| Remaining operator work | 2,844 | 1,527 |
| Envelopes and idle checks | 1,162 | 627 |
| Parameter smoothers | 1,557 | 86 |
| Vibrato conversion and shared modulation preparation | 936 | 64 |
| Voice routing, panning and retirement | 1,546 | 318 |
| Slot mixing, output, filtering and denormal flushing | 1,006 | 312 |
| Runtime and harness | 459 | 320 |
| **Total** | **13,811** | **4,513** |

Normal JIT wall timings below are medians of three direct Node runs. Each timed ten seconds at 48 kHz in 128-frame blocks after 512 warm-up blocks. The default piano's two percussive operators decay during the hold. The timing-test patch keeps all four operators sounding and enables vibrato and tremolo.

| Workload | Before, ms | After, ms | Before, µs/voice-sample | After, µs/voice-sample |
|---|---:|---:|---:|---:|
| Eight default voices | 913.3 | 140.0 | 0.238 | 0.036 |
| Eight voices, four sustained operators | 996.3 | 235.0 | 0.259 | 0.061 |
| Idle instrument, including output and LFO | 36.2 | 20.2 | — | — |

The original Vitest speed case measured 1,511.1 ms (0.394 µs/voice-sample) before this revision and 451.7 ms (0.118) in the final FM suite. The added default case measured 205.1 ms (0.053). C7's worst inharmonic bin was −94.2 dB relative to its fundamental, the A4 peak was −6.02 dBFS and the chord peak was 1.322.

The engine's busy-song fixture ran with the same registered engine, instruments and effects in a direct Node comparison, substituting only the committed or revised FM renderer. Over 2,000 blocks after 3,000 warm-up blocks, the three FM tracks made 6,046 timed instrument process calls per run. Their median share of real time fell from 11.55% to 2.62% across three runs per renderer. Whole-engine medians were 25.73% and 16.23%. These figures describe this harness and desktop.

After warm-up and forced collection, 20,000 blocks gave 0.15 bytes/block of measured young-generation growth both idle and playing eight voices, below the one-byte assertion including measurement overhead. The idle-slot test observed zero voice renders after the held percussion carriers finished. The scoped gate passed all 19 tests in three files.

## Revision 3 (2026-12-03): note-event allocation

Measured by the orchestrator (`tests/integration/alloc-fm.slow.test.ts`, the synth alone in its
own process): 1 B per block with voices held (the floor, agreeing with revision 2's own test),
and 116 B per block with notes starting and ending 23 times a second: about 1.8 kB per note
event. Find what a note-on or note-off allocates (a voice's setup, arrays, closures) and remove
it; target under 200 B per note event. Also move the heap assertion and the timing printout out
of `tests/dsp/fm/contract.test.ts` into a `.slow.test.ts` file.

Progress:

- [x] note events allocate under 200 B each
- [x] heap and timing tests moved to a slow file

The unchanged integration probe measured the following medians. Each event is one scheduled
note-off and note-on pair every 16 blocks. Each reading used seven clean 3,000-block windows
with no discarded windows.

| FM allocation | Before | After |
|---|---:|---:|
| Voices held, B/block | 0.98 | 0.98 |
| Notes playing, B/block | 116.13 | 7.99 |
| Playing minus held, B/event | 1,842 | 112 |

A separate run cycling through all 128 pitches also measured 112 B/event. Across 44.1, 48 and
96 kHz, a comparison with the original renderer matched all 963,414 stereo frames through patch
edits, note releases, voice steals and resets. The scoped gate passed 17 ordinary and two slow
tests, and all 141 preset tests passed.
