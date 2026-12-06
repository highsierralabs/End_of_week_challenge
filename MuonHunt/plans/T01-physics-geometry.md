---
id: T01
title: Physics and geometry
status: todo
owns:
  - src/physics/
  - src/geometry/
  - tests/physics/
  - tests/geometry/
depends: [T00]
---
## Goal
architecture.md sections 3.1-3.6 and the opacity part of section 5, as pure TypeScript.

## Required exports (from `src/geometry/index.ts` and `src/physics/index.ts`; add more freely)
Geometry:
- `rayIntervals(origin, dir, shape): Array<[number, number]>` entry/exit distances with t >= 0
  (dir is unit length). All six shapes of the contract, including origin inside, yawed and pitched
  boxes, and grazing rays.
- `opacityAlong(origin, dir, bodies): number` g/cm^2 to infinity: later bodies override earlier
  ones; metres to centimetres. Air bodies count with air's density; empty space outside every body
  counts as zero (the atmosphere is already in the sky spectrum).
- `containsPoint(shape, p)`, `distanceToShape(p, shape)` (0 inside), `shapeCentre(shape)`,
  `shapeBounds(shape)`.
- `detectorFrame(placement) -> { n, r, w }`, `directionFor(frame, u, v)`, `uvFor(frame, dir)`
  exactly as documented in `src/contracts/detector.ts`.
Physics:
- `verticalSpectrum(p)`, `spectrum(p, cosZenith)` (Reyna), `altitudeLengthM(p)`.
- `minMomentum(opacity)` from the range table (log-log interpolation; never below
  MIN_MOMENTUM_GEV), `rangeOf(kineticGeV)`.
- `createFluxTable(altitudeM)` -> `{ flux(cosZenith, opacity), dLnFluxDh(cosZenith, opacity),
  opacityFor(cosZenith, flux) }` (flux in m^-2 s^-1 sr^-1; zero at or below the horizon,
  cosZenith <= 0.02). Build it fast: under about 150 ms in Node.
- Weather: `pressureAnomalies(): number[]` (hPa about the mean of `src/data/weather.json`) and
  `weatherFactor(dLnFluxDh, anomalyHpa, altitudeM)`.
- `createRng(seed)` (a small good generator) and `poisson(mean, rng)` correct for means from 0 to
  1e9 (exact for small means, a good approximation for large).

## Done when
- Tests: vertical integral above 1 GeV/c within 2% of 70.2 m^-2 s^-1 sr^-1; flux through a
  horizontal square metre at sea level reported and between 100 and 200 m^-2 s^-1; Reyna vertical
  spectrum at 10, 100, 1000 GeV/c within 30% of the Hebbeker-Timmermans fit (1.19, 2.59e-3,
  1.52e-6 m^-2 sr^-1 s^-1 GeV^-1); range table interpolation exact at its nodes; flux decreasing in
  opacity; `opacityFor` inverts `flux` within 1%; opacity of rays through boxes, nested bodies,
  cylinders, pyramid, frustum, dome and a pitched box against hand calculations; Poisson mean and
  variance at several means; same seed, same sequence.
- A "2017 pyramid" test: for a detector at the Queen's chamber (about 21 m above the base, near the
  middle) in a limestone pyramid 230 m wide and 139 m high, acceptance |u|,|v| <= 1.3, area
  0.45 m^2, 98 days, the expected muon number is within a factor of 2 of the 4.4 million the
  emulsion recorded (arXiv 1711.01576). Print the number.
- `npm run check:task -- T01` passes.

## Progress

## Decision log
