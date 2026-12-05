---
id: T21
title: Stellar structure and tidal physics
status: done
milestone: build-out
owner: builder agent (Claude Code)
owns:
  - src/physics/tidal/
  - tests/physics/tidal/
depends: [T00, T02, T03, T09]
updated: 2026-12-05
---

# T21 Stellar structure and tidal physics

## Goal

The pure physics the fluid (T22) is built on and checked against (architecture §5.7): what a
star is made of at the start, when it is disrupted, what should happen to the debris, and the
SPH formulas themselves as a Float64 reference.

## Approach

- **Polytropes.** Solve the Lane-Emden equation for index `n` (1.5 and 3 used; any `n` below 5
  supported) by a high-order integrator from the series start near the centre to the first
  zero. Export the profile: density, pressure, enclosed mass and specific internal energy
  against radius, scaled to a star's mass and radius; central-to-mean density; the
  gravitational binding energy `-(3 / (5 - n)) G M^2 / R`.
- **Particle set.** `sampleStar(n, count, seed)`: equal-mass particles whose density follows
  the profile: start from a quasi-uniform set in the unit ball (a Fibonacci-shell or a
  stretched glass, not random points, whose noise would ring), stretch radially so that
  enclosed particle number follows enclosed mass, assign internal energy from the profile and
  the smoothing lengths from local density. Returns typed arrays the fluid uploads. A
  relaxation pass is the fluid's job; this must already be close to equilibrium.
- **Cloud set.** `sampleCloud(radius, mass, temperature, count, seed)`: a uniform or centrally
  condensed sphere with a small seeded velocity field.
- **Tidal quantities.** Tidal radius `R* (M / m*)^(1/3)`; penetration factor
  `beta = r_t / r_p`; Hills mass (Hills 1975) for a given star and its spin-dependent
  refinement as a labelled approximation if a simple published form is found (Kesden 2012),
  else spin 0 only; `fate(star, hole, periapsis)`: `'untouched' | 'partial' | 'disrupted' |
  'swallowed-whole'` with the thresholds named and sourced (partial disruption below a critical
  `beta` that depends on the polytropic index: Guillochon and Ramirez-Ruiz 2013).
- **Debris predictions** for the panel: spread of specific energy `Delta E ~ G M R* / r_t^2`;
  return time of the most bound debris; the fallback rate `dM/dt` from a flat energy
  distribution, giving the `t^(-5/3)` law (Rees 1988; Phinney 1989); peak rate against the
  Eddington rate. Also `fallbackFromParticles(energies, masses)`: the measured rate from a set
  of particle orbital energies, so the panel can plot simulation against law.
- **SPH reference** (Float64, plain loops; the oracle for T22's shaders, not used at run
  time): cubic-spline kernel and its gradient in three dimensions, density summation,
  smoothing-length update, pressure force in the symmetric form, the artificial viscosity of
  Monaghan (1992) with a Balsara switch, softened self-gravity consistent with the kernel,
  the adiabatic energy equation, the time-step criteria (Courant, force). One function per
  term and a `referenceStep(particles, dt)` that composes them.
- **GLSL chunk** `sphkernel` in `sph.glsl.ts`: the kernel, its gradient and the softened
  gravity kernel, same names as the TypeScript.
- **Notes**: what a tidal radius is, why half the star escapes, why a big enough hole swallows
  a star without a flare, what SPH is and what 16,000 particles can and cannot show.

## Interfaces

`src/physics/tidal/index.ts`: everything above. `sph.glsl.ts`: `SPH_KERNEL_CHUNK`,
`SPH_SELF_TEST`.

As built (2026-12-04). Two unit systems: the tidal and fallback functions take sim units; the
polytrope, the particle sets and the fluid reference are in fluid units (G = 1, the body's mass
and radius 1). `fluidUnits(mass, radius)` gives the factors.

- `laneemden.ts`: `solveLaneEmden(n, points?)` (grid of theta and its slope, `xi1`,
  `massIntegral`, `centralToMean`; n held within 0 to 4.5), `laneEmdenAt`, `polytrope(n, mass?,
  radius?)` with `polytropeDensity`, `polytropePressure`, `polytropeEnclosedMass`,
  `polytropeInternalEnergy`, `polytropeRadiusOfMass`, `potentialEnergy`, `thermalEnergy`;
  `GAMMA` (5/3), `dynamicalTime`.
- `sample.ts`: `sampleStar(n, count, seed)` and `sampleCloud(radius, mass, temperatureKelvin,
  count, seed, options?)` return a `ParticleSet` (`pos`, `vel`, `mass`, `u`, `h`, `rho` as
  Float64 arrays, plus `shellEdges` and `shellCounts`); `fluidUnits`, `internalEnergyFromKelvin`.
- `tidal.ts`: `tidalRadius(holeMass, starMass, starRadius)`, `penetrationFactor`,
  `hillsMass(starMass, starRadius, chi?)` (tidal radius equal to the horizon radius),
  `hillsMassRelativistic(starMass, starRadius, chi?, sense?)` (Mummery 2024, eq. 64),
  `betaThresholds(n)`, `BETA_THRESHOLDS`, `massLossFraction(beta, n)`, `fate(star, hole,
  periapsis, sense?)` with `star: { mass, radius, polytrope }` and `hole` a `KerrHole` of the
  Kerr module; `FATES`.
- `fallback.ts`: `energySpread`, `returnTime`, `mostBoundReturnTime`, `fallbackRate(t, ...)`,
  `peakFallbackRate`, `peakFallbackEddington(..., chi?)`, `fallbackFromParticles(energies,
  masses, holeMass, options?)` (a `FallbackCurve` of `t`, `rate`, `edges`, `boundMass`,
  `unboundMass`), `fallbackSlope(curve, tFrom, tTo)`.
- `sph.ts`: kernel functions `sphKernel`, `sphKernelDeriv`, `sphKernelDh`, `sphGravForce`,
  `sphGravPotential`, `sphGravDh` (each `(r, h)`); `createSphState(set)`; one function per term:
  `sphDensity` (with the h-rho iteration, Omega and zeta), `smoothingLengthStep` (one Newton
  step, for a pass that cannot iterate), `sphEquationOfState`, `sphVelocityGradients` (div, curl,
  Balsara factor, signal speed), `sphPressureForce`, `sphViscosity`, `sphGravity`;
  `sphAccelerations(state, options?)` composes them; `sphTimeStep`; `referenceStep(state, dt,
  options?)`; diagnostics `sphEnergy`, `sphMoments`, `sphMassRadius`. Results per particle are
  in `state.rho`, `state.h`, `state.acc`, `state.dudt`: what T22 compares its textures with.
- `sph.glsl.ts`: `SPH_KERNEL_CHUNK` (the six kernel functions, same names), `SPH_SELF_TEST`.
- `selftest.ts`: `runSphSelfTest(gfx)`, `checkSphSelfTest`, `sphSelfTestInputs`,
  `sphSelfTestExpected`, `SPH_SELF_TEST_TOLERANCE`.
- `notes.ts`: five notes (feature `fluid`), collected by the registry.

What T22 must know: the reference uses the grad-h terms (Omega) in the pressure force and the
energy equation and the zeta term in gravity; energy is conserved to rounding by the pair sums
only with both, and only while h follows the density. `periapsis` in `fate` is the closest
approach of the real orbit, not that of a Newtonian orbit of the same angular momentum.

## Checks (tests under `tests/physics/tidal/`)

- Lane-Emden first zeros 3.65375 (`n = 1.5`) and 6.89685 (`n = 3`); central-to-mean density
  5.99 and 54.18; `n = 0` and `n = 1` against their closed forms.
- `sampleStar`: enclosed-mass profile within 2 percent of the polytrope at ten radii; centre of
  mass and net momentum zero to 1e-12; SPH density at particle positions within 10 percent of
  the profile outside the outermost smoothing length.
- Under `referenceStep` with damping off, a 2,000-particle `n = 1.5` star stays within 5 percent
  of its radius for 20 dynamical times and conserves energy to 1 percent (slow test).
- Kernel normalisation to 1e-6; gradient antisymmetry; pair forces conserve linear and angular
  momentum to round-off.
- Tidal radius of the Sun at Sagittarius A*: compute from the formula with T09's mass and
  compare in au to a hand calculation in the test's comment; Hills mass for the Sun about
  1.1e8 solar masses; a white dwarf's Hills mass near 2e5.
- Most-bound return time for a Sun-like star and a 1e6 solar mass hole about 41 days (take the
  expected value from the formula; the figure is a cross-check).
- `fallbackFromParticles` on a synthetic flat energy distribution gives slope -5/3 to 0.02.
- `fate` over a table: Sun at 1e6 (disrupted at `beta = 1`), at 1e9 (swallowed whole), a
  grazing pass (untouched).

## Results of the checks (2026-12-04)

`npm run check:task -- T21`: PASS (70 tests in 7 files). `npm run check:task -- T21 --slow`:
PASS (1 slow test).

- Lane-Emden: xi1 = 3.65375374 and 6.89684862; -xi1^2 theta' = 2.714055 and 2.018236; central
  to mean density 5.99070 and 54.18248; n = 0 and n = 1 match their closed forms to ten places.
- `sampleStar`: the mass inside every shell boundary is exact; the kernel-smoothed enclosed mass
  at ten radii is within 0.014 (n = 1.5) and 0.006 (n = 3) of the profile at 4,096 particles;
  centre of mass below 1e-12 and no momentum; kernel density within 6 to 7 percent of the
  profile where the kernel resolves it (see the Decision log for what that means), 2 to 3
  percent root mean square.
- Slow test, 2,000 particles, n = 1.5, 20 dynamical times, damping off: 775 steps in 81 s;
  half-mass radius between 0.978 and 1.022 of its starting value; radius holding 90 percent of
  the mass between 1.000 and 1.065; largest energy drift 1.9e-5; kinetic energy never above
  7.2e-4 of |E| = 0.4225; momentum 1e-17.
- Kernel normalised to 1e-9; pair forces conserve linear and angular momentum to 1e-13 of the
  force; pressure and gravity forces equal minus the gradient of their energies to five digits.
- Tidal radius of the Sun at Sagittarius A* 0.7561 au; Hills mass 1.14e8 solar masses for the
  Sun, 1.94e5 for a white dwarf of 0.6 solar masses and 0.012 solar radii, 8.3e4 for Sirius B
  (plan T09's white dwarf); relativistic 9.04e7 at spin 0, 7.23e8 at spin 1.
- Most-bound return time 40.95 days; peak return rate 2.97 solar masses a year, 77 times the
  disk module's Eddington rate for a hole of 1e6 solar masses.
- `fallbackFromParticles` on a flat distribution: slope within 0.02 of -5/3.
- GPU self-test of the chunk (scratch page built to one file and opened from disk, no server):
  ANGLE D3D11 pass, worst error 7.7e-7; SwiftShader pass, worst 1.7e-6; tolerance 1e-4.

## Progress

- [x] Lane-Emden and profiles
- [x] Particle sets for stars and clouds
- [x] Tidal quantities and fates
- [x] Debris predictions and measured fallback
- [x] SPH reference terms and step
- [x] GLSL kernel chunk
- [x] Notes

## Revisions

- **Rev 2 (2026-12-05, build-out unit on star disruption with T22 Rev 3 and T23 Rev 3).**
  - `fate(star, hole, periapsis, sense?, plunges?)`: a fifth argument, what an integration of the
    real orbit found (true: reached the horizon; false: turned round at `periapsis`). Given, it
    replaces the marginally-bound test, which holds only for orbits with E = 1. Fixes the second
    review's finding 4: a unit hole and a body at x = 8, v = (-0.6547, 0.5770, 0) turns at 3.5 M
    and was called `swallowed-whole`. Test in `tests/physics/tidal/tidal.test.ts`.
  - `SphOptions.shockHeating` (0 to 1, default 1): the share of the artificial viscosity's heating
    kept. 0 is the efficient-cooling limit of Bonnerot, Rossi, Lodato and Price (2016,
    arXiv:1501.04635, section 2: "every increase of thermal energy is instantaneously radiated
    away"). The GPU twin is T22's `u_shockHeat`; T22's self-test compares the two (case 3).
    Test: same accelerations, du/dt equal to the inviscid one, energy lost, half kept is half.

- **Rev 3 (2026-12-05, backlog B11 with T33 Rev 2 and T34).** `roche.ts`: `rocheLimit(primaryMass,
  mass, radius, rigidity)` = k `tidalRadius`, `ROCHE_FLUID` 2.455 (Chandrasekhar 1963, as
  restated by Sumida et al. 2020, arXiv:2005.06744, eq. 10; the 1963 paper not opened),
  `ROCHE_RIGID` 2^(1/3) (this build's algebra: tide 2 M R / d^3 equal to surface gravity m / R^2);
  `planetRigidity` (fluid at 10 Earth masses or more and 2.5 g/cm^3 or less), `meanDensityGcm3`,
  `planetRocheLimit`. Tests `tests/physics/tidal/roche.test.ts` (5): the Moon's rigid limit at the
  Earth within 1 percent of 9,481 km (density form, NASA fact-sheet densities); Jupiter's fluid
  limit at the Sun 1.78 million km; the giants fluid, rocky planets and large moons rigid.

- **Rev 4 (2026-12-05, visitor QA finding 2, with T22 Rev 7).** `tidal.ts`: `TIDAL_MASS_RATIO_MIN`
  = 10 and `tidalApplies(holeMass, starMass)` (hole at least ten times the star). The tidal radius,
  the penetration factor, the fates and the debris energies all treat the hole as fixed and the
  star as small in its field; with comparable masses the barycentre moves off the hole (a tenth of
  the separation at m* = M / 10), the tidal radius shrinks to 10^(1/3) = 2.15 R*, and for m* > M a
  hole kilometres across meets a star a million kilometres across and sinks into it. `fate` itself
  is unchanged (its `Fate` type is used as a record key by T20 and T30); callers ask `tidalApplies`
  first. Notes: one approximation added to `tidal-radius`. Test: `tests/physics/tidal/tidal.test.ts`.

## Decision log

- 2026-12-05. Rev 4: the line at ten times, not a published limit: it is where the fixed-hole picture
  is still fair to about ten percent (the barycentre offset) and is the ratio the tde system already
  used for a star pulled apart by a heavier star (`HEAVY_RATIO`), so one rule decides both. No paper on
  stars torn apart by holes of comparable mass was opened for this build (unverified; the notes say
  it is this build's choice).

- 2026-12-05. Rev 3: rocky bodies take the rigid limit and giants the fluid one; real rock lies
  between (strength, friction), and the fluid limit assumes a homogeneous body turning with its
  orbit, so a centrally condensed giant on a fast pass may come closer. Both are in T34's notes.
  A compressible (n = 1) Roche limit (Lai, Rasio and Shapiro 1993) was looked for and not found in
  a form that could be read here; not used.

- 2026-12-05. Rev 2: the efficient-cooling limit is made by dropping the viscous heating, not by
  holding each particle's thermal energy (their locally isothermal equation of state): the gas
  then keeps the entropy it started with, needs no per-particle store and leaves the reversible
  p dV heating, so an undisturbed star is exactly as before.

- 2026-12-04. A Float64 SPH reference exists beside the shader version: a fluid that merely
  looks plausible is the likeliest way for this build to be quietly wrong.
- 2026-12-04. Giants keep index 3 (plan T09's choice). MacLeod, Guillochon and Ramirez-Ruiz
  (2012, arXiv:1206.2922) model a giant as a dense core, 20 to 50 percent of the mass, inside an
  envelope of index 1.7 to 1.8, with a centre more than a million times denser than the mean;
  the core always survives and even deep passes strip only part of the envelope. Neither single
  polytrope is that. Index 1.5 has the envelope's stratification but is destroyed outright from
  beta = 0.9, which no giant is; index 3 keeps a core up to beta = 1.85 and loses 53 percent of
  its mass at beta = 1.5, close to the 47 percent of their RG I model, so its outcomes are the
  nearer ones. The notes say the core is not modelled.
- 2026-12-04. `fate` follows Guillochon and Ramirez-Ruiz (2013): an n = 3 star is destroyed only
  from beta = 1.85 and at beta = 1 loses about 8 percent of its mass. The Check "Sun at 1e6
  (disrupted at beta = 1)" therefore holds for an n = 1.5 star; the Sun-like star of plan T09's
  table is n = 3 and is `partial` at beta = 1, `disrupted` from 1.85. The test asserts both.
  Reported to the orchestrator, because plan T22's Check for a beta = 1 Sun-like star assumes
  destruction.
- 2026-12-04. Two Hills masses. `hillsMass` is the definition architecture section 5.7 states
  (tidal radius inside the horizon; Kesden 2012, eq. 1) and is what `fate` uses.
  `hillsMassRelativistic` is Mummery (2024), eq. 64, the simple published spin-dependent form
  the plan asked for; it differs at zero spin (9.0e7 against 1.1e8) because its criterion
  carries the factor 2 of the radial tide. Kesden (2012) itself gives no closed form.
- 2026-12-04. The Check "a white dwarf's Hills mass near 2e5" holds for a typical white dwarf
  (0.6 solar masses, 0.012 solar radii, values chosen for the test). Plan T09's white dwarf is
  Sirius B, heavier and smaller, and gives 8.3e4; the notes quote that one.
- 2026-12-04. Particles on shells, not a stretched lattice. Stretching a uniform lattice
  radially makes the outer layers of an n = 3 star anisotropic by a factor near 6 at the radius
  holding 90 percent of the mass (computed from the profile), and at a few thousand particles
  the kernel then sees one sheet at a time. Shells of Fibonacci points whose thickness equals
  their point spacing are isotropic at every radius. A lattice core of 141 particles replaces
  the innermost shells, which leave the centre 17 percent under-dense; the first shell outside
  it sits at 0.4 of its mass span, measured to bring the error at the join under 7 percent.
- 2026-12-04. With shells the raw particle count inside a radius is a staircase (off by up to
  half a shell, several percent of the mass, between boundaries). The Check on enclosed mass is
  therefore tested two ways: exact at every shell boundary, and within 2 percent at ten fixed
  radii for the kernel-smoothed mass, which is the mass distribution the fluid evolves.
- 2026-12-04. The Check "SPH density within 10 percent outside the outermost smoothing length"
  is tested for particles where the density scale height is at least the kernel radius 2h. In
  the outer layers beyond that the kernel average of a steeply falling density exceeds its local
  value whatever the arrangement (about 0.15 h^2 times the Laplacian of the density over the
  density: tens of percent at the edge of an n = 3 star with 2,000 particles). That region holds
  about half the particles of a 2,000-particle star; relaxing it is the fluid's job.
- 2026-12-04. "Its radius" in the slow Check is the half-mass radius. The radius holding 90
  percent of the mass swings out by 6.5 percent in the first two dynamical times as the outer
  shells settle and stays about 4 percent out; the slow test holds it to 8 percent and prints it.
- 2026-12-04. The reference is the fully conservative set (grad-h terms, adaptive softening
  with the zeta term), not the 1992 equations with a fixed h, because the 1 percent energy
  Check is then met by construction (measured 2e-5) and any drift in T22 points at T22. The
  viscosity is Monaghan's 1992 form with the Balsara factor, as the plan says.
- 2026-12-04. Sources not opened: Hills (1975), Rees (1988), Phinney (1989), Monaghan (1992),
  Balsara (1995), Chandrasekhar (1939). Each formula taken from them is cited beside the code
  through a paper that restates it and was read (Kesden 2012; Lodato, King and Pringle 2009;
  Price 2012 and Springel 2005; Tohline's course notes for the Lane-Emden table), and the
  binding energy of a polytrope is checked by numerical integration instead.
- 2026-12-04. The Eddington rate is the disk module's (plan T03), and the tests read masses
  from plan T09's tables, so both are now in `depends`.
