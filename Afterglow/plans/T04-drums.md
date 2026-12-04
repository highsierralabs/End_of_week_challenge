---
id: T04
title: Drum machine
status: done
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

- [x] parameter table
- [x] kick, snare, clap, rim
- [x] hats, cowbell, crash, ride (metallic bank)
- [x] toms
- [x] gated room
- [x] tests green, speed noted

## Decision log

- 2026-12-03 **Every hit sounds exactly 1 ms after its noteOn, on every lane** (`max(OSC_LATENCY, round(0.001 * sr))` = 48 samples at 48 kHz, 44 at 44.1 kHz). That pre-roll does three jobs: a ringing voice fades linearly to zero across it, so a retrigger never clicks (the plan's 1 ms fade); the metal voices restart their band-limited squares at noteOn, so the 32-sample oscillator latency is used up before the envelope opens; and all lanes stay aligned to the sample with each other. Measured onset: 1.00 ms on all twelve lanes.
- 2026-12-03 Metal oscillators run freely and are restarted (at seeded random phases) only when a voice starts from silence. Restarting a ringing voice would cut its tail to zero in the middle of the fade.
- 2026-12-03 A pre-roll that ends on the last frame of a block starts its hit (and opens the room gate) at frame 0 of the next block (`Lane.due`). Starting it at the end index lost the gate whenever a block boundary fell there; found by the block-size test.
- 2026-12-03 Block-size independence is exact (tested bit for bit at blocks of 1, 7, 33, 64, 100, 128). It needed: voices stop by a per-sample check; a voice's `active` is judged on its state now, not at the last block end; a choke renders the voice only up to the choke's last sample, so its noise generator advances the same number of draws whatever the block size; the room's gate and quiet detection are per sample.
- 2026-12-03 The closed hat chokes the open hat at the closed hat's noteOn (not 1 ms later): the open hat falls 60 dB in 12 ms and stops at -100 dB (20 ms). A pending open hat is cancelled. noteOff and allNotesOff do nothing: drum tails ring out, and an open hat is not cut by its own note end (the sequencer sends one after every step).
- 2026-12-03 Two hits on one lane within the pre-roll are one hit at the louder velocity.
- 2026-12-03 Velocity: gain = v^1.25, times 0.85 below the accent threshold (110/127). Velocity 0.5 measures 4..12 dB under 1 on every lane (tested); an accent is 1.4 dB up on the curve and also brightens: deeper kick sweep and more click, brighter snare wires, clap, hats and cymbals, more tom bend, a harder cowbell clang.
- 2026-12-03 Level parameters are dB, -60..+6, and -60 is silence (gain 0), as on the mixer. Pan law: centre is unity in both channels (a centred drum is as loud as its level says), hard left is unity left and silence right.
- 2026-12-03 Live parameter changes: level, pan, kit.gain and room.level glide (2 ms time constant) while sounding and jump while silent; decay changes take effect at once on a ringing voice; tune, tone and filter settings are read at once but most voices compute their filters at the hit, so they are heard fully from the next hit. room.size moves the comb delays at once (a short glitch in a ringing room), as most hardware does.
- 2026-12-03 The room send is post level, pre pan. Only snare, clap and toms feed it; the kick cannot (tested: identical samples with every send at 1 and the gate open). A hit with a send above 0 opens the gate at its first sample; the gate holds `room.gate` ms, then falls 60 dB in 12 ms. When the gate has shut the room stops computing and clears its buffers, so a closed gate costs nothing and the next hit starts in a quiet room. At the top of the gate range (1000 ms) the gate stays open and the room idles after 50 ms of silence below -140 dB.
- 2026-12-03 Room: six Freeverb-tuned damped combs and two allpasses per side, the right side 23 samples (at 44.1 kHz) longer; size 0..1 scales the delays 0.28..1 and the comb feedback 0.70..0.94 (measured: size 1 rings more than 1.5 times longer to -40 dB than size 0.2). Input gain 0.7: at the default room.level (-2 dB) a snare at send 1 gives a room 2 dB louder than the dry hit over its first 300 ms; at the default send 0.3 the room is 8 dB under the dry hit and 10 dB over the dry tail.
- 2026-12-03 Kit output stage: kit.gain, then kit.drive (crossfade to 0.8 tanh(2x)), then a knee that is the identity up to 1 and approaches 1.5 above it, so nothing can exceed 1.5 (tested: a bar of every lane accented on every 16th, with the room and kit.gain at +6). Non-finite values are replaced by 0 before the knee.
- 2026-12-03 Voice recipes and constants worth knowing: kick sweep starts at tune * 2^(punch * 4.5) and `kick.sweep` is three time constants of the fall; snare upper tone is 1.78 x tune and the body rings 0.07 + 0.35 x decay seconds; clap is three bursts (levels 1, 0.8, 0.9, each falling 40 dB within 0.9 x spread) then a tail at 0.85; rim's lower ring is 0.268 x tune; the metal bank is 205.3, 304.4, 369.6, 522.7, 540 and 800 Hz (x1 hats, x1.17 crash, x0.92 ride); ride ping is two sines at 2950 and 4431 Hz; cowbell is 545 and 807 Hz squares through a band-pass at 1.25 x tune, with a 50 ms clang over a tail set by `cowbell.decay`.
- 2026-12-03 Clap `tone` stands in for a tune control (the clap has no pitch); the tune test moves it and measures the strongest component.
- 2026-12-03 Each lane at its defaults, velocity 1, room off (tests/dsp/drums/report.test.ts; peak dBFS, then the measure of pitch or colour, then the time to fall below -80 dBFS):
  - kick: -4.1 dBFS, fundamental 51 Hz (76% of energy below 150 Hz), 0.75 s.
  - snare: -4.6 dBFS, body peak 190 Hz, 63% of energy above 3 kHz, centroid 6.7 kHz, 0.35 s.
  - clap: -8.2 dBFS, strongest 1.25 kHz, centroid 6.7 kHz, 0.45 s.
  - rim: -6.2 dBFS, ring 1700 Hz, 0.06 s.
  - closed hat: -9.3 dBFS, centroid 13.1 kHz, 0.0% of energy below 2 kHz, 0.08 s.
  - open hat: -9.3 dBFS, centroid 11.7 kHz, 0.0% below 2 kHz, 0.52 s.
  - low tom: -4.8 dBFS, 85 Hz, 0.86 s. Mid tom: -5.1 dBFS, 131 Hz, 0.75 s. High tom: -5.1 dBFS, 191 Hz, 0.61 s.
  - cowbell: -5.7 dBFS, partials 545 and 807 Hz, centroid 715 Hz, 0.44 s.
  - crash: -6.9 dBFS, centroid 9.6 kHz, 2.3 s.
  - ride: -8.6 dBFS, ping 2950 Hz, centroid 5.4 kHz, 2.5 s.
- 2026-12-03 Speed (vitest in Node 24 on the development machine, one run, tests/dsp/drums/speed.test.ts): 10 s of the busy pattern (every lane, ride on eighths, choked hats, crash every other bar, tom fills, gated room) renders in 586 ms with the room and 480 ms without, 5.9% of real time. Separately measured with a throwaway probe, one lane retriggered every 125 ms for 10 s: kick about 50 ms, snare 94, closed hat 94, open hat 122, crash 134, ride 152 (each including about 5 ms of rendering overhead); silent lanes cost nothing. The six band-limited squares make the metal voices the dearest.
- 2026-12-03 No change was needed in src/dsp/core or src/contracts.

## Revision 2 (2026-12-03): block-rendered voices, allocation

Measured by the orchestrator at integration, the drum machine alone in its own process
(`tests/integration/alloc-drums.slow.test.ts`): 1 B per block when silent (the floor), and
**91,821 bytes of heap growth per 128-frame block when playing** (a hit every eight blocks,
lanes in turn). The cause is per-sample calls into `src/dsp/core` whose returned numbers are
boxed, above all the band-limited oscillator at 48 bytes a call, six of them per metal voice
(plans/T01-dsp-core.md, Revision 2).

- Render each lane a block at a time through the core's block methods; no call that returns a
  number per sample may remain in a voice loop or in the room.
- Targets: `tests/integration/alloc-drums.slow.test.ts` under 2 B per block silent and under
  200 B per hit; cost of the busy pattern no higher than now (5.9% of real time).
- The sound may change only within the existing tests' tolerances; every test in
  `tests/dsp/drums/` still passes, and the kit tests in `tests/presets` too.

Progress:

- [x] lanes and room rendered by block; no per-sample call returning a number
- [x] allocation at the floor silent, small per hit

Decision log (Revision 2):

- 2026-12-03 **Shape of every voice's render:** one local loop over the envelopes (and the sines
  of kick, snare, rim, toms and the ride's ping) that writes them into scratch buffers and finds
  the sample where the voice falls silent, by the same per-sample check as before; then the
  noise (`Noise.fill`), squares (`PolyBlepOsc.render`) and filters (`Svf.processBlock`,
  `OnePole.lpBlock`) over exactly the samples that sound, and the mix. Noise, oscillators and
  filters therefore advance by the same count as in the per-sample form whatever the block size,
  and block-size independence stays exact without any other change. Where a noise layer sounds
  only while its own envelope is above -80 dB (kick click, tom stick, rim click), that envelope
  only falls, so those samples are a run from the start of the call and get one fill.
- 2026-12-03 **Pitch envelopes (kick, toms, snare body) keep their own phase accumulators** in the
  local loop, with `Math.sin`, rather than `PolyBlepOsc.renderMod` with a phase-increment
  buffer: that oscillator is 32 samples late (the onset rule would break and the sine would be
  another sine) and `SineOsc` has no per-sample frequency input. The loop calls nothing but the
  `Math.sin` intrinsic, so nothing is boxed, and the samples are the same as before.
- 2026-12-03 **Same samples as the first version, bit for bit.** Every expression keeps its order
  of operations and stays in double precision (scratch buffers are Float64Array, shared by all
  voices through `Scratch` in voice.ts; the metal bank has its own). The six squares are summed in
  order o0 + o1 + ... + o5. `fastTanh` and `softClip` are written out where they ran per sample.
  Checked against renders of the first version saved before any change (scratch, not committed):
  the busy pattern at the defaults, with an open room, with odd settings, at 44.1 kHz and in
  7-frame blocks, and each lane alone over 8.5 s: identical, every sample.
- 2026-12-03 **The room's combs and allpasses are block loops in room.ts** (`BlockComb`,
  `BlockAllpass`), with the arithmetic of the core's `Comb` and `Allpass`, since those work per
  sample and return a number; no core change was needed. The room runs in stretches between gate
  openings: a local loop runs the gate and level glide and finds where the gate shuts, the combs
  and allpasses run over that stretch, and the output loop does the open room's quiet check. When
  the quiet check stops the room early in a stretch, the combs have run past that sample, but they
  are cleared there, and an all-zero line sounds the same wherever its write position is. The
  comb feedback lives in each comb (`setFeedback`), not in `run`'s arguments: passing it boxed it
  on every call the optimizer did not inline (about 140 B per hit, found with the sampling heap
  profiler). Checked against the first version's room, both fed the same random sends with
  openings at frame 0, at the last frame and two in one block, level and size changes, six
  settings at 48 and 44.1 kHz (413 gated closes, 52 quiet stops of an open room): identical, every
  sample and every idle flag.
- 2026-12-03 **Hit path:** the velocity curve is written out in `renderLane` (it was a call
  returning a number, with `Math.pow` in a cold frame: about 30 B per hit); `Math.min` and
  `for...of` are gone from the block and event paths, and the pan pair from `setParam`. What a hit
  still costs, by the sampling heap profiler, is the two numbers boxed at the `voice.start` call
  (one call site for twelve voice classes, about 33 B per hit), the `start` bodies, which run
  rarely and stay in V8's baseline tier (about 50 B), and the seeded restart of the metal
  squares in `arm` (about 16 B). Moving that work into the hot render would remove some of it,
  but the filter `set` calls it makes would still be cold; not done, at 155 B per hit.
- 2026-12-03 **Onset now tested exactly:** every lane's first non-zero sample is the 48th at
  48 kHz and the 44th at 44.1 kHz, loud and soft (`lanes.test.ts`). It was measured in the first
  version and tested only as "within 2 ms".
- 2026-12-03 **Measured before and after** (development machine, Node 24, vitest, one process
  per file; other agents' jobs were running, so timings are approximate):
  - Allocation (`tests/integration/alloc-drums.slow.test.ts`): silent 0.98 B per block before
    and after; playing 52,013 B per block before (the formula gives 416 kB per hit), 20.29 after,
    about 155 B per hit, the same in three runs. Assertions: silent under 4 B per block, under
    320 B per hit.
  - Cost (`tests/dsp/drums/speed.slow.test.ts`, 10 s of the busy pattern): 638 and 653 ms with
    the room, 537 and 524 without, before; 299 and 305 with, 282 and 285 without, after: 3.0% of
    real time, from 6.4%.
  - Sound: RMS difference against the first version -inf dB (identical) on every render above;
    no test or tolerance changed.
