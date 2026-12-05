---
id: T35
title: Orbit explorer, the radial potential of a body near a hole
status: done
milestone: build-out
owner: T35 builder (Claude Code subagent)
owns:
  - src/physics/radial/
  - src/ui/orbit/
  - tests/physics/radial/
  - tests/ui/orbit/
depends: [T00, T02, T12, T13, T14, T15, T18, T19]
updated: 2026-12-05
---

# T35 Orbit explorer

## Goal

A panel that teaches why an orbit near a black hole does what it does. For the selected body
(or, with nothing selected, the piloted probe) it draws the effective radial potential of the
body's conserved energy E, axial angular momentum L_z and Carter constant Q in its primary's
Kerr metric, marks where the body is and where it turns round, marks the horizon, photon orbit,
innermost stable orbit and marginally bound orbit, and says in words whether the orbit is bound,
plunging or escaping and why. It reads out E, L, Q, periapsis and apoapsis, the orbit's
frequencies and the circular-orbit epicyclic frequencies, the periapsis advance and the nodal
(Lense-Thirring) precession per orbit. "What if" handles move the energy line and the angular
momentum without touching the scene, until the visitor presses Apply, which edits the body's
velocity through the store (one undoable step).

## Approach

- **Physics** (`src/physics/radial/`, pure, Float64). Uses T02's `radialPotential`,
  `constantsOfMotion`, `momentumFromVelocity`, `holeFrame` and radii; nothing of T02 is copied.
  - `primaryOf(snapshot, index)`: the body that pulls hardest (largest M/d^2) among heavier
    massive bodies; a black hole gives its Kerr metric, a star or planet the Schwarzschild
    exterior of its mass (spin left out). Mass M + m for a massive body, M for a probe.
  - `effectivePotential(r, lz, carter, hole)`: the energy at which r is a turning point, the
    future root of the quadratic R(r; E) = 0 (Bardeen, Press and Teukolsky 1972, eq 2.9 solved
    for E). Equatorial (Q = 0) it is the usual V_eff; with Q it is the same with Q held.
  - `turningPoints(r, E, L_z, Q, hole)`: the allowed interval of R >= 0 that holds r, found by
    a dense geometric scan and bisection, as T19's `orbitFacts` does from a state.
  - `classify`: bound, circular, plunging, escaping, inside, forbidden (a what-if energy below
    the potential at r), with the reason in plain words.
  - `fundamentalFrequencies(E, L_z, Q, r_p, r_a, hole)`: the radial, polar and azimuthal
    frequencies of a bound geodesic seen from far away, as Mino-time averages (Mino 2003;
    Drasco and Hughes 2004; Fujita and Hikida 2009). The radial integral takes r = c - h cos psi
    and the quartic divided exactly by its two roots, so no square-root singularity is left; the
    polar one takes z = z_- cos chi. Both are periodic and smooth, so the trapezoid rule
    converges exponentially; the number of points is doubled until two answers agree.
  - `epicyclic(r, hole, sense)`: circular-orbit Omega_phi, radial kappa and vertical
    Omega_theta (Okazaki, Kato and Fukue 1987; the forms of the relativistic precession model,
    Stella and Vietri 1998).
  - `precession`: periapsis advance 2 pi (Omega_phi / Omega_r - 1) per radial period; nodal
    precession 2 pi (Omega_phi / Omega_theta - 1) per vertical period.
  - `velocityFor(x, v, hole, E, L_z, Q)`: the coordinate velocity at x with those constants,
    nearest the present one: damped Gauss-Newton on T02's constants, with a numerical Jacobian.
- **Panel** (`src/ui/orbit/`): `panel.tsx` (id `orbit`, right dock), a view-model in
  `model.ts` (pure, tested), the plot in `plot.ts` (Canvas 2D, a log radius axis), the view in
  `OrbitView.tsx`. The plot recomputes from each snapshot; the what-if state is local to the
  panel. Sliders (the kit's) carry the handles for keyboard and screen readers; the canvas also
  takes a drag of the energy line. A text alternative states the verdict and the key numbers.
- **Notes** (`src/ui/orbit/notes.ts`): what the potential means, what is approximate (one
  primary only, star primaries without spin, the equatorial radii marked for inclined orbits,
  frequencies of the test-body geodesic, not of the simulated motion with every pull).

## Interfaces

- `src/physics/radial/index.ts`: the functions above. As built: `radialR`, `radialQuartic`,
  `radialRHorner`, `effectivePotential`, `turningPoints`, `barrierOf`, `maxInLogRange`,
  `analyseRadial` (verdicts bound, circular, plunging, escaping, collides, inside, forbidden)
  in potential.ts; `epicyclic`, `fundamentalFrequencies`, `precessionOf` in frequencies.ts;
  `twoBodyOf`, `sceneVelocity`, `constantsOf`, `isOutward`, `velocityFor` in state.ts.
- `src/ui/orbit/panel.tsx`: `panels` with the `orbit` panel.
- `src/ui/orbit/notes.ts`: `notes`.

## Checks

- Schwarzschild: V_eff for L = sqrt(12) M has an inflection at 6 M with E = sqrt(8/9); for
  L = 4 M its peak is 1 at 4 M (the marginally bound orbit); circular orbits classify as
  circular; the turning points agree with T19's `orbitFacts`.
- Epicyclic: kappa = 0 at the innermost stable orbit for spins 0, 0.9 (both senses), 0.998;
  Omega_theta = Omega_phi without spin; kappa and Omega_theta tend to Omega_phi far out;
  Omega_phi - Omega_theta tends to the Lense-Thirring 2 J / r^3.
- Fundamental frequencies of a nearly circular orbit tend to the epicyclic ones; Omega_theta =
  Omega_phi at spin 0 for an inclined orbit; the radial frequency tends to Kepler's far out.
- Weak field: periapsis advance 6 pi M / (a (1 - e^2)) per orbit; Mercury about 42.98
  arcseconds per century.
- `velocityFor` reproduces asked-for constants to 1e-10 and keeps the body's direction of motion.
- `npm run check:task -- T35` and `npm run plans:check` pass; the panel seen in the production
  build for an S-star at Sagittarius A*, a planet of the solar system, the ship near TON 618.

## Progress

- [x] Physics: potential, turning points, verdict
- [x] Physics: epicyclic and fundamental frequencies, precession
- [x] Physics: velocity for given constants
- [x] Panel: plot, read-out, text alternative, what-if and Apply
- [x] Notes
- [x] Seen in the production build

Measured on 2026-12-04 (`npm run check:task -- T35`: 37 tests in 4 files, all passing):

- Mercury (JPL elements, a = 0.38709927 AU, e = 0.20563593): 42.980 arcseconds per century from
  the quadrature (Will 2014: 42.98); radial period 87.969 days. In the app: 0.104 arcseconds per
  orbit, 43.0 per century.
- S2 (GRAVITY 2020 elements as recalled): 12.16 arcminutes per orbit, period 16.05 years
  (GRAVITY: 12.1, 16.046). In the app's S-star scene: 12.2 arcminutes, 16.05 years.
- An inclined eccentric orbit at spin 0.9 (r 14 M start), integrated for 40 radial periods with
  T02's acceleration: radial period 349.852 against 349.852 from the quadrature (4e-7), polar
  period 290.009 against 290.068 (2e-4, the wander of single crossings, averaged).
- Nearly circular orbits (e = 1e-3, 3e-4) at spins 0, 0.9 both senses and 0.5: fundamental
  frequencies within 30 e^2 of Motta et al.'s epicyclic ones; kappa^2 below 1e-9 at the
  innermost stable orbit for six spins and senses; the nodal rate within 2 sqrt(M/r) of
  Lense-Thirring's 2J/r^3 at 1e3 and 1e4 M.
- In the production build (port 5334, GPU Chromium): S2 bound between 119.5 and 1949 au; Mercury
  bound, the Sun's surface marked; a ship placed at 1.03 ISCO of TON 618 (spin 0.5 in the scene,
  ISCO 4.233 M) read circular, "close to the innermost stable orbit"; Energy raised by keyboard
  showed "plunging, above the barrier's top (0.91804 at 4.114 rg)"; Apply changed the ship's
  velocity and the live verdict followed; undo put back the circular orbit. Phone size (412 x 915):
  the panel is a sheet, no sideways scroll, no unnamed control. A ResizeObserver loop error seen
  there in the first version was fixed (the canvas no longer sets its own width).

## Revisions

### Rev 2 (2026-12-05): unstable circular orbits and retrograde periods (final independent review, findings 3 and 4)

- `potential.ts`: at a turning point to rounding with R positive on both sides, R'(r) and R''(r)
  are taken from the quartic; a stationary double root (|R'| r within the rounding scale) with
  R'' > 0 is an unstable circular orbit. `TurningPoints.unstable`; `OrbitVerdict` gains
  `unstable` (periapsis = apoapsis = r, the barrier's top at r with V(r) = E). Before, Schwarzschild
  circular at 5 M said "plunging", no barrier, apoapsis 10 M.
- `model.ts`: `VERDICT_TITLE.unstable` ("Unstable circular") and its words; the orbit period rows
  take any finite nonzero frequency and use its size (a retrograde orbit at 10 M has Omega_phi =
  -0.0316228 / M and showed "none"; now 198.69 M, the circular read-out's value). `orbit.css` styles
  the new badge as a warning; `notes.ts` names the line on the hump's top.
- Tests (each seen failing first): `tests/physics/radial/potential.test.ts` (Schwarzschild 4 and
  5 M, chi 0.9 prograde at 2 M and retrograde at 7 M, from exact constants and from a state;
  8 M stays circular), `tests/ui/orbit/model.test.ts` (5 M unstable with its barrier and words;
  retrograde period). `npm run check:task -- T35`: PASS (4 files, 40 tests).

### Rev 3 (2026-12-05): what to do with a body alone (visitor QA 3)

- [x] "Black hole has nothing much heavier near it to orbit." now says what to do next: with other
  bodies in the scene, "Select another body, or throw one with the Throw tool, to see its orbit.";
  with the body alone, "Throw a star or a probe near it with the Throw tool, then select it, to see
  its orbit." Seen in the app on M87*.

## Decision log

- 2026-12-04. Physics in `src/physics/radial/` rather than in the panel's folder, so the pure-layer
  lint rules hold it and the worker could use it later.
- 2026-12-04. Read in the papers (through arXiv full text): Motta et al. 2014 eqs 1 to 5 (the
  epicyclic and precession frequencies; they match the Okazaki et al. forms in the plan), Fujita
  and Hikida 2009 eqs 1 to 10 (Mino-time equations and frequencies), GRAVITY Collaboration 2020
  eq 1 and appendix B (12.1 arcminutes per orbit for S2), Will 2014 eq 65 (42.98 arcseconds per
  century). Not opened: Okazaki, Kato and Fukue 1987 itself (cited through Motta et al.); the
  journal volume and page of Motta et al. (MNRAS 437, 2554) are from memory; S2's orbital
  elements in the test are recalled from GRAVITY 2020, and the assertion is loose for that.
- 2026-12-04. Turning points are found on the quartic form of R (Horner), not on T02's
  `radialPotential`, which loses about r / M of its digits far out (E^2 r^4 against r^4); the
  test holds the two equal. At a planet's distance this is the difference between a periapsis
  advance right to 1e-8 and one wrong by a percent.
- 2026-12-04. "Zero to rounding" for R is measured against the terms that cancel (E^2 r^4 ...),
  not against R: constants from a state carry rounding of about 1e-16 of E. A circular orbit
  closer than about 0.02 M to the innermost stable orbit is then honestly "plunging": its well is
  shallower than E's rounding (measured: 1e-13 deep at 6.0001 M).
- 2026-12-04. Frequencies by Mino-time quadrature with the turning points divided out (smooth,
  periodic, trapezoid rule, doubled to 1e-12), not by Fujita and Hikida's elliptic-function closed
  forms: no elliptic integrals exist in the build, and a closed form typed from a paper is easier
  to get subtly wrong than a quadrature checked against integration.
- 2026-12-04. The periapsis advance is the relativistic precession model's (Omega_phi - Omega_r,
  about the spin axis), so for a tilted orbit round a spinning hole it includes the nodal turn;
  the notes say so.
- 2026-12-04. A primary without spin (a star, a planet, a Schwarzschild hole) shows the orbit in
  its own plane: L = sqrt(L_z^2 + Q), Q = 0. Radial numbers are unchanged; the potential is the
  familiar one for every orbit about it. The L handle scales L_z and sqrt(Q) together so a tilted
  orbit keeps its tilt.
- 2026-12-04. Apply solves for the velocity by damped Gauss-Newton on T02's constants, after a
  first guess with the radial and polar speeds R and Theta ask for: at a turning point E is
  stationary in the radial velocity, and Newton from there cannot move.
- 2026-12-04. The primary is the heavier (by ten times) body that pulls hardest (M / d^2), not
  T19's largest M / d among holes: a planet's primary must be its star, and a hole far away must
  not win by its mass alone.
- 2026-12-05 (Rev 2). An unstable circular orbit is told by R's curvature at a double root, not by a scan for the barrier: the barrier's top is exactly at r there, where the scan looks only strictly inside, and the body is not plunging until something nudges it.
- 2026-12-05 (Rev 3). The alone message ends with what to do next, worded by whether other bodies exist.
