---
id: T02
title: Kerr spacetime, in TypeScript and GLSL
status: done
milestone: first-version
owner: T02 builder (Claude Code subagent)
owns:
  - src/physics/kerr/
  - tests/physics/kerr/
depends: [T00]
updated: 2026-12-04
---

# T02 Kerr spacetime, in TypeScript and GLSL

## Goal

The one implementation of the Kerr metric that the renderer, the dynamics, the fluid, the ship
and the overlays all use (architecture §5.1): a Float64 reference in TypeScript and a GLSL chunk
that is its line-for-line port.

## Approach

Work in the hole's own frame: mass `M`, spin `a = chi M` along +z, hole at the origin, in
Kerr-Schild Cartesian coordinates. A caller with a spin in another direction rotates in and out
with `basisFromAxis` (contracts).

- **Metric pieces.** `ksRadius(x, a)`; `H` and `l`; their analytic spatial gradients. Guard the
  ring (`r -> 0` on the equator) by flooring `r`.
- **Hamiltonian right-hand side.** `geodesicRhs(x, p, hole): { dx, dp }` for
  `Hm = (1/2)(eta^{mu nu} - 2 H l^mu l^nu) p_mu p_nu`, valid for null and timelike momenta.
  Analytic derivatives, not finite differences: the GLSL port runs in Float32, where a
  difference of nearby metric values has no digits left.
- **Coordinate-time acceleration.** `geodesicAccel(x, v, hole): Vec3`, the acceleration
  `d^2 x / dt^2` of a test body with coordinate velocity `v` (architecture §5.5, law 2), and
  `properTimeRate(x, v, hole) = dtau/dt`. Derive it from the same `H` and `l` (the Christoffel
  symbols of a Kerr-Schild metric have a compact form) and test it against the Hamiltonian form.
- **Constants of motion**, for tests and for the disk's redshift: energy `E = -p_t`, axial
  angular momentum `L_z`, Carter's constant.
- **Radii.** Horizon, ergosphere at a polar angle, equatorial photon orbits (prograde and
  retrograde), innermost stable circular orbit (both), marginally bound orbit; circular-orbit
  `Omega`, `u^t`, specific energy and angular momentum (Bardeen, Press, Teukolsky 1972).
- **Observers.** `sliceObserver(x, holes)`: the unit normal of the Kerr-Schild time slices and
  an orthonormal tetrad aligned with given camera axes; `tetradFor(x, u, axes)`: Gram-Schmidt in
  the metric for any four-velocity (the ship). `photonMomentum(tetrad, direction)`.
- **Superposition.** The same functions for a list of `HoleParams` (architecture §5.4): sum the
  `H l l` terms, each in its own frame. One hole must reduce to the exact case bit for bit.
- **Weak field.** `weakDeflection(b, M)`: `4M/b + (15 pi / 4) M^2 / b^2`, used by the lens pass
  for distant rays; state the error against the integrated value at 30 M in a test.
- **Light-bending map** (`lensmap`): Beloborodov (2002), `1 - cos(alpha) = (1 - cos(psi))(1 -
  2M/R)`, giving the apparent impact parameter of a point at radius `R` and angle `psi` from the
  line of sight. Used by rasterized layers to place first images.
- **GLSL chunks** `kerr` and `lensmap` in `src/physics/kerr/kerr.glsl.ts`: the same function
  names as the TypeScript, `highp`, uniform arrays of `MAX_HOLES`, loops with constant bounds.
  Which sign of `a` means which sense of rotation is fixed by a test, not by convention: the
  prograde photon orbit is the smaller one.
- **Reference integrator** `traceRay(camera, direction, holes, opts)` in Float64 (adaptive
  Runge-Kutta), returning the outcome (captured, escaped with direction, disk crossings). It is
  the oracle for T04 and for the shader self-test; it is not used at run time.
- **Notes** (`notes.ts`): what a horizon, the ergosphere, the photon orbit and the innermost
  stable orbit are, in a visitor's words, with sources.

## Interfaces

`src/physics/kerr/index.ts`: the functions above. `kerr.glsl.ts`: `KERR_CHUNK`, `LENSMAP_CHUNK`
and `KERR_SELF_TEST` (a fragment shader for T01's harness that evaluates `geodesicRhs` and the
radii for a table of inputs).

As built (2026-12-04). Import from the file that holds the thing:

- `index.ts` (re-exports `field.ts`, `geodesic.ts`, `radii.ts`, `observers.ts`, `integrate.ts`,
  `trace.ts`, `lensmap.ts`). Own-frame functions take a `KerrHole { mass, a }` (`kerrHole(mass,
  chi)`); `holeFrame(HoleParams)` gives the hole, its position and the rotation into its spin
  frame. Metric: `ksRadius`, `kerrField`. Geodesics: `geodesicRhs`, `geodesicRhsHoles`,
  `geodesicRhsInto` (no allocation), `hamiltonian`, `hamiltonianHoles`, `geodesicAccel`,
  `geodesicAccelInto` (no allocation, for the force loop), `properTimeRate`,
  `momentumFromVelocity`, `velocityFromMomentum`, `constantsOfMotion`. Radii: `horizonRadius`,
  `ergosphereRadius`, `photonOrbitRadius`, `marginallyBoundRadius`, `iscoRadius`,
  `circularOrbit` (`omega`, `ut`, `energy`, `lz`), `circularOmega`, `circularOrbitState`
  (position and velocity for an orbit of radius r), `photonOrbitImpact`, `photonShell`,
  `shadowCurve`, `captureImpactParameter`, `weakDeflection`. Observers: `metricAt`,
  `inverseMetricAt`, `metricIsLorentzian`, `sliceObserver(x, holes, axes)`, `tetradFor(x, u,
  axes, holes)`, `lowerTetrad`, `photonMomentum(frame, direction)`. Reference: `traceRay`,
  `createGeodesicStepper`, `createStepper`. Lens map: `lensmapEmissionAngle`, `lensmapImpact`,
  `lensmapImpactHalf`, `lensmapValid`, `lensmapApparent`.
- `kerr.glsl.ts`: `KERR_CHUNK`, `LENSMAP_CHUNK`, `KERR_UNIFORMS` (the uniform names the chunk
  declares), `KERR_SELF_TEST`.
- `uniforms.ts`: `packKerrUniforms(holes, frame)`, `kerrUniformValues`, `packTetradLower`.
  Matrices are row-major, as T01's kit takes them.
- `selftest.ts`: `runKerrSelfTest(gfx)` (registers the two chunks, runs the shader as three
  programs through `gfx.runSelfTest`, compares with the reference), `checkKerrSelfTest`,
  `kerrSelfTestInputs`, `kerrSelfTestExpected`.
- `notes.ts`: eight notes, collected by the registry.
- Added in Rev 2: `sweep.ts` (`carlsonRF`, `escapeSweep`, `exactDeflection`, `sweepCarlson`,
  `sweepQuadrature`, `sweepRoots`, `sweepTurningPoint`, `SWEEP_CRITICAL_B`, `SWEEP_PHOTON_U`);
  in `lensmap.ts` `lensmapApparentInto(out, point, camera, mass)` (no allocation),
  `lensmapSweep`, `lensmapSweepImpact`, `lensmapSolveSweep`, `LENSMAP_SIGMA_MAX`; in
  `geodesic.ts` `carterConstant(x, p, mu2, hole)`, `radialPotential(r, energy, lz, carter, mu2,
  hole)` and `isTimelikeVelocity(x, v, hole)`. GLSL: `carterConstant(x, p, mu2, mass, a)` and
  `radialPotential(r, energy, lz, carter, mu2, mass, a)` in the `kerr` chunk; the sweep
  functions in the `lensmap` chunk. The self-test has three parts of four outputs (12 per case).

Conventions a caller must know: momenta are covariant, ordered `(p_t, p_x, p_y, p_z)`;
`photonMomentum` is the momentum of the photon that *arrives* from a direction, and a camera
ray is that momentum integrated with a negative affine step; `sense` is +1 for an orbit turning
anticlockwise seen from the hole's +z; radii are Boyer-Lindquist `r`, and the equatorial circle
of radius `r` has Kerr-Schild cylindrical radius `sqrt(r^2 + a^2)`.

## Checks (tests under `tests/physics/kerr/`)

- Radii: spin 0 gives horizon 2, photon orbit 3, innermost stable orbit 6 (in M); spin 1 gives
  1 and 4 for the photon orbits and 1 and 9 for the stable ones; spin 0.998 against the values
  of Bardeen et al.
- A photon launched tangentially at the photon orbit stays on it for several turns (to a
  tolerance that shrinks with step size); slightly inside it is captured, slightly outside it
  escapes.
- The critical impact parameter for capture is `sqrt(27) M` at spin 0; for an equatorial view of
  a spin-1 hole the shadow's edges sit at the published `-7M` and `+2M`. Confirm these two from
  Bardeen (1973) before asserting them.
- Deflection at large `b` approaches `4M/b`.
- Along 1,000 random geodesics (null and timelike, spins 0 to 0.998) `Hm`, `E`, `L_z` and
  Carter's constant drift by less than 1e-9.
- `geodesicAccel` agrees with differentiating the Hamiltonian trajectory; a circular orbit at
  radius `r` has the Bardeen `Omega`; a body dropped from rest far away crosses the horizon in
  finite coordinate time and proper time `(4/3) M` from `r = 2M` to the centre at spin 0.
- Frame dragging: a body dropped from rest outside a spinning hole acquires the hole's sense of
  rotation.
- `properTimeRate` is `sqrt(1 - 2M/r)` at rest and `sqrt(1 - 3M/r)` on a circular orbit at spin 0.
- Tetrads are orthonormal in the metric to 1e-12, inside the horizon too.
- The Beloborodov map against `traceRay` for `R` from 3 M to 100 M: error within the paper's
  stated bound.
- N = 1 superposition equals the single-hole functions exactly.
- The GLSL chunk passes `scripts/check-glsl.mjs`; its self-test is run by T17 on the GPU.

## Progress

- [x] Metric pieces and Hamiltonian right-hand side
- [x] Coordinate-time acceleration and proper-time rate
- [x] Radii, circular orbits, constants of motion
- [x] Observers and tetrads
- [x] Superposition
- [x] Reference integrator
- [x] Light-bending map
- [x] GLSL chunks and self-test shader
- [x] Notes

Measured on 2026-12-04 (`npm run check:task -- T02 --slow`: 90 ordinary tests in 10 files, 3
slow tests in 1 file, all passing):

- Radii: 2, 3, 4, 6 M at spin 0; 1, 1 and 4, 1 and 5.83, 1 and 9 M at spin 1; innermost stable
  orbits 1.9372 and 8.8590 M at spin 0.95 (Bardeen, Press and Teukolsky print 1.94 and 8.86);
  at 0.998: horizon 1.063214, photon orbits 1.073909 and 3.998222, innermost stable orbits
  1.236971 and 8.994374 M, binding energy 32.10 percent.
- Shadow: critical impact parameter traced at spin 0, 5.196152423 M (sqrt 27 = 5.196152423);
  at spin 0.998 edges -6.99666627 and +2.11088779 M traced, the same eight digits from the
  formulas; at spin 1 the retrograde edge traced at -7.00000000 M; the prograde edge traced at
  spin 0.9999 at 2.02456168 M, as the formula gives, which tends to +2 M.
- Light bending at b = 30 M: 0.1482481 rad integrated, 0.1464233 rad from `weakDeflection`:
  1.825 mrad, 1.23 percent, short.
- Constants of motion: 1,000 random geodesics (ordinary test, 0.5 s) drift at most 6.1e-11
  (Hm), 4.1e-12 (L_z), 2.5e-12 (Q); 10,000 (slow) at most 6.6e-10, 8.4e-12, 1.9e-11; one
  tilted eccentric orbit for 1,000 turns (599,421 steps) 3.8e-11, 1.2e-10, 2.4e-10.
- `geodesicAccel` against the differentiated Hamiltonian flow: within 1e-6 (the difference
  quotient's own accuracy) at 300 random points including inside the horizon; circular orbits
  held to 1e-11 of the centripetal acceleration; proper time from 2 M to the centre 4M/3 to 1e-8.
- Frames orthonormal to better than 1e-12 at 400 random points, more than a hundred of them
  inside the horizon, for slice observers and observers moving at up to 0.9 c.
- Beloborodov's relation: bending-angle error 3.18 percent at 6 M and 90 degrees (the paper:
  3 percent), 0.95 percent at 75 degrees (the paper: below 1); impact parameter within 0.35
  percent everywhere from 4 M out; at 4 M the bending angle itself is 44 percent off for a
  grazing ray. `lensmapApparent` puts a point within 5 percent of its radius of where a traced
  ray finds it, for points at 10 and 20 M up to 170 degrees round from the camera.
- GLSL against TypeScript on the development GPU through T01's `runSelfTest` (a scratch page in
  `shots/`, Chromium, ANGLE D3D11): 2,560 values over 64 cases, largest scaled error 3.3e-4
  (`lensmapEmissionAngle`, the GPU's arc sine); every Kerr function within 1.3e-5 (the worst
  is `photonOrbitRadius`, the GPU's arc cosine) and `geodesicRhs`, `geodesicRhsHoles`,
  `geodesicAccel` and `kerrField` within 3e-6. On the software renderer (SwiftShader) the
  largest is 3.6e-4. The default tolerance is 2e-3.

Left for others: T17 calls `runKerrSelfTest(gfx)` in the smoke test (the plan's last check);
nothing in this plan's own paths is unfinished.

## Revisions

### Rev 2 (2026-12-04)

Defects found by other builders (T04, T16, a Codex review), each verified before the fix:

1. `lensmapApparent` used Beloborodov's relation at both ends of the ray. That relation is for
   light leaving its source outwards; for a source behind the hole it caps the sweep at pi and
   put the image at 2.00 times the Einstein radius (verified: the map's least impact parameter
   is sqrt(8 M R), twice sqrt(2 M D) for R = D). Now exact for a hole without spin: the ray whose
   sweep (`lensmapSweep`, Carlson's R_F where the orbit equation has three real roots, 16-point
   Gauss-Legendre where it has one) equals the angle at the hole. It writes into a given vector
   (`lensmapApparentInto`); `lensmapApparent` wraps it. The other `lensmap*` functions keep
   Beloborodov's formula and their meaning.
2. `traceRay`'s tail applied Beloborodov's static-observer relation to coordinate angles. Now the
   exact sweep to infinity (`escapeSweep`) with the ray's own impact parameter, total mass at the
   centre of mass.
3. `weakDeflection` gains (128/3)(M/b)^3 (Keeton and Petters 2005, eq 25), in TypeScript and
   GLSL. No spin terms (the signature has no direction).
4. `carterConstant` and `radialPotential` in TypeScript and in the `kerr` chunk;
   `constantsOfMotion` calls the first.
5. (Codex review) `shadowCurve` kept the equatorial photon orbits as its ends at every
   inclination; near the axis their alpha = -lambda / sin i ran off (554 M across at 1 degree
   for spin 0.9, verified 9.832 M on the axis). Now the ends are the roots of beta^2 found by
   bisection on each side of the lambda = 0 orbit.
6. (Codex review) `momentumFromVelocity` floored a non-positive (dtau/dt)^2 at 1e-300. Now it
   returns four NaNs for a velocity at or outside the light cone (the one deliberate NaN in the
   module); `isTimelikeVelocity` (= `properTimeRate > 0`) is the test to make first. Inside the
   light cone the momentum is future-directed, since the Kerr-Schild t is a time function.

Measured on 2026-12-04 (`npm run check:task -- T02 --slow`: 102 ordinary tests in 11 files, 3
slow, all passing; GPU self-test through `npm run smoke -- --only selftest`, ANGLE D3D11):

- `lensmapApparent` against `traceRay` with a static camera at 1,000 M, points 10 to 3,000 M at
  30 to 179.5 degrees round: worst miss 5.2e-12 of the distance (it was within 5 percent). The
  slice observer's own aberration at 1,000 M is up to 6e-3 of the distance, which the map,
  giving a static observer's angle, does not include (T16 already converts the angle).
- Against the point-lens equation, source far behind: D = R = 10^6 M, image at 1.00104 Einstein
  radii on the axis and 8.12315 against 8.12311 at 8 radii off it; D = R = 10^4 M, 1.0104 and
  8.1244 against 8.1231 (T16's cases; before: 2.00 and 2.93). The residual is the second-order
  bend, about (15 pi / 32)(M / b_E).
- `lensmapSolveSweep`: 10 to 65 sweep evaluations, 21 on average; `lensmapApparentInto` about
  5 microseconds a call in Node.
- `traceRay` tail: directions from the default far radius (1,000 M) and from 10^6 M agree to
  3.9e-11 rad at spin 0 and 4.7e-10 at spin 0.9, at 30 to 135 degrees from a camera at 30 M.
- `exactDeflection` against the series: within A6 u^6 of the five-term sum at b = 300 to 3,000 M;
  the u^3 coefficient recovered as 42.67 (128/3). `weakDeflection` at 30 M: 0.14800 rad against
  0.14824 integrated, 0.24 mrad short (was 1.8 mrad).
- `carlsonRF`: Carlson's table values to 12 digits. `radialPotential` equals (Sigma dr/dlambda)^2
  to 1e-8 relative at 200 random points; zero with zero slope on the photon shell.
- `shadowCurve` at spin 0.9: 9.8321 M across on the axis, within 2e-3 of that from 1e-5 to 5
  degrees, 9.6767 M edge-on.
- GPU self-test: 3,072 values, worst scaled error 3.34e-4 (as before, `lensmapEmissionAngle`);
  passes against 2e-3.

For other plans (not edited here): T04 adds the third bending term itself and now counts it
twice; with it removed its march tests pass (checked by taking the term out of
`weakDeflection` for one run). T22's `tests/render/gas/image.test.ts` records T02's old factor
for the record only. Callers of `momentumFromVelocity` that can pass a faster-than-light
velocity must handle NaN.

## Decision log

- 2026-12-04. Analytic derivatives of `H` and `l`, because the port runs in Float32.
- 2026-12-04. The free camera's observer is the normal of the Kerr-Schild time slices: it exists
  everywhere outside the singularity, and far from the hole it is the static observer.
- 2026-12-04. Sign of `a`: with the `l` of architecture §5.1 a positive `a` is a spin along +z,
  anticlockwise seen from +z. Fixed by tests, not by reading: circular orbits need Bardeen's
  `Omega`, `E` and `L` with that sign, a dropped body passes the static observers that way, and
  the anticlockwise photon orbit is the smaller. Visser's eq 34 (the coordinate map) has the
  opposite sign from his own eq 32 (the metric); only the metric is used.
- 2026-12-04. `kerrField` divides by the mass first and is written in ratios (`z/r`, `a/r`,
  `k = a z / r^2`), never `r^4`: the same lines run in Float32, where `r^4` overflows far out and
  underflows at the floor. `r` is floored at 1e-3 M and its gradient is zero there.
- 2026-12-04. Momenta are covariant `(p_t, p_x, p_y, p_z)` and a camera ray is the arriving
  photon's momentum integrated backwards. Reversing the momentum and integrating forwards is a
  different curve round a spinning hole, and it would hand T03 a negative photon energy.
- 2026-12-04. `geodesicAccel` contracts the connection of `eta + 2 H l l` by hand (the algebra
  is beside the function). It is this build's own derivation, so the test compares it with the
  Hamiltonian flow, which shares only `H` and `l` with it.
- 2026-12-04. The superposed metric ignores the holes' velocities (architecture §5.4: frozen at
  the current time). T07 subtracts a hole's velocity itself before calling `geodesicAccel`.
- 2026-12-04. Found: the superposed inverse metric stops being Lorentzian between close holes.
  For two holes `det(g^{-1}) = -(1 - 4 H1 H2 (l1.l2)^2)`; for equal masses the midpoint fails
  below a separation of 8 M, and above that the bad region is inside the horizons.
  `metricIsLorentzian` tests for it; where it fails, observer frames are built from the hole
  with the largest `H` alone, and the notes say so. Rays are still integrated (Hamilton's
  equations exist either way).
- 2026-12-04. Frames carry covector legs (`lower`) as well as vectors, and `photonMomentum`
  works from the covectors: the superposed metric has a closed form only for its inverse, so a
  shader cannot lower an index itself. T04 uploads the legs with `packTetradLower`.
- 2026-12-04. Reference integrator: Dormand-Prince 5(4) with step control and Hermite output.
  The paper (Dormand and Prince 1980) could not be opened, so the tableau was typed from memory
  and is guarded by tests of the order conditions and of measured fifth-order convergence.
- 2026-12-04. Capture in `traceRay`: a backward ray never reaches a horizon in Kerr-Schild
  coordinates (they are regular on the future horizon only), so a ray from outside is captured
  when it comes within `r+ (1 + 1e-3)`, and a ray from a camera inside when its momentum grows
  by 1e8 or the step cap ends with it still inside.
- 2026-12-04. Shadow edges: Bardeen (1973) could not be opened. The -7 M and +2 M of the plan
  were confirmed from Gralla and Lupsasca (2020, arXiv:1910.12881, eq 107 and the text after eq
  104) and agree with Bardeen, Press and Teukolsky's orbit formulas. At spin 1 the prograde
  photon orbit and the horizon share `r = M`, so that edge is traced at 0.9999 (slow test).
- 2026-12-04. Beloborodov's map is used from 4 M outward, not from 3 M as this plan's check
  said: the paper states that it applies at two Schwarzschild radii and beyond only. It is
  evaluated as `b = 2 R s sqrt(c^2 + (2M/R) s^2)` with `s`, `c` the sine and cosine of half the
  angle: no inverse trigonometry, because the GPU's sine and arc sine are good to about 1e-4
  only (measured: errors of 4e-3 before, 6e-6 after). Using the relation at both ends of a ray
  for a camera at a finite distance (`lensmapApparent`) is this build's own step, tested
  against traced rays.
- 2026-12-04. The self-test is one shader run as three programs (4, 4 and 2 outputs, chosen by
  the define `KERR_SELF_TEST_PART`), because T01's harness gives a program at most four
  outputs. `selftest.ts` describes the kit by a two-method interface so that physics does not
  import `src/gfx`.
- 2026-12-04. Uniform matrices are packed row-major, the way T01's kit takes them.
- 2026-12-04. Added beyond the plan's list because other plans ask for them by name:
  `captureImpactParameter` (T20), `circularOrbitState` (T07, T15), `shadowCurve` and
  `photonShell` (T04, T17), `packKerrUniforms` (T04, T22).
- 2026-12-04. The 1,000-geodesic conservation check runs in the ordinary suite (half a second).
  The slow file holds 10,000 geodesics, 1,000 turns of one orbit and the extreme hole's shadow.
- 2026-12-04 (Rev 2). `lensmapApparent` is solved exactly rather than with a better closed form:
  every closed form found covers either near emitters or far sources, and the exact sweep costs
  about 5 microseconds. The ray parameter runs over three pieces (no turning point by b, then by
  turning point before the nearer end, then between the ends) so that the sweep only grows and a
  bracketing solver cannot fail. Its angle stays the static observer's, as before.
- 2026-12-04 (Rev 2). Carlson's R_F formulas (1988, 1995) were written from memory and are
  guarded by tests against his table values, against brute-force quadrature of the orbit
  equation, against the weak-field series and against traced rays.
- 2026-12-04 (Rev 2). `traceRay`'s tail treats all holes as one mass without spin at their centre
  of mass; at the default far radius the spin's share is below 1e-9 rad (measured above).
- 2026-12-04 (Rev 2). `momentumFromVelocity` signals an impossible velocity with NaN, not a flag
  or zeros: zero energy is a real value inside the ergosphere, and the existing return type and
  callers stay. `isTimelikeVelocity` is the check before the call.
- 2026-12-04 (Rev 2). GLSL `half` is a reserved word in GLSL ES 3.00; the quadrature's half-width
  is `hw` there.
