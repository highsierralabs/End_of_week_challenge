---
id: T20
title: Throw tool, placing and flinging bodies
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/interact/
  - tests/interact/
depends: [T00, T07, T09, T11, T12, T13]
updated: 2026-12-04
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

## Progress

- [ ] Geometry helpers and working plane
- [ ] Palette
- [ ] Press, drag, release with read-outs
- [ ] Predicted path
- [ ] Snaps, repeat and shower
- [ ] Select and move gizmos
- [ ] Touch behaviour
- [ ] Notes

## Decision log

- 2026-12-04. Drag length is measured against local circular speed, not in absolute units: the
  same gesture must make sense beside a stellar hole and across a planetary system.
