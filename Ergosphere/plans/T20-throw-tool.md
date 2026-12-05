---
id: T20
title: Throw tool, placing and flinging bodies
status: done
milestone: build-out
owner: T20 builder (Claude)
owns:
  - src/interact/
  - tests/interact/
depends: [T00, T07, T09, T11, T12, T13]
updated: 2026-12-05
---

# T20 Throw tool, placing and flinging bodies

## Goal

The operator's "throw things in": fling stars, planets, gas clouds or other black holes into
the scene by dragging, then watch them orbit, get torn apart or merge.

## Approach

- **Tool** (`src/interact/throw/tool.ts`, a `ToolDef`; with a palette panel
  `src/interact/throw/palette.tsx` registered through the tool definition):
  1. Choose what to throw: a star type, a planet type, a black hole (mass and spin fields with
     quick picks: stellar, intermediate, supermassive, "copy of selected"), a gas cloud (needs
     the fluid, T22; hidden until then), a probe.
  2. Press on the canvas: the body is placed where the pointer's ray (T11's `rayThrough`)
     meets the **working plane**: by default the plane through the focused body perpendicular
     to its spin or orbital axis; a key or a toggle switches to the plane facing the camera.
     The plane is drawn as a faint grid with a distance scale while the tool is active.
  3. Drag: a velocity arrow from the body. Arrow length maps to speed on a scale tied to the
     local circular speed about the dominant body, so a modest drag gives an orbit and a long
     one an escape; the read-out shows speed in the chosen unit, as a fraction of local
     circular and escape speed, and the resulting periapsis.
  4. While dragging, a **predicted path**: integrate the new body forward as a test body in
     the frozen field of the current snapshot with T07's forces (a small synchronous run, a
     few thousand steps, cut off by a time budget), drawn as a dotted line with markers at
     periapsis, at a horizon crossing, and at the tidal radius for stars. Labelled "predicted,
     ignoring the motion of other bodies".
  5. Release: `addBody` through services, as one undoable edit. A press without a drag places
     the body on a circular orbit.
  - Snaps (hold a key): circular, parabolic, "aim for periapsis at N gravitational radii",
    "head-on".
  - Repeat mode: keep throwing the same kind; a "shower" option throws a small random cluster
    (seeded) for the several-stars-at-once request.
- **Picking and gizmos** (`src/interact/select/`): hover highlight; drag a selected body to
  move it on the working plane (velocity kept), a velocity handle to re-aim it; these issue the
  same edits as the editor panel. Shared pure helpers: ray and plane intersection, nearest body
  to a ray with angular tolerance, the speed scale.
- Touch: press-and-drag works as is; a second finger cancels; the read-out sits above the
  finger, not under it.
- **Notes**: why most throws miss ("a black hole is a small target; you must lose angular
  momentum to hit it"), with the critical impact parameter shown as a ring while aiming at a
  hole.

## Checks (tests under `tests/interact/`)

- Ray and plane mathematics; placement never lands inside a horizon or another body (it is
  pushed out along the ray and says so).
- The speed scale: the drag length that gives circular speed is the same number of pixels at
  10 M and at 10 au.
- Predicted path against the worker for a two-body case: agreement to 1e-6 over one orbit;
  with other bodies moving, the prediction is within its labelled approximation.
- Snaps give the stated orbit (eccentricity 0 and 1 to 1e-9; the requested periapsis).
- A throw is one undo step; cancelling leaves no trace.
- The capture ring equals T02's critical impact parameter for the thrown speed.
- In the browser: throw a star at Sagittarius A* on a plunging path and on a circular one;
  throw a second hole; both behave as predicted. Works by touch at phone size.
- `npm run check:task -- T20` passes.

## As built (2026-12-04)

Where this differs from the Approach above, this section is right. Import from the file that
holds the thing; there is no barrel.

- **Tools** (found by the registry): `src/interact/select/tool.ts` (`select`, order 10) and
  `src/interact/throw/tool.ts` (`throw`, order 20, with `palette`). Each is a thin join of a
  session (behaviour, no page), the overlay and, for the throw tool, the palette.
- **Sessions.** `session.ts`: `throwSessionFor(app)`, one per `AppServices` object, shared by
  the tool and the palette (so the shell must hand both the *same* object). Signals: `choice`,
  `planeMode`, `snap`, `periapsisM`, `repeat`, `armed`, `shower`, `showerCount`, `numbers`,
  `numbersOpen`, `preview`, `hover`, `notice`, `active`; `pointer`, `cancel`, `abort`, `refresh`,
  `throwNumbers`. `select-session.ts`: `selectSessionFor(app)`.
- **Drawing.** The tool contract gives a tool no element and no draw call, so the tools draw an
  SVG laid over the canvas (`overlay.ts`), from plain shapes built without a page
  (`overlay-model.ts`). **For the shell (T14):** call `setToolOverlayHost(canvas)` once; without
  it the overlay covers the largest `<canvas>` in the page. The overlay takes no pointer events.
- **Pure helpers**, each tested: `geometry.ts` (`rayPlane`, `workingPlane`, `planeCentre`,
  `clearPlacement`, `obstaclesFor`, `keepOutRadius`, `pickBody`), `speed.ts`
  (`DRAG_CIRCULAR_PX` = 120, `speedFromDrag`, `dragFromSpeed`, `dominantAt`, `localSpeeds`),
  `snaps.ts` (`applySnap`, `geodesicAimAngle`, `turningEnergy`, `keplerAimSin2`), `capture.ts`
  (`criticalAngMom`, `orbitConstants`, `captureAim`), `predict.ts` (`createPredictor`,
  `predictionSpan`, `MAX_OTHERS` = 8), `aim.ts` (`solveAim`, `summarize`, `readoutLines`),
  `kinds.ts` (`ThrowChoice`, `HOLE_PICKS`, `DEFAULT_CLOUD`, `specOf`, `makeThrown`,
  `FLUID_FEATURE` = 'tde').
- **Notes** (`notes.ts`): `throw-why-miss`, `throw-predicted-path` (feature `motion`),
  `throw-working-plane` (feature `overlays`).
- **The predicted path is a short IAS15 integration, not a Kepler conic** (T07's integrator and
  `standardForces` on a copy of the world, T08's `createWorld`). Its limits: only the new body
  and the body that pulls hardest on it at the start are moved (so for those two it is the
  worker's own answer); every other body is frozen in that body's frame, and only the eight
  strongest pulls at the start are counted; it stops at the first capture or collision; it is
  cut short after 3,000 steps or 8 ms; bodies resolved into gas (ghosts) are not counted.
- **Keyboard.** The palette's "By numbers" places and throws without a pointer (distance,
  bearing, speed as a multiple of circular, heading), through the same `solveAim` and the same
  one edit. Escape calls off a drag. Moving and re-aiming by keyboard is the editor panel.
- **Not built:** hover highlight is a ring in this plan's overlay, not a change to how T16
  draws a body; double-click to focus is the shell's (T14's plan). A tool cannot hear keys
  through the contract, so the held-key snaps are the two modifiers a `ToolPointer` carries
  (Shift circular, Alt escape speed); the other snaps are in the palette.

## Results (2026-12-04, development machine)

- `npm run check:task -- T20`: PASS (typecheck 0 errors in these paths, lint clean, 105 tests
  in 7 files).
- Predicted path against `SimCore` advanced to each predicted point's own time: worst
  difference 3.4e-15 of the starting distance (a star about Sagittarius A*, on geodesics),
  8.8e-15 (30 about 60 solar masses), 3.6e-15 (a planet about a star). With a Jupiter going
  round that the prediction freezes: 2.4e-5 of the orbit's radius over one orbit.
- Closest-approach snap near a hole, checked by integrating the throw: asked 12, 8, 30 and
  6.5 M, turned at 12.0000000, 8.0000001, 30.0000001 and 6.5000000 M.
- The capture ring as the dividing line, by integration: at 0.99 of the ring the throw is
  captured, at 1.01 it is not (three starting points).
- One prediction in Node: 1.7 ms (a plunge, 98 steps), 3.5 ms (an eccentric orbit, 193 steps),
  7.9 ms with eight frozen bodies counted (105 steps).
- Browser: `tests/interact/harness.html` (the real worker, store and camera, a flat sketch in
  place of the picture) driven by a scratch script in `shots/t20/`, Chromium 156 through
  Playwright, dev server on port 5290 with hot reloading off, stopped afterwards: 101 checks
  passed, 0 failed. By mouse at 1440 by 900: a star on a circular orbit (9e-5 of the starting
  distance from the predicted path after 57 percent of it), a star on a plunging path (capture
  predicted at 2,879.0 s of simulation time, reported by the worker at 2,878.9 s), a second
  hole on an orbit (5e-6) and one that merges; Escape and the other mouse button cancel with
  no body and no undo step; Shift and Alt; a shower as one undo step; select, move ("Move",
  one step) and re-aim ("Change velocity", one step). By keyboard alone: tool, "By numbers",
  "30 rg" typed, thrown. By emulated touch at 412 by 915: place and drag (the read-out more than
  30 px above
  the finger), tap for a circular orbit, second finger cancels, the page does not zoom, every
  palette control named and at least 40 px. A gas cloud thrown in the solar-system scene with
  `has('tde')` forced on.
- Not done: Firefox, Safari, a real phone or pen (touch was emulated); the tools under the app
  shell and over the lensed picture (the shell did not exist); a screen reader.

## Progress

- [x] Geometry helpers and working plane
- [x] Palette
- [x] Press, drag, release with read-outs
- [x] Predicted path
- [x] Snaps, repeat and shower
- [x] Select and move gizmos
- [x] Touch behaviour
- [x] Notes

## Revisions

### Rev 2 (2026-12-05): which way the throw is going (Codex review)

- **Defect.** `captureAim` called a throw captured whenever its angular momentum was below the
  critical one: from r = 100 M straight out at 0.3 c (E = 1.04054, L = 0) it said captured.
- **Fix.** Below the critical angular momentum there is no barrier, so the throw is captured
  when it is moving inward, or moving outward but bound (E < 1: a future turning point further
  out, then the fall). Outward and unbound it leaves. A body already inside its barrier with more
  than the critical angular momentum (trapped near the horizon) is not handled; the predicted path
  decides there.
- **After.** The repro gives captured = false; inward at 0.3 c and outward at 0.1 c (bound) give
  true, and the predictor agrees on both (`tests/interact/snaps.test.ts`).

### Rev 3 (2026-12-05): where a star starts, and the palette's layout (visitor QA, finding 2)

- **Defect.** A Sun-like star thrown at a hole of 10 solar masses from a press 40 M out was pushed
  only just clear of the hole along the ray (`clearPlacement`, the star's own radius of about
  48,000 M), so it started inside its own tidal radius (about 103,000 M) with the camera almost
  inside it: its surface filled the view as a flat grey wash (QA `13-own-t9`; reproduced:
  `shots/qa2/before-own-t3.png`, star placed 486,351 sim lengths out).
- **Fix.** `keepOutsideTidal` (`src/interact/tidal-start.ts`) moves a star's start straight out
  from the hole that pulls hardest there to TIDAL_START_RADII = 3 tidal radii (T21's
  `tidalRadius`), before the body clearance; the numbers form does the same, but still refuses a
  place inside a body as typed. The read-out and the caption say "Started 3 tidal radii from ...:
  any closer, the star would already be coming apart."
- **Read-out box.** `readoutPlace` (overlay-model.ts) tries places round the body (or round the
  pointer when the body is off the canvas or under a panel), beside each panel and bar, and takes
  the one nearest that covers least of the app's panels and bars; it no longer hides under the
  palette or prints over the title.
- **Palette.** One `minmax(0, 1fr)` column; with the kit's fix (T12 Rev 4) the segmented choices
  wrap instead of scrolling the palette sideways.
- **After** (`shots/qa2/after-own-aiming.png`, `after-own-t9.png`, `after-sgr-aiming.png`,
  `phone-own-aiming.png`, 1440 by 900 and 412 by 915): the star starts at 3,081,675 sim lengths
  (3.0 tidal radii) and shows as a disc of about 9 degrees; no wash; the read-out sits by the
  pointer clear of the palette; the palette fits.
- `npm run check:task -- T20`: PASS (7 files, 111 tests).

## Decision log

- 2026-12-04. The predicted path is the simulation's own integrator on a copy of the world with
  two bodies moving (the new one and its reference) and the rest frozen in the reference's
  frame, drawn relative to the reference. Moving only the new body cost the recoil of the
  reference (a part in a million for a star about Sagittarius A*, everything for two holes);
  moving every body made a drag in a 64-body scene take tens of milliseconds a frame.
- 2026-12-04. Tools draw on an SVG over the canvas, because the contract gives a tool neither a
  canvas nor a draw hook and the overlay render layer is T16's. It is a diagram at coordinate
  positions like the other overlays. If tools ever get a render layer, `overlay-model.ts`
  already holds everything as shapes.
- 2026-12-04. The tool and its palette meet through a session kept per `AppServices` object in
  a WeakMap. The contract hands each only `app`; a module-level session would have joined two
  apps in one page (and every test).
- 2026-12-04. The closest-approach snap near a hole writes no orbit formula. It finds the aim at
  which the throw's energy equals the least energy a body of its angular momentum can have at
  the wanted radius, both from T02's `momentumFromVelocity`, for a hole of the same mass without
  spin. Exact without spin, about right with it; said in the notes. The turning point just
  inside the barrier is told from the real one by asking for spare energy just outside it.
- 2026-12-04. The capture ring is the miss distance of the line of flight at which the throw
  has exactly the critical angular momentum for its energy, drawn as a circle about the hole in
  the plane of the throw. Unbound: T02's `captureImpactParameter` times the momentum far away.
  Bound: the unstable circular orbit of the same energy, between the marginally bound and the
  innermost stable orbit, from T02's `circularOrbit`. Below the innermost stable orbit's
  energy nothing misses; the read-out then says "At this speed any aim falls in". First drawn
  facing the body, which from above looked like a thin ellipse through the hole (seen in the
  browser); in the plane of the throw it reads as what it is.
- 2026-12-04. A spinning hole enters the ring only through the part of its spin along the
  throw's own orbital axis. Right in the equator, an approximation elsewhere; in the notes.
- 2026-12-04. The editor's helpers are imported, not repeated (`src/ui/editor/model.ts`:
  `bodiesOf`, `mintId`, `uniqueName`, `addRefusal`, `starSpec`, `planetSpec`,
  `circularSpeedAt`, `capSpeed`, `toBody`), and the select tool sends the editor's edits under
  the editor's labels; a test holds the labels equal.
- 2026-12-04. New ids, names and the scene's limit are counted over `snapshot.meta`, ghosts
  included. `bodiesOf` leaves ghosts out, and a star resolved into gas still owns "star-1":
  the second star thrown was refused (seen in the browser once T22's worker system was in).
- 2026-12-04. A shower is one `batch` edit (contract change CCR-7, asked for here). Its pattern
  is a seeded disc; the seed counts the session's throws.
- 2026-12-04. A drag is only the main button, a finger or a pen tip with no Ctrl; anything else
  is left to the camera so the view can still be turned with the tool active. Escape, another
  mouse button or a second finger cancels. Escape is a key listener on the window, since the
  tool contract has no key hook.
- 2026-12-04. The read-out goes above a finger; for a mouse it goes beside the body on the side
  the arrow does not point to. Beside the pointer it covered the hole being aimed at.
- 2026-12-04. A gas cloud is not solid for placement (nothing is pushed out of one, and one is
  not pushed out of anything); the prediction still ends where the worker would merge it with
  what it overlaps. Its starting mass, radius and temperature are round numbers chosen for
  this build, said so in the palette and the notes. It is offered when `app.has('tde')`.
- 2026-12-04. The quick picks for a hole's mass are the catalog's Cygnus X-1 and Sagittarius
  A*; the catalog has no hole between, so the middle pick, 10,000 solar masses, is a round
  number chosen for this build and labelled so.
- 2026-12-04. With "keep throwing" off the tool cannot switch itself off (no such call in the
  contract): it stands down and the palette offers "Throw another".
- 2026-12-04. The browser check runs the dev server with hot reloading off (a scratch config in
  `shots/`): other agents saving files reloaded the page in the middle of a run.

- 2026-12-04. Drag length is measured against local circular speed, not in absolute units: the
  same gesture must make sense beside a stellar hole and across a planetary system.
- 2026-12-05. Rev 2: direction and boundness decide capture below the critical angular momentum; the radial direction is rel . vel (exact without spin, a^2/(2r) off with it).
- 2026-12-05. Rev 3: a thrown star starts at three tidal radii of the hole, moved straight out in the working plane, not refused: the visitor still gets the throw they aimed, from where it can begin whole.
- 2026-12-05. Rev 3: the read-out box anchors on the pointer when the body is off the canvas or hidden under a panel, and avoids the kit's panels and the shell's boxes by their class names (`.ek-panel`, `.eg-box`, `.eg-title`, `.eg-caption`).

### Rev 4 (2026-12-05): one announcement per throw (accessibility audit)

- The palette's status line is no longer a live region: every notice also goes to the app's
  caption (`session.ts` `say`), which is, so each throw was read twice. The line still shows.
- `npm run check:task -- T20`: PASS (7 files, 111 tests).

Decision log of Rev 4:

- 2026-12-05 (Rev 4). The caption was kept as the one voice, not the palette line: the palette goes away when the tool stands down after a throw, the caption does not.
