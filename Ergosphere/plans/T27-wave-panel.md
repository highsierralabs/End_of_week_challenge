---
id: T27
title: Wave panel, strain trace, spectrogram, remnant
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/ui/gw/
  - tests/ui/gw/
depends: [T00, T12, T13, T25]
updated: 2026-12-04
---

# T27 Wave panel, strain trace, spectrogram, remnant

## Goal

The detector's view of the operator's wave displays: a live `h(t)` trace and spectrogram of the
signal at a chosen distance, in the style of the published detection figures, with the
remnant's mass, spin and kick; and the switches for the grid and slice.

## Approach

`src/ui/gw/panel.tsx` (dock bottom on wide screens, a sheet on narrow ones). Reads the wave
history from the store's snapshot stream and `strainAt` from the contracts; draws with Canvas
2D.

- **Observer**: distance (a `Quantity`, from parsecs to gigaparsecs, defaulting to the
  catalogued distance for a known event), inclination and azimuth by two sliders or "from the
  camera" (the observer sits where the camera looks from). Stored in the scene (`GwObserver`).
- **Strain trace**: `h+` and `hx` against time, scrolling, with an auto-ranging axis labelled
  in real strain (for example 1e-21). A marker for now; the merger's peak marked when it
  happens. Time axis in the scene's own time (milliseconds for stellar pairs, hours or years
  for supermassive ones), independent of the warp.
- **Spectrogram**: short-time Fourier transform of `h+` (own radix-2 FFT, Hann windows with
  overlap, window length following the signal's time scale), log-frequency axis, amplitude as
  brightness on a perceptually even map. The chirp's sweep is the point; a constant-Q
  transform is a later refinement. Frequency axis labelled in hertz, with the bands of
  ground-based detectors, a space detector and pulsar timing arrays shaded and named, so a
  visitor sees which instrument could hear this source.
- **Numbers**: wave frequency now, orbital period, separation in gravitational radii, time to
  merger (Peters) while inspiralling, chirp mass, radiated power now in watts and in solar
  luminosities, peak strain.
- **Remnant card** on `remnant`: masses in, mass out, mass radiated (also as energy in joules
  and in "solar masses times c squared"), final spin, kick speed in km/s and whether it exceeds
  a typical galaxy's escape speed, ringdown frequency and damping time, and a flag when inputs
  were outside the fits' calibration. For a catalogued event, the published values beside ours
  with their uncertainties.
- **Controls**: grid and slice switches and styles (T26's settings), exaggeration, "skip to the
  last N orbits" (T25), the sound switch and the pitch-shift factor read-out (T28 fills it).
- **Idle state**: with no significant source the panel says so and shows the (tiny) strain of
  whatever is orbiting, which is itself instructive for the solar system.
- **Export**: the trace as CSV and the spectrogram as PNG.

## Checks (tests under `tests/ui/gw/`)

- FFT against a direct transform for sizes 8 to 4096; a pure tone lands in the right bin with
  the right amplitude after windowing; Parseval to 1e-9.
- Spectrogram of a synthetic chirp `f ~ (t_c - t)^(-3/8)`: the ridge follows the formula.
- Axis logic: ranges and tick labels for strains from 1e-25 to 1e-15 and times from
  milliseconds to years.
- "From the camera" gives the same inclination as the camera's angle to the orbital axis.
- Panel reducers with a fake history: the remnant card shows T24's numbers unmodified; the
  published-values comparison uses T09's data.
- In the browser at both widths: GW150914 scenario shows a chirp in the ground-based band and
  a remnant card within a minute; keyboard operable; names present.
- Drawing the panel costs under 2 ms per frame (print it).
- `npm run check:task -- T27` passes.

## Progress

- [ ] Observer controls
- [ ] Strain trace
- [ ] FFT and spectrogram with detector bands
- [ ] Live numbers
- [ ] Remnant card with published comparison
- [ ] Display switches, skip ahead
- [ ] Export
- [ ] Smoke checks handed to T17

## Decision log

- 2026-12-04. Detector bands on the frequency axis: it answers "could we detect this?" without
  a paragraph.
