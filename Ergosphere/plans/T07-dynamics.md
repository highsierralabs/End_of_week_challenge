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
  - src/sim/systems/spin/
  - tests/sim/systems/spin/
depends: [T00, T02]
updated: 2026-12-05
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

### Rev 2 (2026-12-04): the join between the laws, the step size, and the next orders

Asked for by the orchestrator after plans T10, T24 and T08 ran real scenes on the first version.

- [x] **The light body's weight.** `kerr.ts` now moves the *separation* of a hole and a light
  body on a geodesic of a hole with the mass of both, and gives each body its share with
  opposite signs; `newton.ts` takes the same share away from both. Before, the hole kept its
  Newtonian pull, and that mixture lost energy in proportion to the light body's mass.
- [x] **The band.** Nothing in these paths can remove the loss in the contract's blend band
  (1,000 to 2,000 M); the forces are ready for a rule without a band and `weights.ts` now
  measures the band from `lawWeights` instead of reading the constants. **Contract change
  requested** (see the Decision log).
- [x] **Step size far from the origin.** The step control recognises rounding noise in its
  measure by its not responding to a shorter step, and holds the step (`noiseLimited`).
- [x] **2PN, 3.5PN and the tail** in `pn.ts`; the 3.5PN and tail terms fade out between 12 M
  and 8 M so that a close pair keeps falling in.

Measured (the tests assert these):

| Check | First version | Rev 2 |
|---|---|---|
| Close orbit 10 M to 40 M, spin 0.9, body of 8e-4 of the hole: far point per loop | falls 0.07 M (9e-5 M at a mass ratio of 1e-6) | energy constant to 1e-11 over 10 loops |
| S14 (passes at 1,335 M): size of orbit per pass | -0.32 percent | -0.32 percent under the contract's rule; 3e-15 under the rule asked for |
| Orbit 500 M to 3,000 M: energy per orbit | -1.6e-4 | below 1e-10 under the rule asked for |
| T08's 64 stars, close pass 4.85e8 from the origin, to t = 1.2e11 | never returns | 570 steps (560 with the pass moved to the origin) |
| Equal-mass circular pair, rate of closing against Blanchet's equation 372a | +16 percent at 50 M | -0.3 percent at 50 M, 0.02 percent at 500 M |
| Equal-mass circular pair from 12 M | stalls near 2.8 M and flies apart | reaches contact (2 M) |
| Two holes released from rest | turn back at 2.9 M | reach contact |
| Kepler, e = 0.9, 1,000 periods | energy 3.3e-14, phase 1.1e-10 rad | energy 3.0e-15, phase 5.2e-11 rad, 1.4 percent of steps probed |

### Rev 3 (2026-12-04): after the contract change (CCR-6)

- [x] The S2 test measures the turning of the orbit under both laws (law 3 forced by replacing
  the rule): 12.2 arcminutes under each.
- [x] Diagnosis of T10's "Sun as a black hole" difference (3.4e-5 after ten years): the same
  physics in two sets of coordinates. `harmonicToKerrSchild` and `kerrSchildToHarmonic` are
  exported from `src/physics/orbits`; `join.test.ts` shows the agreement (1e-9) and the size of
  the difference when the same numbers are used.

### Rev 4 (build-out)

Spin-orbit (1.5PN) and spin-spin (2PN) terms and spin precession (Kidder 1995), needed for
honest spinning mergers; the general (not circular-orbit) tail. See `BACKLOG.md`. The spin part
is done in Rev 6; the general tail is still open.

### Rev 5 (2026-12-05): probes pull on nothing (Codex review)

- **Defect.** A probe given a mass pulled on other bodies: a unit-mass probe 1e6 from a
  stationary unit planet accelerated it at 9.99991e-13. Probes are test bodies.
- **Fix.** `activeMass(world, i)` in `weights.ts` (0 for a probe, the stored mass otherwise),
  exported from the door, used by every force law and share rule: `newton`, `kerrGeodesic`
  (the probe moves on the hole's own geodesic, mass M not M + m, and gives no reaction), `pnPairs`
  (nu = 0, the probe takes the whole correction), `diagnosticsInto` (probes left out of the
  conserved totals) and `escaping` (a probe holds nothing back).
- **After.** Planet pulled by the probe: 0 exactly; probe pulled by the planet: -1.000000e-12.
  `tests/physics/nbody/probes.test.ts`. The share rules see a probe's active mass 0, so a probe
  of any mass is on a hole's geodesics.

### Rev 6 (2026-12-05): spinning holes (backlog B1)

Source: Kidder 1995, Phys. Rev. D 52, 821 (arXiv:gr-qc/9506022), read for this revision;
equation numbers are beside the code. Hang-up: Campanelli, Lousto and Zlochower 2006
(arXiv:gr-qc/0604012).

- [x] **Forces** (`pn.ts`, option `spins`, default on, off with `conservative: false`): the
  spin-orbit acceleration (2.2c, covariant spin condition) and the spin-spin one (2.2e), in
  law 3's pair loop, same weight and same mass-ratio split as the other terms.
- [x] **Spin precession** (`spin.ts`): `spinRatesInto` (2.4a, 2.4b, written in chi so nothing
  divides by a mass), `spinRates(world)`: a `RateSet` whose state is `world.chi` itself, so the
  integrator writes each substep's spins where the forces read them.
- [x] **Worker** (`src/sim/systems/spin/system.ts`, new, claimed here with its tests): system
  `spin`, order 30, only `rates: spinRates(world)`. Needed T08 Rev 5 (applied by the
  orchestrator): the core no longer takes the integrator's own change of `chi` for an edit.
  Snapshots, the lens pass and the merger hand-over read the turned `chi` with no change there.
- [x] **Conserved quantities**: `spinPairEnergy` (2.7c, 2.7e), `addPairAngularMomentumPn` (2.9b
  to 2.9d), `diagnosticsInto` now reports Kidder's total J = L + S1 + S2 (2.8) and adds the spin
  energies; `spinCircularOmega` (4.5), `simplePrecessionRate` (2.14).

Measured (tests assert these; `spin.test.ts`, `spin.slow.test.ts`,
`tests/sim/systems/spin/system.test.ts`):

| Check | Result |
|---|---|
| Total J, misaligned 0.6 + 0.4 (chi 0.9 and 0.8), no radiation, one radian of spin turn | drift / spin change = 3.19, 3.08, 3.04 m / r at 30, 60, 120 M (first order, as the left-out next order predicts); 0.5 or more without the spin-orbit force |
| Spin length | constant to 1e-10 |
| Simple precession (one spin 0.9 at 45 deg) vs Kidder 2.14 | spin 0.99987, orbit 1.00311 (equal masses, 100 M); 0.99994 / 1.00151 (200 M); 0.99977 / 1.00169 (0.8 + 0.2, 100 M); orbit's tilt to J constant to 1.3 percent |
| Hang-up, equal masses, chi 0.757, same start frequency M Omega = 0.024, time to contact | aligned 830 M (4.53 orbits), none 655 M (3.58), anti-aligned 408 M (2.36); Campanelli et al. from M Omega = 0.05: 224.5, 161, 105.5 M |
| Same from M Omega = 0.0112 (slow) | 12,681 M (32.85 orbits), 11,443 (29.26), 10,011 (25.25) |
| Worker, 30 + 20 at 30 M, 40 orbits | spins turn 61 and 95 deg, orbit's axis 15 deg, J's direction 1.44 deg (56 deg with the spins held still: radiation on) |
| Worker steps, 10 orbits | 361 with the spins turning, 361 held (before T08 Rev 5 every step restarted the integrator) |
| Misaligned 30 + 20 from 20 M to 6 M (slow) | 14,951 M, 12,291 steps; orbit's axis tilted up to 26.6 deg |

Modelled now: leading spin-orbit and spin-spin forces, both spins' precession, the orbital
plane's precession about J, the hang-up from the conservative spin-orbit term. Not modelled:
next-to-leading spin-orbit terms (the J drift above is their size), the spin-squared
(quadrupole-monopole) terms of a Kerr hole at 2PN, spin terms in the radiation reaction (Kidder
3.25c is a flux, not a local force; the hang-up's size is therefore only rough), precession of a
light body's or a hole's spin under the geodesic law (weight `pnShare` = 0 there).

### Rev 7 (2026-12-05): a held hole's spin does not turn (Codex review, finding 2)

- [x] `src/sim/systems/spin/hold.ts` (new): `holdSpins(world, key, test)`, `spinHoldOf`,
  `spinHeld`: a per-world list of tests by which another system says "this hole's spin is mine".
  The spin system (`system.ts`) gives such a hole a spin rate of exactly zero inside every force
  evaluation, so the integrator's trial spin is its start value; its spin still acts on the other
  bodies' spins. The merger system (T25 Rev 4) registers its held pair.
- [x] Before: inside force evaluations while the merger held the pair, the largest change of a
  held spin from its hand-over value was Infinity (overflow) in the superkick and 8.0e295 in the
  precessing-spins scene, zero at the accepted step. After: exactly 0 in 76,546 and 88,365
  evaluations (`tests/sim/systems/merger/spinhold.test.ts`, T25's). The predictor needs no
  reset of its own: the merger's drawn positions already send the integrator cold every step,
  and the change of claims at hand-over resets it.
- [x] Test: `tests/sim/systems/spin/system.test.ts`, a held hole's rate is 0 and the other's is
  unchanged; a second registration under one key replaces the first.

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
- 2026-12-04 (Rev 2). The drift T10 found has two causes, both from the same root: the geodesic
  law is written in Kerr-Schild coordinates, whose time is not symmetric between falling in and
  coming out, so adding any time-symmetric force to it acts like a drag of relative order
  (M/r) v. (a) The hole's Newtonian reaction: a loss proportional to the light body's mass (90
  M times the mass ratio per loop on the 10 M to 40 M orbit; measured 9e-5 M at 1e-6, as T10
  saw). Fixed by applying the law to the relative motion with the total mass: an isolated pair
  is then an exact geodesic and conserves its energy to rounding. (b) The blend band: fixed
  only by not mixing. Options weighed: *hysteresis per pair* was rejected because the two laws
  conserve different functions of the same numbers (they differ by (M/r)^2 of the rest mass),
  so every switch shifts the energy and switches at different radii do not cancel; *a
  coordinate-consistent blend* (blending the Lagrangians, or transforming one law into the
  other's coordinates) is exact in principle but needs second derivatives of T02's metric and a
  3 by 3 solve per pair, and would still leave the reaction problem; *moving the band* out
  only shrinks the loss as r^-1.5. Chosen: **no band**. A body a thousand times lighter than a
  hole is on that hole's geodesics at every distance. The law costs no accuracy far out
  (energy to 1e-10 at 4e7 M over 20 orbits; Mercury's advance was already 42.98 under it).
- 2026-12-04 (Rev 2). **Contract change requested**, `src/contracts/physics.ts`, in
  `lawWeights`: the inner function `lightAbout` returns 1 whenever the hole is a hole and the
  body is light, with no test on distance (delete the `smoothstep` line; the result is
  `geodesic = 1`, `newton = 0`, `pn = 0` for such a pair at any distance). `GEODESIC_RANGE_M`
  can stay as the editor's and the unit display's "near a hole" (they import it);
  `GEODESIC_BLEND_M` is then unused. The comment on `LawWeights.newton` should say that for a
  light body and a hole the forces apply the pair's geodesic share to both bodies. T00's
  `tests/contracts/physics.test.ts` asserts the band and S2's `{ newton: 1, geodesic: 0, pn: 1 }`
  and must change with it; architecture section 5.5 says "within about 1000 M". Nothing in
  T07's paths needs to change when this is applied: `weights.ts` measures the rule,
  `join.test.ts` switches from recording S14's loss to asserting its absence, and the notes
  choose their sentence from the rule.
- 2026-12-04 (Rev 2). Step size: the collapse T08 found was this plan's own addition to the
  paper ("nobody moved measurably: judge by everything"). Removing it was not enough: the
  paper's rule (leave out bodies that move less than 1e-8 of their distance from the origin)
  pinned the step ten times too short and depends on where the origin is. It is not used any
  more. The noise is recognised by what it does (`NOISE_*` in `ias15.ts`): a step tried again
  shorter whose measure does not fall is held, the level remembered, and only the excess over
  four times that level counted, fading by a tenth per step; a step is rejected on purpose and
  halved (a "probe") once steps have together asked for a fourfold shortening, because a step
  only a little too long is otherwise accepted and noise only a little above tolerance would
  never be caught. Cost in ordinary runs: 1.4 percent of steps on an e = 0.9 orbit.
- 2026-12-04 (Rev 2). The loop that solves a step is called unsettled only when its last change
  to b_6 is above 1e-3; a smaller one is counted as part of the measure. (It was "above
  epsilon", which rounding noise can exceed.)
- 2026-12-04 (Rev 2). Law 3 now has 2PN (Blanchet's equations 358b, 359b) and 3.5PN (358e,
  359e). The 3.5PN coefficients were checked against his equation 371: on a circular orbit they
  and the 1PN term acting on the inward drift must give the drag factor -743/336 - 11 nu / 4,
  and they do. This plan's earlier line "2PN and 3.5PN are what fix it" was half right: the
  rate of closing is fixed by 3.5PN (and the tail); 2PN changes it only at the next order.
- 2026-12-04 (Rev 2). With 3.5PN but without the tail the rate at 50 M was 4.5 percent slow (measured), and by the formula
  36 percent slow at 12 M: the tail term, 4 pi (m/r)^1.5, is nearly as large as the 3.5PN one
  close in and of the opposite sign. So the tail is included in the only local form there is,
  the circular-orbit one of equation 371, as a factor on the 2.5PN drag, for every orbit. That
  is exact for circular orbits and an unchecked approximation for eccentric ones, where it is
  small (4e-7 for the Hulse-Taylor pulsar).
- 2026-12-04 (Rev 2), for T24 and T08. Close in, the answer is "taper", not "well-behaved to
  contact by itself". The 1PN and 2PN terms together never turn gravity round (the static
  factor 1 - (4 + 2 nu) g + (9 + 87 nu / 4) g^2 has no zero), so pairs keep falling. But the
  3.5PN terms, cut off, reverse the radiation reaction inside about 10 M (a circular pair
  stopped at 6.1 M and flew apart), so they and the tail are faded out as the larger of m/r
  and v^2 goes from 1/12 to 1/8. Inside 8 M the drag is the 2.5PN one, which keeps its sign.
  A circular equal-mass pair from 12 M then reaches 2 M with v up to 0.79 and M Omega up to
  0.27; an unbound pass at 0.3 c with impact parameter 12 M is captured, one at 16 M passes at
  5.8 M and leaves.
- 2026-12-04 (Rev 2). `standardForces({ higher: false })` and `pnPairs({ higher: false })`
  give the first version's law 3. Seven of T24's tests (`tests/physics/merger/handover.test.ts`,
  `waveform.test.ts`) assert the first version's inspiral (speed never above 0.28 c, fewer
  orbits than Peters, a hand-over state tuned to it) and fail with the default; all pass with
  `higher: false`. `pnCircularOmega` is exported so that a pair can be started on a circular
  orbit of the new law.
- 2026-12-04 (Rev 2). The diagnostics' energy now uses the exact geodesic energy for a light
  body and its hole (`geodesicBindingEnergy`); for post-Newtonian pairs it is still the 1PN
  energy, so it varies at 2PN order although the force has 2PN terms.
- 2026-12-04 (Rev 3). A 1 solar-mass hole in place of the Sun moves the planets as the Sun does,
  but the same starting numbers mean a different orbit under law 2 than under law 3: a
  harmonic radius is one gravitational radius less than the Kerr-Schild one, so the hole's
  planet is on an orbit smaller by M at the same speed, its period shorter by 6 M / a, and it
  runs ahead by 12 pi (M / a) radians per orbit. Measured in T10's scene after ten years
  against that estimate: Mercury 3.40e-5 (4.1e-5), Venus 8.46e-6 (8.44e-6), Earth 3.97e-6
  (3.86e-6). With every planet's starting state converted (`harmonicToKerrSchild`, mass of Sun
  plus planet) the two runs agree to 9e-11 or better for every planet, Mercury 8e-12. So the
  hole's motion, the planets pulling on each other, and Jupiter's share are not the cause; the
  law is right and nothing in the forces was changed. For T10: convert the planets in the
  hole's scene, or allow 1e-4 and say "a few parts in 100,000".
- 2026-12-05 (Rev 6). The spin system's extra state is `world.chi` itself rather than a copy:
  the core's `toSystems` then puts each substep's trial spin where the forces read it, with no
  second copy to keep in step. It needed T08 Rev 5 (the core stops calling the integrator's own
  change of chi an edit); without it the spin system restarted the integrator after every step.
- 2026-12-05 (Rev 6). Kidder's covariant-condition form of the spin-orbit force (his 2.2c), since
  his precession equations, J and E are written for it. The precession and the spin forces take
  the same pair weight (`pnShare`), so what the spins give the orbit takes exactly.
- 2026-12-05 (Rev 6). J conservation is checked as "first order in m / r of what the spins
  exchange", not as an absolute bound: Kidder's J includes L_PN, which turns with the orbit, and
  only the next-to-leading spin-orbit terms (not included) would balance that. L_N + S alone drifts
  less (0.8 m / r) for the same reason.
- 2026-12-05 (Rev 6). The hang-up is compared from M Omega = 0.024, not Campanelli's 0.05: from
  0.05 (about 7 M) law 3 plunges within one orbit for every spin (0.71, 0.70, 0.64 orbits
  measured), because inside 8 M it is only the 2.5PN drag and the series fails there anyway.
- 2026-12-05 (Rev 6). Spins on the light body of a geodesic pair do not precess, and the hole's
  spin is not turned by it: the geodesic law has no reaction on the spin. A small effect (mass
  ratio below 1e-3), and in the notes.
- 2026-12-05. Rev 5: a probe's active gravitational mass is zero in every law (`activeMass`); its stored mass is cosmetic. Kept the stored mass (scenes may carry one) rather than forcing it to zero.
- 2026-12-05 (Rev 7). A list of hold tests per world (`hold.ts`), not a change to `SimSystem`: the contract is frozen, and `claims()` of another system is not visible to the spin system.
