---
id: T01
title: Physics and geometry
status: done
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
- 2026-12-05 Written: src/geometry, src/physics and their tests. `npm run check:task -- T01` passes
  (44 tests). Every export the plan lists is there, with the signatures it gives; more are added
  (`rayCrossing`, `raySegments`, `bodyAt`, `densityAt`, `boxAxes`, `detectorOrigin`,
  `integralIntensity`, `horizontalFlux`, `hashSeed`, `normal`, the weather helpers).
- Measured: vertical intensity above 1 GeV/c 70.16 m^-2 s^-1 sr^-1; flux through a horizontal
  square metre at sea level 118.2 m^-2 s^-1; Reyna / Hebbeker-Timmermans 1.07, 1.14, 1.25 at 10,
  100, 1000 GeV/c; 2017 pyramid expectation 6.23 million muons (5.81 million if the acceptance is a
  cone of tan <= 1.3 rather than a square) against 4.4 million measured at position NE1 (checked
  against the paper's text: 0.45 m^2, 98 days; ratio 1.4; the model has no detector inefficiency
  and no rooms); flux table built in 9 ms; barometric coefficient (vertical, unshielded)
  -0.107 % per hPa, about -0.083 % behind 6 m of limestone and -0.016 % behind the pyramid.

## Decision log
- Box yaw is right handed about +y (positive yaw turns local +x towards -z); positive pitch raises
  the local +z end. `boxAxes` gives the three world axes. In three.js: order 'YXZ',
  rotation.y = yaw, rotation.x = -pitch.
- `shapeCentre` is the centre of volume. `uvFor` returns `{u, v}` or null for a direction behind
  the planes.
- `detectorOrigin` is half way between the planes: the mean line of every accepted direction
  passes through it.
- The flux table has its nodes uniform in sqrt(cos zenith) and in ln(opacity) from the threshold
  opacity (about 498 g/cm^2) to 6e5 g/cm^2, and interpolates ln F. Below the threshold opacity the
  flux is constant; `opacityFor` therefore never returns less than `MIN_DETECTABLE_OPACITY`.
- Momentum integrals stop at 1e6 GeV/c.
- Poisson: sequential inversion below mean 10, Hormann's PTRS from 10 up. Generator sfc32.
- Altitude L(p) extrapolated outside Hebbeker and Timmermans' stated range, and Reyna used below
  p cos(theta) = 1 GeV/c in shallow directions: both are extrapolations for the validation page to
  state.
- The muon spectrum at 1 GeV/c cutoff means rock thinner than about 498 g/cm^2 (2 m of rock) does
  not change the count at all: `MIN_DETECTABLE_OPACITY`. Contrast through thinner stone is zero by
  the model, not by accident.
- Not verified, assumed: the Reyna formula below p cos(theta) = 1 GeV/c (shallow directions) and
  Hebbeker and Timmermans' altitude length above 1000 m or below 10 GeV/c are used as
  extrapolations; nothing here tests them against data.
- 2026-12-05 After an independent review: a ray lying in a face of a solid (parallel to it, within
  1 nm) is not in the material, so it adds no opacity; the quadratics of the cylinder and the
  frustum keep their root for any nonzero transverse motion (a ray a hair off the axis of a
  cylinder 2 micrometers across used to run to the far cap); `poisson` stops its inversion where
  the terms fall below what a uniform number resolves (it ran to a cap of 200 for a draw of
  1 - 2^-53), and from a mean of 1e9 up it is a rounded normal number (documented: the rejection
  test loses its precision there); `integralIntensity` is 0 above the momentum the integral stops
  at; the table has `dLnFluxDOpacity(cos, X)` (the slope of ln F in the thickness, zero at and
  below the cutoff opacity and beyond the table). Tests: tests/geometry/regressions.test.ts and
  tests/physics/regressions.test.ts.
- Answered, not changed: `flux(0.02, 0)` is 0 although the spectrum gives about 0.035 m^-2 s^-1
  sr^-1 there: the cutoff is a choice (an extrapolation of the fit, a thousand kilometers of air),
  now said in the comment of `FluxTable.flux`. Opacity beyond the last node (6e5 g/cm^2) and below
  the cutoff opacity is held: said in the comments of `flux` and `opacityFor`.
