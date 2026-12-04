---
id: T01
title: DSP core primitives
status: in-progress
owner: Opus
owns:
  - src/dsp/core/
  - tests/dsp/core/
depends: [T00]
updated: 2026-12-03
---

# T01 DSP core primitives

## Goal

The small, fast, well-tested building blocks every instrument and effect is made from. Three
other tasks (T02 sub synth, T03 FM synth, T04 drums, T05 effects) start the moment this lands and
build only on what is exported here, so the interface below is the deliverable as much as the code.

## Approach

Pure TypeScript classes with per-sample `next()`/`process(x)` methods, state in plain number
fields (no arrays per sample, no allocation after construction), sample rate passed to the
constructor. Double precision inside; callers write to `Float32Array`.

## Interfaces (export all of these from `src/dsp/core/index.ts`)

Keep these names and shapes. Add methods if you need them; do not remove or rename.

- `rng.ts`: `class Rng { constructor(seed: number); next(): number /* [0,1) */; bipolar(): number /* [-1,1) */; int(n: number): number /* 0..n-1 */; fork(salt: number): Rng }`
  (a small fast generator such as mulberry32 or xorshift32; `fork` gives an independent stream).
  `hash32(a: number, b: number): number` and `hashUnit(a, b): number /* [0,1) */` for stateless randomness.
- `math.ts`: `TAU`, `clamp(x, lo, hi)`, `lerp(a, b, t)`, `dbToGain(db)`, `gainToDb(g)`,
  `softClip(x)` (a cheap tanh-like saturator, odd, within -1..1), `fastTanh(x)`,
  `semitonesToRatio(st)`, `centsToRatio(ct)`, `equalPowerPan(pan): [left, right]` plus
  allocation-free `panLeft(pan)`, `panRight(pan)`.
- `smooth.ts`: `class Smoother { constructor(sampleRate, timeMs = 10, initial = 0); set(target); snap(value); next(): number; readonly value: number; isSettled(): boolean }` (one-pole).
- `osc.ts`:
  - `class PolyBlepOsc { constructor(sampleRate); setFreq(hz); setShape(shape: 'saw'|'pulse'|'triangle'|'sine'); setPulseWidth(w /* 0.05..0.95 */); reset(phase = 0); next(): number; readonly phase: number; readonly wrapped: boolean /* true on the sample the phase wrapped, for hard sync */; syncTo(fraction: number) /* restart mid-sample for hard sync, band-limited */ }`
    Saw and pulse use polyBLEP; triangle is an integrated band-limited square or polyBLAMP.
  - `class SineOsc { constructor(sampleRate); setFreq(hz); reset(phase = 0); next(): number; nextPm(phaseOffset: number): number /* phase modulation in cycles, for FM */ }`
  - `class Noise { constructor(rng: Rng); white(): number; pink(): number }`
- `filter.ts`:
  - `class OnePole { constructor(sampleRate); setCutoff(hz); lp(x): number; hp(x): number; reset() }`
  - `class Svf { constructor(sampleRate); set(cutoffHz, q /* 0.5..20 */); process(x): void; lp, bp, hp, notch: number (the outputs of the last process); reset() }` (TPT / zero-delay-feedback state-variable filter, stable under fast modulation).
  - `class Ladder { constructor(sampleRate); set(cutoffHz, resonance /* 0..1, self-oscillates near 1 */, drive /* 0..1 */); process(x): number /* 24 dB/oct low-pass */; reset(); readonly lp2: number /* the 12 dB tap */ }`
    (a zero-delay-feedback 4-pole ladder with a tanh in the feedback path; passband gain compensated so raising resonance does not thin the bass by more than about 6 dB).
  - `class Biquad { constructor(sampleRate); setLowpass(hz, q); setHighpass(hz, q); setBandpass(hz, q); setPeak(hz, q, gainDb); setLowShelf(hz, gainDb); setHighShelf(hz, gainDb); process(x): number; reset() }` (RBJ cookbook, transposed direct form II).
  - `class DcBlock { constructor(sampleRate); process(x): number; reset() }`
- `env.ts`:
  - `class Adsr { constructor(sampleRate); set(attackS, decayS, sustain /* 0..1 */, releaseS); gate(on: boolean); next(): number; readonly idle: boolean; reset() }` Exponential decay and release, near-linear attack, no click on retrigger (continues from the current level).
  - `class DecayEnv { constructor(sampleRate); trigger(level = 1); setDecay(seconds /* time to -60 dB */); setAttack(seconds); next(): number; readonly idle: boolean; reset() }` for drums.
- `lfo.ts`: `class Lfo { constructor(sampleRate, rng: Rng); setRate(hz); setShape(shape: 'sine'|'triangle'|'saw'|'square'|'random'); reset(phase = 0); next(): number /* -1..1 */ }`
- `delay.ts`:
  - `class DelayLine { constructor(maxSamples: number); write(x); read(delaySamples: number): number /* linear */; readCubic(delaySamples): number; tap(wholeSamples): number; clear() }` (power-of-two ring buffer).
  - `class Allpass { constructor(maxSamples); setDelay(samples); process(x, gain): number; clear() }`
  - `class Comb { constructor(maxSamples); setDelay(samples); process(x, feedback, damp /* 0..1 */): number; clear() }`
- `fft.ts` (for tests and offline analysis, may allocate): `fft(re: Float64Array, im: Float64Array): void` (radix 2, in place), `magnitudes(signal: Float32Array | Float64Array, size: number): Float64Array` (Hann window, size/2 bins),
  `peakHz(signal, sampleRate, loHz?, hiHz?): number` (largest bin refined by parabolic interpolation, good to a few cents), `bandLevelDb(signal, sampleRate, loHz, hiHz): number`, `rms(signal)`, `peak(signal)`.
- `index.ts`: re-export everything.

## Checks (tests under `tests/dsp/core/`)

- Rng: same seed gives the same sequence, different seeds differ, `next()` stays in [0,1), mean near 0.5 over 100k draws.
- PolyBlepOsc at 48 kHz: frequency within 1 cent at 55, 440 and 3520 Hz (`peakHz`); for a 3520 Hz saw every alias (a spectral peak that is not a harmonic) is at least 50 dB below the fundamental; pulse width 0.5 has even harmonics at least 40 dB down; output stays within -1.2..1.2; a hard-synced oscillator's alias floor is at least 40 dB down.
- SineOsc `nextPm(0)` equals `next()`; total harmonic distortion below -90 dB.
- Svf: at cutoff 1 kHz, q 0.707 the low-pass is -3 dB (within 0.5 dB) at 1 kHz and about -12 dB per octave above; stays finite when cutoff jumps between 50 Hz and 15 kHz every sample.
- Ladder: -24 dB per octave above cutoff (within 3 dB at two octaves), resonance near 1 self-oscillates within 3% of the cutoff frequency, never NaN with drive 1 and a full-scale square input for 5 seconds, cutoff clamps safely near Nyquist.
- Biquad: each kind's gain at its centre or corner matches the formula within 0.2 dB.
- Adsr: reaches 99% in the attack time (within 15%), sustains at the level, falls to -60 dB in the release time (within 20%), `idle` afterwards; a retrigger mid-release has no jump larger than the per-sample attack slope.
- DecayEnv: -60 dB at the decay time (within 10%).
- DelayLine: an impulse read at 100.5 samples lands between samples 100 and 101 with the right weights; Comb and Allpass ring at the expected period; Allpass has flat magnitude (within 0.1 dB).
- fft: a 1 kHz sine at 48 kHz gives `peakHz` within 0.5 Hz; Parseval within 1e-9.
- Speed, printed not asserted: million samples of each of PolyBlepOsc, Ladder and Svf on this machine, in ms.

`npm run check:task -- T01` passes.

## Progress

- [ ] rng, math, smooth
- [ ] osc
- [ ] filter
- [ ] env, lfo
- [ ] delay
- [ ] fft
- [ ] tests green, speeds noted here

## Decision log
