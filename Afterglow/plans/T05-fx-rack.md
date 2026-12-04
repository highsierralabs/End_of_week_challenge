---
id: T05
title: Effects rack
status: done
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

- [x] parameter table
- [x] chorus
- [x] tape delay
- [x] reverb
- [x] compressor, tape, limiter
- [x] rack wiring, idle skipping
- [x] tests green, speed noted (38 passing tests in four files, T05 gate PASS on 2026-12-03)

## Decision log

- The registry entry is `FX_DEF.create(sampleRate, seed)`. Each send class also accepts `(sampleRate, seed = 0)` and exposes `process(inL, inR, outL, outR, from, to)`. Each master class accepts `(sampleRate)` and processes its stereo buffers in place.
- The 23 panel controls use the six groups in the parameter table. Return levels, tone, depth, size, drive and amount are normalized to 0..1. Tempo divisions are indices into the seven note lengths. Time controls use Hz, ms or seconds as labelled, and master trim uses dB.
- Controls snap before the first sample and ramp during playback. Reset clears audio history, restores seed-derived modulation phases and retains the requested patch and tempo so a transport restart can reproduce the same render.
- Chorus uses two cubic taps per side around 10.5 ms. Modes select or blend opposing sweeps at a rate ratio of 1.43. Both taps coincide at zero depth so there is one fixed delay and no comb filtering.
- Delay changes crossfade read heads over 25 ms and queue the latest destination during an existing fade. Filtering and saturation are inside the feedback loop. Ping-pong injects the stereo sum on the left so even a centred source alternates sides.
- The plate uses different input allpasses per channel, eight unequal delays and a normalized Hadamard matrix. Two delays move independently. Per-line loss follows traversal time, with a 4.2 kHz damping crossover and low-band compensation to keep broadband decay near the knob setting.
- Reverse-integrated stereo impulse energy fitted from -10 to -45 dB gave 0.290 and 0.299 s for 0.3 s, 2.132 and 2.120 s for 2.2 s, and 11.821 and 12.631 s for 12 s across the tested sizes, damping settings and rates. At default settings the late-tail channel correlation was 0.054. The largest persistent peak above neighbouring FFT bins was 5.63 dB.
- Each send sleeps after silent input and sub-1e-6 internal activity persist past its longest hidden delay. The test for silence after 30 seconds uses the default patch. Long tempo divisions and high feedback deliberately retain repeating echoes.
- The stereo compressor uses the louder channel, a 6 dB knee and a release that lengthens with reduction. Its meter excludes make-up gain. Tape adds a low bump and level-dependent treble loss around a biased cubic soft clip. At full drive and full-scale 5 kHz, the worst non-harmonic FFT bins were -97.5 dBc at 44.1 kHz and -93.7 dBc at 48 kHz, so the tape runs at the input rate.
- The limiter delays both channels by `round(0.0015 * sampleRate)` frames (66 or 72). Its peak deque and moving average of safe gains anticipate transients across the whole look-ahead. A downward-rounded Float32 ceiling and a final clamp bound the stored samples. The meter adds compressor and limiter reduction.
- A warmed Node/Vitest run took 1570.9 ms for 10 seconds of stereo at 48 kHz, 128 frames per call, with all sends and the master busy. This measures the rack alone on the development machine.
- Revision 2 measured 132.21 B/block busy and 370.53 idle across 20,000 blocks after collection. These readings measure net nursery growth and vary with intervening collections. Allocation sampling found hot numeric calls in the sends and master. In a separate 256-block silent compressor probe, moving the attack/release interpolation into its respective branches reduced growth from 2,058.97 to 11.44 B/block, a difference of one 16-byte box per sample.
- Render each active send into constructor-owned block buffers and bind numeric helpers once. Ramps still advance per sample, with settled values reused. Separate the two chorus channels, echo injection, plate input diffusion and tape channels into block loops to avoid passing boxed samples through large nested calls. The cubic taps, eight-line matrix and limiter look-ahead are retained.
- Interpolate the six slow modulation sines over a persistent 32-frame interval. A ten-second seeded busy stereo comparison against the committed rack gave a peak absolute difference of 0.0000591 and RMS difference of −91.65 dB relative to the original output.
- Master stages skip silent blocks once their detector, filter or look-ahead state has drained. Control ramps advance while the master sleeps. The rack probe then measured 0.14 B/block busy and 0.15 idle, with an empty-loop floor of 0.15.
- Warm Node/Vitest timings in ms per 10 s of audio, before → after: chorus 172.4 → 38.8, delay 314.0 → 31.8, plate 632.4 → 192.6, compressor 109.4 → 28.2, tape 291.0 → 10.6, limiter 56.9 → 13.4. The whole rack measured 1,633.1 → 323.5 busy (3.24% of real time) and 430.6 → 8.0 idle (0.08%). Each timing uses 128-frame blocks at 48 kHz and includes the same stereo dry-buffer copies.

## Revision 2 (2026-12-03): allocation and cost

Found at integration by the orchestrator, with the rack registered for real:

- **It allocates.** The engine's allocation test (`tests/dsp/engine/perf.test.ts`, which uses
  this rack with silent instruments) measures about 60 bytes of young-generation growth per
  128-frame block, stopped and playing alike, twice running; with the placeholder rack it measured
  0.15. Find what allocates in `processSends` / `processMaster` (boxed numbers returned from
  helpers, tuples, closures, `arguments`, array destructuring) and remove it. Check with that
  test's method (`--expose-gc` style heap readings as the engine test does) in a test of your own.
- **It costs too much.** With all four real modules, the engine's busy 8-track song takes 50.7%
  of real time on one desktop core in Node; the rack alone is 16.5 points of that, and it runs
  whenever anything sounds. Target: **5% of real time or less** for the busy case (all three
  sends fed, master working), and near zero when its inputs are silent and its tails have died.
  Measure each effect by itself first (print ms per 10 s), then cut where the time is: fewer
  per-sample `set` calls on filters (update coefficients per block or when a parameter moves),
  cheaper interpolation where cubic is not audible, a smaller reverb network or fewer modulated
  lines, block-rate LFOs, no transcendental functions per sample, oversampling only where the
  alias measurement needs it.
- The sound may change only within the existing tests' tolerances. Every test in
  `tests/dsp/fx/` still passes; add the per-effect timings and the allocation test.

Progress:

- [x] allocation found and removed (measured before and after)
- [x] per-effect cost measured
- [x] busy rack at or under 5% of real time
