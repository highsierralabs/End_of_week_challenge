---
id: T28
title: Sound, the audible chirp and the ambient bed
status: done
milestone: build-out
owner: T28 builder (Claude Code subagent)
owns:
  - src/audio/
  - tests/audio/
depends: [T00, T13, T25]
updated: 2026-12-05
---

# T28 Sound, the audible chirp and the ambient bed

## Goal

The operator's sound: gravitational-wave chirps made audible from the actual waveform, plus
ambient sound for the scene (architecture §9). No samples, no audio library.

## Approach

- **Pure DSP** (`src/audio/dsp/`, runs in the worklet and in Node tests): a band-limited
  resampler (windowed-sinc with a small table), a one-pole smoother, a state-variable filter,
  a seeded noise source, a soft limiter. No allocation in `process`.
- **Host** (`src/audio/host.ts`): creates the `AudioContext` on the first gesture (the shell's
  first pointer or key event; never before), loads the worklet module with
  `new URL('./worklet.ts', import.meta.url)`, exposes volume, mute and the two layer switches,
  suspends when the tab is hidden, and fails quietly to "sound unavailable".
- **Chirp.** The host feeds the worklet the strain `h+` for the scene's observer (from the wave
  history through `strainAt`) as time-stamped blocks in simulation time, and the current
  mapping from simulation time to audio time.
  - The mapping: audio follows the simulation at the current warp. The heard frequency is the
    true frequency times the warp.
  - **Pitch shift.** If the heard frequency of the dominant component lies between 30 Hz and
    3 kHz it plays as is ("true pitch" shown when warp is 1). Otherwise the worklet resamples
    by a power of two, chosen with hysteresis, to bring it into that band, and the host
    publishes the factor ("pitch raised 2^14 times") for the wave panel. Duration is unchanged:
    a shifted signal is replayed granularly (overlapping windowed grains read at the shifted
    rate), so the sweep's timing still matches the picture.
  - Level: normalise by a slowly adapting peak follower so a strain of 1e-21 is audible, with
    the gain held through the merger so the chirp's own rise in loudness is real and not
    levelled away.
  - Stereo: `h+` left and `hx` right, mixed mostly to centre.
  - A paused simulation is silent; scrubbing does not click (short fades at discontinuities).
- **Ambient bed** (marked as illustration in the notes and the settings): a quiet synthesized
  texture from filtered noise and a few slow oscillators whose parameters follow the scene:
  disk luminosity and inner-edge orbital frequency (pitch and brightness of a low drone),
  fluid accretion rate (a roar that rises with it), the ship's tidal stress (a creak that
  rises towards the limit), the ship's speed. Parameter targets come from the snapshot at
  frame rate and are smoothed in the worklet. Sound has its own switch, separate from reduced
  motion: on at low volume after the first gesture, and the choice is remembered.
- **Captions**: every sound event that carries information also raises a short caption through
  services (for example "chirp: pitch raised 2^14 times; merger in 3 s"), so nothing is
  sound-only.
- **Notes**: space is silent; what you hear is a detector's signal turned into air pressure,
  as the published "chirp" recordings are; what the ambient bed is.

## Checks (tests under `tests/audio/`, Node)

- Resampler: a tone resampled by 2, 1/2 and an irrational ratio keeps its frequency to 0.1
  percent with aliases below -60 dB; unity gain.
- A synthetic chirp history rendered through the worklet's processing class in Node (the
  worklet wraps a plain class, as an earlier build of this repository does): the output's
  instantaneous frequency follows the input's times the warp; with a signal at 1 mHz the
  chosen shift lands it between 30 Hz and 3 kHz and the published factor is the one applied.
- GW150914's history at warp 1: output sweeps from tens of hertz to about 250 Hz in the last
  two tenths of a second, at true pitch (factor 1).
- No output sample is NaN or beyond the limiter's ceiling for random histories; silence in,
  silence out; no click at pause and resume (bounded first difference).
- `process` does not allocate (heap growth, slow suite).
- In the browser: no `AudioContext` exists before the first gesture; sound starts after it;
  mute is immediate. Firefox and Chromium both play.
- `npm run check:task -- T28` passes.

## Interfaces (what this plan exports for others)

- **Panel** `audio` (`src/audio/panel.tsx`, dock right, order 70): so `AppServices.has('audio')`
  is true and the notes page files the sound's notes under it.
- **`soundFor(app)`** (`src/audio/controller.ts`): the one sound controller per services object,
  made on first use; `view` (a readable `SoundView`: state, volume, layers, the engine's last
  report), `on` (readable boolean: the switch's position), `status` (readable `SoundStatus | null`,
  the engine's last report), `shiftFactor` (readable `number | null`: 2^shift while a chirp
  sounds, null otherwise; Rev 2), `setOn`, `setVolume`, `setLayers`. Volume and mute are the store's `sound` (T13)
  when the services carry it, as the shell's do.
- **`SoundControls`** and **`SoundButton`** (`src/audio/SoundView.tsx`): the panel's content (for
  T27's wave panel too: switch and shift read-out) and a one-press top-bar switch for T14.
- **Notes** `sound-what-you-hear`, `sound-ambient` (feature 'sound').
- Rev 5: `GridMsg` optional `plus3`, `cross3`, `plus21`, `cross21`; `SoundStatus` optional `overtone`,
  `lowVoice`; `OVERTONE_SAY`, `overtoneWords` (captions.ts); `VOICE_33`, `VOICE_21`,
  `ChirpPlayer.voiceRatio` (chirp.ts).
- For tests: `SoundEngine` (engine.ts, the worklet's plain class), `ChirpFeed` (feed.ts),
  `AmbientTracker` (ambient.ts), `Captioner` (captions.ts), `SoundHost` (host.ts, with a
  `SoundEnv` of fakes).

## Progress

- [x] DSP pieces with tests
- [x] Worklet class and host
- [x] Chirp path with time mapping and pitch shift
- [x] Ambient bed
- [x] Captions
- [x] Notes
- [x] Smoke checks handed to T17 (below)

Measured 2026-12-04 on the development machine (`npm run check:task -- T28`: PASS, 49 tests in
8 files; `npm run test:slow` for `tests/audio`: 2 tests pass):

- Resampler: frequency error under 1e-9 at ratios 2, 1/2, sqrt 2 and 1/e; everything else at
  -99 to -268 dB (wide kernel) and -70 to -267 dB (the chirp's short kernel); gain within 6e-4
  of 1. A tone above the new Nyquist frequency comes out 60 dB down.
- Synthetic chirp (40 to 200 Hz), Node: at warp 1 shift 0, worst cycle-by-cycle frequency error
  0.18 percent; at warp 0.05 shift 4, worst 0.73 percent (stated tolerance 1 percent). 1 mHz at
  warp 1: shift 15, 32.768 Hz measured and reported. Pause: largest step at the pause and
  resume equal to the tone's own (2.49e-3); a 2 s suspended context: afterwards 0.72 percent,
  120 ms behind the scene, step at the resume 1.85e-3 against 1.35e-3 while playing.
- GW150914 on the real core (T25), Node: warp 1, shift 0, the last 0.2 s before the peak from
  35 Hz to 209 Hz, 258 Hz at the peak, within 2.8 percent of the wave system's frame-by-frame
  frequency; warp 0.02, shift 7 (x128), loudness steady to 1 percent between 50 ms windows
  through the inspiral, pitch wobble at most 4.6 percent cycle to cycle in the last 4 s.
- `process`: 60 s of audio in 0.76 to 1.3 s (1.3 to 2.2 percent of real time); 1.6 bytes a block
  (chirp) and 18.8 (all voices) allocated after optimisation, plain Node with the collector
  exposed.
- Browser, built worklet: Chromium OfflineAudioContext fed frame by frame (suspend and resume),
  warp 1 worst 0.10 percent, warp 0.05 worst 2.3 percent at one constant lag (the clock trim
  moves the lag when the offline context delivers messages late); Firefox running context,
  warp 1 0.10 percent, warp 0.05 0.72 percent. Chromium's running context in headless
  Playwright started its audio thread 1.5 s late and stalled its timers, so its live numbers
  were not usable (`shots/t28/offline.mjs`).
- The real app, production build (`node scripts/serve.mjs 5296`), `gw150914`, Chromium (GPU)
  and Firefox (`shots/t28/app.mjs`): no AudioContext after load, after a click on the picture
  (automation) or after opening the panel; one after the switch; mute: level after the gain
  0.035 to 0.053, 50 ms after pressing off 1e-6 to 1.3e-5. Warp 1: true pitch, the last 0.2 s
  before the loudest moment 35 Hz to 210 Hz, ringdown about 270 Hz, in both browsers. Warp 0.02:
  2^7, captions in order (sound on, shift, merger in about 33 s, ringdown); a 2 s suspension
  and resume: playing again at about 65 Hz. No page error. `npm run smoke`: 87 passed.

### Smoke checks for T17

- After load, after a click on the picture and after opening the Sound panel, no AudioContext
  exists (automation never starts sound by itself; `?sound=on` lets it).
- Pressing the panel's Sound switch makes one AudioContext, `running` within 20 s, and one
  AudioWorkletNode named `ergosphere-sound`; in `gw150914` at warp 1 the node's output is not
  silent within 2 s.
- Pressing the switch off brings the level after the output gain under 1e-4 within 50 ms.

## Revisions

### Departures from the Approach above, made while building (2026-12-04)

- **The pitch shift multiplies the wave's phase; it is not granular.** Grains long enough to
  carry a few cycles of a wave heard at under 1 Hz span seconds of the picture, and each grain
  would replay a chirp's whole recent sweep. Instead each polarisation becomes its analytic
  signal (DESA-2: Maragos, Kaiser and Quatieri 1993) and the output is A cos(2^k phi): the
  wave's own amplitude and timing, its pitch moved k octaves, no lag beyond the resampler's.
  At shift 0 the output is the strain itself through the windowed-sinc resampler, as planned.
  Shifted, both polarisations sound at the stronger one's phase (their separate small phase
  errors, multiplied by 2^k, beat against each other).
- **True pitch from 15 Hz, not 30.** GW150914 at warp 1 starts near 18 Hz; at 30 Hz the rule
  would shift it an octave for the whole merger. A shifted wave still lands in 30 Hz to 3 kHz,
  and goes back to true pitch once that lies between 30 Hz and 2.5 kHz.
- **No sound button in the top bar, and no start on the first gesture anywhere**: the shell
  (T14) is not this plan's, and the registry offers no always-mounted plug-in. The sound lives
  in a panel; opening it (a gesture) starts sound if it is on. See "Shell change asked for".
- **Volume is low by default** through the gain curve (0.5 v^2: 0.25 at the store's default 0.7),
  not by changing T13's default.

### Shell change asked for (T14 owns it)

In `src/app/boot.ts`, after `app` is built: `void import('../audio/controller').then((m) =>
m.soundFor(app))` (sound then starts on the visitor's first gesture without opening the
panel); in `src/ui/shell/TopBar.tsx`, before the settings button: `<SoundButton app={shell.app} />`
from `src/audio/SoundView`.

### Rev 2: fixes from the independent review (2026-12-05)

- **No click when the stronger polarisation changes.** Shifted, the output used the leading
  polarisation's own shifted phase and switched to the other's at once when the lead changed;
  plus and cross are often a quarter turn apart. Reproduced (`tests/audio/chirp.test.ts`, 4 Hz
  plus and cross in quadrature at warp 1, shift 3, cross rising from half to twice the plus):
  largest step 0.334 at 1.54 s against 0.00099 while steady, 315 times what the tone's own level
  makes. Now one output phase advances by the leading polarisation's own advance, so a handoff
  changes the rate it follows and never its value: largest step 1.01 times the tone's own. Every
  other chirp measurement in the suite is unchanged to the printed digit.
- **No allocation in the worklet wrapper.** `engine.status()` refills one record (the port clones
  it), a quiet worklet neither builds nor posts a report (`skipStatus`), and a one-channel output
  goes to the engine with no right channel instead of a scratch array of its length. The
  allocation probe now runs the wrapper itself in plain Node (`tests/audio/worklet-globals.ts`
  stands in for the worklet scope). Bytes per call, before then after: quiet 21.3 to 17.6,
  reporting 21.7 to 17.5 (the engine alone: 17.5, all of it the ambient bed's, unchanged here), one
  channel with the block length changing between 128, 256 and 384 243.8 to 33.8 a call (two blocks
  on average: the engine's own figure). `tests/audio/worklet.test.ts` checks the behaviour.
- **Controller API for the shell's Waves switch:** `on`, `status` and `shiftFactor` readables
  beside `view` (Interfaces above).

### Rev 3: loud enough, and honest about it (2026-12-05)

- **Which was wrong.** The sound and the panel use the same observer (`app.observer`) and the
  same `strainAt`. The caption "far too weak to hear (strain about 8e-26)" was said after the
  merger, as the ringdown died away, while the panel showed the scene's peak (6.4e-22). "Too
  weak" now speaks of the scene: only when nothing it sent in its first 2 s of playing
  (`WEAK_HOLD_S`) reached a hundredth of `STRAIN_FLOOR`, and no pitch caption for such a wave.
- **Gain stated.** `SoundStatus.gain` is what the chirp multiplies the strain by before the
  volume (`TARGET / peakRef` times the mix level); the first pitch caption says "Made audible: a
  strain of about 5e-22, amplified about 5.3 x 10^20 times before your volume", and the panel
  has a "Made louder" row.
- **Audible.** A shifted wave is brought into 60 Hz to 3 kHz (`BAND_LOW` was 30; `KEEP_LOW` 42,
  was 21; a shifted wave still returns to true pitch from 30 Hz, `RETURN_LOW`). GW150914 at its
  warp now sounds at about 100 Hz, not 47 to 51.
- Measured: `tests/audio/loudness.test.ts`, GW150914-like 5e-22 at 20 Hz, warp 0.02: output RMS
  0.176, -27.3 dBFS at the default volume, gain 5.0e20, heard at 102 Hz. Real app
  (`shots/qa3/sound.mjs`): captions 5e-22 at the start (panel 4.7e-22), heard at about 103 Hz,
  no "too weak" after the merger. Before, the same run said "too weak (6e-26)" at 1,130 ms.
- Checks: `npm run check:task -- T28` PASS (10 files, 58 tests); the shift tests moved one
  octave up with the band.

### Rev 4: a stream for clips (2026-12-05, made by the T32 builder at the orchestrator's word)

- `SoundHost.stream()`: the output after volume and mute, as a `MediaStream` from a
  `MediaStreamAudioDestinationNode` that the output gain also feeds; made on first ask, null
  while the sound is not running, let go in `teardown`. `SoundController.recordStream()` hands it
  on. Plan T32's clip recorder asks for it when the visitor wants the sound in a clip.
- Test: `tests/audio/record-stream.test.ts` (null before running, one tap made once, gone with
  the context). `npm run check:task -- T28` PASS (11 files, 60 tests). Recording a clip with
  sound in the real app was not run: the automated browser does not start sound by itself.

### Rev 5: an unequal pair's overtone as a second voice (2026-12-05)

Asked for by the orchestrator after T24 Rev 4 and T25 Rev 5 (CCR-11: `GwHistory` may carry `i3` and
`j2`, and `strainAt` adds their strain). T25 Rev 5 had inferred, without listening, that the
single-tone demodulator would turn the overtone into flutter. Measured here, on GW190412 at its own
warp (0.05, shift 6), with the same run fed the summed strain the way Revs 1 to 4 fed it: sidebands at
the heard orbital rate of +17 dB on the main ridge and +23 dB on the overtone's. That is not a second
voice; it is a warble.

- [x] **Feed** (`feed.ts`): a history with both `i3` and `j2` is sent as three strains, all through
  the contract's `strainAt`: the mass quadrupole alone (`plus`/`cross`, the (2,2) wave), and the
  differences made by adding the octupole (`plus3`/`cross3`, the (3,3) wave; T24's model carries no
  (3,1)) and by adding the current quadrupole (`plus21`/`cross21`, the (2,1) wave). `strainAt` is
  linear in each series, so the three add up to the full strain (test: to 1e-12 relative), and a
  history without the harmonics is sent exactly as before.
- [x] **Voices** (`chirp.ts`, class `Voice`): each harmonic has its own ring, its own DESA-2 phase and
  amplitude, its own phase multiplier and lead polarisation, on the main wave's grid, read clock,
  joins, fades, shift and loudness. The same 2^k on every voice keeps the ratios (1.5 and 0.5). A
  voice whose ring holds only zeros is skipped, so an equal pair (no `i3`/`j2`) plays bit for bit as
  before: every printed number of the earlier tests is unchanged.
- [x] **Smoothing, voices only.** Just after T25 re-samples the history onto a finer grid, every other
  sample is a cubic interpolation and its error alternates; DESA's rate then zigzags sample to sample,
  by about 1 percent on the (2,2) wave and 5 percent on the (3,3) (interpolation error grows as the
  fourth power of the frequency). Multiplied by 2^6 that spread the overtone's ridge for about 0.25 s
  after each re-grid (amplitude read 27 percent low there). The voices read phase, amplitude and rate
  through a [1, 2, 1] / 4 smoothing, which has no response at that rate. The main wave keeps its own
  unsmoothed path, so it still has the small zigzag it has had since Rev 1.
- [x] **Status and captions**: `SoundStatus.overtone` and `lowVoice` (optional on the wire): each voice's
  amplitude against the main wave's at the read position, while the chirp is heard. The `Captioner`
  names the overtone once a scene, after the first pitch caption, once it reaches `OVERTONE_SAY` (0.1,
  -20 dB). It also names the (2,1) voice if that is as strong.
- [x] Notes: what the voices are, that they start at hand-over, and the smoothing.
- [x] T09's GW190412 blurb no longer says the build leaves the overtone out (one line in
  `src/data/blackholes.ts`, at the orchestrator's word; the catalog's 400-character cap holds).

Measured (`tests/audio/gw190412.test.ts`, the real core with T25's systems, 23 s of a visit, the
spectrum of left plus right in 171 ms Hann windows every 20 ms, from two orbits after hand-over to
0.1 s of source time before the peak, 8.1 s to 15.3 s of the visit):

- Two ridges, the main wave rising from 128 Hz to 221 Hz and the overtone from 193 Hz to 332 Hz. Their
  ratio is 1.4938 to 1.5062 (worst 0.42 percent from 1.5; stated tolerance 2 percent).
- The overtone's strength against the main ridge is 0.157 to 0.185. The strain sent says 0.158 to
  0.191, read as the largest |h| a cycle either side. Worst frame 5.8 percent off, most within 2.
  The (2,1) voice is within 9.6 percent of its strain's ratio (about 0.07, not asserted). The model's
  own ringdown ratio is 0.2484 (T24; Kamaretsos et al. table II: 0.247 at q = 3, 0.267 at q = 4).
  That ratio is not measured in the sound: the ringdown is too short for this spectrum.
- Flutter: the ridges' log-amplitude and frequency, less a quadratic trend per 2.5 s stretch, fitted
  at the orbit's own phase (1.0 to 1.75 Hz heard). The worst stretch gives sidebands of -39.8 dB on the
  main ridge and -36.9 dB on the overtone's (asserted below -30). Revs 1 to 4 on the same run: +17.3
  and +23.4 dB.
- Captions in that run: the pitch caption, then "a second voice a fifth above the main one ... now
  about 10 percent as strong". The engine reports the (3,3) at up to 0.198 and the (2,1) at up to
  0.079 by 0.1 s before the peak.
- `process` with both voices sounding: 0.8 bytes a block, the same as the chirp alone (slow test,
  plain Node).
- Checks: `npm run check:task -- T28 --slow` PASS (12 files, 63 tests; slow 2 tests).
  `npm run check:task -- T09` PASS (4 files, 61 tests).
- Not done: no listening by ear and no browser run of this revision. Warp 1 (shift 0) is the
  resampled sum of the three strains, which is the full strain as before, so nothing changes there.

## Decision log

- 2026-12-04. The chirp is the computed strain itself, resampled, never a synthesized
  imitation: the operator asked for sound "from the actual waveform".
- 2026-12-04. Shifts are powers of two with the factor on screen: an honest label is easy to
  read as octaves.
- 2026-12-04. The worklet is loaded the way Afterglow's is (`?worker&url`), behind a dynamic
  import made after the context exists, so it is not in the first chunk and Node (which loads
  the panel through the registry) never resolves it.
- 2026-12-04. The phase between grid samples is a cubic through the samples' unwrapped phases
  with central-difference slopes, not DESA's measured rates: halved the pitch wobble at x128
  (9.7 to 4.6 percent, GW150914 at warp 0.02).
- 2026-12-04. A re-sampled history (T25's new grid) is joined by moving its phases to meet the
  old ones and fading the small rest out over 0.5 s; the re-sampling's own error, about a
  percent, would jump by 2^k radians otherwise.
- 2026-12-04. The newest history sample is asked of `strainAt` a hair inside the history:
  exactly at t0 + (count - 1) dt, rounding put it past the end and `strainAt` answered zero, a
  click every few frames at warp 0.02 (found in the real scenario, test in feed.test.ts).
- 2026-12-04. The read clock starts 0.1 s of wall time plus a grid step behind the newest
  readable sample, and is trimmed (1 percent) only when the lowest lag of late leaves a band:
  data arrives in steps, and trimming on the sawtooth wobbled the pitch.
- 2026-12-04. The first shift is chosen after 0.25 s of measuring, silently; choosing on the
  first samples of a new scene shifted GW150914 at warp 1 by two octaves.
- 2026-12-04. Loudness: reference follows the strain (attack 3 s, release 12 s), held while a
  merger is active and 3 s after a remnant; floor 1e-23, so weaker strains play quieter.
- 2026-12-04. Automated browsers (navigator.webdriver) never start sound by themselves, so the
  smoke test runs silent; `?sound=on` and `?sound=off` override.
- 2026-12-04. Hidden tab or sound off: the gain goes to zero first and the context is suspended
  50 ms (hidden) or 1.5 s (off) later, so neither the suspension nor the resume makes an edge.
- 2026-12-04. DSP state lives in typed arrays: in V8 a field that starts as a small integer and
  later holds a fraction allocates on every write. Measured outside vitest, whose module
  wrapping boxes numbers a worklet does not.
- 2026-12-05. Shifted, both channels sound at one continuous output phase that advances by the
  leading polarisation's own advance (and is drawn onto it at shift 0); a change of lead changes
  its rate, never its value. Switching phase accumulators clicked (review; Rev 2).
- 2026-12-05. The status is one record the engine refills; a quiet worklet skips reports; a mono
  output passes `right = null` to the engine. The wrapper is in the plain-Node allocation probe,
  and the slow test holds its figure within 2 bytes a block of the engine's own (Rev 2).
- 2026-12-05. `shiftFactor` is null, not 1, while no chirp sounds, so the shell can tell "true
  pitch" from "nothing playing" (Rev 2).
- 2026-12-05 (Rev 3). "Too weak to hear" judges the scene's loudest wave, not the moment: a merger's ringdown always dies away.
- 2026-12-05 (Rev 3). Raise the band's floor to 60 Hz rather than the level: below about 60 Hz small speakers give almost nothing, and the level already has headroom for the merger's peak.
- 2026-12-05 (Rev 5). Separate the harmonics in the feed by series (quadrupole, octupole, current quadrupole) through `strainAt`, not from `extras.merger.active[i].modes`. The sound stays the computed strain the panel's observer receives, and each series of T24's model holds exactly one harmonic. The modes on the wire are a snapshot a frame, not a waveform.
- 2026-12-05 (Rev 5). The shift is chosen from the main (2,2) wave alone and applied to every voice, so the voices keep their ratios of 1.5 and 0.5 whatever the octave.
- 2026-12-05 (Rev 5). Voices are measured always and sounded only while their ring holds a non-zero sample, so no stale slot is read when a harmonic starts and an equal pair costs nothing audible.
- 2026-12-05 (Rev 5). [1, 2, 1] / 4 smoothing on the voices only. It removes the alternating error that re-sampling leaves, which the shift multiplies. On the main wave it would change every earlier measurement, which the brief kept to the printed digit.
- 2026-12-05 (Rev 5). The overtone caption waits for a tenth of the main wave's strength (-20 dB), where a tone a fifth above a louder one is plainly a second voice. It is said once a scene, after the pitch caption.
