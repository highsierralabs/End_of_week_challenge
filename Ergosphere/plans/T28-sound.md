---
id: T28
title: Sound, the audible chirp and the ambient bed
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/audio/
  - tests/audio/
depends: [T00, T13, T25]
updated: 2026-12-04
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

## Progress

- [ ] DSP pieces with tests
- [ ] Worklet class and host
- [ ] Chirp path with time mapping and pitch shift
- [ ] Ambient bed
- [ ] Captions
- [ ] Notes
- [ ] Smoke checks handed to T17

## Decision log

- 2026-12-04. The chirp is the computed strain itself, resampled, never a synthesized
  imitation: the operator asked for sound "from the actual waveform".
- 2026-12-04. Shifts are powers of two with the factor on screen: an honest label is easy to
  read as octaves.
