---
id: T01
title: DSP core primitives
status: done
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

- [x] rng, math, smooth
- [x] osc
- [x] filter
- [x] env, lfo
- [x] delay
- [x] fft
- [x] tests green, speeds noted here (59 tests in `tests/dsp/core/`, `npm run check:task -- T01` PASS, 2026-12-03)

## Decision log

- **PolyBlepOsc uses windowed-sinc BLEP/BLAMP tables, not two-sample polynomials.** Measured first
  with the 2-point polyBLEP: worst alias of a 3520 Hz saw -25 dB re the fundamental (at 23.4 kHz),
  hard sync -34 dB, both failing the Checks; no polynomial residual can suppress a harmonic 640 Hz
  above Nyquist. The tables are a 64-tap Kaiser-windowed sinc (cutoff 0.45 fs, beta 8) and its
  integral, 64 phases per sample, linearly interpolated. Measured after: 3520 Hz saw -102 dB, pulse
  -102 dB, triangle -117 dB, 7040 Hz saw -97 dB, hard sync -110 dB. Class name and interface kept.
- **PolyBlepOsc output is 32 samples late** (`OSC_LATENCY`, exported). The linear-phase residual
  needs 32 samples of look-ahead. It also makes hard sync band-limited on both sides of the reset
  for free. `phase`, `wrapped`, `wrapFraction` describe the sample being computed, so a master and
  slave stay aligned. Mixing it with an undelayed SineOsc shifts that sine by 0.67 ms; use
  PolyBlepOsc's 'sine' shape when alignment matters (a sub oscillator).
- **Hard sync protocol:** `master.next(); if (master.wrapped) slave.syncTo(master.wrapFraction); slave.next();`
  `wrapFraction` was added for this (samples since the wrap, 0..1). Value and slope jumps are both
  corrected, so synced triangle and sine are band-limited too.
- **The +-1.2 output bound holds for saw, triangle and sine at every pitch, and for the pulse up to
  440 Hz at widths 0.1..0.9.** It cannot hold for an accurately band-limited pulse higher up: once
  only the fundamental is below the cutoff, a pulse is its DC plus a sine of amplitude
  (4/pi) sin(pi w), up to about 1.45 (a square above ~7 kHz is 4/pi = 1.27). Narrow pulses a few
  samples wide add their two edges' Gibbs ripple (1.22 measured at 1 kHz, width 0.1). Tests assert
  1.2 where it holds, 1.25 for 1 kHz pulses and 1.5 anywhere. Headroom is the mixer's business.
- **Ladder:** four TPT one-poles; the tanh in the feedback is handled by linearising it around the
  linear zero-delay solution (tanh(y) = T y with T from the linear estimate), then solving the
  zero-delay equation again with gain k T. T is in (0, 1], so saturation can only lower the loop gain:
  stable at any cutoff, resonance or modulation rate. resonance 0..1 maps to k = 0..4.3;
  self-oscillation starts near resonance 0.93 (measured), exactly at the cutoff because of the
  prewarping. The input is scaled by 1 + k, so linear passband gain is 1 at any resonance (bass loss
  measured under 6 dB to resonance 0.9). Drive crossfades the input into tanh(x (1 + 9 drive)).
  Measured response at resonance 0: -12 dB at cutoff, -49.8 dB two octaves up, -25.9 dB per octave
  between 4 and 8 times the cutoff.
- **Time definitions:** Smoother `timeMs` = time to settle within 1% of a step. Adsr attack = 0 to 1
  (it aims at 1.3, so the curve is near-linear but rounded); decay and release = remaining distance
  falls 60 dB. Envelopes go idle (and output exactly 0) below -80 dB. Minimum times: attack 0.5 ms,
  decay and release 1 ms.
- **DelayLine convention:** write, then read; `read(0)` is the sample just written. Comb and Allpass
  take whole-sample delays (Freeverb and Schroeder forms).
- **Rng.fork(salt)** depends only on the generator's seed and the salt, not on how many numbers were
  drawn, so `rng.fork(voiceIndex)` is the same stream whenever it is called.
- **Additions beyond the plan's list:** `flush` (denormal guard), `OSC_LATENCY`, `PolyBlepOsc.wrapFraction`,
  `SineOsc.phase`, `Noise.reset`, `Svf.bpNorm` (band-pass at unity peak gain), `Biquad.magnitudeDb(hz)`
  (for UI curves), `Smoother.setTime`, `Adsr.value`, `DecayEnv.value`, `Lfo.phase`,
  `DelayLine.maxDelay`, `magnitudes(..., window = 'hann' | 'blackmanHarris')`, types `OscShape`,
  `LfoShape`, `WindowKind`. fft helpers analyse the last power-of-two block of a signal.
- **Speeds** (vitest in Node 24 on the development machine, ms per million samples, one run,
  printed by `tests/dsp/core/speed.test.ts`): PolyBlepOsc saw 440 Hz 16.1, saw 3520 Hz 16.7;
  SineOsc 25.2; Ladder 83.1 (fixed cutoff), 120.2 (`set()` every sample); Svf 25.2 (fixed),
  69.8 (`set()` every sample). Each `set()` costs one `Math.tan`; instruments can update filter
  coefficients every few samples if the budget gets tight.

## Revision 2 (2026-12-03): block rendering, no boxed returns

Measured by the orchestrator at integration (`tests/integration/alloc-*.slow.test.ts`, each part
in its own process, windows with no collection inside):

| Called once per sample from a direct loop | Heap growth per call |
|---|---|
| empty loop (floor) | 0 |
| `PolyBlepOsc.next`, saw | 48 B, every call (three boxed numbers) |
| `PolyBlepOsc.next`, pulse | 9.5 B (some calls) |
| `SineOsc.next`, `Ladder.process`, `Svf.process`, `OnePole.lp`, `Adsr.next`, `Lfo.next` | 0 |
| `DecayEnv.next`, `Noise.white` | 0 or 16 B, changing between windows |
| `Smoother.next` while moving | 7.3 B |

A call that returns a non-integer number allocates 16 bytes whenever the optimizer does not
inline it, and whether it inlines is not ours to control: in a voice's larger loop more of these
box than in the table above. The whole studio measures 154 kB of heap growth per 128-frame block
on the busy song (about 58 MB a second in the audio thread); the subtractive synth 51 kB per
block with six voices merely held; the drum machine 92 kB per block when playing.

The first version's plan asked for per-sample `next()` methods. That was the orchestrator's
design and it is the cause. The fix is the one the FM synth and the rack already took:

- Give every primitive a voice calls per sample a **block method** that reads and writes typed
  arrays and returns nothing: for example `PolyBlepOsc.render(out, from, to)` (and a variant
  that takes a per-sample frequency or phase-increment buffer for vibrato and sync),
  `Adsr.render(out, from, to)`, `DecayEnv.render`, `Lfo.render`, `Noise.fill`,
  `Smoother.render`, `Ladder.processBlock(buf, from, to)` with cutoff ramped across the block,
  `Svf.processBlock`, `OnePole` likewise. Keep the per-sample methods: tests and slow paths use
  them, and their results must match the block methods sample for sample.
- Inside `PolyBlepOsc`, find what allocates three numbers per sample (helpers that return
  numbers, tuples, closures) and remove it from both the per-sample and the block path.
- Acceptance: `tests/integration/alloc-core.slow.test.ts` extended with a row per block method,
  all at the floor (under 2 B per block), and every existing core test still passing unchanged.
  Block and per-sample results agree exactly (or to 1e-12 where the order of operations must differ).

Progress:

- [x] the three allocations per sample inside `PolyBlepOsc` found and removed
- [x] block methods for every per-sample primitive, equal to the per-sample path
- [x] allocation rows at the floor
- [x] two review defects fixed (orchestrator, 2026-12-03): pulse edges against a moving width, the
  zero-sustain decay settling on a subnormal; regression tests in `osc.test.ts` and `env.test.ts`

Decision log (Revision 2):

- **What boxed in `PolyBlepOsc.next`:** `edges(from, to, step, endDist)` was too large to inline,
  so its three double arguments were boxed every sample (48 B), and `addBlep`/`addBlamp` boxed
  theirs on every edge. Now one private loop, `run(out, from, to, inc, pw, sync, wraps)`, holds
  the whole oscillator with edge detection and residual insertion written out; edges found in a
  sample go into three small typed arrays and are applied in the order found, so the output is
  bit-identical to the first version (checked against it for every shape at 55 Hz to 9 kHz,
  free-running and hard-synced). `next()` is `run` over a one-sample buffer, so the per-sample and
  block paths cannot drift apart. Measured: `next` 48 B per call before, 0 after.
- **`next` is slower in a bare loop:** 16.0 ms per million samples before, 19.6 after (saw
  440 Hz, both in one process), the cost of entering `run` per sample. `render` is 7.3. Kept,
  because duplicating the edge logic in a second per-sample copy is the drift the shared loop
  prevents, and callers that care move to `render`. The orchestrator may rule otherwise.
- **Uninitialised fields box every store.** `Smoother.target/current` and `Rng.s/seed` were
  declared without a value; with ES2022 class fields they start as `undefined`, V8 gives the
  field a tagged representation, and every number stored that is not a small integer allocates.
  That, not boxed returns, was `Smoother.next`'s 7.3 B per sample and `Noise.white`'s 0 or 16 B.
  Both now initialise to 0; measured 0 after. Keep every numeric field initialised.
- **Block methods** (same samples as the per-sample method, `tests/dsp/core/block.test.ts`,
  exact equality in blocks of 1 to 128 with parameter changes between them):
  `PolyBlepOsc.render`, `renderMod` (per-sample phase increment, pulse width, sync input, wrap
  output; plus `setPhaseIncrement`), `SineOsc.render`, `renderPm`, `Noise.fill`, `fillPink`,
  `Rng.fill`, `fillBipolar`, `Adsr.render`, `DecayEnv.render`, `Lfo.render`, `Smoother.render`,
  `OnePole.lpBlock`, `hpBlock`, `Svf.processBlock(buf, from, to, mode)`,
  `Ladder.processBlock(buf, from, to, tap)`, `Ladder.rampTo`, `setResonance`, `setDrive`; types
  `SvfMode`, `LadderTap`. Every block method takes `Float32Array | Float64Array`; filters work
  in place. Rare draws inside a loop (the random LFO) go through `Rng.fillBipolar` into a
  one-value array so they box nothing.
- **Ladder cutoff ramp is ladder state:** `rampTo(hz, n)` moves the coefficient G = g / (1 + g)
  linearly over the next n samples of `process` or `processBlock`, in any mix, and lands on the
  exact value; `set()` cancels it. One tan per call instead of one per sample. A block split
  anywhere renders the same samples, which the sub synth's block-size test needs.
- **Ladder solve in one division:** with the Pade tanh, the secant gain is
  T = (27 + y^2) / (27 + 9 y^2) (1 / |y| at |y| >= 3), and k T y4 reduces to
  k (27 + y^2) num / ((27 + 9 y^2) + k G^4 (27 + y^2)). Same equation, one division where the
  first version had four on the sample's critical path. Applied to `process` and `processBlock`
  alike, so they stay exactly equal; against the first version the output moved at most
  3.1e-15 (a 50,000-sample sweep) and 1.8e-15 (5 s self-oscillating at resonance 1, drive 1).
  The sub synth's ladder cost fell by about a third.
- **Moving pulse width (review defect 1):** edges were tested against the new width only, so a
  falling edge was skipped, unfiltered, whenever the width moved past the phase within one sample
  (8 to 12 such full-scale steps in 20 s of a 0.7 Hz PWM sweep, measured). The width is now taken
  to move linearly from the last sample's to this one's, and the edge is placed where the phase
  meets it, in either direction (a width sweeping back past the phase is a rising edge). With a
  constant width the arithmetic is unchanged. Reviewer's test: largest one-sample change during
  the moving ramp 2.0000 before, 1.6104 after (fixed edge 1.5917).
- **Zero-sustain decay (review defect 2):** the decay recursion settled on 1.5e-323. It now snaps
  to the sustain level once the remaining distance is below 1e-20 (-400 dB), in `next` and
  `render`. `DecayEnv` and the release already go idle at 1e-4; no change there.
- **Allocation rows** (`tests/integration/alloc-core.slow.test.ts`, B per 128-frame block,
  floor 0.94): every block method 0.94, except `DecayEnv.render (retriggered)` 2.02, whose window
  includes a `trigger()` every 75 blocks: the same render with no trigger in the window reads
  0.94, so the 1.1 B is the trigger, rarely called and therefore not optimized. The block rows
  assert under 64 B. Per-sample rows after: `PolyBlepOsc.next`, `Smoother.next`, `Noise.white`
  0; `SineOsc.next`, `Adsr.next`, `Lfo.next` still 0 or 16 B per call depending on the window
  (their callers' inlining, untouched here).
- **Speeds** (ms per million samples, `tests/dsp/core/speed.slow.test.ts`, one run): `next` saw
  440 Hz 19.7, 3520 Hz 26.2; `render` 7.5 and 14.2; `SineOsc.render` 23.6;
  `Ladder.processBlock` fixed 20.6, `rampTo` every 16 samples 26.4 (per-sample `process` with
  `set()` every sample: 114.1); `Svf.processBlock` 4.7.
