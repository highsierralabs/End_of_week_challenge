---
id: T13
title: State, the store, undo, persistence, share links
status: done
milestone: first-version
owner: builder agent (Claude Fable 5.2)
owns:
  - src/state/
  - tests/state/
depends: [T00]
updated: 2026-12-05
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

## As built (2026-12-04)

Files in `src/state/`: `index.ts` (`createStore`, the names other plans import), `store.ts`
(`buildStore`, the `Store` type), `history.ts`, `time.ts`, `units.ts`, `share.ts`, `persist.ts`,
`files.ts`, `types.ts`. Where this differs from the Approach above, this section is right.

- `createStore(client, options?)` takes anything shaped like `SimClientLike` (`types.ts`):
  `send`, `snapshot`, `onEvent`, `exportScene`. T08's client must satisfy it, and its
  `exportScene` must answer with the world as it was when called, before any command sent later.
- `Store` is `StoreServices` plus: signals `loaded`, `scenario`, `history` (labels and counts for
  the undo and redo buttons), `tier`, `sound`; `setTier`, `setSound`, `setGw`; `play`, `pause`,
  `nudgeWarp(1 | -1)`, `targetTime(frameDt)`; `unitFor`, `parse`; `open(scenarioDef)`,
  `load(scene, reason)` (returns the validator's answer), `renameScene`; `onLoad(fn)` and
  `setCameraSource(fn)`; `shareLink()`, `loadFromLocation()`, `saveSceneFile()`,
  `openSceneFile(file)`; `lastSession()`, `loadLastSession()`, `saveSession()`; `settled()`,
  `dispose()`.
- **The camera.** The store has none. The shell calls `onLoad((scene, reason) => ...)` and applies
  `scene.camera` for every reason but `'undo'` and `'redo'`, and calls `setCameraSource` so that
  exported scenes (links, files, the session) carry the pose and the focus.
- **Each frame** the shell calls `targetTime(frameDt)` once and uses the answer as `until`.
- **Boot order** for the shell: `await loadFromLocation()` (null means no link in the address;
  `ok: false` means a bad one, with a reason to show); else `loadLastSession()`; else
  `openScenario(default)`. Call `saveSession()` when the page is hidden.
- `format` reads the unit preference as a signal, so a component that shows a formatted number
  redraws when the preference changes. `parse` is not in the contract: a panel that needs it
  must be handed the `Store`, or ask for a contract change.

## Progress

- [x] Signals and `StoreServices`
- [x] Edits with undo and redo
- [x] Time controls
- [x] Units formatting
- [x] Persistence, scene files, share links
- [x] Scenario open and reset
- [x] Checks: 155 tests in `tests/state/`; `npm run check:task -- T13` passes (2026-12-04)
- [x] Browser-only parts tried once in Chromium on the dev server (link, storage, download)

## Revisions

### Rev 2 (2026-12-04): batches (contract change CCR-7)

`EditCommand` gained `{ type: 'batch'; edits }`: several edits applied in order as one step.
Asked for by the orchestrator for T20's throw tool, which sends "Throw shower".

- `store.edit(label, { type: 'batch', edits })` is one history entry under `label`. The batch
  goes to the worker whole, as one command, after one export; undo loads the scene from before
  all of it, redo the scene from after all of it. Nothing in the store changed for this: an
  entry was already a whole scene. `history.ts` changed only in what it coalesces.
- A batch made only of `editBody` edits coalesces like a drag, keyed by the bodies it edits in
  order (a group being dragged). A batch that adds or removes a body never coalesces.
- A batch with no edits in it, at any depth, is not sent and makes no entry.
- The stand-in client in `tests/state/fake-client.ts` applies a batch in order, nested ones
  too, as one revision.
- Checks: 6 new tests (5 in `history.test.ts`, 1 in `store.test.ts`); 161 tests in all;
  `npm run check:task -- T13` passes. Not run against T08's worker, which is being written.

### Rev 3 (2026-12-05): export taken at the call

`exportScene` reads the name, the view, the observer and the shell's camera when it is called,
not when the worker answers. A load in between gave a scene named "A black hole" with TON 618's
bodies. New test in `tests/state/store.test.ts`.

### Rev 4 (2026-12-05): scenarios behind a light index (polish unit)

- `scenario-source.ts` (new): `ScenarioEntry` (a `ScenarioDef` without `blurb` and `build`),
  `ScenarioSource` (`index`, `loaded(id)`, `load(id)`), `eagerScenarioSource(defs)`,
  `lazyScenarioSource(indexByFile, loadersByFile)` (one load per file, a failed one may be tried
  again, a file that no longer exports an indexed id is an error naming the file) and `entryOf`.
- `StoreOptions.scenarios` takes a list (as before) or a source. The store adds
  `scenarioIndex` and `loadScenario(id)`. `openScenario(id)` opens at once when the file is in;
  otherwise when it arrives, unless another scene was loaded or another scenario asked for
  meanwhile (the later wish wins).
- Not done here, needs others: `createStore`'s default is still the eager registry list, and the
  app's boot (T14) imports `src/registry/scenarios.ts` itself for ids and `needs`. The first
  load drops the scenarios only when (1) T00's manifest carries a scenario index and `lazy.ts`
  a non-eager glob of the scenario files, (2) `src/state/index.ts` builds
  `lazyScenarioSource` from them, and (3) boot reads `store.scenarioIndex` instead of the eager
  list. The first visit opens TON 618, whose file (`src/scenarios/scenarios.ts`, the 24 known
  holes) must load before the first picture in any case; a link or a last session would not.
- Checks: `tests/state/scenario-source.test.ts` (5 tests). `npm run check:task -- T13`: PASS.
### Rev 5 (2026-12-05): the clock after the warp is lowered (T22 Rev 5's agent, review finding 3)

- An advance asked at a high warp and answered after the warp was lowered left the world ahead of
  the clock's target (lowering the warp shrinks the target to the reached time plus a tenth of a
  second at the new warp, by design), and every later request (target plus a frame at 1e-6) was
  behind the world: the worker answered "paused" for good. Seen in the app with
  `tde-star-torn-apart`, warp 1e5 lowered to 1e-6, with or without gas.
- `createClock` remembers the latest time it asked for since the last load (`asked`). A reached
  time above the target and at most `asked` is where counting goes on from; one above `asked` is a
  stale snapshot and is still not followed (the undo and load tests are unchanged and pass).
- Test: `tests/state/time.test.ts`, "keeps moving after the warp is lowered while an advance asked at
  the old warp is still on its way": before 0 s in 600 frames, after 1e-5 s. `npm run check:task --
  T13`: PASS.

### Rev 6 (2026-12-05): the warp follows the scene (visitor QA)

A star thrown at a 10 solar-mass hole at the scene's 1 ms per second reached its closest approach
minutes later, and after a hole's mass went to 4e6 the clock stayed at 1 ms per second with the disk
frozen.

- `warp-advice.ts` (new, pure): `warpForApproach(waitS, warp)` gives the rung of the 1, 2, 5 ladder
  (`nearestRung`) nearest a 15 s wait, to apply when the wait would pass 30 s and only to offer when it
  would be under 2 s; `holeTimeScaleS(mass, spin)` is the prograde ISCO period (Bardeen, Press and
  Teukolsky 1972, eqs 2.16 and 2.21, through T02's `iscoRadius` and `circularOmega`); `rescaleFactor`
  is the change when it is ten times or more; `WarpAdvice`, `ApproachAdvisor`, `approachAdvisorOf`.
- The store: `warpAdvice` signal, `adviseApproach(waitS, name)`, `acceptWarpAdvice`, `undoWarpAdvice`
  (back to the warp before the advice), `dismissWarpAdvice`, `setWarpOffersOnly` (the shell sets it
  while a guided panel is up: advice is then offered, never applied). `setWarp`, `nudgeWarp` and every
  load clear the advice.
- Each snapshot, the heaviest hole's time scale is watched; once it has held for 400 ms (a slider drag
  is many small steps) and differs from the settled one by ten times or more for the same hole, the
  warp is multiplied by the factor, with advice of kind `mass`. Loads reset the watch; undo and redo do
  not, so undoing the mass edit brings the warp back.
- Checks: `tests/state/warp-advice.test.ts` (10 tests: the ladder, the throw rule, the ISCO period
  against 2 pi 6^(3/2) M and 4 pi M at a = M, the store's apply, offer, undo, drag and load cases).
  `npm run check:task -- T13`: PASS (9 files, 178 tests). In the app (T14 Rev 9): 4e6 gave 1 second =
  6.7 minutes from 1 ms, Undo gave 1 ms back.

Decision log of Rev 6:

- 2026-12-05 (Rev 6). The time scale is the ISCO period, not M alone: it is what a disk's inner edge does, and it is proportional to M at a fixed spin, so a mass edit scales the warp by the mass ratio while a spin edit (at most about six times) never triggers it.
- 2026-12-05 (Rev 6). Too slow is applied, too fast only offered: nothing visible happening is the defect the visitor met; a quick approach is a choice some visitors make.
- 2026-12-05 (Rev 6). A rescale is exactly proportional (not rounded to a rung), so the disk turns at the same apparent speed as before the edit.
- 2026-12-05 (Rev 6). The store, not the shell, watches the mass: it already reads every snapshot and owns the warp; the shell only shows the advice and says when a guide is up.

### Rev 7 (2026-12-05): an exact tenfold mass edit (final independent review, finding 5)

A hole edited from 10 to 100 solar masses gave a time-scale ratio of 9.999999999999998 and no
warp advice. `rescaleFactor` now counts a ratio within a relative 1e-9 of RESCALE_FACTOR (either
way) as reaching it (`RESCALE_TOLERANCE`). Tests (`tests/state/warp-advice.test.ts`, 2, seen
failing first): the ratio of the 100 and 10 solar-mass time scales both ways, a hair under ten and
over a tenth, still nothing at 9.99; the store following 10 to 100 and back (warp 1e-3 to 1e-2 and
back). `npm run check:task -- T13`: 179 of 180 passed; the one failure is
`tests/state/share.registry.test.ts` (a `-0` against `0` in a scenario's camera offset), from an
uncommitted edit of `src/scenarios/known.ts` (T10) in progress at the time, not this change.

### Rev 8 (2026-12-05): a share link opens at the speed it was shared at (visitor QA 3)

- [x] M87* shared at 5.8 days a second reopened at real time: the warp and pause are not in the
  `Scene` contract (frozen), and a fresh page starts at its stored warp. The link's own wrapper now
  carries them: key `z: [warp, paused ? 1 : 0]` beside the scene's keys (`packScene(scene, time?)`,
  `encodeShare`, `makeShareLink(scene, href, time?)`), read by `unpackTime` (a positive finite warp,
  else nothing) into `SceneRead.time` (`ShareTime`, types.ts). `store.shareLink` passes the time
  bar's state; `loadFromLocation` applies it after loading. A link made before has no `z` and opens
  as before. Tests: round trip, hostile values, store round trip at 5e5 paused.
- [x] In the production build: M87* shared, the link opened in a fresh browser at warp 500,000
  (5.8 days a second), not paused (`shots/qa3fix/after-link-opened.png`).

## Decision log

- 2026-12-04. Undo stores whole exported scenes: a scene is a few kilobytes, and restoring one
  cannot leave the worker and the store disagreeing.
- 2026-12-04. The client type is written in `src/state/types.ts`, not imported from the worker's
  folder: T08 is a later wave, and the store must build and be tested without it.
- 2026-12-04. `edit` asks for the export and then sends the edit, both at once; the entry is
  filled in when the answer comes. An undo that finds its entry still empty waits, and edits and
  loads asked for meanwhile wait behind it in one queue, or a late undo would overwrite them.
- 2026-12-04. A drag is: `editBody` commands for the same body under the same label, each within
  800 ms of the one before, with no undo, redo or load between. Adding and removing never
  coalesce: two quick "add" clicks must be two undo steps. History keeps 100 entries.
- 2026-12-04. The frame clock counts by itself and uses the snapshot's time only as a ceiling
  (the floor is the time of the scene last loaded). A snapshot that left the worker before an
  undo carries a later time; raising the target to it would undo the undo's return in time.
- 2026-12-04. The target never leads the newest snapshot by more than a tenth of a wall second
  of warp, so a worker that cannot keep up builds no debt and pause or a lower warp acts at once.
- 2026-12-04. `stepOnce` pauses and asks for 1/60 s of wall time at the current warp. The warp
  ladder is 1, 2, 5 per decade (45 steps from 1e-6 to 1e9); a scenario's own warp may sit
  between rungs and the next nudge moves it to one.
- 2026-12-04. Automatic units: length m, km (from 1 km), au (from 0.01 au), light years (from
  0.1); time ms to years by "at least 1 of the unit"; mass kg, Earth (from 0.01), Jupiter (from
  0.5), solar (from 0.01); speed m/s, km/s (from 1), c (from 0.01). A length between 0.01 and
  1000 gravitational radii of the reference hole (`GEODESIC_RANGE_M`, the range in which the
  dynamics treat it as near the hole) reads in "rg". The reference hole is `rgHole`, else the
  heaviest.
- 2026-12-04. The store has its own `formatNumber` and `parseNumber` rather than the kit's: T12
  is being written in parallel and T13 depends only on T00. `createStore` takes a
  `formatNumber` option so the shell can pass the kit's and have one formatter on screen.
- 2026-12-04. Link format: short keys, one letter per body kind (not an index into the
  contract's list), the on-off view settings as one bitmask in a fixed order that may only be
  appended to, everything equal to its default left out, numbers at full precision so a link is
  exact. Measured: an 11-body solar-system stand-in is 1,488 characters, 41 bodies 4,010, the
  64 massive bodies a scene may hold 6,194; only a swarm of probes passes 8,000.
- 2026-12-04. A link's text is refused above 200,000 characters and its inflated JSON above
  2 MB; a scene file above 2 MB. The 8,000-character warning is `ShareLink.tooLong`.
- 2026-12-04. Storage key `ergosphere.v1` holds units, tier, sound, warp, the last scene and its
  scenario id, written 500 ms after the last change. The scene is exported from the worker at
  write time; preferences changed before any scene is loaded do not overwrite the stored scene.
- 2026-12-04. `exportScene` passes the worker's bodies on untouched and adds the name, view,
  observer and camera. It does not run the validator over them: the validator slows anything
  at or above 0.999 c, and an export must be the world as it is.
- 2026-12-04. Only `index.ts` imports the scenario registry; `store.ts` takes scenarios as an
  argument, so the store's tests do not load every scenario file in the tree.
- 2026-12-04. A `load` passed to `send` is routed through `loadScene`, so the store's record of
  what is loaded cannot be bypassed.
- 2026-12-04 (Rev 2). An empty batch is dropped in the store rather than sent: an undo step
  that undoes nothing would only puzzle, and it would discard what could still be redone.
- 2026-12-04 (Rev 2). Redo of a batch loads the scene exported after it rather than sending
  the batch again: the same rule as every other edit, and exact even if bodies moved meanwhile.
- 2026-12-05 (Rev 3). The camera source is read at the call too: the worker answers in order, so the bodies it exports are the ones the camera was looking at then.
- 2026-12-05 (Rev 4). Scenarios behind a light index (`ScenarioSource`): `openScenario` opens at once when the file is in, otherwise when it arrives, unless another load or open came first; the index keeps everything but the blurb and `build`. The default of `createStore` stays the eager registry list until T00's manifest carries a scenario index and T14's boot reads `store.scenarioIndex`.
- 2026-12-05 (Rev 7). The tenfold rule compares with a relative tolerance of 1e-9, far above rounding and far below any change a visitor would call short of ten.
- 2026-12-05 (Rev 8). Warp and pause ride in the link's wrapper key `z`, not in the scene (the contract is frozen); only links read them, not scene files or the session.
