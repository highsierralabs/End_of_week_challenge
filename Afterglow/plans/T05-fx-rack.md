---
id: T05
title: Effects rack
status: planned
owner: Astra
owns:
  - src/dsp/fx/
  - tests/dsp/fx/
depends: [T00, T01]
updated: 2026-12-03
---

# T05 Effects rack

## Goal

The three send effects and the master chain that make a dry synth mix sound like a record
(architecture §4): a lush stereo chorus, a tape delay, a plate-like reverb, and on the master a
glue compressor, tape saturation and a limiter. It implements `FxRack` and exports an
`FxRackDef` (`src/contracts/dsp.ts`). Built only from `src/dsp/core` (T01).

## Approach

- **Chorus** (`chorus.*`): the bucket-brigade ensemble sound: two or three modulated delay lines
  around 5 to 15 ms with slow LFOs in different phases, cubic interpolation, a mild low-pass in
  the wet path, stereo by opposite modulation. Parameters: `rate`, `depth`, `mode` (enum: I, II,
  I+II in the manner of the classic two-button choruses), `tone`, `level`.
- **Tape delay** (`delay.*`): stereo, time synced to the tempo (`delay.time` enum: 1/16, 1/8T,
  1/8, 1/8 dotted, 1/4, 1/4 dotted, 1/2) through `setTempo`, with smooth time changes (crossfade
  or slew, never a click or a zipper), feedback up to 0.95 with a low-pass and a high-pass in the
  loop (`tone`), gentle saturation in the loop so repeats soften, wow and flutter (`wobble`),
  `mode` (enum: stereo, ping-pong), `level`.
- **Reverb** (`reverb.*`): a plate-like reverb with a smooth dense tail and no metallic ring: a
  feedback delay network of 8 lines with a Hadamard or Householder mix, or a Dattorro plate.
  Input diffusion all-passes, pre-delay, damping, low cut on the input, slow modulation of a
  couple of lines to break up modes, true stereo out. Parameters: `size`, `decay` (0.3 to 12 s),
  `damp`, `predelay`, `lowCut`, `level`.
- **Master** (in `processMaster`, in place):
  - `comp.*` glue compressor: stereo-linked, feed-forward, soft knee, program-dependent release;
    `amount` (one knob moving threshold and ratio together, 0 = off), `attack`, `release`,
    automatic make-up.
  - `tape.*` saturation: a smooth asymmetric soft clip with a little level-dependent high
    roll-off and a low bump; `drive` (0 = clean), `tone`; 2x oversampled if measured aliasing
    needs it.
  - `master.gain` (dB) and a look-ahead brick-wall limiter (about 1.5 ms look-ahead, fast attack,
    100 ms release) with a ceiling of -0.3 dBFS. After it the output never exceeds -1..1.
  - `gainReduction()` reports compressor plus limiter reduction in dB.
- `processSends` ADDS the wet signals into `outL`/`outR` (it never clears them, and it must not
  read `outL`/`outR` as input). Silence in gives silence out once tails have died; when the
  input has been silent and the tails are below -120 dB each effect skips its work.
- Parameter changes are smoothed. `setParam` clamps and ignores unknown ids (the engine's own
  `duck.*` ids will arrive here too and must be ignored). `reset()` clears every buffer.
- No allocation in the process methods; all delay memory is allocated in the constructor for the
  given sample rate (44.1 or 48 kHz, tempo down to 60 bpm: a half note is 2 s).
- Defaults: a tasteful rack that flatters a synth mix with all sends at moderate levels.

### Parameter table (`FX_PARAMS`, about 30 entries)

Groups in panel order: `Chorus`, `Delay`, `Reverb`, `Compressor`, `Tape`, `Master`. Labels 12
characters or fewer; every spec has a `hint`.

## Interfaces

`src/dsp/fx/index.ts` exports `FX_DEF: FxRackDef` and `FX_PARAMS`. Also export the individual
effect classes (`Chorus`, `TapeDelay`, `PlateReverb`, `GlueCompressor`, `TapeSaturator`,
`Limiter`) so they can be measured one at a time and reused later.

## Checks (tests under `tests/dsp/fx/`)

- Chorus: a 440 Hz sine in gives sidebands (the wet signal's pitch wobbles) and left differs from right; depth 0 gives a plain short delay; level 0 adds nothing.
- Delay: an impulse at 120 bpm with time 1/8 comes back 250 ms later (within 1 ms), then again at feedback level; ping-pong alternates sides; each repeat is duller than the last; changing the time mid-signal produces no sample-to-sample jump above 0.3; feedback 0.95 with a loud input stays bounded for 60 s.
- Reverb: an impulse gives a tail whose energy decays to -60 dB within 20% of `decay` (measure the slope); the tail's spectrum has no peak more than 12 dB above its neighbours (no ringing); left and right are decorrelated (correlation below 0.3); pre-delay delays the onset; damping shortens the highs.
- `processSends` adds: with zero inputs and non-zero `out`, `out` is unchanged after tails die; inputs are not required to survive.
- Compressor: a tone stepping from -30 to -6 dBFS is reduced after the attack time by an amount that rises with `amount`; amount 0 is bit-transparent apart from the limiter.
- Tape: drive 0 is clean (THD below -60 dB at -12 dBFS); drive 1 adds mostly odd and some even harmonics and never exceeds the ceiling; aliasing products of a 5 kHz tone at drive 1 are below -50 dB.
- Limiter: any input (a 10x overdriven mix, impulses of 5.0, DC of 2.0) leaves every output sample within -1..1 and peaks at the ceiling within 0.5 dB; a signal below the ceiling passes unchanged apart from the look-ahead delay.
- `gainReduction()` is 0 when idle and negative when working.
- Silence in, silence out: after 30 s of zeros every output sample is exactly 0 or below -140 dB.
- Determinism, robustness fuzz (random `setParam` on every id with values beyond both ends and NaN, random tempos, noise bursts; never NaN, never beyond 1 after the master), `from`/`to` honoured, block-size independence (within -80 dB).
- Table integrity. Speed printed: ms for 10 s of all three sends plus the master, busy.

`npm run check:task -- T05` passes.

## Progress

- [ ] parameter table
- [ ] chorus
- [ ] tape delay
- [ ] reverb
- [ ] compressor, tape, limiter
- [ ] rack wiring, idle skipping
- [ ] tests green, speed noted

## Decision log
