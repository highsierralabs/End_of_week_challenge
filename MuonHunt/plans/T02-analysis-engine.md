---
id: T02
title: Analysis and the exposure engine
status: done
owns:
  - src/analysis/
  - src/engine/
  - tests/analysis/
  - tests/engine/
depends: [T00, T01]
---
## Goal
architecture.md sections 3.3, 3.5, 3.6 and 4, and the `Engine` contract
(`src/contracts/engine.ts`, read it and `analysis.ts`, `detector.ts` closely).

## Approach
- `src/analysis`: per-placement geometry (bin directions, acceptance G, opacity of the known
  bodies, opacity with secrets; sub-sample each bin at least 2x2), expected rate per day, the
  smoothed significance map (Gaussian kernel with variance propagated; sigma in a bin with no
  expected counts is 0), peaks (strongest connected regions beyond SIGNAL_SIGMA of each sign, at
  most 3 per detector, weighted centroid), hypothesis likelihood ratio (sphere of radius r:
  `void` = air, `dense` = ore; it overrides the known bodies), weighted SIRT reconstruction on the
  site's analysis box (ray lengths per voxel; unknown = density difference, positive emptier;
  bounded to physically possible values; light smoothing; coverage; a bin only enters with enough
  counts). Opacity inferred from counts uses `opacityFor` with the same weather correction.
- `src/engine`: `local.ts` exports `createLocalEngine(): Engine`; `client.ts` exports
  `createWorkerEngine(): Engine` talking to `worker.ts` (a module worker:
  `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`), which runs the same
  local engine. Typed arrays are copied per message (do not transfer buffers the engine still
  uses). `expose` simulates whole days, paced by `durationMs` (progress at most about 20 times a
  second); `stop()` resolves the pending promise with the state reached. Day d uses weather entry
  `(startOffset + d) mod N`, startOffset from the seed. Counting is seeded: the same configure,
  placements and calls give the same counts regardless of how the days are split into calls.
- Performance: configure + setPlacements with 3 large detectors under 1 s in Node; 100 days of
  exposure under 0.5 s; reconstruct under 2 s.

## Done when
- Tests: with no secret, 60 days and 2 detectors, no smoothed bin beyond 5 sigma and no peaks
  beyond threshold for several seeds; with a known void injected, the strongest peak's line passes
  within 1.5 void radii of it; two detectors' lines nearly cross at it; the hypothesis at the true
  place beats displaced ones; the reconstruction's strongest void voxel lies near the truth;
  counts independent of how exposure is split; barometer off vs on differs as the weather says;
  unchanged detectors keep counts across setPlacements.
- `npm run check:task -- T02` passes.

## Progress
- 2026-12-05 Written: src/analysis (expectation, significance, peaks and triangulation, hypothesis,
  system, sirt, reconstruct), src/engine (local, serve, worker, client) and their tests.
  `npm run check:task -- T02` passes (43 tests; T01 44).
- Measured, 3 large detectors, pyramid-like model with 3 rooms: configure and place 90 ms (aim
  1 s), 100 days of exposure 54 ms (aim 0.5 s), reconstruct 240 ms on 27,000 voxels (aim 2 s),
  hypothesis 4 ms. The eight campaign levels (run once through the engine with their own pads):
  reconstruct 110 to 360 ms, no non-finite value anywhere.
- Recovery (two viewpoints, 8 to 10 m ball): sight lines cross 0.7 to 1.1 m from the center, the
  3D spot lies 2.4 to 2.9 m from it; three viewpoints 1.4 m; one viewpoint gives a streak 55 m long
  and 7 m wide. Cone with a plug and an open pipe, telescopes tilted 68 degrees: the open spot
  lies on the axis at height 22 m (pipe 13 to 26 m) and the plug spot at 10 m (plug 0 to 13 m).
- Nothing hidden: the largest smoothed |sigma| over 20 seeds was 4.70. A chance peak at 4 sigma or
  more shows in the radiograph of about 8 to 22 % of runs in the setups tried (2 of 20 in the
  test). For the 3D spot, 1,920 spot tests (8 setups x 120 runs x 2 signs): 31 reached 4 sigma
  (1.6 %, at most 4.6 % in one setup) and none reached 5.
- Run in headless Chromium (a scratch page, since removed): the production bundle of the worker
  loads from a subfolder, gives the same counts, test value and spot as the local engine, reports
  progress 11 times in 600 ms and stops on request.

## Decision log
- The smoothed significance pools the counts with Gaussian weights (sigma 1 bin) and scores the
  pooled count with the Poisson deviance, scaled so that mean equals variance. For large counts
  that is exactly sum k (N - mu) / sqrt(sum k^2 mu); for small counts it does not call one stray
  muon where 0.01 were expected a ten sigma event.
- Each bin is sampled 3 x 3 in angle, and each angular sample is given a different point of the
  accepted area of the planes (Latin pattern), so the size of the planes smears the picture. The
  lines of a detector start half way between its planes (`detectorOrigin`).
- Draws: per detector, per day, from `createRng(hashSeed(hashSeed(seed, id, place, aim, size),
  day))`; one stream per detector and day, so splitting calls, order of detectors and watching do
  not matter. A moved or turned detector gets new streams as well as new counts.
- `detectorDays` in the engine's state is the effort spent since configure or reset, summed over
  detectors: removing or moving one does not give it back (the store derives its own from `day`).
  `muons` counts the detectors now placed. `reset()` returns both to zero.
- The weather record starts at day `hash(seed, 'weather') mod N` and wraps. Barometer on: the
  expectation carries the weather factor of each day; off: not. The counts always carry it.
- 3D picture (rewritten 2026-12-05, after the app showed level 1 as an empty box):
  * Rows. A bin's lines are weighted by their own d(rate)/d(opacity), which is zero for a line
    through less than the cutoff opacity (498 g/cm^2): such a line cannot show a change, however
    many muons it carries. The row is scaled to be the first-order change of the thickness read
    back from the bin's total, so counts as expected give exactly zero. (The first form weighted
    by the muons of each line and gave 96.7 % of a bin's weight to a metre of concrete that no
    count can feel.) A bin whose lines are all under the cutoff enters only with a 3 sigma
    shortfall of counts, weighted by muons (something dense behind thin stone). The thickness of
    a bin is read from the samples above the horizon (their summed flux at their mean cosine), not
    from the centre of the bin.
  * Low counts. Below 100 expected muons the thickness change of a row is held to what the
    Poisson deviance of its counts allows: the ratio of counts to expected has a long tail on the
    thick side (a 3 sigma shortfall read as 7 sigma and made a false dense blob).
  * Voxels. Every line is walked through the whole analysis box, clipped to its real edge (not
    the rounded-up grid), so a dense body in open air is reachable. The bounds come from the mean
    density of the model over each voxel, found by integrating every vertical material segment
    over every voxel (no sampling: a 0.1 m layer is not missed): matter can be emptied to air, any
    voxel can be filled with up to the densest material of the contract, open space cannot be
    emptier than it is.
  * Solver. The step is weighted least squares in its separable form (no division of a residual
    by the line's length in the box, which overrates lines that clip a corner); damping 0.3 of the
    mean voxel weight, smoothing 0.1 per iteration, 30 iterations. A ridge and a depth-weighted
    prior were measured and dropped: with the new rows a one-viewpoint streak is already flat.
  * What is drawn. The estimate of a voxel is shown only to the degree that the counts, looked at
    for that voxel alone (sum of w L dX over the root of the sum of w L^2), differ from no change
    in the same direction: nothing below 4.5 sigma, in full from 6.5 sigma. Connected groups of
    fewer than 6 voxels are dropped. Empty-site runs (12 per setup, 14 setups): no voxel at all in
    most, at most a few specks in 1 or 2 runs of 12, never a spot. Without the gate the same runs
    showed up to 400 voxels and 2.7 g/cm^3.
  * Coverage is 1 for voxels seen at least as well as the median voxel in use and falls with the
    root of the information below that (the best seen voxel is always one beside a detector).
- The spot (rewritten): up to 6 well separated local maxima per sign, each refined to the centre
  of its cluster; the one the counts prefer most (hypothesis test, balls of 1, 2, 3 voxels) is the
  spot, and its centre is the best of cluster centre, core and peak voxel by that test. It is
  offered if it reaches SIGNAL_SIGMA + 1 (`SPOT_SIGMA`) AND is a place: at least two detectors each
  see it alone at half of SIGNAL_SIGMA (`SEEN_SIGMA`) from directions at least 8 degrees apart
  (`MIN_PARALLAX_DEG`). One telescope, or one that sees it with another that does not, gives a
  direction and the picture shows the streak; no spot. (A shape test, "length over width", was tried
  first: one-viewpoint streaks measured 6 to 9, two-viewpoint blobs 3.5 to 5.8, too close to build
  a rule on.)
- Honest limits (also in code comments): one viewpoint gives a direction and a streak, not a
  distance; the picture is blurred and its density values are smaller than the true difference
  (a limestone void of 2.2 g/cm^3 comes out at 0.2 to 0.3 along a long streak and 0.6 to 0.8 where
  two views cross); a spot is a place to claim, not a size. `ReconResult.densePeak` is one spot:
  with two dense bodies it is the stronger.
- The engine returns copies of its arrays in every state, so callers may keep or change them.
- `createWorkerEngine(spawn?)` takes an optional worker factory so tests can stand in a fake; the
  worker file is the literal `new Worker(new URL('./worker.ts', import.meta.url), { type:
  'module' })` Vite looks for.
- 2026-12-05 Level 1 defect from the app (an empty box after "Build 3D picture") and an independent
  review, both fixed in src/analysis and src/engine; tests/engine/levels.test.ts runs the real
  levels (1, 3, 4, 5, 6, 7, 8 and three daily dates) and looks at what the scene would draw.
  Cause on level 1: the picture's strongest voxels were noise. 992 rows, but a patch of bins at
  large angles with 10 to 30 muons each and sigmas of 1000 g/cm^2 clipped a corner of the box for
  1 to 20 cm each, and the solver let the voxels they alone see take up to 2.5 g/cm^3 while the
  true streak was 0.3: the scene normalizes by the strongest voxel and showed the frame. Measured
  before and after, same harness, 46 level and day cases: the strongest voxel is on the target or
  its line of sight in 31 of 41 two-viewpoint cases before, 39 of 39 non-empty after (2 pictures
  are empty by design: a telescope that sees nothing); the share of visible voxels on the target
  or its line of sight 63 % to 92 %; the share in the 2-voxel edge shell 26 % to 15 %.
- From the review, in src/analysis and src/engine (tests in tests/analysis/regressions.test.ts,
  system.test.ts and tests/engine/regressions.test.ts): rows weighted by d(rate)/d(opacity); a
  dense body in open air is reached; the hypothesis test gives the candidate each counted day with
  its own pressure shift and sensitivity (`DetectorData.shifts`); a bin that counted muons with
  its centre below the horizon has a thickness (`visibleAcceptance`, `cosVisible`); mean density
  per voxel is integrated, not sampled; duplicate detector ids are refused before anything
  changes; an exposure whose callback starts another no longer takes the new one's claim on
  `running`; the worker client rejects and cancels a request whose progress callback throws,
  handles `messageerror`, and `dispose()` terminates after an `error`; the last partial voxel is
  clipped at the real box edge; `poissonLogRatio` has the zero-rate cases (one-sided zeros are
  plus or minus infinity, no counts under a zero reference cost the candidate's mean); a map of
  zeros has no peak; `signedDeviance` far from equality uses logarithms (and no negative zero);
  `triangulate` accepts lines that meet exactly at a detector.
- Answered, not changed: the significance map is the Poisson deviance (architecture 4 says
  Pearson; the orchestrator corrects the text). The per-bin counts in an image are single
  precision (the contract's type) and hold whole numbers only to 2^24 = 16.7 million: the exact
  total is `DetectorImage.total`, a double, and the comment where it is computed says so.
