---
id: T29
title: Guided tour
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/tour/
  - tests/tour/
depends: [T00, T10, T11, T12, T13, T14]
updated: 2026-12-04
---

# T29 Guided tour

## Goal

The operator's tour: a narrated walk-through of what a horizon is, why the disk looks
lopsided, how a star is eaten, how a merger chirps. It drives the real app, so everything a
visitor sees in the tour they can then do themselves.

## Approach

- **Engine** (`src/tour/engine.ts`): a tour is a list of stops. A stop has a caption (two or
  three short sentences), an optional scenario to load, a camera pose or move (`goTo`),
  view-setting changes, a time-control change, an optional highlight of a control (a ring
  around a panel's control by its accessible name), and an optional "try it" prompt with a
  condition on the app's state that lights a tick when the visitor does it. Stops only use
  `AppServices` and the camera controller: the same commands the UI uses.
- **Player UI** (`src/tour/panel.tsx`): a caption card at the bottom with back, next, a
  progress row, and "explore from here" which leaves the tour with the scene as it stands.
  Keyboard: arrows and Escape. Captions are text first; optional speech through the browser's
  speech synthesis is a switch, off by default, and its absence is not an error.
- **Stops whose feature is not built yet are skipped** (each stop names the system or panel
  ids it needs), so the tour grows with the build and never shows a broken stop.
- **Content** (`src/tour/stops.ts`), in the visitor's words, each fact tied to a note:
  1. A black hole with nothing around it: only the shadow and the bent stars. The Einstein
     ring as a star passes behind.
  2. The horizon overlay on: the surface of no return, and why the shadow is 2.6 times bigger.
  3. The photon orbit: light going round; the thin bright ring.
  4. Add the disk: why you see the far side over the top and under the bottom.
  5. Why one side is brighter: Doppler beaming; orbit the camera to the other side.
  6. Spin it up: the innermost orbit moves in, the disk gets hotter, the shadow goes lopsided;
     the ergosphere overlay.
  7. Sizes: step through the catalog from a stellar hole to TON 618 on the size strip.
  8. Gravity far away is ordinary: the Sun replaced by a hole; the planets carry on.
  9. An intruder in the solar system.
  10. S2 around Sagittarius A*: a real orbit that precesses.
  11. Ride the ship: the two clocks; the tides; over the horizon (needs T19).
  12. A star comes too close: stretch, stream, fallback, the `t^(-5/3)` plot (needs T22, T23).
  13. Too big to chew: the same star swallowed whole by a giant.
  14. Two holes: inspiral, the grid rippling, the slice's spiral (needs T25, T26).
  15. The chirp: the strain trace, the spectrogram, the sound (needs T27, T28).
  16. The remnant: lighter than its parents, spinning, kicked.
  17. What this sandbox does not model, and where to read more.
- A stop restores whatever it changed that the next stop does not set, so stepping back works.
- Reduced motion: camera moves become cuts with a cross-fade.
- A "Tour" button in the top bar and an offer on first visit, dismissible for good.

## Checks (tests under `tests/tour/`)

- Every stop's requirements name real ids; every stop's note ids exist; every highlighted
  control's name exists in the panel it points at (checked against the rendered panels in a
  DOM-less render or in the smoke test).
- Engine: next, back and leaving restore or keep state as specified; a stop with unmet
  requirements is skipped in both directions; a "try it" condition fires once.
- Captions: none over 320 characters; sentence case; no claim without a note.
- Smoke (handed to T17): every available stop is entered in turn; after each, no page error,
  the frame is not black, and the stop's scenario is loaded.
- `npm run check:task -- T29` passes.

## Progress

- [ ] Engine with requirements and restore
- [ ] Player UI
- [ ] Stops 1 to 10 (first-version features)
- [ ] Stops 11 to 17 as their features land
- [ ] Speech option
- [ ] Smoke checks handed to T17

## Decision log

- 2026-12-04. The tour scripts the live app rather than playing recordings: it cannot go stale
  and it leaves the visitor in a scene they can keep playing with.
