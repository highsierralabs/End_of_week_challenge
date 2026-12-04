---
id: T07
title: Dynamics, the integrator and the forces
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/physics/nbody/
  - src/physics/orbits/
  - tests/physics/nbody/
  - tests/physics/orbits/
depends: [T00, T02]
updated: 2026-12-04
---

# T07 Dynamics, the integrator and the forces

## Goal

How bodies move (architecture §5.5): a high-order adaptive integrator in coordinate time and
the three force laws, as pure functions over plain arrays, so the worker (T08), the throw
tool's path predictor (T20) and Node tests all run the same code.

## Approach

- **State.** Structure of arrays in `Float64Array`s (positions, velocities, masses, kinds,
  spins), as `World` in the contracts lays them out. No allocation per step.
- **Integrator: IAS15** (Rein and Spiegel 2015). Write it from the paper: the Gauss-Radau
  spacings are the roots of a polynomial and are computed at start-up to full precision (Newton
  iteration on the Radau polynomial), not typed in; the predictor-corrector loop, the `b` and
  `g` coefficient conversion, the convergence test and the step-size rule are in the paper's
  sections 2 and 3. Compensated summation for positions and velocities. **Do not read or port
  the REBOUND source: it is GPL.** Extra first-order state (proper time of probes, T19) is
  integrated alongside with the same nodes.
  Fallback if the checks below cannot be met in reasonable time: Dormand and Prince's 8(5,3)
  pair with dense output, from Hairer, Norsett and Wanner's text. Record the decision.
- **Forces**, each `accel(world, out)` adding into `out`:
  - *Newtonian*, all pairs, with a softening only for overlapping ordinary bodies.
  - *Kerr geodesic* (law 2): T02's `geodesicAccel` in the hole's rest frame (subtract the
    hole's position and velocity; rotate into its spin frame), weighted by `lawWeights`
    (contracts). The Newtonian term of that pair gets the complementary weight. The reaction
    on the hole is the Newtonian one.
  - *Post-Newtonian pairs* (law 3): 1PN and 2.5PN relative acceleration in harmonic
    coordinates from Blanchet (2014), section on the equations of motion of compact binaries,
    in the general-frame two-body form; split between the two bodies by mass ratio so the pair's
    Newtonian centre of mass is not accelerated. 2PN and spin terms are revision 2.
- **Events** (pure detectors the worker calls): horizon crossing (`r < r+` in the hole's frame),
  overlap of two ordinary bodies, closest approach, escape (positive energy beyond a radius).
  IAS15's dense output locates the crossing time inside a step.
- **Diagnostics.** Total Newtonian energy with 1PN correction where law 3 is active, linear and
  angular momentum, for the debug HUD and the tests.
- **Orbits** (`src/physics/orbits/`): Kepler elements to state vectors and back (elliptic,
  parabolic, hyperbolic), Kepler's equation, period, sphere of influence, the vis-viva helpers
  the editor and scenarios use ("put this on a circular orbit at r around that"), circular
  speed in Kerr from T02 for orbits close to a hole. Peters (1964): `da/dt`, `de/dt`, time to
  merge for circular and eccentric orbits; `separationForMergerIn(time)`.
- **Notes**: why planets do not get "sucked in", perihelion advance, what a post-Newtonian
  term is, where each law is used.

## Interfaces

`src/physics/nbody/index.ts`: `createIntegrator(world, forces, opts)` with `step(untilT,
budgetMs?)`, `lastDt`, `denseState(t)`; `newton`, `kerrGeodesic`, `pnPairs`; the detectors;
`diagnostics(world)`. `src/physics/orbits/index.ts`: the helpers above.

## Checks (tests under `tests/physics/`)

- Two-body Kepler orbit, eccentricity 0.9, 1,000 periods: relative energy error below 1e-12,
  phase error below 1e-8 rad (slow test for the long run; 10 periods in the ordinary suite).
- The outer solar system for 100 years: energy error at machine level; Jupiter returns to its
  JPL-elements position within the elements' own accuracy (slow test).
- Close encounter: a hyperbolic flyby at 1e-6 of the initial separation is resolved without
  manual step control and energy holds to 1e-10.
- Mercury with the Sun under law 3 (1PN): perihelion advance 42.98 arcseconds per century to
  0.1 percent. The same orbit under law 2 (Sun as a non-spinning hole) agrees.
- S2 around Sagittarius A* with T09's elements: Schwarzschild precession about 12 arcminutes
  per orbit (GRAVITY Collaboration 2020 measured this; take the expected value from
  `6 pi G M / (c^2 a (1 - e^2))`).
- 2.5PN: a circular equal-mass binary decays at Peters' rate to 1 percent while the separation
  is above 50 M; the Hulse-Taylor pulsar's orbital period derivative from the simulated orbit
  matches the Peters-Mathews prediction (-2.40e-12, take the figure from Weisberg and Huang
  2016) to 1 percent.
- Law 2: innermost stable orbit: a circular orbit at 6.1 M around a spin-0 hole is stable for
  100 orbits, at 5.9 M it plunges; a light body is captured exactly when its angular momentum
  is below the critical value (`4M` per unit mass for a parabolic approach at spin 0).
- Law blending: a body crossing the blend band conserves energy to 1e-6 relative and shows no
  velocity kink.
- Orbits: elements round-trip for 1,000 random orbits including near-circular and
  near-parabolic; Peters' time to merge for the GW150914 masses from 350 km is about 0.2 s
  (compute the expected number from the formula in the test).
- No allocation in `step` after warm-up (heap growth test, slow suite).

## Progress

- [ ] IAS15 with dense output and extra state
- [ ] Newtonian and Kerr-geodesic forces with law weights
- [ ] 1PN and 2.5PN pairs
- [ ] Event detectors
- [ ] Diagnostics
- [ ] Orbits and Peters helpers
- [ ] Notes

## Revisions

- **Rev 2 (build-out):** 2PN, spin-orbit (1.5PN) and spin-spin (2PN) terms and spin precession
  (Kidder 1995), needed for honest spinning mergers. See `BACKLOG.md`.

## Decision log

- 2026-12-04. IAS15: one integrator from planets over centuries to a plunge in milliseconds,
  with velocity-dependent forces, and no tuning parameter to get wrong.
- 2026-12-04. Geodesic motion expressed as a coordinate-time acceleration so it is just another
  force in the same integrator; no second integrator and no hand-over of bodies between them.
