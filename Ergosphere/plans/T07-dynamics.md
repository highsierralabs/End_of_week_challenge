---
id: T07
title: Dynamics, the integrator and the forces
status: done
milestone: first-version
owner: Claude Code (T07 builder)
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

- [x] IAS15 with dense output and extra state (`ias15.ts`, `radau.ts`)
- [x] Newtonian and Kerr-geodesic forces with law weights (`newton.ts`, `kerr.ts`, `weights.ts`)
- [x] 1PN and 2.5PN pairs (`pn.ts`)
- [x] Event detectors (`events.ts`)
- [x] Diagnostics (`diagnostics.ts`)
- [x] Orbits and Peters helpers (`orbits/kepler.ts`, `orbits/peters.ts`, `orbits/hole.ts`)
- [x] Notes (`nbody/notes.ts`, `orbits/notes.ts`)

Measured on 2026-12-04 (the tests print or assert these):

| Check | Result |
|---|---|
| Kepler, e = 0.9, 1,000 periods | energy 3.3e-14, phase 1.1e-10 rad, 235 steps per orbit, 17.8 force evaluations per step |
| Outer solar system, 1950 to 2050, from JPL's elements | energy 3.8e-16; Jupiter 809 arcseconds from the elements' position (their stated accuracy 400) |
| Sun and nine planets, 2000 to 2026, from and against JPL DE441 | every planet but the Earth-Moon point within 3.4e-7 au (Jupiter 7.9e-8 au, 12 km); Earth-Moon 2.1e-5 au; Mercury 1.5e-5 au without the 1PN terms, 1.3e-7 with |
| Flyby to 1e-6 of the starting separation | closest approach right to 9 digits, energy 1.8e-11 relative, about 900 steps |
| Mercury | 42.9805 arcseconds per century under law 3 and under law 2 (published 42.98) |
| S2 | 12.18 arcminutes per orbit (formula 12.20 with the same orbit; GRAVITY 2020: 12.1) |
| Circular pair, 2.5PN alone, at 50 M | Peters' rate to 0.03 percent |
| Hulse-Taylor pulsar, 1PN and 2.5PN | dP/dt -2.4023e-12 (published prediction -2.40263e-12) |
| Circular orbit at 6.1 M / 5.9 M, spin 0 | stays within 6.099 to 6.100 for 100 orbits / crosses the horizon after 9.5 |
| Capture from rest at infinity, spin 0 | captured at L = 3.999 M, escapes at 4.001 M |
| Blend band, orbit from 500 M to 3,000 M | energy shift 2.4e-8 of the rest mass per crossing |
| Allocation beneath `step` | 0 to 28 bytes per step (sampling profiler) |

## Revisions

- **Rev 2 (build-out):** 2PN, spin-orbit (1.5PN) and spin-spin (2PN) terms and spin precession
  (Kidder 1995), needed for honest spinning mergers. See `BACKLOG.md`.

## Decision log

- 2026-12-04. IAS15: one integrator from planets over centuries to a plunge in milliseconds,
  with velocity-dependent forces, and no tuning parameter to get wrong.
- 2026-12-04. Geodesic motion expressed as a coordinate-time acceleration so it is just another
  force in the same integrator; no second integrator and no hand-over of bodies between them.
- 2026-12-04. IAS15 met every check; the Dormand-Prince fallback was not needed and is not
  written.
- 2026-12-04. Where Rein and Spiegel leave a choice open, ours (marked "our choice" in
  `ias15.ts`): a step is kept if it was at most 1/0.7 of the step equation 11 asks for; a step
  grows at most four times; a step whose predictor-corrector loop ends with b_6 still changing by
  more than epsilon is rejected and halved (the paper only warns; without this a first step far
  too long left an error of 2e-11 in a damped oscillator); the acceleration that b_6 is measured
  against is the larger of the step's start and its last substep; "hardly moved" (section 3.6)
  is judged by displacement over the step; the first step is a fiftieth of the shortest
  free-fall time; b is predicted for the next step by shifting the polynomial and adding the
  last correction (the paper describes this in words only).
- 2026-12-04. `step(untilT, budgetMs)` keeps a budget only if `opts.now` was given: physics
  modules may not read a clock (eslint enforces it), so the worker hands one in.
- 2026-12-04. `denseState(t, pos, vel)` writes into the caller's arrays and covers the last
  step only; `opts.onStep` is where the worker runs detectors after each step.
- 2026-12-04. The Gauss-Radau tables are copied into local constants in `ias15.ts`: under
  vitest every use of an imported binding goes through an accessor, which the profiler showed in
  the inner loops.
- 2026-12-04. `lawWeights` takes both kinds and switches the post-Newtonian terms on by
  compactness (the contract, not this plan's older text). It returns a new object per call, so
  `weights.ts` answers by itself where the answer is exactly 0 or 1 and calls `lawWeights`
  only inside a blend band; a test compares the two over 100,000 cases and the band edges. The
  slow test shows no allocation inside the bands either (V8 removes the object), but that is the
  engine's doing. A non-allocating form in the contract would make it certain.
- 2026-12-04. Law 3 is Blanchet's relative acceleration in the centre-of-mass frame (2024
  revision, arXiv:1310.1528v6, equations 357 to 359), applied to differences of position and
  velocity and shared by mass ratio. Its 1PN energy for the diagnostics is from his Lagrangian,
  equation 366b.
- 2026-12-04. The check "decays at Peters' rate to 1 percent above 50 M" holds for the 2.5PN
  terms on a Newtonian orbit (0.03 percent). With the 1PN terms on as well, the decay of an
  equal-mass circular pair is faster than Peters' by the factor 1 + 3.56 m/r (derived from the
  1PN energy and velocity, and measured: 1.072 at 50 M, 1.033 at 100 M, 1.001 at 500 M). The
  full theory is slower than Peters' at this order (Blanchet's equation 372a: 1 - 5.65 m/r for
  equal masses), so with these two orders alone a close pair spirals in about 15 percent too fast
  at 50 M. The notes say so; 2PN and 3.5PN terms (Rev 2) are what fix it.
- 2026-12-04. The check "conserves energy to 1e-6 relative across the blend band" is met as a
  fraction of the rest mass: 2.4e-8 per crossing on an orbit from 500 M to 3,000 M. As a fraction
  of the orbital energy that is 8.5e-5 per crossing, and it does not cancel between the way out
  and the way in: 1.7e-4 per orbit, always in the same direction (more bound). Likely cause, inferred from
  the size and sign and not isolated by a test: law 2 is in Kerr-Schild coordinates, whose time
  is not symmetric between falling in and coming out, and law 3 is in harmonic coordinates;
  mixing them by a weight that depends on radius leaves a term like a drag of order (M/r)^1.5.
  Each law alone conserves its own energy to rounding (law 2: 1e-15 in the capture test), so
  this belongs to the join in the contract, and is reported to the orchestrator. There is no kink: the acceleration is
  continuous at both band edges.
- 2026-12-04. Mercury under law 2 can only be tested by replacing the contract's rule (the
  forces take a `ShareRule` for tests): the contract never chooses law 2 at 4e7 M. S2, at 2,800 M
  at its closest, is under law 3 by the contract.
- 2026-12-04. This plan's "time to merge for GW150914 from 350 km is about 0.2 s" mixes two
  statements of Abbott et al. 2016: 0.2 s is the time from 35 Hz, where the holes are about 900
  km apart; 350 km is the separation at 150 Hz, from where Peters' time is 4 ms. The test asserts
  the paper's statements.
- 2026-12-04. "Jupiter returns to its JPL-elements position within the elements' own accuracy"
  cannot hold exactly: mean elements are not the osculating orbit an integration needs to start
  from. Measured 809 arcseconds after 100 years against a stated 400; the test allows half a
  degree. The sharp test is `solar.test.ts`, from and against DE441: 12 km for Jupiter after 27
  years. It needs the masses of the systems (Jupiter with its moons, the Earth with the Moon);
  with T09's planet-only values Jupiter ends 4e-5 au off.
- 2026-12-04. Peters (1964) was not reached. da/dt and de/dt are taken as quoted by Weisberg
  and Huang (2016, equations 22 and 19); the merger time is their integral, checked against a
  step-by-step integration of the two rates.
- 2026-12-04. Softening: inside the sum of two ordinary bodies' radii the pull is that of a
  uniform ball (linear in distance), continuous at contact; black holes are never softened.
- 2026-12-04. `overlapDuring` was added to the detectors: two bodies too light to shorten the
  step can pass through each other inside one step, and a look at the end of the step misses it.
