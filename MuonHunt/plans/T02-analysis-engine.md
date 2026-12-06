---
id: T02
title: Analysis and the exposure engine
status: todo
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

## Decision log
