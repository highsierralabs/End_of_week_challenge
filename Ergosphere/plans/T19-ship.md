---
id: T19
title: The ship, a probe on a real geodesic
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/physics/probe/
  - src/sim/systems/probe/
  - src/ship/
  - src/ui/probe/
  - tests/physics/probe/
  - tests/sim/systems/probe/
  - tests/ship/
  - tests/ui/probe/
depends: [T00, T02, T07, T08, T11, T12, T13]
updated: 2026-12-04
---

# T19 The ship, a probe on a real geodesic

## Goal

The operator's ship: pilot a probe that obeys gravity. Orbit, slingshot or fall through the
horizon, with your clock against a distant clock and the tidal stretch read out
(architecture §5.8).

## Approach

- **Physics** (`src/physics/probe/`, pure):
  - Proper time: `dtau/dt` from T02's `properTimeRate`, integrated as extra state by T07's
    integrator.
  - Thrust: a proper acceleration given in the ship's own frame, turned into a coordinate
    acceleration term (orthogonal to the four-velocity) so that with engines off the path is a
    geodesic to the integrator's precision. Limit by a chosen maximum in units of g.
  - Local frames: the ship's tetrad (T02's `tetradFor`) with one leg along its velocity
    relative to the slice observer; speed relative to that observer; the locally measured
    "gravity" a hovering ship would feel.
  - Tidal tensor: the electric part of the Riemann tensor of Kerr in the ship's frame. Use the
    known closed form in Kerr-Schild or Boyer-Lindquist form (Marck 1983 gives it along a
    geodesic) or, if that cannot be verified from the paper, compute it by differencing T02's
    `geodesicAccel` across a small displacement in Float64 and record which was done. Report
    its eigenvalues (stretch along one axis, squeeze along the others) per metre.
  - Orbit facts for the display: periapsis and apoapsis of the current geodesic about the
    dominant hole, whether it is bound, plunging or escaping (from the constants of motion and
    the effective potential), and the time to the horizon when plunging.
  - Autopilot helpers as pure functions: the burn that circularizes here; the burn to hover;
    the burn that sets a periapsis.
- **Worker system** (`src/sim/systems/probe/system.ts`): keeps the piloted probe's thrust
  command, applies it in `accel`, integrates `tau`, computes the read-outs once per snapshot
  into `extras.probe`, and handles the end states: crossing a horizon does **not** remove a
  piloted probe (it claims itself from the capture rule); it continues to a floor radius near
  the singularity, then emits `probe-lost` and the ride ends.
- **Rig and controls** (`src/ship/`): a `CameraRigDef` giving the view from the ship with the
  ship's four-velocity (so aberration and Doppler are right), look-around by drag, and a chase
  view from just behind. Keyboard and on-screen thrust (prograde, retrograde, radial, normal,
  and free direction), throttle, "engines off".
- **Display** (`src/ui/probe/panel.tsx` and a heads-up strip): ship time and distant time side
  by side as running clocks, their ratio now, speed (fraction of c) against the local slice
  observer, distance to the horizon in the chosen unit and in gravitational radii, tidal
  stretch as acceleration difference over a 2 m body in g with a marker where a person and
  where steel would fail, the orbit facts, fuel-free delta-v used. Inside the horizon: the
  distant clock greys out with "no signal from here reaches that clock", and a countdown of
  proper time remaining on the current path.
- **Scenarios** (`src/ship/scenarios.ts`): low orbit of a stellar hole (feel the tides);
  orbit at the innermost stable orbit of a spinning supermassive hole (the clock ratio); a
  slingshot past Sagittarius A*; the fall into M87* (gentle tides at the horizon) against the
  fall into a 10 solar mass hole (fatal long before it).
- **Notes**: time dilation's two causes, why big holes are gentle at the horizon, what you see
  falling in and what you do not (no "frozen at the horizon" from your own seat), what is shown
  inside and why it ends.

## Checks

- Hovering at radius `r` (spin 0): `dtau/dt = sqrt(1 - 2M/r)`; circular orbit:
  `sqrt(1 - 3M/r)`; at the innermost stable orbit of a spin-0.998 hole the ratio matches T02's
  `1/u^t`.
- Radial fall from rest far away into a spin-0 hole: proper time from `2M` to the floor radius
  approaches `(4/3) M`; tidal stretch at radius `r` is `2M/r^3` and squeeze `M/r^3`.
- Tidal tensor is trace-free and symmetric to 1e-9 for random states at spins 0 to 0.998.
- Engines off: the worker's path conserves T02's constants of motion to 1e-9 over 100 orbits.
- Thrust of a given proper acceleration for a given proper time changes speed as special
  relativity says far from any mass.
- Horizon crossing leaves no NaN in the snapshot; the picture stays finite (T17 adds a smoke
  check: fall in, and the frame has no NaN texel and is not all black until the end).
- Tidal stretch at the horizon scales as `1/M^2`: 10 solar masses against 6.5e9.
- `npm run check:task -- T19` passes.

## Progress

- [ ] Proper time, thrust, local frames
- [ ] Tidal tensor
- [ ] Orbit facts and autopilot burns
- [ ] Worker system with horizon crossing and the end state
- [ ] Ship rig and controls
- [ ] Display panel and heads-up strip
- [ ] Scenarios and notes
- [ ] Smoke checks handed to T17

## Decision log

- 2026-12-04. The ship is a body of the simulation under the same law as any light body, plus
  thrust: no separate "ship physics" that could disagree with what the visitor sees other
  bodies do.
