---
id: T19
title: The ship, a probe on a real geodesic
status: done
milestone: build-out
owner: Claude Code (Opus 5.5), after an earlier builder stopped by a usage limit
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
updated: 2026-12-05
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

## Interfaces

- `src/physics/probe/` (pure): `clockRate`, `thrustAccelInto`, `properAccel`, `sliceSpeed`,
  `hoverGravity`, `orbitalFrameInto`, `planeNormalInto` (frame.ts); `tides`, `tidesOf`,
  `addNewtonTide`, `symmetricEigenvalues`, `riemann`, `tidalTensor`, `kretschmann` (tidal.ts); `orbitFacts`, `timeToRadius` (orbit.ts);
  `circularizeBurn`, `periapsisBurn`, `stopBurn`, `rapidity` (autopilot.ts); g conversions
  (units.ts); notes.
- `src/sim/systems/probe/system.ts`: the worker system `probe` (order 40). It takes the
  `thrust` command and `report`s of type `limit`, `hold`, `burn`, `push`
  (`src/sim/systems/probe/types.ts`), and writes `extras.probe` as a `ProbeExtra`
  (`{ ship: ProbeReadout | null, lost: ProbeLost | null }`; read it with `probeExtraOf`).
- `src/ship/`: rig `ship`; scenarios `ship-low-orbit`, `ship-clock-orbit`, `ship-swing`,
  `ship-fall-giant`, `ship-fall-small`; the pilot store, `attachPilot`, `launchShip`,
  `boardShip`, `leaveShip`, `holdShip`, `enginesOff`, `shipAt`, `shipState` (index.ts).
- `src/ui/probe/`: panel `ship` (right dock), the heads-up strip, `throttleText`,
  `throttleShort` and `throttleNow` (model.ts; `throttleText` is also used by T31's
  `src/ui/touch/TouchControls.tsx`).

## Progress

- [x] Proper time, thrust, local frames
- [x] Tidal tensor
- [x] Orbit facts and autopilot burns
- [x] Worker system with horizon crossing and the end state
- [x] Ship rig and controls
- [x] Display panel and heads-up strip
- [x] Scenarios and notes
- [x] Smoke checks handed to T17: a draft check is in the T19 report, not in T17's paths

## Revisions

### Rev 2 (2026-12-05): the read-out cache, and states outside the light cone (Codex review)

- **Defect.** The read-out's cache was keyed on the ship's absolute state: with the ship at
  x = 20 and a unit hole (a = 0.5) moved from x = 0 to x = 10 while paused, the radius stayed
  19.99 M. **Fix:** keyed on the state relative to the hole in its own frame (so the hole's
  position, velocity and spin direction), the hole's spin vector, and the relative positions and
  masses of every other body that pulls. **After:** 9.987492 M (= sqrt(100 - 0.25)).
- **T02 Rev 2 knock-on.** `momentumFromVelocity` now returns NaN outside the light cone.
  `orbitFacts` gains `timelike` and returns zeros, not NaN, for such a state; the read-out
  shows no orbit then. `relativeSpeed` and the burns already checked `clockRate` first.
- **T07 Rev 5 knock-on.** The ship's own geodesic uses the hole's mass alone (a probe's active
  mass is zero), as T07's law 2 now does.
- Tests: `tests/sim/systems/probe/system.test.ts` ("follows an edit of the hole"),
  `tests/physics/probe/orbit.test.ts` ("a velocity no body can have").

### Rev 3 (2026-12-05): one pilot link, and no launch beside a scene's ship

- `attachPilot` is idempotent per app and pilot store: callers share one link (reference
  counted), so the ship panel and the touch controls no longer send each engine command twice.
  New `ensurePilotLink(app, pilot?)` holds a link for the life of the page; `ShipView` uses it.
  T31's `TouchControls` needs no change (its own `attachPilot` call now shares the link).
- The panel shows "The scene's ship is on its way in." instead of "Launch a ship here" while the
  snapshot lists a piloted probe whose read-out has not arrived.

## Decision log

- 2026-12-04. The ship is a body of the simulation under the same law as any light body, plus
  thrust: no separate "ship physics" that could disagree with what the visitor sees other
  bodies do.
- 2026-12-04. Proper time is extra state of the integrator through CCR-4 `SimSystem.rates`,
  whose state array is the world's own `tau`, so a clock follows its body when bodies are
  removed. No quadrature of dtau/dt outside the integrator.
- 2026-12-04. The tidal tensor is NOT Marck's (1983) closed form: the paper could not be
  opened. It is the Riemann tensor of T02's Kerr-Schild metric, from exact first derivatives
  and fourth-order central differences of them (step 1e-3 of the radius), projected on T02's
  tetrad. Held by tests to 2M/r^3 and M/r^3, zero trace, the Riemann symmetries, the
  Kretschmann invariant of Kerr and the on-axis closed form.
- 2026-12-04. Section and equation numbers of Misner, Thorne and Wheeler (1973) in
  `src/physics/probe/` are cited from memory (the book was not at hand); each formula so cited
  is held by a test against T02's metric or a closed form.
- 2026-12-04. Inside a horizon the core would swallow a body, so the system claims the piloted
  probe there and adds the same geodesic term itself (T02's `geodesicAccelInto`, the frame
  change of T07's law 2). The ride ends at 0.05 M (Kerr-Schild radius), or 2 percent outside
  the inner horizon of a spinning hole if that is larger, with `probe-lost`.
- 2026-12-04. Autopilot burns (circularize, stop, periapsis) are instant changes of velocity;
  their cost is added to delta-v used as rapidity. The panel says that no engine can do this.
- 2026-12-04. A braking (retrograde) lock switches itself off when the velocity relative to
  the primary turns round within one step, and the visitor is told: left running it would
  chatter about a standstill that no integrator can follow.
- 2026-12-04. The throttle is a multiple of the local pull of gravity, so one throttle range
  serves from a stellar hole to M87*. The slider shows only the multiple; the value in g is a
  line below it (a full sentence in the slider's read-out ran past the panel's edge in the
  production app).
- 2026-12-04. Without a ship the ship rig stands where the previous rig's camera stood and
  keeps its orientation. It used to fall back to a fixed point 60 sim lengths from the origin,
  which is inside TON 618's horizon: "Launch a ship here" from there lost the ship on its
  first step (seen in the production app).
- 2026-12-04. The distant clock in the read-out (`ProbeReadout.far`) is simulation time since
  the worker first saw the ship, not the scene's time: a ship launched in the middle of a scene
  starts its clock at zero, and the two clocks must start together to be compared. A ship that
  is gone (lost, removed, undone) resets this, so a new one under the same id starts afresh.
- 2026-12-04. A launch from inside a horizon is taken as it is, at rest (the visitor went there
  on purpose with the free camera); one from just outside is moved out to 1.2 horizon radii.
- 2026-12-05. Rev 2: the cache key includes every input of the slow read-out rather than invalidating on edits, because systems do not hear every edit command.
- 2026-12-05 (Rev 3). Idempotence lives in `attachPilot` itself rather than in a second function only, so a caller in another plan's paths (the touch controls) is fixed without an edit there.
