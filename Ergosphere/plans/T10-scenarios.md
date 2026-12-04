---
id: T10
title: Scenarios
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/scenarios/
  - tests/scenarios/
depends: [T00, T07, T09]
updated: 2026-12-04
---

# T10 Scenarios

## Goal

Ready-made scenes a visitor opens from the catalog: every known black hole as a scene, and the
dynamic set-pieces. In the first version: the known holes, the solar system with an intruder,
and the S stars. Each scenario is a pure function that builds a `Scene`.

## Approach

- `src/scenarios/scenarios.ts` exports `scenarios: ScenarioDef[]` (the registry globs
  `src/**/scenarios.ts`, so later plans ship their own scenarios from their own folders).
- **One scene per known hole** (generated from T09): the hole with its measured mass, its spin
  where measured (else a stated default of 0.5 with a note), a disk with the accretion rate T09
  gives or a stated assumption, the camera at a distance and inclination that shows it well
  (the measured inclination where known, as for M87*), and for the X-ray binaries the companion
  star on its orbit.
- **Build your own**: a blank scene with one hole of 10 solar masses and the editor open.
- **Solar system, undisturbed**: Sun and planets at a chosen date from `planetState`. The
  baseline to compare with.
- **The Sun becomes a black hole**: the same, with the Sun replaced by a hole of one solar
  mass. Nothing happens to the orbits, which is the lesson; the caption says so.
- **An intruder**: a 10 solar mass hole on a hyperbolic pass through the planetary system
  (closest approach inside Saturn's orbit, 30 km/s at infinity), timed so the encounter comes
  in the first minute at the default warp. The first version's showpiece of dynamics.
- **A hole in the Kuiper belt** (a slow, distant perturber) and **a hole replacing Jupiter**:
  variations.
- **S stars**: Sagittarius A* with S2 and the others from T09, warp set so S2's 16-year orbit
  takes about half a minute, the precession overlay on.
- **A precessing orbit close in**: a light body on an eccentric orbit with periapsis at 10 M
  around a spinning hole, showing the rosette and the frame-dragging of its plane.
- Helpers: `orbiting(body, around, { a, e, inclination, ... })`, `flyby(...)`, `atDate(...)`,
  built on T07's orbit functions; `defaultView(scene)` for sensible overlay and warp settings.
- Each scenario sets `needs` (system ids) so the catalog hides those whose systems are not
  built yet, and has a one-line caption and a longer blurb in the visitor's words.

## Interfaces

`scenarios` as above; `buildKnownHole(id): Scene`; the helpers.

## Checks (tests under `tests/scenarios/`)

- Every scenario builds, passes `validateScene` with no repairs, and has unique ids.
- Headless (with `SimCore` when T08 is in): the undisturbed solar system keeps every planet's
  semi-major axis within 0.1 percent over ten years; with the Sun replaced by a hole the
  planets' paths differ from the undisturbed run by less than 1e-6 relative; the intruder
  changes at least one planet's orbital energy by more than 10 percent and ejects or captures
  none of them unphysically (energy of the whole system conserved to 1e-8); S2's periapsis
  advances by the expected angle after one orbit.
- Every known hole's scene uses exactly the mass T09 gives.

## Progress

- [ ] Helpers
- [ ] Known-hole scenes
- [ ] Solar-system set
- [ ] S stars and the close precessing orbit
- [ ] Captions and blurbs
- [ ] Headless checks

## Decision log

- 2026-12-04. Scenarios are functions, not stored JSON: they stay in step with the data and
  the orbit helpers, and a date or a mass can be a parameter.
