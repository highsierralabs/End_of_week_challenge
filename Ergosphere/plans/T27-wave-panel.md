---
id: T27
title: Wave panel, strain trace, spectrogram, remnant
status: done
milestone: build-out
owner: T27 builder (Claude Code subagent)
owns:
  - src/ui/gw/
  - tests/ui/gw/
depends: [T00, T12, T13, T25]
updated: 2026-12-05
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

## Interfaces (as built, 2026-12-04)

- **Panel** `src/ui/gw/panel.tsx`: id `waves` (the tour and missions open it by that id,
  CCR-8), title 'Waves', dock bottom, icon `wave`, order 40. View: `WaveView` in `WavePanel.tsx`.
- **Pure modules** (Node-testable): `fft.ts` (`fft`, `dft`, `hannWindow`), `spectrogram.ts`
  (`computeSpectrogram`, `createSpectrogramWorkspace`, `ridgeFrequency`, `WINDOW_SAMPLES` 128,
  `HOP_SAMPLES` 32), `trace.ts` (`strainCoefficients`, `traceInto`, `traceCsv`), `axis.ts`
  (`strainAxis`, `timeAxis`, `logTicks`, `formatHertz`, `formatDuration`, `formatStrain`),
  `bands.ts` (`DETECTOR_BANDS`, `bandsAt`), `colormap.ts`, `model.ts` (`observerFromCamera`,
  `strongestPair`, `liveNumbers`, `remnantCard`, `knownHoleOf`, `WATTS_PER_SIM_POWER`,
  `MILKY_WAY_ESCAPE_KMS`), `text.ts` (`readout`: every string the panel shows).
- **For T28**: `sound-link.ts` exports `setPitchShift(factor | null)`; the panel prints the
  factor beside the sound switch. The sound switch itself is the store's `sound.muted`.
- **For T17 and scripts**: `.gw-root` carries `data-draw-ms` (mean cost of computing and drawing
  both plots over the last 30 frames that drew) and `data-draw-parts` (compute, trace,
  spectrogram, smoothed, ms).
- **Note**: `waves-panel` (feature 'waves').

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

- [x] Observer controls (distance from 1 pc to 10 Gpc in pc, kpc, Mpc, Gpc or light years;
      inclination, azimuth; "From the camera")
- [x] Strain trace
- [x] FFT and spectrogram with detector bands
- [x] Live numbers
- [x] Remnant card with published comparison
- [x] Display switches (T26's grid and slice, their styles, the exaggeration and its read-out
      from `waveDisplay`), skip ahead
- [x] Export (trace as CSV, spectrogram as PNG)
- [x] Smoke checks handed to T17 (below)

Measured 2026-12-04 (`npm run check:task -- T27`: PASS, 37 tests in 6 files; the slow test
`tests/ui/gw/gw150914.slow.test.ts` passes on its own):

- FFT against the direct transform, 8 to 4096: within 1e-12 of the largest coefficient;
  Parseval to 1e-9; a tone at a bin centre reads its amplitude to 1e-9 and leaks exactly half
  into each neighbour. Chirp `f ~ (t_c - t)^(-3/8)`: ridge within 0.047 bins over 249 columns.
- Strain axes 1e-25 to 1e-15 and time axes from microseconds to centuries checked; colour map
  CIE L* from 3.4 to 96.9 in steps of 16 entries between 4.17 and 6.51.
- GW150914 played headless through the worker's core (T25's systems), read as the panel reads
  it: peak h+ face on at 440 Mpc 1.71e-21 (published 1.0e-21 at detectors that were not face
  on); loudest ridge reaching 269 Hz (the ringdown; Berti's fit gives about 270 as emitted);
  trace plus spectrogram 0.09 ms mean, 0.6 ms worst per history update in Node.
- In the built site (GPU Chromium, port 5295): GW150914 shows the inspiral, the merger marker,
  the chirp sweeping up through the ground band and the remnant card within a minute, at 1440 x
  900 and at 412 x 915; "From the camera" by keyboard set 50 degrees, the scene's camera
  angle; no unnamed control; no page error. Cost of drawing (mean of 30 frames, `data-draw-ms`):
  0.29 to 0.41 ms during the inspiral and the merger, 1.05 to 1.13 ms once the whole
  history is held (desktop), 0.35 and 1.44 ms on the phone size. With the grid and the slice on,
  the panel printed T26's numbers ("Strain shown 390 times larger (chosen automatically);
  wavelength 291 rg; grid spacing 72.8 rg").

### Smoke checks for T17

- Open `gw150914`, press "Show Waves": `.gw-root` appears with two canvases named by
  `aria-label`; within 10 s `.gw-status` starts with "Inspiral"; within 60 s `.gw-remnant`
  exists and its "Mass out" row says "published 63.1".
- `data-draw-ms` on `.gw-root` stays under 2 (on the development machine).
- The panel's controls have names (`unnamedControls`), and "From the camera" works by Enter.

## Rev 2 (2026-12-05)

- **The pair that radiates leaves probes out** (`strongestPair`), the worker's rule: a ship's
  cosmetic mass could become one of the pair.
- **The sound switch is the sound's.** It calls T28's shared controller (`soundFor(app).setOn`)
  in the press and shows its live state; the pitch shift comes from the controller's
  `shiftFactor` (the boot hands it to `sound-link`).
- **Wide layout.** The `:has()` work-round is gone (the shell docks bottom panels and gives them
  the pointer). On a wide window the two plots sit side by side at 104 px and the read-out
  scrolls beside them, so the panel is about a third of a 900 px window.

## Rev 3 (2026-12-05): a countdown that agrees with the clock

- Before the merger model takes over, the time to merger is Peters' circular time at the
  orbit's own angular rate, |r x v| / r^2, through its Kepler separation (`frequencyMergerTime`),
  for an orbit with osculating e below 0.2 or, within 50 M, radial speed below 5 percent of
  tangential. The osculating semi-major axis of the post-Newtonian orbit is about a sixth too
  small, so a^4 ran the clock about twice too fast. The note says it is an estimate, worked out
  again from every snapshot; once the model plays it is the time to the model's own peak.
- Measured in the real app (`shots/qa3/countdown.mjs`, GW150914): before, 454 ms to go at 24 ms
  and 304 ms at 336 ms (implied peak 478 to 640 ms), then 667 ms when the model took over;
  the peak came at 1,078 ms. After (with T25's scenario as it now is): 869 ms at 85 ms, 732 at
  217, 692 at 297 (implied peak 949 to 989 ms), then the model's 966 ms, counting down 1 ms per
  ms to the peak.
- Checks: `npm run check:task -- T27` PASS (6 files, 39 tests; one new: a slow, PN-like
  circular pair, and two snapshots 300 apart whose estimates differ by 300).

## Rev 4 (2026-12-05): an eccentric turning point is not a circular orbit (Codex review, finding 8)

- Inside 50 M a small radial speed alone chose the circular estimate, so an eccentric orbit at
  a turning point was timed as circular at its angular rate. The strong-field test now also asks
  that the angular rate be within 10 percent (`CIRCULAR_OMEGA_TOLERANCE`) of the circular
  post-Newtonian rate at that radius (T07's `pnCircularOmega`, Blanchet 2014 equation 373).
- Equal holes at r = 48 M, the apoapsis of a = 32 M, e = 0.5: before, 1,045,029 M; after,
  29,311 M, Peters' eccentric time; the periapsis (16 M) gives the same. The tour's live line
  (T29, `src/tour/live.ts`) reads `liveNumbers`, so it is mended with it.
- Checks: `npm run check:task -- T27` PASS (6 files, 40 tests).

## Decision log

- 2026-12-04. Detector bands on the frequency axis: it answers "could we detect this?" without
  a paragraph.
- 2026-12-04. The trace is the contract's `strainAt`, read through its six linear coefficients
  per observer (found by asking `strainAt` about six one-sample histories), so 4,096 samples cost
  a dot product each, allocate nothing, and cannot drift from the sound and the grid.
- 2026-12-04. Spectrogram windows are 128 samples of the history, a hop of 32: the history's
  spacing follows the fastest orbit (32 samples a wave cycle), so that is four wave cycles for
  any source, milliseconds or hours. The price: below about a quarter of the present frequency
  the early chirp is smeared once the history has been re-sampled finely; a constant-Q
  transform remains the refinement.
- 2026-12-04. Colour map built in OKLab with lightness on an even ramp and chroma reduced to fit
  the screen, not copied from a table; checked by CIE L*.
- 2026-12-04. The time axis is the detector's clock with the constant light-travel delay taken
  out; the delay is printed ("about 1.4 billion years"). Frequencies are as emitted (no
  redshift); the note says so.
- 2026-12-04. Kicks are compared with the Milky Way's escape speed at the Sun, 544 km/s (Smith et
  al. 2007), the one escape speed with a citable number found; the text says the centre needs
  more.
- 2026-12-04. Orbital period is Kepler's for a bound pair (from the osculating elements), not
  twice the wave system's rated frequency, which reads Jupiter's 11.9 years as 12.6 near aphelion.
- 2026-12-04. Band edges: ground lower 10 Hz (Aasi et al. 2015), space 1e-4 to 1e-1 Hz
  (Amaro-Seoane et al. 2017); the ground band's upper 5 kHz and the pulsar band's 1 to 100 nHz
  are round numbers of this build (derived, not quoted), and the note says so.
- 2026-12-04. The catalogued event is found through the store's `scenario` signal, read off
  `app` only where present (the shell spreads the store into the services; it is not in the
  contract). Without it the panel shows no published values and works otherwise.
- 2026-12-04. Wide-screen workaround in `gw.css`: the shell gives a bottom panel no dock mark and
  no pointer events on a wide screen, so the panel widens itself and takes the pointer with a
  `:has()` rule until the shell does it (reported to the orchestrator).
- 2026-12-05 (Rev 2). The switch reads the controller's `on`, not the store's mute flag: the flag said on while nothing had been started.
- 2026-12-05 (Rev 3). Time by frequency, not by osculating a: the frequency is gauge-free, and it is what the merger model starts its chirp from, so the two estimates join at hand-over.
- 2026-12-05 (Rev 4). The circular test compares the angular rate with the circular PN rate rather than keeping a history of radial excursions: it needs no state between snapshots, and a tolerance of 0.1 lets through about what the e < 0.2 test does (a turning point turns at sqrt(1 -/+ e) of the circular rate).

## Rev 5 (2026-12-05): a quieter panel (accessibility audit, WCAG 4.1.3)

- The line under "Automatic exaggeration" is no longer `role=status`: it changed 54 times in about
  27 s of GW150914. A screen-reader-only line says "Strain now shown at least N times larger" when
  the automatic factor moves into another power of ten, by a margin of 0.05 decade, and nothing
  while the factor is set by hand (`exaggerationNews` in `text.ts`). Phase changes (merger,
  ringdown) are still said by the status line above the plots. Seen in the audit's script on the
  built site: no change of the hint was announced; two decade lines were.
- Test: `tests/ui/gw/announce.test.ts` (new, the audit's run of factors). `npm run check:task -- T27`:
  PASS (7 files, 43 tests).

Decision log of Rev 5:

- 2026-12-05 (Rev 5). Announce by decade with a small margin, not by time: a factor wobbling across 100 says nothing, and the merger's fall from about 430 to 15 says one line.

## Rev 6 (2026-12-05): the overtones in the trace and the spectrogram (CCR-11, T25 Rev 5)

- [x] **Trace.** `strainCoefficients` now also asks `strainAt` about the ten components of `i3` and
  the six of `j2` (new fields `plus3`, `cross3`, `plusJ`, `crossJ`), and `traceInto` adds their
  share when the history carries both series, as `strainAt` does. A history without them gives
  exactly what it gave. Test: the trace equals `strainAt` with random `i3` and `j2` to 1e-12 of the
  strain, for 15 observers; with `i3` alone it is unchanged.
- [x] **Spectrogram.** A history with the harmonics gets a 256-sample window
  (`HARMONIC_WINDOW_SAMPLES`, `windowFor` in `spectrogram.ts`); one without keeps 128. The
  frequency axis keeps the 128-sample range (`draw.ts`), so it does not jump at hand-over.
- [x] **Remnant card.** An "Overtones" row from `extras.merger.last.higherShare` and `rings`: "about
  12 percent of the energy, carried by the (3,3), (2,1) and (4,4) waves beside the main (2,2) one".
  No row when the share is missing or zero. Not a live region; Rev 5's announcements unchanged.
- Measured (`tests/ui/gw/gw190412.slow.test.ts`, new, GW190412 headless; columns inside the
  harmonics whose main ridge is at 4 cycles a 128-sample window or more, 285 columns): second ridge
  at 1.499 times the main (median), 0.148 as strong (-16.6 dB), a dip of 8.4 dB between the two;
  266 of 285 columns dip by 1 dB or more. With the 128 window the same columns gave no separate
  ridge (median dip 0.2 dB). T25 Rev 5's 0.248 is the ringdown's ratio; in the chirp the (3,3) is
  weaker, so "about a quarter" holds for the ringdown and about a seventh for the chirp.
- Measured cost (Node 24, 4,096 samples with harmonics, warm): coefficients 0.18 ms, `strainAt`
  per sample 2.0 ms (11 times), so the coefficients stay. Trace plus spectrogram per history
  update: 0.14 ms mean, 0.85 ms worst (GW190412); GW150914 0.10 mean, 0.59 worst, peak h+ face on
  1.692e-21, loudest ridge 268 Hz (both slow tests pass).
- In the built site (`shots/t27r/dist`, port 5329, GPU Chromium, `shots/t27r/look.mjs`): GW190412
  shows the second ridge above the main one (and a fainter one below, the (2,1) at the orbital
  frequency) during the model's orbits, at 1440 x 900 and at 412 x 915
  (`shots/t27r/phone-spectro-14.png`, not tracked); the ringdown shows two tones, about 458 Hz and
  one above. `data-draw-ms` at most 1.33 (desktop) and 1.39 ms (phone), over the merger. The card's
  row read "about 12 percent of the energy". Status lines and the decade line only; no unnamed
  control; no page error.
- Checks: `npm run check:task -- T27` PASS (7 files, 45 tests); with `--slow` 2 slow files pass.

Decision log of Rev 6:

- 2026-12-05 (Rev 6). Coefficients, not `strainAt` per sample: 11 times cheaper, and still the contract's one formula. Each series is added a component at a time in its own small function; the same loops inline in one function ran about 15 times slower in V8 (measured, 0.85 against 0.06 ms).
- 2026-12-05 (Rev 6). The longer window only when the history carries the harmonics: at 128 samples the (3,3) is two bins from the main ridge, inside the Hann main lobe, and shows as a shoulder; 256 parts them. Histories without the harmonics (equal masses, the inspiral before hand-over) keep the sharper timing of 128. GW150914 (mass ratio 0.86) carries them after hand-over, so its spectrogram also changes window then.
- 2026-12-05 (Rev 6). The row says "overtones" for all modes other than (2,2), because `higherShare` counts them all (T25's wire), and names the modes from `rings`.
