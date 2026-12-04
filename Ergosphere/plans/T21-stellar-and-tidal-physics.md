---
id: T21
title: Stellar structure and tidal physics
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/physics/tidal/
  - tests/physics/tidal/
depends: [T00, T02]
updated: 2026-12-04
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

## Progress

- [ ] Lane-Emden and profiles
- [ ] Particle sets for stars and clouds
- [ ] Tidal quantities and fates
- [ ] Debris predictions and measured fallback
- [ ] SPH reference terms and step
- [ ] GLSL kernel chunk
- [ ] Notes

## Decision log

- 2026-12-04. A Float64 SPH reference exists beside the shader version: a fluid that merely
  looks plausible is the likeliest way for this build to be quietly wrong.
