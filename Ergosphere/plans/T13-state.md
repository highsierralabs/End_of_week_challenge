---
id: T13
title: State, the store, undo, persistence, share links
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/state/
  - tests/state/
depends: [T00]
updated: 2026-12-04
---

# T13 State, the store, undo, persistence, share links

## Goal

Everything the interface knows that is not the live world: which scene was loaded, the
visitor's unit and view preferences, the selection, time controls, undo history, saved scenes
and share links. It implements the `AppServices` that panels and tools are handed.

## Approach

- **Signals** (`store.ts`): `loaded` (the scene last loaded, for Reset), `snapshot` (from the
  sim client), `selection`, `time { paused, warp }`, `view: ViewSettings`, `units` (one unit id
  per dimension, plus the reference hole for gravitational radii), `tier` override, `sound`.
  The store does not hold body positions: it reads them from the snapshot (architecture §3).
- **Edits.** `edit(label, patch)`: before sending the command to the worker, ask it for
  `exportScene` (cheap) and push that on the undo stack with the label; a drag coalesces into
  one entry. `undo` and `redo` send `load` with the stored scene, keeping the camera. Capped
  history. Edits made while time runs are allowed; undo returns to the moment before the edit,
  time included.
- **Time.** `play`, `pause`, `stepOnce`, `setWarp` (logarithmic steps, 1e-6 to 1e9),
  `targetTime(frameDt)` which the app shell uses to build each frame's `advance`. When the
  snapshot reports a limiter the store exposes the achieved warp for the time bar.
- **Units.** `format(value, dimension, opts)` and `parse` through the kit's functions with the
  current preference; automatic choice when the preference is "auto" (au for planetary scenes,
  gravitational radii near a hole, and so on).
- **Persistence.** Preferences and the last scene in `localStorage` under one versioned key,
  written after a pause; tolerant of a missing or corrupt value; never blocks boot.
- **Scene files.** `saveSceneFile()` (JSON download) and `openSceneFile(file)`.
- **Share links.** The exported scene as JSON with short keys, deflated with
  `CompressionStream('deflate-raw')` and base64url-encoded in the fragment, `#s=...`. Loading
  goes through `validateScene`: a link is untrusted input. Nothing is sent to a server. A link
  longer than about 8 kB warns the visitor and offers the file instead.
- **Scene load** from the catalog: `open(scenario)` builds the scene, sends `load`, applies its
  camera pose and view defaults, clears undo.

## Interfaces

`src/state/index.ts`: `createStore(simClient): Store`; `Store` satisfies `StoreServices` (the
contract; T14 adds the camera, notes and captions to make `AppServices`) and adds
`open`, `reset`, `undo`, `redo`, the time and persistence functions, `shareLink()` and
`loadFromLocation()`.

## Checks (tests under `tests/state/`, with a fake sim client)

- Edit, undo, redo sequences restore exported scenes exactly; a coalesced drag is one entry.
- Share link round trip for every first-version scenario; a truncated, oversized or hostile
  fragment is refused or repaired without throwing; the link of the solar-system scene is under
  4 kB.
- `targetTime` advances by warp times frame time, stops when paused, steps once on request, and
  clamps a long frame (a background tab) to a tenth of a second of wall time.
- Preferences survive a reload; a corrupt stored value falls back to defaults.
- Automatic unit choice over a table of magnitudes.
- `npm run check:task -- T13` passes.

## Progress

- [ ] Signals and `AppServices`
- [ ] Edits with undo and redo
- [ ] Time controls
- [ ] Units formatting
- [ ] Persistence, scene files, share links
- [ ] Scenario open and reset

## Decision log

- 2026-12-04. Undo stores whole exported scenes: a scene is a few kilobytes, and restoring one
  cannot leave the worker and the store disagreeing.
