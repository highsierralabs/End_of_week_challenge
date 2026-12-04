---
id: T02
title: Subtractive synth
status: planned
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

- [ ] parameter table
- [ ] voice (oscillators, mixer, filter, envelopes)
- [ ] allocation, mono and unison, glide
- [ ] LFO and modulation
- [ ] tests green, speed noted

## Decision log
