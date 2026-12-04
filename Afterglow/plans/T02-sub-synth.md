---
id: T02
title: Subtractive synth
status: in-progress
owner: Opus
owns:
  - src/dsp/sub/
  - tests/dsp/sub/
depends: [T00, T01]
updated: 2026-12-03
---

# T02 Subtractive synth

## Goal

The studio's main voice: a virtual-analog synth that plays basses, leads, pads, plucks, brass
and arpeggios (architecture §4). It implements `Instrument` and exports an `InstrumentDef` with
`kind: 'sub'` (`src/contracts/dsp.ts`). It has to sound like the 1980s polysynths and monosynths
the genre is built on: fat, warm, a filter that sings, pads that shimmer. Built only from
`src/dsp/core` (T01).

## Approach

- Up to 8 voices, preallocated. Each voice: two `PolyBlepOsc` (saw, pulse, triangle, sine; pulse
  width with LFO and envelope modulation; oscillator 2 detune in cents and semitones, optional
  hard sync to oscillator 1), a sub oscillator one or two octaves down (square or sine), white
  noise, a mixer, the `Ladder` filter (cutoff, resonance, drive, key tracking, envelope amount
  positive or negative, LFO amount, velocity to cutoff), an amp `Adsr` and a filter `Adsr`,
  a per-voice analog drift (a few cents of slow random detune per voice, seeded) and a little
  random start phase unless `osc.reset` is on.
- Global: one `Lfo` (rate, shape, fade-in delay; destinations pitch (vibrato), pulse width,
  cutoff, amp (tremolo)), glide (portamento time; in mono mode legato notes glide and do not
  retrigger envelopes when `mono.legato` is on), `voice.mode` (poly, mono, unison), unison
  (2 to 6 stacked voices in mono with detune spread and stereo spread), stereo spread of poly
  voices, pitch bend range is not needed. Output gain so that one full-velocity note at defaults
  peaks around -6 dBFS, and a soft clip at the output so a big chord cannot exceed about 1.5.
- Voice allocation: reuse the voice of the same pitch if sounding, else a free voice, else steal
  the oldest released, else the oldest; stealing fades the stolen voice over about 2 ms to avoid
  a click. Mono mode keeps a note stack (last-note priority, returns to the held note on release).
- Parameters are smoothed where a jump would click (cutoff, levels, pulse width); control-rate
  work (envelopes to cutoff, LFO) may run every 16 samples with interpolation to save time, but
  the amp envelope and oscillators run per sample.
- `setParam` clamps with `clampParam`. Unknown ids are ignored.
- Aim for under 1.2 microseconds per voice-sample on the development machine (8 voices of a
  two-oscillator pad at 48 kHz then cost under half the worklet budget of one core, and the engine
  runs several instruments). Measure and print it.

### Parameter table (`SUB_PARAMS`, about 45 entries)

Groups in panel order: `Oscillator 1`, `Oscillator 2`, `Mixer`, `Filter`, `Filter envelope`,
`Amp envelope`, `LFO`, `Voice`. Ids such as `osc1.shape`, `osc1.octave`, `osc1.pw`,
`osc2.shape`, `osc2.semi`, `osc2.detune`, `osc2.sync`, `mix.osc1`, `mix.osc2`, `mix.sub`,
`mix.noise`, `sub.octave`, `sub.shape`, `filter.cutoff` (exp, 30 to 18000 Hz), `filter.res`,
`filter.drive`, `filter.env`, `filter.key`, `filter.vel`, `fenv.a`, `fenv.d`, `fenv.s`, `fenv.r`,
`aenv.a`, `aenv.d`, `aenv.s`, `aenv.r`, `amp.vel`, `lfo.rate`, `lfo.shape`, `lfo.delay`,
`lfo.pitch`, `lfo.pw`, `lfo.cutoff`, `lfo.amp`, `voice.mode`, `voice.unison`, `voice.detune`,
`voice.spread`, `voice.glide`, `voice.legato`, `voice.drift`, `out.gain`. Note: the instrument's
mixer ids start `mix.` inside the instrument's own table; they do not collide with the strip's
`mix.*` because the engine routes strip ids itself only when the target is a track and the id is
in `MIX_PARAMS`. To be safe, name the instrument's mixer group ids `level.osc1`, `level.osc2`,
`level.sub`, `level.noise` instead. Defaults make a pleasant, bright two-saw poly sound.
Envelope times are exp curves from 1 ms to 10 s. Labels are 12 characters or fewer; every spec has a `hint`.

## Interfaces

`src/dsp/sub/index.ts` exports `SUB_DEF: InstrumentDef` and `SUB_PARAMS`.

## Checks (tests under `tests/dsp/sub/`)

- Tuning: A4 within 2 cents with drift 0 (`peakHz`), and each octave from A1 to A6.
- One note at defaults peaks between -9 and -3 dBFS; an 8-note chord stays finite and under 1.6.
- Silence: after `noteOff` and the release time the output is exactly 0 or below -100 dB and the voice is free (process cost drops).
- Filter: with resonance 0, closing `filter.cutoff` from 18 kHz to 200 Hz lowers the level above 2 kHz by more than 40 dB; envelope amount opens it during the attack; key tracking 1 keeps the brightness of A2 and A5 similar.
- Envelopes: attack and release times within 20% of the settings.
- Mono mode: overlapping notes do not add voices; with legato on the second note does not retrigger the envelope; releasing the second returns to the first; glide moves the pitch over the set time.
- Unison widens: left and right differ (correlation below 0.9) with spread up, and are identical with spread 0 and one voice.
- Voice stealing: 20 fast notes on 8 voices produce no sample-to-sample jump larger than 0.5.
- Determinism: same seed and calls give identical buffers; different seeds differ slightly (drift).
- Robustness: a fuzz of 20 000 random `setParam` (every id, values beyond both ends, NaN), `noteOn`, `noteOff` calls with `process` in between never yields NaN, Infinity or a sample beyond 4.
- `process` honours `from` and `to` and writes nothing outside them; block-size independence (rendering in blocks of 1, 7 and 128 frames gives the same samples within 1e-9 unless control-rate interpolation makes it approximate, in which case within -60 dB, and say so).
- Every `SUB_PARAMS` id is unique, has label, group, hint, def within min..max, enum options match max.
- Speed printed: ms to render 10 s of an 8-voice chord.

`npm run check:task -- T02` passes.

## Progress

- [x] parameter table (48 entries, `src/dsp/sub/params.ts`)
- [x] voice (oscillators, mixer, filter, envelopes) (`src/dsp/sub/voice.ts`, `src/dsp/sub/drive.ts`)
- [x] allocation, mono and unison, glide (`src/dsp/sub/synth.ts`)
- [x] LFO and modulation
- [x] tests green, speed noted (39 tests in `tests/dsp/sub/`, `npm run check:task -- T02` PASS, 2026-12-03)

## Decision log

- **Files:** `params.ts` (SUB_PARAMS, index constants `P`, the musical constants the hints promise),
  `voice.ts` (one voice and the per-tick shared values), `drive.ts` (anti-aliased input drive),
  `synth.ts` (`SubSynth`: parameters, allocation, LFO, smoothing, output), `index.ts` (`SUB_DEF`,
  `SUB_PARAMS`, `SubSynth`, `VOICES`). `SubSynth.activeVoices()` is extra, for tests and meters.
- **Two clocks.** Oscillators, ladder and amp envelope run per sample. Everything else (filter
  envelope, LFO, glide, drift, pitch, pulse width, cutoff, levels, pan) runs once every 16 samples
  on a grid counted from `reset()`, ramped linearly per sample across the tick. The filter envelope
  is an `Adsr` built at sampleRate / 16, so its times stay right. Because the grid is absolute and
  a note event computes its voice's values at once, output is identical (not just close) in
  blocks of 1, 7, 33 or 128 frames (tested to 1e-9, measured 0 difference).
- **Oscillator latency.** A fresh voice resets its `PolyBlepOsc`s (random phase, or 0 with
  `osc.reset`), runs them for `OSC_LATENCY` (32) samples unheard, and only then opens the
  envelopes, so a fast attack never starts on the silent fill of the delay line. Fresh notes are
  therefore 0.67 ms late, all equally. A voice that is already sounding keeps its oscillators
  running (no reset, no delay); with `osc.reset` on it fades out over 2 ms and restarts instead.
- **Sub oscillator** is a third `PolyBlepOsc` (pulse 0.5 or sine) at 1/2 or 1/4 of oscillator 1,
  started at oscillator 1's phase times the ratio, so its edges fall on oscillator 1's wraps.
- **Release ends at the release time.** A released voice ends when its amp envelope has fallen
  60 dB from where the release began (the `Adsr` definition of the release time), with a 1 ms
  fade, and is then free and skipped entirely. A held voice with sustain 0 is freed once silent.
- **Stealing:** same key on the voice that has it; else a free voice (round robin, so poly pan
  positions vary) or one fading out after its release; else the oldest released; else the
  oldest held. A stolen voice fades over 6 ticks (2 ms) and then starts the new note.
- **Mono and unison** use voices 0..N-1 (N = 1 or `voice.unison`), a 128-entry note stack with
  last-note priority. `voice.legato` on: overlapping notes glide (if `voice.glide` > 0) and do not
  retrigger; detached notes start fresh without glide. Off: every note retriggers and glides from
  the pitch sounding now. Unison voices sit at -1..1 across the stack for detune and pan, each at
  1/sqrt(N) level (measured within 6 dB of one voice). Changing `voice.mode` releases everything.
- **Glide** is linear in semitones over `voice.glide` seconds (constant time), stepped per tick.
- **Drive does not use the ladder's drive.** The core ladder's drive is a plain tanh on the full-
  band oscillator sum, and it folds harmonics back on bright notes: measured alias floor relative
  to the harmonics, A5 saw, cutoff 8 kHz, resonance 0.5, drive 0.5: -26 dB; default patch at A5:
  -53 dB. `drive.ts` replaces it with a cubic soft clip under first-order antiderivative
  anti-aliasing, same crossfade and gain law (x (1 - d) + d S(x (1 + 9 d))). Measured after:
  -37 dB and -69 dB. Cost: a half-sample delay and a gentle top-end droop while drive > 0
  (the two-point average of ADAA, about -1.4 dB at 8 kHz); at exactly 0 it is bypassed.
- **Remaining aliasing comes from the ladder's saturating feedback** at high cutoff and
  resonance (measured -45 dB for an A5 square, cutoff 18 kHz, resonance 0.5; -101 dB at
  resonance 0). Fixing it needs oversampling, which would roughly double the voice cost; left as is.
- **Pulse width** is ramped per sample when it moves (stepping it per tick added a faint floor on
  slow PWM, 1 dB measured), set per tick when it does not.
- **Cutoff** is ramped per sample (one `Ladder.set`, one tan, per sample) only while it moves by
  more than 0.01% per tick; once settled it is set once per tick. Cut the default patch from 166
  to 147 ns per voice-sample.
- **No DC blocker in the instrument.** Pulse waves carry DC; the track strip's low cut (engine,
  `mix.lowCut`, 20 Hz minimum) removes it. A blocker here left a tail that kept the output from
  reaching exact silence after release.
- **Output:** mixer sum x 0.5 into the filter, `OUT_SCALE` 0.62 after it, so one full-velocity
  note at the defaults peaks between -6.2 and -5.4 dBFS from A2 to A6 (measured). A soft knee
  from 0.75 bends toward a ceiling of 1.5 (an 8-note chord at the defaults peaked at 1.433; with
  everything maxed it stays under 1.6, tested).
- **Smoothing:** cutoff (in log2), resonance, drive, the four mixer levels and the two widths are
  smoothed over 25 ms at the control rate; output gain per sample. When no voice is sounding,
  `setParam` snaps them, so a patch loaded before a note does not sweep into it.
- **reset() keeps the patch.** "As if newly made" is read as the sound state (voices, envelopes,
  filters, random streams, LFO, control grid), not the parameter values; the same phrase after
  `reset()` renders identically (tested). Ask if the engine expects defaults back.
- **`setTempo` does nothing yet:** the LFO runs in Hz. A tempo-synced LFO would need a new id.
- **Mappings presets rely on** (also in the hints): `filter.env` 1 = +8 octaves at the envelope
  peak; `filter.vel` 1 = up to 3 octaves darker at velocity 0, none at velocity 1; `filter.key`
  pivots on C4; `lfo.cutoff` 1 = +-3 octaves; `lfo.pw` and `fenv.pw` 1 = +-0.45 of width;
  `voice.drift` 1 = up to +-6 cents per oscillator, wandering over 0.4 to 1.6 s, plus a per-note
  cutoff offset of up to +-0.15 octave; `amp.vel` 1 = gain proportional to velocity;
  `lfo.amp` 1 = the volume swings between full and silent.
- **Speed** (vitest in Node 24 on the development machine, printed by `tests/dsp/sub/robust.test.ts`,
  one run while other builders were also running): 10 s of an 8-voice chord in 651 ms with the
  default patch (169 ns per voice-sample), 756 ms for a PWM pad with the cutoff sweeping (197 ns),
  895 ms with every source, sync and the LFO on the cutoff (233 ns). The plan's budget is 1200 ns.

## Revision 2 (2026-12-03): block-rendered voices, allocation and cost

Measured by the orchestrator at integration, the synth alone in its own process
(`tests/integration/alloc-sub.slow.test.ts`): **50,884 bytes of heap growth per 128-frame block
with six voices held** (about 66 bytes per voice per sample: four boxed numbers), 65,921 with
notes playing. The cause is per-sample calls into `src/dsp/core` whose returned numbers are boxed
(plans/T01-dsp-core.md, Revision 2). The synth is also now the largest share of the studio's
cost: 16.8 of 25.9 percentage points of real time on the busy song, for four tracks.

- Render each voice a block at a time through the core's new block methods: oscillators,
  envelopes, LFO and noise into preallocated per-voice buffers, the mixer and drive over those
  buffers, the ladder over the mixed buffer with cutoff ramped per control tick. No call that
  returns a number per sample may remain in the voice loop.
- Targets: `tests/integration/alloc-sub.slow.test.ts` under 2 B per block held, and under 200 B
  per note event; cost at or under 0.10 microseconds per voice-sample for the default patch
  (it measured 0.17) and for the PWM pad (0.20).
- The sound may change only within the existing tests' tolerances; every test in
  `tests/dsp/sub/` still passes, and the 141 preset tests (`tests/presets`) too: the presets were
  level-matched against the first version.
- Move the speed assertion out of `tests/dsp/sub/robust.test.ts` into a `.slow.test.ts` file
  (AGENTS.md, "Ordinary tests and slow tests").

Progress:

- [ ] voices rendered by block; no per-sample call returning a number
- [ ] allocation at the floor held, small per note event
- [ ] cost at or under 0.10 microseconds per voice-sample
- [ ] speed assertion moved to a slow test
