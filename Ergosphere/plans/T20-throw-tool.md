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

### Rev 5 (2026-12-05): the "Trace a ray" tool

**Goal.** Click, tap or aim a keyboard cursor at a point of the picture; the light arriving in
that pixel is followed back through the Kerr spacetime and its path drawn in the scene, with a
read-out of where it came from, how far round the hole it went, its closest approach, b, Q and
the bending angle. Up to 8 rays kept and compared; near the photon ring the winding count and a
line pointing at the photon sub-rings (backlog B6). The ray-path render layer is plan T16 Rev 6.

**As built** (all in `src/interact/ray/`, inside this plan's `src/interact/`):

- `trace.ts`: `tracePixel(camera, px, py, width, height, holes, bodies, options)` gives a
  `RayTrace` (source `sky` / `disk` / `horizon` / `body` / `unresolved`; RA and Dec; disk radius,
  temperature, g and g T; nearest hole, closest approach, sweep, orbits, image order n, b, Q,
  bending, the camera's energy factor; the path as Float64 points relative to an anchor hole,
  with a straight tail for the sky). Also `pixelOffsets`, `pixelDirection`, `lensTetrad`,
  `keptHoles`, `segmentSphere`, `replayEnd` (for the test).
- `stars.ts` (`buildStarIndex`, `nearestStars`, `loadStarIndex`), `readout.ts` (`rayLines`,
  `sourceLine`, `rayCaption`, `raText`, `decText`, `degreesText`, `isSubring`, `circledIn`),
  `session.ts` (`raySessionFor`, `createRaySession`, `MAX_RAYS` = 8, `RAY_TOKENS`, `tokenRgb`,
  `CLICK_SLOP`, `FOLLOW_BUDGET_MS`), `marks.ts` (`createRayMarks`), `palette.tsx` (`RayPalette`,
  `CURSOR_STEPS`), `tool.ts` (`tools`: id `ray`, "Trace a ray", order 30, icon `search`),
  `notes.ts` (`ray-photon-subrings`, `ray-trace-tool`, feature `picture`), `ray.css`.
- `overlay.ts` gains `toolCanvas()` (the element tool coordinates are measured from).
- Tests: `tests/interact/ray/` (`trace.test.ts`, `session.test.ts`, `readout.test.ts`, `helpers.ts`).

**How it works.** The pixel's direction is T04's (`forward + x tan(fovX/2) right + y tan(fovY/2)
up`, x and y from -1 to 1 with y up), in T04's own lens coordinates (`lensSetup`: centred on the
holes, lengths in their total mass), through the camera's tetrad turned into lens axes; the ray
is T02's `traceRay` (rtol 1e-9, at most 60,000 steps, 64 plane crossings). The path is the same
integration replayed step for step (traceRay returns no path); the first disk crossing between
the prograde innermost stable orbit and the outer edge (the lens pass's disk), or the first
body sphere, ends it. Disk: g = `diskRedshift(r, a, b)` / E (T03, as `lensDisk` in the shader),
T from T03's `diskTemperature`. Sky: T02's final direction, turned to the equatorial frame by
T05's `SKY_TO_SIM` transposed, RA and Dec by T05's `dirToRaDec`, the nearest star of T05's
`stars.bin` and of `STAR_NAMES`.

**Checks and results** (2026-12-05):

- Replay against `traceRay`: the same last point bit for bit, for a disk, a sky, a shadow and a
  wound ray (`trace.test.ts`).
- Against T04's Float64 mirror `lensRay` (`march.ts`, 4,000-step cap, the shader's disk edges),
  32 by 20 pixels of a TON 618-like hole (6.6e10 solar masses, spin 0.5, disk to 40 M): outcome
  640 of 640 at 60 M / 75 degrees, 25 M / 85 degrees and 200 M / 30 degrees; sky direction
  medians 1.0e-5, 3.7e-5 and 1.5e-4 rad (95th percentiles 2.8e-5, 1.2e-3, 2.7e-4; the 200 M
  case is the pass's closed form for unmarched rays, about 2.6e-4 by T04's plan); disk radius
  medians 2e-5 to 2e-4 relative. Worst single pixels (2.1e-2 rad, 9e-2 relative) graze the
  photon orbit, where the mirror's fixed-order steps stray.
- Physics: sub-ring boundaries near a hole without spin, face-on, shrink by 24.63, 23.22 and
  23.15 per order against e^pi = 23.14 (Johnson et al. 2020: gamma = pi for Schwarzschild);
  a face-on disk without spin has g = sqrt(1 - 3M/r) times the camera's factor (Luminet 1979);
  the ecliptic pole is at RA 18h, Dec 90 degrees less the IAU 2006 obliquity; a radial ray has
  Q = -a^2 cos^2 i (Carter 1968), b measured 1.35e-4 M (not 0: the slice observer and
  Kerr-Schild's twist).
- Time per trace in Node: 0.6 to 2.7 ms for ordinary pixels, 2 to 5 ms for rays wound up to
  5 times round (880 steps); a "Next sub-ring" press runs about a hundred traces.
- Browser (`shots/ray/run.mjs`, production build in `shots/ray/dist` served on port 5333,
  Chromium on ANGLE D3D11, stopped afterwards; screenshots `shots/ray/out/`), TON 618, 1440 by
  900: shadow ("From TON 618's horizon", went 0.55 times round), disk (r = 22.74 M, about
  10,400 K, g = 1.110, seen at about 11,600 K), sky (RA 7h 39m 19s, Dec +19 deg 08', about 9
  degrees from Pollux), the first lit pixel beside the shadow (n = 1, 1.42 times round), then
  "Next sub-ring" three times: n = 2 (0.33 px further in, 1.67 times round, from the disk), n = 3
  (0.067 px, 2.29 times), n = 4 (0.0042 px, 2.90 times, from the sky). "From the side" turned the
  camera square to the path; the paths show depth-tested behind the shadow. Keyboard: the cursor
  pad moved by Shift and Alt steps, Enter traced, the caption (live region) read it. Follow camera
  re-traced 7 rays after a drag; Clear all left none. No page error, 0 bad texels. Phone, 412 by
  915 with touch: a tap traced, no palette control under 40 px.
- `npm run check:task -- T20`: PASS (typecheck 0, lint clean, 10 files, 128 tests).

**Not done / unsure.** Firefox, Safari and a real phone: not run. A screen reader: not run (names
and the caption were read from the page). The order n follows a stated proxy (below), not
Johnson et al.'s count of polar turning points. Bodies are hit as plain spheres, not the lens
pass's sphere list (`lensSpheres`), which may leave out a body the picture draws as a point.
The end label of a path is placed with the camera's flat `project`, the path itself with T16's
camera optics: near a hole the label can sit a little off the line.

Decision log of Rev 5:

- 2026-12-05 (Rev 5). The path is T02's integration run twice, not a second integrator: traceRay has no path output, and asking T02 for a callback was not possible from here; a test pins the replay to traceRay's last point, so a change to traceRay's start shows at once.
- 2026-12-05 (Rev 5). Traced in T04's lens coordinates with T04's `lensSetup`, so the pixel's ray is the lens pass's to rounding (same holes kept, same centre and unit, same tetrad).
- 2026-12-05 (Rev 5). rtol 1e-9, not T02's default 1e-10: about a tenth of the steps for a path that looks the same; the mirror comparison passes at either.
- 2026-12-05 (Rev 5). A click is recognised on release, under the camera's own slop; the press is not taken, so a drag still turns the view, and the release is taken so the shell does not also select a body.
- 2026-12-05 (Rev 5). Image order n: for the disk, the crossings of its plane before the one it came from; for the sky and a body, the bending in half turns, rounded down. Both match Johnson et al.'s half-orbits for wound rays (the e^pi test) and are said in the notes to differ by one at most for grazing rays.
- 2026-12-05 (Rev 5). "Next sub-ring" bisects the shadow's edge on the line from the hole's projected middle through the ray's pixel, halves the distance to it until the order grows by one, and puts the new ray in the geometric middle of that order's band; the ray it starts from is pinned, so the two stay to compare. Pixels are fractional (the n = 4 ray sat 0.004 px from the n = 3).
- 2026-12-05 (Rev 5). The keyboard cursor steps 1, 10, 0.1 and 0.01 px: the sub-rings beyond n = 1 are thinner than a pixel at every zoom the first view offers.
- 2026-12-05 (Rev 5). Up to 8 rays in all; a new trace replaces the unpinned one; with eight pinned a trace is refused and says so.
- 2026-12-05 (Rev 5). Follow camera re-traces within 10 ms a frame, the rest on the next frames; off, the paths stay in the scene and the pixel crosses are hidden once the camera has moved (the pixel no longer means that ray).
- 2026-12-05 (Rev 5). Ray colours are eight theme tokens (six of the overlay palette, its neutral, `--c-ok`), read from the page for the GL layer; each ray carries its number on the canvas and in the palette, so colour is never the only cue.
- 2026-12-05 (Rev 5). Stars: the tool fetches `./data/stars.bin` itself and parses it with T05's `parseStars` (a tool is handed only `AppServices`, not the sky); "at" a star within 0.5 degrees, a named star mentioned within 15 degrees.
- 2026-12-05 (Rev 5). The brief said the path should be depth-tested "like T16's overlays"; T16's overlays are drawn after tone mapping and not depth-tested, so the path is drawn like T16's trails (scene stage, tested, writing no depth). Recorded in T16 Rev 6.

### Rev 6 (2026-12-05): the warp after a throw, the Keep throwing hint, distinct icons (visitor QA)

- **Warp after a throw.** `approachTime(prediction)` (predict.ts): the time of the first marker on the
  predicted path (closest approach, tidal radius, horizon or collision), null when there is none.
  `commit` passes it, in seconds, to the store's `adviseApproach` through `approachAdvisorOf(app)` (T13
  Rev 6), which raises the warp when the approach would take more than 30 s of wall time (to about 15 s)
  and only offers a slower one when it would be under 2 s. The time bar says what was done, with Undo.
  In the app at 1440 by 900: a Sun-like star thrown at the 10 solar-mass hole at 1 ms per second gave
  1 second = 8.3 minutes, "comes closest in about 12 seconds instead of 70 days".
- **Keep throwing.** The hint is `repeatHint(on)`: "On: the tool stays ready after each throw." or
  "Off: the tool stands down after one throw." It said "Off: ..." beside a switch drawn on. The binding
  was right; the kit's Toggle is unchanged.
- **Icons.** Select and move: `pointer` (was `target`, shared with Missions and Photo); Throw: `throw`
  (was `plus`).
- Checks: `tests/interact/approach.test.ts` (3 tests). `npm run check:task -- T20`: PASS (11 files,
  131 tests).

Decision log of Rev 6:

- 2026-12-05 (Rev 6). The wait is the first marker, not the periapsis alone: a star that is torn apart or swallowed first does the visible thing then.
- 2026-12-05 (Rev 6). The tool asks through a method the store adds to the services it spreads (not in the frozen contract) and does without it when absent, so the tool's tests and other hosts need nothing.

### Rev 7 (2026-12-05): the read-out says what the simulation will do to a star (with T21 Rev 4, T22 Rev 7, T23 Rev 8; Codex review)

- **Defect.** The aiming read-out said "The star is torn apart." for a star that falls straight into
  Sagittarius A* (the worker's verdict there is `disrupted` with beta infinite, and the gas is
  swallowed before a stream forms, T23 Rev 8), and judged a star heavier than a tenth of the hole by
  the tidal fates the tde system no longer applies (T21 `tidalApplies`). Placement (`keepOutsideTidal`)
  and the predicted path's tidal marker also applied those tides: a 20-solar-mass star 2.000 stellar
  radii from a 10-solar-mass hole was moved to 2.381 with a warning that it would come apart.
- **Fix** (`aim.ts` `summarize`): judged as the tde system's `decide` judges it. `tidalApplies` first;
  then T21's `fate` with the hole alone (`holeFrame`, its full spin, the orbit's sense about it) and the
  worker's polytrope rule (3 only when 3). A star on the hole's geodesics: the predicted path's capture
  passes `plunges` true, its turning point `plunges` false (T21 Rev 2); off the geodesics: Newton's
  closest approach of the pair (Kepler's here, the worker's `newtonPeriapsis`), no verdict.
  `AimSummary.starVerdict` (`StarVerdict` = a `Fate`, `plunge` or `comparable`) chooses the words;
  `starFate` stays T21's verdict. Words (`FATE_WORDS`, now keyed by verdict): swallowed whole (tidal
  radius inside the horizon, or a plunge: "it falls straight in, stretched on the way, before a stream
  can form"), torn apart, "partly stripped", unharmed; `comparable`: "Not torn apart ... comparable
  bodies", or `COMPARABLE_MEET` ("A collision of comparable bodies ... the hole sinks into it") when
  the path ends in that hole. `tidal-start.ts` and `predict.ts`'s tidal marker ask `tidalApplies` too.
  Notes: `throw-predicted-path` says the read-out is the simulation's judgement, the plunge wording and
  the comparable line.
- **Checks.** `tests/interact/snaps.test.ts`: the plunge into Sagittarius A* (`plunge`, words, worker
  fate still `disrupted`); a 2-solar-mass star at a hole of 10 orbiting and meeting it; a Sun at 1e9
  swallowed whole; passes at Sagittarius A* turning at about 8.6, 17 and 50 M equal to `fate` with the
  worker's arguments (disrupted, partial, untouched); a Sun at the 10-solar-mass hole (still tidal;
  thrown in: `disrupted`, not a plunge, as the worker says off the geodesics); the Codex case left in
  place; no tidal marker for heavy stars, one for the Sun.
- **In the app** (production build `shots/small3/dist`, served on 5341, GPU Chromium 1440 by 900,
  `shots/small3/run.mjs`, stopped afterwards): Sun at Sagittarius A*, the QA script's drag: read-out
  "Falls into Sagittarius A*. The star is swallowed whole: it falls straight in ..."; the worker:
  `disrupted`, beta infinite, resolved. Sun at "Build your own" (10 solar masses), same drag: first
  build said "swallowed whole" while the worker said `disrupted`, beta 1.9e9 (Newton's pair orbit);
  after the off-geodesic rule: "The star is torn apart.", worker the same. White star (A, 2 solar
  masses) there: "A collision of comparable bodies ..."; the worker: `comparable`, untouched, passed.
- `npm run check:task -- T20`: PASS (11 files, 132 tests).

Decision log of Rev 7:

- 2026-12-05 (Rev 7). The plunge is told by the worker's own sign (fate `disrupted` with no closest approach, beta infinite), not by a new rule: the panel's wording (T23 Rev 8) keys on the same thing, so the read-out and the panel say the same.
- 2026-12-05 (Rev 7). The read-out keeps T21's `Fate` as `starFate` and adds `starVerdict`, because T30's goals and the tests key on `Fate`; only the words change.
- 2026-12-05 (Rev 7). Off the geodesics the fate is read from Kepler's closest approach at any distance (the 50 M floor applies only on geodesics), because that is what the worker reads (`newtonPeriapsis` of the pair).

### Ray tool fix (2026-12-05): a body on the straight part of the ray (final independent review, finding 2; a revision of Rev 5, `src/interact/ray/` only)

In a scene without holes the centre pixel along +z at a planet at z = 10, radius 0.1, said `sky`:
T02's `traceRay` takes no step in flat space, and bodies were met only inside the replayed steps.
`trace.ts`: before a ray is called `sky`, the straight escape ray from the last integrated point
along `traceRay`'s final direction (the whole ray in flat space, the tail past the far radius
otherwise) is intersected with the solids (`rayFirstSolid`, exported: nearest forward entry, a body
behind is never hit); a hit ends the path there and the source is `body`. Tests
(`tests/interact/ray/trace.test.ts`, 2, seen failing first): flat space, the planet met at z = 9.9,
the nearer of two bodies, one behind the camera ignored; TON 618 at 60 M, an escaping ray ending on
a body placed on its tail beyond the far radius, at one radius from its centre. `npm run
check:task -- T20`: PASS (11 files, 134 tests).

- 2026-12-05 (ray tool fix). The straight tail is tested as a ray, not a segment of the drawn length: the drawn tail is only 100 M or so, and a body anywhere along the line is what the pixel shows.
