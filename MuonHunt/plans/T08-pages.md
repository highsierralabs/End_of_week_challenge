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
- Validation page, first version (20 comparisons: 14 agree, 4 differ, 2 have no published value; superseded in
  part by the review round below, which changed the verdicts, the tally and the pyramid rows):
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
  observatory's published -0.363 +- 0.032 (174 days). The page says that the counter is documented as a 1 cm^3
  crystal counting any deposit above about 2.78 MeV, not a muon count, and that the game uses only
  the pressure record. (The first version also said "3.5 sigma steeper than -0.25" and "5.4 combined errors
  steeper than the simulation"; both were removed in the review round.)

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

- 2026-12-05 Review round (independent Codex review, orchestrator list 1 to 21 plus S1, S2), applied in
  `src/pages/`, `validation.html`, `sky.html`, `tests/pages/` and the matching README lines.
  HIGH: (1) "sigma" is a likelihood (deviance) score, not a calibrated significance, and the thresholds 4
  and 5 are decision rules: said on the Validation page and in the README, with the worked example (1.883
  against an exact tail of about 2.07; 3 counts where 1e-8 were expected score 10.5), tested in
  `tests/pages/sigma.test.ts`. (2) 2017 pyramid: the cone |tan| <= 1.3 is the literal scan reading and the
  primary row (5.81 million, 1.32); the square (6.23 million, 1.41), the cone of 1.0 (4.54 million, 1.03) and
  the game's pyramid with rooms (6.79 million, 1.54) are sensitivity cases; verdict "same order of
  magnitude" (a new verdict, `order`) for a count within a factor of 2; the 1 % figure (our 1.51 %, ratio
  1.5) is order of magnitude with no film-specific denominator. (3) Pressure slope: the game's -0.1215 is
  the incident intensity above 1 GeV/c, Cascade's -0.188 the shielded-crystal rate, the +- its Monte Carlo
  error; different observables, ratio 0.65, no significance, "5.4 combined errors" removed. (4) Scatter:
  the formal band is sampled across the pressure range, the error convention is in the legend, and the
  ivory band is drawn through the common anchor at the mean pressure; plotted values are in the table.
  MEDIUM: (5) null interval: unit, nominal Wilson for a fixed number of runs, exact 1 - 0.05^(1/N) for no
  events (4.87 % for 0 of 60), no sequential guarantee. (6) Recovery: medians over void-spot runs only,
  dense spots and empty reconstructions counted apart, "projected extent" and "closest approach", Wilson
  lower bound (72 % for 10 of 10). (7) Fit: the five days with 685, 1009, 1079, 1198 and 1066 samples
  (2026-07-31, 08-27, 08-28, 08-29, 08-31) reproduce -0.3634 +- 0.0315 on 174 days, so the page's own
  -0.35955 +- 0.03115 on 179 days is labeled a reproduction with a different selection; denominator
  treatment (fixed) against Cascade's (propagated, error multiplier floored at one) stated; formal against
  scaled error; settling flag 20 to 29 May inclusive. (8) Record chart: 190 records over 191 UTC dates,
  24 August missing, lines broken there and the date named in chart, table and text; "coverage" is the
  accumulation time (79 values above 1, maximum 1.003). (9) Reyna's range is drawn per curve (1 to 2000 /
  cos(zenith) GeV/c; data at 0, 30, 60, 75, 80, 89 degrees), the dash of the integrated curve at 60
  degrees removed. (10) The altitude law is the vertical flux above about 10 GeV/c below about 1000 m;
  stated wherever it is used, and the "all above 1 GeV/c" altitude chart is labeled straight up. (11)
  Horizontal flux references: PDG 2016 about 70 with the 10 to 15 % lower caveat; 110 is derived; 167 is a
  rule of thumb with no cut; README 70.2 is the rounded design figure. (12) Tally: five implementation
  checks (four PDG-table lookups, one recomputation of the Hebbeker and Timmermans formula) apart from the
  external ones; two reference-free rows; the interpolation "bound" claim removed. (13) Crystal
  comparison: baseline 0.017813, span 0.014792 to 0.020628, Cascade's 0.0245 outside it and 35.1 % of the
  measured rate, factors 3.92 and 2.85. (14) Lead: normal incidence 38 MeV (wall) and 51 MeV (lid), and a
  directional bound along a body diagonal (4 x sqrt 3 cm, 78.6 g/cm^2, 88 MeV). (15) The spectrum toggle
  updates axis text, units, canvas label, table and the reference series. (16) The angular chart is the
  incident intensity (not telescope counts), with the 60.5 degree corner limit; it ends at 85 degrees and
  the pointer beyond reports nothing. (17) Rock text: 1 GeV/c is 0.899908 GeV of kinetic energy; the
  King's and relieving chambers are not above the pad, so the rise (plain pyramid +1.2 % for the pad, rooms
  and passages collectively +15.4 %) is attributed to both. (18) The Bajou line separates the simulated
  few-day figures from the real data. LOW: (19) survival curve has an exact sample at the threshold and a
  common-x tooltip; (20) `weightedLineFit` throws on degenerate input, `survivalAt(89, 1000)` is 0, the
  shadow helper refuses non-vertical directions; (21) a seed is committed only after all three
  viewpoints succeed. S1: the crystal size is treated as unresolved: the documented 1 cm^3 is the
  baseline, a 14 mm cube (2.744 cm^3; 0.0407 counts/s, ratio 0.58) is a labeled sensitivity row outside
  the span, and the page says the installed size must be checked against the observatory's installation
  record. S2: "bands fixed in advance" became "descriptive thresholds used by the page".
  Tests: 64 in `tests/pages` (five files). Checked once more in Chromium on a `vite preview` of a real
  build (no console error, no offsite request, no sideways overflow at 390 and 1280 px; figures, fixed
  bands, the 24 August break and the spectrum toggle's text looked at). Not mine, reported: the comments
  at `src/physics/flux.ts` ("all above 1 GeV/c" altitude line is vertical) and `src/analysis/hypothesis.ts`
  (the deviance is a score, not a calibrated sigma), plan T01 line 39 ("fixed in advance"), and the weather
  replay in `src/physics/weather.ts`, which steps over the 24 August gap.

- 2026-12-06 Correction (orchestrator; crystal size confirmed): the observatory's operator confirmed that the
  crystal is a 14 mm cube (2.744 cm^3), not 1 cm^3: the firmware names its dose-rate table `CsI_14x14x14`
  (section 3.7 of the observatory's firmware record, RHACO-ANL-20260510-002). Every Progress line above that
  says the crystal is 1 cm^3, documented as 1 cm^3, or unresolved, and treats a 14 mm cube as a sensitivity
  row, is superseded by this entry; they are kept as the record of what was believed then. Changed:
  `CRYSTAL_SIDE_CM` is 1.4; the 1 cm cube is `EARLIER_SIDE_CM`, one plain 'history' row (variant `cube1`,
  group `history`, replacing `cube14` / group `size`) labeled as what the observatory's earlier notes and
  the Cascade build assumed. Same model, 120,000 tracks, seed 2026, threshold 2.78 MeV at 5.605 MeV/cm
  (chord at least 0.496 cm): baseline 0.040716 +- 0.000128 counts/s against the measured 0.06975 +- 0.0001;
  ratio 0.584, so the measured rate is 1.71 times the muon-only estimate. One-at-a-time variations around
  the new baseline: turning the cube -0.1 % (edge and corner), energy loss -9.2 % / +6.1 % for -20 % / +20 %,
  sea level -17.0 %, muons down to 0.3 GeV/c +15.6 %; span 0.033805 to 0.047050 counts/s, ratio 0.48 to
  0.67, measured 1.48 times the highest. History row (1 cm): 0.017813, ratio 0.26 (3.92 times). The lead
  arithmetic does not depend on the crystal: the code models walls by thickness and a body-diagonal bound,
  not a cavity, so nothing there was rescaled, and the page says the cavity and graded-Z walls are not
  modelled. Conclusion on the page and in the README now: muons alone are about 58 % at face value and
  something else about 42 %, a substantial but smaller non-muon share than the 74 % the 1 cm assumption
  implied; no total uncertainty is claimed; what is unmodelled (other cosmic-ray secondaries, local
  radioactivity, pile-up, graded-Z walls, neutron capture, deposit fluctuations, slow muons, secondaries
  from the lead) is listed. Cascade's 0.0245 assumed 1 cm and is not comparable with the 14 mm number; it is
  compared only with the 1 cm history row (0.0178, 73 %). The Cascade folder was not edited. The request
  that the operator confirm the crystal is closed. `weather.json` `detector`, the Sky page text,
  `sky.html`, the README and `THIRD-PARTY-NOTICES.md` were updated. Tests: 65 in `tests/pages`.

## Decision log
- The two experiments use the fixture of `tests/analysis/fixtures.ts` (a limestone pyramid with two
  rooms, three upward telescopes, a ball of radius 5 m at [6, 62, 4]), copied into
  `src/pages/scenarios.ts` because sources do not import from tests. They run through the `Engine`
  contract: `createWorkerEngine()` in the browser (two workers, one per experiment), the local engine
  in tests and as the fallback if a worker cannot start or dies. The fallback yields to the browser
  between engine steps; measured with `Worker` removed, a click during the runs is answered in
  about a second.
- A verdict is `ok` when ours is inside the descriptive threshold used by the page (not a statistical
  test), `differs` when it is not, `order` ("same order of magnitude") when the comparison can only claim
  a factor of 2, and `info` where nothing published exists to compare with; `info` rows are not counted,
  and five rows are implementation checks that say so (review round). Bands: 5 % for
  "about 70", 10 % for derived or round figures and for a precise count, 2 sigma of the published
  error for the spectrum, a factor of 2 for the "about 1 %" figure. The 2017 count was first judged
  against 10 % and differed; after the review it is an order-of-magnitude comparison (a factor of 2),
  and the page lists the reasons (a subset of the data, no efficiency in the model, simplified
  geometry, the spectrum 14 to 25 % high at the momenta that cross the rock, the acceptance) instead of
  passing it.
- The "muon theory, -0.10 to -0.15 % per hPa" range was the orchestrator's brief, not a source, and was
  removed from the pages and tests (2026-12-05). The barometric comparisons now use two sourced
  estimates only: the game's model, derived live (`skyBarometricCoefficient` in `crystal.ts`: the
  Hebbeker and Timmermans altitude law with a pressure change read as an altitude change at the
  assumed scale height of 8400 m, for the muons above 1 GeV/c from the whole sky), and the
  observatory's own muon-only simulation (-0.188 +- 0.006, Cascade `docs/rhaco_findings.md`), shown as
  an independent estimate. The wedge on the scatter is the band between them. The validation row
  compares the two, with the descriptive threshold "within 20 %" (neither has a stated systematic error),
  and it differs (ratio 0.65); the row says only what can be checked: the model of each, not which is
  right, and (review round) that they are different observables: the incident intensity and a shielded
  crystal's rate.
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
- Weak spots, not fixed: the validation page is long; the range rows at the PDG nodes are lookups of the
  table the model was built from and are counted apart as implementation checks (review round); the angular check covers 3 GeV/c only (the approach to sec(theta) at high momentum is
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
  tested. The orientation changes the rate by 0.0 and 0.1 %: a broad sky equalizes it. The cube is
  1 cm^3 as documented; a 14 mm cube is a labeled sensitivity row and is not in the span (review round). The 0.3 GeV/c
  row uses Reyna's fit below its stated range and is labeled so. The "-20 % / +20 %" energy loss is a
  sensitivity, not an uncertainty. No interval on the page is called calibrated.
- History lines are limited to what was read: Morishima et al. (Alvarez 1970, Tanaka 2007, Fujii
  2013, the 2016 to 2017 void), Bajou et al. arXiv:2606.02557 (the early-2000s Los Alamos proofs of
  concept), Benhammou et al. arXiv:2504.03078 (read in full text) and Procureur et al., Nature
  Communications 14, 1144 (title, date, doi, and "about 9 m long, about 2.0 m by 2.0 m" read in the
  Europe PMC record; the alphaXiv index does not have the paper). Port 5291 was in use by another
  process, so the previews ran on 5292 and 5293.
- 2026-12-06: the crystal baseline is the confirmed 14 mm cube; the 1 cm cube stays as one plain history row
  outside the variation span, because it is what earlier notes and Cascade assumed and the comparison with
  Cascade is only meaningful at the same size. The Cascade estimate was not recomputed (its folder is not
  ours to edit).
