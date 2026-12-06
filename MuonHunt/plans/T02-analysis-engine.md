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
- Measured, 3 large detectors, pyramid-like model with 3 rooms: configure and place 85 ms (aim
  1 s), 100 days of exposure 54 ms (aim 0.5 s), reconstruct 363 ms on 36,000 voxels (aim 2 s),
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
- 3D picture: the step is weighted least squares in its separable form (no division of a residual
  by the line's length in the box: that put noise in the box corners), damping 0.3, smoothing
  0.1 per iteration, 40 iterations, bounds from the model (a voxel can be emptied of its matter,
  or filled with at most the densest material of the contract), voxels with no matter of the
  model held at zero. The thickness the counts imply and the thickness expected are both read from
  the flux table, so counts as expected give exactly zero. Bins with fewer than 10 expected
  counts, or thinner than 1.2 x the threshold opacity, do not enter, except a thin bin whose
  counts fall 3 sigma short (something dense behind thin stone).
- The spot: up to 6 well separated local maxima per sign, each refined to the center of its
  cluster; the one the counts prefer most (hypothesis test, balls of 1, 2, 3 voxels) is offered if
  it reaches SIGNAL_SIGMA + 1 (`SPOT_SIGMA`; chosen from the measurement above). Plain "largest
  voxel" was worse with few viewpoints and drifted to poorly seen voxels. `coverage` is 1 from the
  98th percentile of the information up, so a voxel beside a detector does not dwarf the rest.
- Honest limits (also in code comments): one viewpoint gives a direction and a streak, not a
  distance; the picture is blurred and its density values are smaller than the true difference
  (a limestone void of 2.2 g/cm^3 comes out at 0.6 to 0.7); a spot is a place to claim, not a
  size. `ReconResult.densePeak` is one spot: with two dense bodies it is the stronger.
- The engine returns copies of its arrays in every state, so callers may keep or change them.
- `createWorkerEngine(spawn?)` takes an optional worker factory so tests can stand in a fake; the
  worker file is the literal `new Worker(new URL('./worker.ts', import.meta.url), { type:
  'module' })` Vite looks for.
