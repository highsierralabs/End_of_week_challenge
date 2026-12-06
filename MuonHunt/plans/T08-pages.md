---
id: T08
title: Validation and Sky pages
status: done
owns:
  - src/pages/
  - validation.html
  - sky.html
  - tests/pages/
depends: [T01, T02, T03]
---
## Goal
`validation.html`: the physics against published numbers, computed live (vertical intensity, total
flux, spectrum points, range table, altitude factor, the 2017 pyramid muon count, a recovery test
of a hidden void, no false find without one), each row with the published value, the source, ours,
and a verdict; and a plain list of what is not modelled. `sky.html`: the muon sky explained with
charts drawn on canvas (spectrum, zenith dependence, how much gets through rock) and the observatory
record: the daily overflow rate and pressure of `src/data/weather.json`, their scatter and fitted
slope, stated honestly as a counter that is not a muon telescope.

## Approach
Plain TypeScript and canvas, no framework needed; same look as the app; both link back to it.
Numbers computed by the same modules the game uses.

## Done when
Both pages load without errors from the production build; tests for any new maths;
`npm run check:task -- T08`.

## Progress
- 2026-12-05 Written: `validation.html`, `sky.html`, `src/pages/` (shared `pages.css`; `dom.ts`,
  `charts.ts` canvas charts with hover; pure `checks.ts`, `pyramid.ts`, `skydata.ts`, `observatory.ts`,
  `stats.ts`, `scenarios.ts`, `format.ts`; entries `validation.ts`, `sky.ts`) and `tests/pages/` (39
  tests). `npm run check:task -- T08` passes. Checked in headless Chromium (GPU flags) on the dev
  server, on a production build under `vite preview` at the root and under a `/muon-hunt/` subfolder,
  at 1280, 390 and 320 px wide: no console errors, no failed request, no request outside the folder,
  no sideways overflow, a resize after load redraws every chart. The full `npm run build` could not
  be tried: `index.html` points at `src/app/main.ts`, which plan T07 has not written yet; the two
  pages were built with a copy of the project's Vite settings and only their own two inputs.
- Validation page, computed live (20 comparisons: 14 agree, 4 differ, 2 have no published value):
  vertical intensity above 1 GeV/c 70.16 against "about 70"; flux through a horizontal square meter
  118.2 against 110 (cos^2 law, agrees within 10 %) and against the round all-momenta figure of 167
  (differs: ratio 0.71, because of the 1 GeV/c cut); spectrum at 10, 100, 1000 GeV/c 1.07, 1.14, 1.25
  times Hebbeker and Timmermans (+1.0, +1.9, +1.5 sigma of their errors 7, 7, 17 %); cos^n exponent at
  3 GeV/c 1.91; altitude example 1.084 against 1.08; the PDG range nodes exact, worst leave-one-out
  interpolation error 0.42 %; barometric coefficient, vertical open sky, -0.107 % per hPa at sea level,
  -0.131 at 1539 m, -0.013 behind 100 m of limestone; for the muons above 1 GeV/c from the whole sky at
  1539 m the game's model gives -0.122, against the observatory's muon-only simulation of -0.188 +-
  0.006 (Cascade notes): ratio 0.65, the row differs. 2017 pyramid: 6.23 million muons for
  |tan| <= 1.3 (square), 5.81 for a cone, 5.03 for |tan| <= 1.0, 7.25 for the game's pyramid with its
  rooms, against 4.4 million (ratios 1.41, 1.32, 1.14, 1.65; all differ, all within a factor of 2);
  fraction reaching the film 1.56 % against "about 1 %" (agrees within a factor of 2).
- Live in the page (worker engine, about 20 s for both on this machine), rechecked 2026-12-05 against
  the reconstruction that offers a spot only when two telescopes at least 8 degrees apart each see it
  (`SPOT_SIGMA` 5, `SEEN_SIGMA` 2): hidden ball of radius 5 m, seeds 1 to 10: one viewpoint offers no
  spot (0 of 10) and the picture is a streak along the line of sight, about 60 m long, its strongest
  voxel about 2 m off the line; two viewpoints give a spot a median 2.3 m from the center (worst 2.7,
  sight lines cross 0.8 m off), three a median 1.9 m (worst 2.3). Nothing hidden, 3 telescopes, 60
  seeds: a 4 sigma radiograph blip in 14 (23 %, 95 % interval 14 to 35 %), a 3D spot in none (95 %
  upper bound 6.0 %), largest smoothed sigma 4.70: the same as before the change. The "more seeds"
  buttons narrow those bounds. The page no longer quotes the old development figure of 1920 spot
  tests, which belonged to the previous rule.
- Sky page: spectrum (log-log, with a switch to intensity x p^2.7 that shows the published error
  bars), the zenith dependence on a half circle (3, 10, 100 GeV/c, everything above 1 GeV/c, cos^2),
  survival against rock opacity with a second row in meters of limestone, the altitude factor with
  the stated range of the formula marked, then the observatory record: rate and pressure stacked on
  one time axis, the scatter with the weighted fit and a band between the two muon-only estimates, and a table
  of all 190 days. The fit uses 179 days (not settling, coverage at least 90 %) and gives -0.360 +-
  0.031 % per hPa (formal error 0.028 scaled by sqrt(chi2/dof) = 1.12; chi2/dof 1.26) against the
  observatory's published -0.363 +- 0.032 (174 days); 3.5 sigma steeper than the earlier -0.25 and
  5.4 combined errors steeper than the observatory's muon-only simulation (-0.188 +- 0.006). The page says that the counter is a 1 cm^3
  crystal counting any deposit above about 2.78 MeV, not a muon count, and that the game uses only
  the pressure record.

- 2026-12-05 Addition (orchestrator): Sky page section "What would muons alone give the observatory's
  crystal?" (`src/pages/crystal.ts`, `crystalview.ts`) and "A short history of looking through stone
  with muons" (eight dated, cited lines in `sky.html`). Seeded Monte Carlo of the game's sky through a
  1 cm cube of CsI, 120,000 tracks, `createRng`, chords from `rayIntervals`: muons alone predict
  0.0178 counts/s (Monte Carlo error 0.00006; 0.0148 to 0.0206 over the variations: sea level -17 %,
  energy loss -14 % / +9 % for -20 % / +20 %, muons down to 0.3 GeV/c +16 %, turning the cube 0 %)
  against the measured 0.0698 +- 0.0001 counts/s (180 non-settling days, weighted mean, error scaled by
  sqrt(chi2/dof) = 1.48): ratio 0.26 (0.21 to 0.30). Cascade's independent estimate is 0.0245 +- 0.0007;
  ours is 73 % of it, same range and same conclusion. The real `vite build` of all three pages works
  (checked on `vite preview` at the root and under `/muon-hunt/`, at 1280 and 390 px, no console
  errors, no request outside the folder). 49 tests in `tests/pages`.

## Decision log
- The two experiments use the fixture of `tests/analysis/fixtures.ts` (a limestone pyramid with two
  rooms, three upward telescopes, a ball of radius 5 m at [6, 62, 4]), copied into
  `src/pages/scenarios.ts` because sources do not import from tests. They run through the `Engine`
  contract: `createWorkerEngine()` in the browser (two workers, one per experiment), the local engine
  in tests and as the fallback if a worker cannot start or dies. The fallback yields to the browser
  between engine steps; measured with `Worker` removed, a click during the runs is answered in
  about a second.
- A verdict is `ok` when ours is inside the band written in the row, `differs` when it is not, and
  `info` where nothing published exists to compare with; `info` rows are not counted. Bands: 5 % for
  "about 70", 10 % for derived or round figures and for a precise count, 2 sigma of the published
  error for the spectrum, a factor of 2 for the "about 1 %" figure. The 2017 count is judged against
  10 % because the published number is a count; it differs, and the page lists the reasons (a subset
  of the data, no efficiency in the model, simplified geometry, the spectrum 14 to 25 % high at the
  momenta that cross the rock, the acceptance) instead of passing it.
- The "muon theory, -0.10 to -0.15 % per hPa" range was the orchestrator's brief, not a source, and was
  removed from the pages and tests (2026-12-05). The barometric comparisons now use two sourced
  estimates only: the game's model, derived live (`skyBarometricCoefficient` in `crystal.ts`: the
  Hebbeker and Timmermans altitude law with a pressure change read as an altitude change at the
  assumed scale height of 8400 m, for the muons above 1 GeV/c from the whole sky), and the
  observatory's own muon-only simulation (-0.188 +- 0.006, Cascade `docs/rhaco_findings.md`), shown as
  an independent estimate. The wedge on the scatter is the band between them. The validation row
  compares the two, with the band "within 20 %" (neither has a stated systematic error), and it
  differs (ratio 0.65); the row says only what can be checked: the model of each, not which is right.
- Horizontal flux: the PDG round figure (10,000 per m^2 per minute, quoted in Morishima et al.) has no
  momentum cut and the model counts only above 1 GeV/c, so that row differs by design. A second row
  uses the cos^2 law with the vertical 70 (pi/2 x 70 = 110), which is at the same cut. No published
  flux above exactly 1 GeV/c was found.
- Sources were read in full text from arXiv (Reyna, Hebbeker and Timmermans, Bogdanova et al.,
  Morishima et al.); the PDG muon section could not be opened (the 2024 cosmic-ray review no longer
  carries it), so the PDG figures are quoted as the papers quote them. Hebbeker and Timmermans give the
  errors 0.08, 0.19e-3 and 0.26e-6 at 10, 100 and 1000 GeV/c; Morishima et al. say the 4.4 million
  tracks are "a subset of the full data set" and give |tan| <= 1.0 for the histograms, about 1.3 for
  the scan, and "only about 1 % of muons reach the detectors".
- The observatory fit follows the published method (weights 1 / sigma_Poisson^2, post-settling, coverage
  at least 0.90, coefficient = 100 x slope / rate at mean pressure). The shipped file has no
  pressure-sample counts, so the published 174 days become 179 here. The 10 days marked settling and
  the days under 90 % coverage are drawn as hollow rings and left out.
- Charts: no libraries; one-hue ramp for ordered quantities (momentum, zenith angle), one warm accent
  for what the telescope sees and for the fit, ivory for references; the palette was run through the
  dataviz validator against the page surface. No dual axis (rate and pressure are two stacked panels).
  Every chart has a text alternative (`role="img"` and `aria-label`), a table of its numbers, a
  legend, and a hover readout that only repeats what the table holds. Tables are real tables; the
  wide checks table turns into cards under 720 px with explicit ARIA roles.
- Weak spots, not fixed: the validation page is long; the range rows at the PDG nodes are tautological
  and say so; the angular check covers 3 GeV/c only (the approach to sec(theta) at high momentum is
  not tested); the null test needs hundreds of seeds to bound a 1 % false-spot rate, so its
  interval is wide at 60; the page cannot say how the 2017 subset was chosen; no browser other than
  Chromium was tried.
- Crystal estimate: the energy loss is the mean minimum-ionization loss of CsI, 1.243 MeV cm^2/g x
  4.510 g/cm^3 = 5.605 MeV/cm (PDG Atomic and Nuclear Properties pages, read 2026-12-05, which also
  give lead 11.35 g/cm^3 and 1.122 MeV cm^2/g, standard rock 1.688); no Landau fluctuation; CsI(Tl)
  taken as CsI; a track counts with a chord of at least 2.78 / 5.605 = 0.496 cm. The castle is 30 mm
  walls and a 40 mm lid of lead (the observatory's notes in the Cascade build, treated as pure lead).
  The lead line is computed live: 34 g/cm^2 is 6.8 % of the 498 g/cm^2 range of a 1 GeV/c muon in the
  game's table and costs about 38 MeV of 900 MeV, so it stops none of the muons counted. The sky is
  the game's (Reyna above 1 GeV/c, altitude law at 1539 m, no tracks at cos(zenith) 0.02 or below).
  The cube orientations (face, edge, corner up) are done by turning the ray into the crystal's frame,
  because a box in the contract can only yaw and pitch; their shadows (1, sqrt 2, sqrt 3 cm^2) are
  tested. The orientation changes the rate by 0.0 and 0.1 %: a broad sky equalizes it. The 0.3 GeV/c
  row uses Reyna's fit below its stated range and is labeled so. The "-20 % / +20 %" energy loss is a
  sensitivity, not an uncertainty. No interval on the page is called calibrated.
- History lines are limited to what was read: Morishima et al. (Alvarez 1970, Tanaka 2007, Fujii
  2013, the 2016 to 2017 void), Bajou et al. arXiv:2606.02557 (the early-2000s Los Alamos proofs of
  concept), Benhammou et al. arXiv:2504.03078 (read in full text) and Procureur et al., Nature
  Communications 14, 1144 (title, date, doi, and "about 9 m long, about 2.0 m by 2.0 m" read in the
  Europe PMC record; the alphaXiv index does not have the paper). Port 5291 was in use by another
  process, so the previews ran on 5292 and 5293.
