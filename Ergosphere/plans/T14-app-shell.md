---
id: T14
title: App shell
status: done
milestone: first-version
owner: T14 builder (Claude Code agent)
owns:
  - src/app/
  - index.html
  - src/ui/shell/
  - tests/app/
  - tests/ui/shell/
  - public/favicon.svg
depends: [T00, T06, T08, T11, T12, T13]
updated: 2026-12-05
---

# T14 App shell

## Goal

The page: boot, the canvas, the frame loop that ties worker, camera and pipeline together, the
layout that hosts the registered panels, the time bar, and the test hook. It replaces the
scaffold's placeholder `src/app/main.ts` and `index.html`.

## Approach

- **Boot** (`src/app/main.tsx`): create the graphics kit; if there is no WebGL2 or no float
  target at all, show a plain explanation and set `window.ergosphere.error`. Otherwise pick
  the tier, start the sim client, create the store, camera and pipeline, compile shaders behind
  a progress line, load the scene from the URL fragment or the last session or the default
  (Sagittarius A*), and set `window.ergosphere.ready`.
- **Frame loop** (`loop.ts`): on each animation frame: read input; `advance` the worker to the
  store's target time (one in flight at most); take the newest snapshot; update the camera;
  `pipeline.render`. Pause the loop when the tab is hidden. Report frame statistics.
- **Layout** (`src/ui/shell/`): full-window canvas; panels from `src/registry/panels.ts` docked
  left and right with a rail of icon tabs to show and hide each; the time bar along the
  bottom; a top bar with the scene's name, the catalog button, undo, redo, share, sound,
  settings and help. Below 900 px: one panel at a time as a bottom sheet over the canvas, the
  rail becomes a bottom tab bar, the time bar stays in reach. The canvas keeps the whole
  window; panels float over it.
- **Time bar**: pause and play, single step, warp down and up with the value shown as
  "1 second = 3.2 days", the achieved warp and its limiter when they differ, simulation time
  elapsed (and a calendar date when the scene has an epoch), Reset.
- **Settings**: quality tier (auto or chosen), units per dimension, bloom, exposure trim, true
  colour, reduced motion, the debug HUD.
- **Selection and labels**: click a body on the canvas to select it (using T11's `project` to
  find the nearest drawn body); a label and a ring follow the selection; double-click focuses
  the camera on it.
- **Keyboard**: space plays and pauses unless a control has focus; comma and period change
  warp; F focuses the selection; Escape closes the top sheet; `?` shows the shortcut list.
- **Errors**: a layer or system disabled by the pipeline or the worker shows one dismissible
  notice naming it; an uncaught error shows a recoverable message with Reset.
- **Test hook** (`hook.ts`): implements `ErgosphereHook` from the contracts.
- **First-visit hint**: three short lines on how to look around, dismissed by any input.
- `index.html`: keep the relative URLs, the no-script note and the boot background.

## Interfaces

`window.ergosphere`; nothing else is imported from the shell by other plans.

## As built (2026-12-04)

Where this differs from the Approach above, this section is right.

Files in `src/app/`: `main.tsx` (entry: canvas, hook, boot line), `boot.ts` (the wiring, in the
order plans T05, T06, T08, T11 and T13 ask for), `loop.ts` (`createLoop`, `runLoop`), `hook.ts`,
`context.ts` (`ShellContext`, for `src/ui/shell` alone), and the pure parts `keys.ts`,
`timeText.ts`, `pick.ts`, `events.ts`, `firstView.ts`, `prefs.ts`, plus `labels.ts` (the names
over the picture). In `src/ui/shell/`: `layout.ts` (the reducer), `Shell.tsx`, `TopBar.tsx`,
`TimeBar.tsx`, `Dialogs.tsx`, `shell.css`.

- **The first scene** is `known-ton-618`, not Sagittarius A* (the orchestrator asked for the
  best first view; see the Decision log). A link in the address wins, then the last session,
  then that scenario.
- **Services.** `AppServices` is the store, spread, plus `camera` (T11's controller),
  `openNote` (`requestNote`, then the panel `notes`), `caption` (a polite live line above the
  time bar, gone after 7 s) and `has`. `has(id)` is true for the id of any worker system,
  panel, tool, render layer or camera rig in the build.
- **Panels.** Every `PanelDef` is wrapped in the kit's `Panel` and in an error boundary. Docks
  `left` and `right` get a rail of tabs at the window's edge; `bottom` panels sit over the time
  bar with their tabs under it; `modal` panels open in the kit's `Dialog`. Below 900 px every
  docked panel is a tab of one bar and opens as a sheet above the time bar.
- **Tools.** Every `ToolDef` gets a button (top bar; on a phone, floating above the time bar).
  The shell calls `create(app)`, hands the tool to `camera.setTool`, shows `palette` in a
  `Panel` (a low folding sheet on a phone), and puts the tool down with `cancel()` and
  `dispose()` on Escape, on its close button, or when another tool is taken up. The canvas has
  the class `eg-view--tool` while a tool is in hand.
- **Rigs.** The camera switch lists `camera.rigList()`, so the ship's rig appears when it exists.
- **Keys**: space (only when no control has the focus), N step, comma and period warp, F focus
  the selection, Ctrl Z and Ctrl Shift Z or Ctrl Y, Escape (tool, then dialog, then sheet), `?`.
  None fires in a text field, a select box or a number field. V and I stayed the camera's until
  Rev 2, which gives them to the shell.
- **Stored by the shell** under `ergosphere.shell.v1`: first visit, hint seen, reduced motion,
  debug display, which panels were open. Everything else is the store's.
- **The page address** `?tier=phone|laptop|desktop|ultra` forces the quality tier (for tests);
  the settings then show the choice as fixed.
- **`window.ergosphere`**: `ready` once a frame of the first scene is drawn; `error` with a
  sentence when the app cannot run; `state()`, `load`, `send`, `exportScene`, `selfTest`
  (pipeline, post and Kerr; Rev 2 adds disk and sph), `capture`, and `probe` with the names
  listed at the top of `src/app/hook.ts`: `stats`, `loop`, `time`, `diag`, `pose`, `lookAt`,
  `anchors`, `layout`, `lensDebug`, `fluid`, `features`, `settle`, `frames`, `tier`.
- **Not built**, and why: the sound button (there is no sound yet: plan T28 adds it with its
  host); the calendar date in the time bar (`Scene` has no epoch field); the label's own ring
  (plan T16's overlay layer draws the selection ring; the shell draws only the name).

Measured on the development machine, 2026-12-04, production build served under `/ergosphere/`
(`node scripts/serve.mjs 5286`), GPU Chromium through Playwright, scratch scripts in `shots/`:

| Check | Result |
|---|---|
| `npm run check:task -- T14` | PASS: typecheck 0 errors, lint clean, 90 tests in 6 files |
| `npm run build` | passes; `dist/index.html` and the bundles load only relative URLs. Main script 737 kB (267 kB gzipped) with every plan's work of that hour in it, styles 51 kB (9 kB), worker 74 kB, a shared chunk 17 kB (7 kB), star file 116 kB (93 kB): about 376 kB gzipped to the first frame, against the 500 kB of section 7 |
| `npm run smoke` (the scaffold's ten boot checks) | PASS |
| Browser checks at 1440 by 900 and 412 by 915 (`shots/t14-check.mjs`) | 60 of 60 pass |
| Failure and edge paths (`shots/t14-edges.mjs`) | 24 of 24 pass: no WebGL2, a bad link, an uncaught error, a lost and restored context, a window made narrow and wide again, the shader self-tests, no worker, reduced motion, the software renderer |
| Boot to the first frame, 1440 by 900 | 6.6 s the first time (shaders and star map), 3.1 s on a warm cache |
| Boot, 412 by 915 with touch | 3.0 s, tier `phone` |
| Tier forced to `phone` at 1440 by 900, camera dragged for a second | 165 frames per second (the display's rate), lens target 720 by 450, 0.6 ms of GPU per frame; the target of section 7 is 30 |
| Software renderer (SwiftShader), tier `phone` | boots, no layer off, about 8 frames per second |
| Shader self-tests through the hook | pipeline, post and Kerr all pass; Kerr worst error 3.3e-4 against a tolerance of 2e-3 |
| A share link of the solar system | 1,646 characters; opens the same scene in a new page |

Not done: a real phone, Firefox, Safari. The frame-rate check is on a desktop GPU only, as the
Checks below say.

## Rev 2 (2026-12-04)

Asked for by T17, T19, T20, T21, T22, T29 and T30 through the orchestrator; taken over part way
from a builder stopped by a usage limit.

- **Throw tool (T20).** `setToolOverlayHost(canvas)` once at boot. The one `app` object goes to
  `ToolDef.create` and, through `ShellContext.app`, to `ToolDef.palette`.
- **Hook.** Probe `lensDebug` (args a view name of T04's lens pass, or anything else for off;
  answers the view in force) and probe `fluid` (whether the gas sets the pace, its time, its
  statistics). `selfTest` adds T03's disk and blackbody test, put together from the header of
  `src/physics/disk/selftest.ts`, named `disk and blackbody (...)`, with tolerance 1 because its
  verdict is already a multiple of each output's allowance; and T21's `runSphSelfTest`, named
  `sph kernel (...)`.
- **V and I are the shell's.** The camera is made with `shortcuts: false`; `keys.ts` maps V to
  `next-rig` and I to `toggle-inside`. `src/app/rigs.ts` decides: the ship's rig is offered only
  while the scene has a piloted probe. V goes orbit, fly, orbit without one and orbit, fly, ship
  with one; the switch shows Ship but disabled; a scene loaded without a ship while the ship's
  rig is live puts the camera back on orbit. I says in the caption which way it went.
- **The gas (T22).** `createFluid` and `createTdeDriver` after the post controls; `tde.reset()` on
  every load; the loop's `targetTime` steps the gas and, while gas exists, asks the worker for no
  more than the gas reached. The time bar shows the limiter `fluid` while that holds (the
  worker cannot know). The driver's notices are toasts, read every twelfth frame.
- **CCR-8.** `AppServices.openPanel(id)` and `closePanel(id)`; an id the build lacks does nothing.
- **The tour and the missions (T29, T30).** `src/app/guides.ts`: a top-bar button per guided
  panel the build has (`tour`, then `missions`), and an offer "Take the tour" once the hint is
  gone, until it is answered either way; the answer is kept in the shell's preferences
  (`tourOffered`). No such panel exists yet, so neither has been seen in a browser.
- **The gas's picture (T23).** `linkGas(fluid)` right after the fluid is made.

Measured 2026-12-04, production build under `/ergosphere/` on port 5286, GPU Chromium:
`check:task -- T14` PASS (104 tests in 8 files); `shots/t14-check.mjs` 61 of 61; `shots/t14-edges.mjs`
PASS; every self-test through the hook passes (disk worst 0.10 of its allowance over 256 cases,
sph 7.7e-7 against 1e-4 over 768); `probe('lensDebug', 'grid')` answers `grid`; V without a ship
left the picture lit at every press (before the fix, V twice gave 0 lit texels of 16,000 in
TON 618). A scene with a star torn into gas was not available to try the gas path end to end.

## Checks

- Node (`tests/app/`, `tests/ui/shell/`): the loop's ordering with fakes (never two `advance`
  in flight; a late snapshot is not drawn twice); layout reducer for both widths; shortcut
  handling does not fire inside a text field.
- In the browser on the development machine at 1440 by 900 and 412 by 915, production build
  served under a subfolder: boots to Sagittarius A* in under 5 seconds on a warm cache;
  panels open and close; time bar works; a click selects a planet in the solar-system scene;
  no page error; nothing overflows; every control has an accessible name.
- With the tier forced to `phone`, the frame rate target of architecture §7 is met on the
  development machine (a necessary check, not a sufficient one: real phones are T31's).
- `npm run build` output has no absolute URL.
- `npm run check:task -- T14` passes.

## Progress

- [x] Boot and failure paths
- [x] Frame loop
- [x] Layout at both widths, panel hosting
- [x] Time bar
- [x] Settings
- [x] Selection, labels, keyboard
- [x] Test hook
- [x] Browser checks at both sizes

## Rev 3 (2026-12-05): integration and polish

Cross-cutting fixes collected from many builders' reports (the orchestrator's integration unit).

- **Loop stall.** `createLoop` takes `answersCounted` and `answered()`; the boot calls it for every
  snapshot the client receives. Before, a new newest snapshot at a frame counted as one answer,
  so an advance's and a load's answer arriving between two frames left the loop waiting STALL_S
  (3 s, 180 frames) for one it already had.
- **Camera after a load.** Until the new scene's first snapshot arrives the camera is not moved
  against the old one (`answersBeforeScene`; the old frame is drawn with the camera as it was,
  for at most 240 frames). GW150914 opened after TON 618 was placed at about 1.28e11; now 2,524,
  the scenario's own distance.
- **Touch, manifest, sound.** `TouchControls` (T31) mounted first in the foot; the web manifest
  and the apple-touch-icon linked in `index.html`; T28's sound made after the boot (dynamic import,
  its pitch shift handed to the wave panel's `sound-link`) and its `SoundButton` in the top bar on
  a wide window (a phone has the Sound tab, and the bar had no room: the scene's name was gone).
- **Narrow layout.** `NARROW_QUERY` = `(max-width: 899px), (pointer: coarse) and (max-height:
  500px)` in `layout.ts`, the boot and the CSS: a phone held sideways (915 by 412) gets the narrow
  layout. The catalog opens on a first visit on a fine pointer only.
- **Sheets fold.** Each narrow sheet, and a bottom panel on a wide window, folds to its title bar;
  a folded sheet sits in the foot's flow, above the bars and below the camera switch and touch
  controls. The ship's sheet went from 659 px of 915 to 54 px folded.
- **Bottom dock.** A bottom panel is marked `dock="bottom"` at every width and takes the pointer
  back (`.eg-bottom > .ek-panel`), at most 76rem wide and 32dvh tall. Waves at 1440 by 900: 234 px
  tall (was about 430), the side panel 476 px (was about 270).
- **Time bar.** T31's wrap of the rate text on a phone: no overlap with "+" at 412 px.
- **Hook.** `selfTest` adds T22's fluid rows (`fluid: <quantity>`); `diag` adds
  `radiatedMomentum` and `momentumWithRadiated`; new probes `extra`, `view`, `observer` for the
  smoke checks.
- **First view.** On a first visit TON 618 opens 80 degrees from the spin axis at 72 M, with the
  spin pointing down in the picture so the disk's approaching side is on the right (`firstViewPose`).

## Rev 4 (2026-12-05): visitor QA on phones

- **A scene opened from a sheet closes it** (narrow layout). `AppServices.openScenario` and
  `loadScene` close the sheet that is up (`sheetClearedByScene` in `src/app/guides.ts`), unless
  it is a guided panel (tour, missions). Before, opening Sagittarius A* from the catalog on a
  phone left the sheet over about 85 percent of the picture (all of it sideways) and no drag or
  pinch reached the camera.
- **A sheet never covers the top bar.** The shell sets `--sheet-max` on the root to the lesser
  of the kit's 72dvh and the room between the top bar's foot and the bars (915 by 412: the
  sheet now starts at the top bar's foot, 62 px, where it covered it).
- **The scene's name has a row of its own** below 600 px, wrapping to two lines before it is
  cut ("TO..." for TON 618 before); the full name is the heading's text and title.
- **The tour's offer is made once, ever.** It is recorded as made when it shows, and stays up
  until answered or until another scene opens (it came back in every scene).
- **The camera's notice** (`camera.notice`, src/camera) is said through the caption.
- Checks: `npm run check:task -- T14` PASS (8 files, 112 tests; three new for
  `sheetClearedByScene`). Verified in the production build (`npm run build -- --outDir shots/qa3/dist`, served on port 5314 with `ERGOSPHERE_DIST=shots/qa3/dist node scripts/serve.mjs 5314`; the script ignores a folder argument), Chromium with touch at 412 by 915 and 915 by 412
  (`shots/qa3/phone.mjs`): after Open on Sagittarius A* the sheet is gone (`layout.sheet`
  null), a one-finger drag turned the camera and a pinch moved it from 4.1e8 to 1.2e8 (portrait)
  and 1.7e8 to 5.5e7 (landscape); title "TON 618" 60 px wide, not cut; the offer seen once, not
  after the next two scenes; no page error. Screenshots `shots/qa3/qa3-phone-after-*.png` and
  `before-16-*.png` looked at.
- Reported, not done: stars on the phone tier are smudges because the lens pass samples the sky
  cube at the lens target's scale (0.5 here) and the picture is upscaled (T04/T06, see the
  orchestrator report).

## Rev 5 (2026-12-05): the first load (backlog D6)

With T00 Rev 2 (the lazy registry). Goal: the first picture under the 500 kB of architecture
section 7, and sooner.

- **Panels and tools** come from `registry` (`src/registry/lazy.ts`): tabs, tool buttons, `has`
  and the first layout from the manifest; each component and tool from `src/ui/shell/lazy.tsx`
  (`lazyPanelDef`, `lazyToolDef`). A panel shows "Loading" until its code is in, and "could not
  be loaded" with Try again on a failure. `setTool` loads a tool first and takes it up when it
  arrives, if it is still the one asked for. `has` also takes the rigs from `camera.rigList()`.
- **Nothing loads before the first picture**: `firstPictureShown()` (main.tsx, after `ready`)
  opens the gate, or 20 s pass. The catalog open on a first visit fills in just after.
- **After the first picture**: the touch controls and the sound button (`lazyView`), the sound
  controller, the gas (`src/sph`, by dynamic import; before the first picture only when the
  first scene has a star or a cloud, so the worker hears of the fluid before a star can pass its
  hole) and the fainter stars (`loadSky(..., { faintUrl: null })`, then `fetchStars` and
  `addStars` on this sky and any sky made after a tier change). The hook's `fluid` probe answers
  `particles: 0, unavailable: 'not loaded yet'` until the gas is in.
- `index.html` preloads `./data/stars.bin`, so the bright stars come while the scripts load.
- Checks: `tests/app/first-load.test.ts` (no static import of an eager plug-in list, a panel, a
  tool, the touch controls, the sound or `sph/index` from `src/app` or `src/ui/shell`).
  `npm run check` PASS (209 files, 2,402 tests). Build to `shots/load/dist`; smoke on port 5316
  with that build: 126 passed, 0 failed. Dev server on 5316: boots, features as before, the notes
  panel loads on open.

Measured 2026-12-05, production build served gzipped (level 9, as Pages does) under
`/ergosphere/` on port 5316, GPU Chromium, fresh profile each run, median of 3
(`shots/load/measure.mjs`; Fast 3G is DevTools' preset, 1.44 Mbit/s down and 562.5 ms latency,
with a 4x CPU slowdown). Bytes are gzipped bytes of every request finished before `ready`.

| | before | after |
|---|---|---|
| main script | 1,160 kB (415 kB gzipped) | 499 kB (182 kB gzipped); no chunk-size warning |
| bytes before the first picture, fast line | 710 kB (faint stars included) | 449 kB |
| bytes before the first picture, Fast 3G | 596 kB | 449 kB |
| time to first picture, 1440 by 900, fast line | 5.6 s | 5.6 s |
| time to first picture, 1440 by 900, Fast 3G and 4x CPU | 8.8 s | 8.1 s |
| time to first picture, 412 by 915, fast line | 5.3 s | 4.7 s |
| time to first picture, 412 by 915, Fast 3G and 4x CPU | 8.4 s | 8.1 s |

The time on a fast line is the GPU's: a CPU profile of the boot spends about 3 s of the main
thread in the kit's `Target.allocate` while the shaders compile (T01, T06), not in loading.
Reported, not done (other owners' paths): `src/camera/index.ts` imports `rigs` from
`registry/tools.ts` (keeps both tools in the first chunk); `src/render/gas/gas.glsl.ts` imports
`SPH_MAX_POOLS` and `link.ts` types from the `sph/index` barrel (keeps the whole fluid, about
22 kB gzipped, in it); with both changed in a scratch build the first load was about 409 kB.
`loadSky` fetches the faint stars as soon as the bright ones are in, where its comment says
"after the first picture" (T05).

## Decision log

- 2026-12-04. Panels float over a full-window canvas rather than shrinking it: the picture is
  the product, and the lens pass's cost should not change when a panel opens.
- 2026-12-04. The first scene is TON 618, not Sagittarius A* as the Approach says: the
  orchestrator asked for the best first view. Every known hole's opening view was looked at.
  TON 618 has a disk whose accretion rate is published, the catalog's stand-in spin of one
  half, and a view 70 degrees off the axis, so the shadow, the far side of the disk lifted
  over it and the brighter approaching side are all in the first picture. Sagittarius A* opens
  30 degrees off the axis (nearly face on) and GRS 1915+105, the fastest spinner, drew as a
  white glare at its 9,000 K display temperature on that day's lens pass.
- 2026-12-04. On a first visit the catalog is open on a wide window only. On a phone a sheet
  would cover the picture the visitor came for, so nothing is open and the tab bar offers it.
- 2026-12-04. A scenario's camera is composed for a wide picture. When one opens in a tall
  window the camera stands back by 1.5 over the aspect ratio, at most 2.4 times, so a phone
  held upright sees the whole disk. Never applied to a pose a visitor chose (link, file,
  session).
- 2026-12-04. The loop counts the answers it is waiting for: one per `advance` it sends and
  one per `load` (the store's `onLoad` tells it). It sends the next `advance` only at zero, so
  the worker never holds two, and the snapshot of a load is not taken for an advance's. After
  3 s without an answer it asks again, so a lost answer cannot stop time for good.
- 2026-12-04. "A late snapshot is not drawn twice" is read as: work that belongs to a snapshot
  (its events, the names kept for captions) is done once, when it arrives. The picture itself
  is drawn every frame from the newest snapshot, because the camera moves between snapshots.
- 2026-12-04. Space plays and pauses only when nothing, or the picture, has the focus. A
  focused button keeps the space bar (it is how a keyboard presses it); the picture takes the
  focus when pressed (plan T11), which gives space back after a visitor has used a panel.
  Comma, period, F, N and `?` work from a focused button; nothing works from a text field.
- 2026-12-04. Escape on a wide window closes a dialog or puts a tool down but leaves docked
  panels open: they are not in the way there. On a phone it closes the sheet.
- 2026-12-04. Names are placed with plan T16's `labelAnchors`, so a name sits beside the body's
  lensed image, and clicks are tested against the same places. The frame of reference for it
  is worked out with the pipeline's own `chooseFrame`, not read from `pipeline.stats()`, which
  makes a new object on every call. At most 24 names; the selected one first, then holes,
  stars, planets, nearest first; a name that would lie on another is left out.
- 2026-12-04. The pipeline's focus (`setFocus`) follows the camera's target, looked at every
  twelfth frame, and falls back to the scene's `focus`. A scene exported for a link or a file
  carries the same value.
- 2026-12-04. Only events nobody else explains get a caption here: capture, collision, escape,
  a system switched off, a refused command. Mergers, disruptions and the ship have features of
  their own that will say more, through `AppServices.caption`.
- 2026-12-04. A layer or system that is switched off, a shader that did not compile and a
  star map that did not load are each one toast that stays until dismissed. An uncaught error
  is a banner with Reset; three failed frames in a row stop the picture and offer "Try again".
- 2026-12-04. Only a missing WebGL2 context stops the boot. Without float targets the kit
  falls back to 8-bit ones (plan T01), so the app runs and the settings show the kit's notes.
- 2026-12-04. The settings button uses the kit's `more` icon: its `settings` icon is already
  the editor panel's (plan T15), and two buttons with one icon would be told apart only by
  their tooltips.
- 2026-12-04. `src/registry/systems.ts` is imported on the main thread, only for the ids `has`
  answers for. It brings the systems' code into the main bundle; they are pure and small today.
  If that grows, the ids should come from the worker instead.
- 2026-12-04. The Kerr self-test is loaded with a dynamic import, so its tables are not in the
  first load. The disk's self-test (plan T03) has no `run` function that takes the kit, so the
  hook's `selfTest` leaves it out until one exists. (Superseded by Rev 2: assembled here.)
- 2026-12-04 (Rev 2). The "V-key failure": with T19's ship rig registered, V moved orbit, fly,
  ship, and the ship's rig with no ship drew nothing (0 lit texels). The camera cannot know when
  a rig has something to show, so the shell takes V and I (`shortcuts: false`) and passes over
  the ship's rig without a piloted probe. T19 has since made its rig keep the incoming pose; the
  gate stays, because a view from a ship that is not there explains nothing.
- 2026-12-04 (Rev 2). V and I work from a focused button as F and N do, and never in a text
  field. The camera's own key reader ignored them from a button; nothing is lost by allowing it.
- 2026-12-04 (Rev 2). The help lists V with the app's keys ("orbit, fly, and the ship when there
  is one") and drops T11's V row, whose text named only two rigs. T11's I row still fits.
- 2026-12-04 (Rev 2). The disk's self-test module is imported statically: T03's index already
  puts it in the first load, so a dynamic import split nothing and drew a build warning.
- 2026-12-04 (Rev 2). The tour's offer waits until the first-visit hint is gone, so a first
  visit never has two boxes over the picture, and it stays until answered: a visitor who
  ignores it sees it again next time; one who answers never does.
- 2026-12-05 (Rev 3). Answers are counted by the client's snapshot signal, not per frame: only the client sees every reply.
- 2026-12-05 (Rev 3). The camera is held, not the snapshot dropped, while a load's answer is on its way: the loop still has to draw a frame, and the old scene from the old camera is what was on screen.
- 2026-12-05 (Rev 3). The approaching side cannot be put on the right by azimuth: with the spin up it is on the left from every azimuth and both sides of the disk (measured, left third twice as bright as the right). The first view turns the picture so the spin points down, seen from 10 degrees on the far side of the disk, which looks like the usual view from above.
- 2026-12-05 (Rev 3). The top bar's sound button is left out on a narrow window: the Sound panel's tab is in the tab bar, and with it the scene's name had no room at 412 px.
- 2026-12-05 (Rev 3). A folded narrow sheet leaves the fixed layer for the foot's flow; fixed, it covered the camera switch.
- 2026-12-05 (Rev 4). Close, not fold, the sheet a scene was opened from: the visitor opened it to see the scene, and the tab brings the sheet back in one tap.
- 2026-12-05 (Rev 4). Guided panels keep their sheet when they open scenes: their card is what the scene is opened for.
- 2026-12-05 (Rev 4). The sheet height is capped from measured boxes (top bar, bars) on the root, not in the kit: the kit is T12's and knows nothing of a top bar.
- 2026-12-05 (Rev 4). The tour offer is recorded as made when shown, not when answered: an unanswered offer came back in every scene.
- 2026-12-05 (Rev 5). No panel or tool code loads before the first picture, not even the catalog
  open on a first visit: on a slow line every byte before the picture delays it, and the
  catalog is read after the picture is seen.
- 2026-12-05 (Rev 5). The gas waits for the first picture unless the first scene has a star or a
  cloud: the worker turns no star into gas until a fluid has said it exists, and a star that
  passes its hole first stays a point (src/sim/systems/tde/system.ts).
- 2026-12-05 (Rev 5). The faint stars are fetched by the shell after the first picture with
  T05's own `fetchStars` and `addStars`, not by `loadSky`, which fetched them at once.

## Rev 6 (2026-12-05, orchestrator, for T32)

Boot calls `linkCapture({ canvas, gfx, pipeline, post })` so the photo panel can take tiled
stills, and the shell reads `?embed=1` to show one scene with minimal chrome
(`src/capture/EmbedChrome.tsx`, loaded lazily).

## Rev 7 (2026-12-05): accessibility audit (focus, regions, reflow, labels)

- **Focus that has nowhere to go** (WCAG 2.4.3). `src/ui/shell/focus.ts` (new): a guard watches
  for the element with the focus leaving the page and, only when the body is left holding it,
  puts it on the tab that opened the panel (Close Catalog, Escape on a sheet), the new view's
  first heading in the same panel (a mission opened, Start, the result card, Launch a ship here)
  or the tool's button (Escape with the Throw palette up). The choice is the pure `rescuePlan`.
  Panels carry `data-panel-id` (kit `Panel` `marks`), their tabs `data-panel-tab`, a tool's
  palette `data-tool-id`. Checked in Chromium and Firefox on the built site
  (`shots/a11yfix/v-focus.mjs`): every action of the audit now lands on a named control or heading.
- **Regions** (WCAG 2.4.1). F6 and Shift+F6 walk the top bar, each rail and panel, the middle,
  a sheet, the foot and the picture (`focusRegion`, `REGION_SELECTORS`; `keys.ts` actions
  `next-region`, `prev-region`, also from a text field). Each docked panel starts with a
  "Skip past <title> (F6)" button, shown only while focused. The Help sheet lists F6.
- **Escape** keeps closing only a dialog, a sheet on a narrow window, or a tool: the side panels
  of a wide window are not on top of anything. The Help text now says so.
- **Reflow at 400 percent** (320 by 256, WCAG 1.4.10): below 421 px tall the top bar stays one
  row, the time bar drops its second line, the tab bar shows icons only (names stay as labels)
  and scrolls; below 301 px with a sheet up the time bar steps aside (`.eg-bars[data-sheet]`).
  The Editor sheet's body went from 24 to 140 px; no control is left off screen.
- **Phone tabs**: each bottom tab is at least `--eg-tab-min` (the 40 px hit plus 16) wide and the
  bar scrolls sideways, centred by auto margins; at 412 px no target is under 40 px.
- **Names on the picture** (WCAG 1.4.3): a solid pill of `--c-panel-solid` behind the full text
  colour, 15.5 to 1 measured on TON 618's disk (was 1.69 to 1).
- **Forced colours**: an open panel's tab is a Highlight fill; names on the picture get a border.
- Tests: `tests/ui/shell/focus.test.ts` (new, 11), `tests/app/keys.test.ts` (F6, the Escape text).
  `npm run check:task -- T14`: PASS (10 files, 128 tests).

Decision log of Rev 7:

- 2026-12-05 (Rev 7). The focus guard is one mutation observer on the body, acting only when the remembered element has left the page and the body holds the focus; views that place the focus themselves do it first (layout effects, the tour's own effect), so it never fights them.
- 2026-12-05 (Rev 7). A blur onto nothing (a press on empty panel space) forgets the element, so its later removal does not pull the focus back.
- 2026-12-05 (Rev 7). Escape still leaves the side panels of a wide window alone (the layout tests' rule); the Help text was the defect, and it was changed instead of the behaviour.
- 2026-12-05 (Rev 7). F6 lands on a panel's title (tabindex -1), so a screen reader names the panel; elsewhere on the first control.
- 2026-12-05 (Rev 7). The skip button is the panel's first content, not a link at the top of the page: the long run is inside the catalog, and the first Tab of the page already reaches the picture and the bar.
- 2026-12-05 (Rev 7). Labels keep 4 px padding: `src/app/pick.ts` counts 8 px in a name's width.

## Rev 7 (2026-12-05, orchestrator)

The worker's `notice` events (CCR-5: fallbacks, refused states, planets torn apart) are now
captioned with their own sentence; they were not shown before. `torn` is left to the roche
system's notice, so it is not said twice.

## Rev 8 (2026-12-05): no freeze after the first picture (backlog D4); F6 reaches a sheet

**D4** (with T01 Rev 3, T04 Rev 8, T05 Rev 5, T06 Rev 8, T22 Rev 6; measurements in T04 Rev 8):
- The gas's programs (`Fluid.prepare`) are compiled and their first draws made one per frame when
  the worker first lists a star to become gas (`TdeExtra.resolving`), not for every scene with a
  star: the Sun is one, and preparing on every solar-system scene put 140 to 425 ms hitches in the
  asteroid-belt scene in a trial. Simulated time is held meanwhile (the worker lists the star in
  every snapshot until the gas answers), with the caption "Preparing the gas simulation." The
  fluid's code still loads after the first picture; nothing is compiled then.
- `onLensPreparing` (T04) captions "Preparing the picture for several black holes. It may pause
  for a few seconds." before the several-hole program's first draw.
- The hook's `afterAnswer` (so `load` and `settle`) also waits while the lens is preparing or the
  gas's programs are, then for a fresh answer: scripts read the scene as it is meant to look. Without
  it the smoke's clip of GW150914 caught the lens's stall (0.30 s of video) and the thrown star near
  a hole did not move in 0.8 s (time held). `npm run smoke` on the build: 142 passed, 0 failed;
  `npm run check:task -- T14`: PASS (131 tests).
- The hook's `selfTest` runs T23's `runGasSelfTest` (gas volume weight, 512 cases: passed on the
  development GPU, worst 3.2e-7 against 1e-5).

**F6 and the open sheet** (Codex review): `REGION_SELECTORS` looked for the sheet as a child of
`body`, but the interface is mounted in a box inside `#app` and the expanded sheet is a sibling of
`.eg-shell` there, so F6 skipped it. The open sheet now carries `data-region="sheet"`
(`SHEET_REGION`, set by `DockedPanel` only while narrow and unfolded) and is selected by it. Test:
the real mount hierarchy as a tree of nodes with a small selector matcher
(`tests/ui/shell/focus.test.ts`); in GPU Chromium at the phone size with the catalog open, F6 went
picture > top bar > sheet.

## Rev 10 (2026-12-05): a caption while the swarm prepares (T33 Rev 4)

- The swarm's shared programs are linked and warmed while a scene with a belt or a torn planet
  loads, with one stall of about 0.4 s (T33 Rev 4), and `swarmPreparing(gfx)` says so but calls no
  one. `src/app/preparing.ts`: `preparingCaption(minMs)` (pure: 'show' when the flag rises, 'clear'
  once it has fallen and `SWARM_CAPTION_MIN_MS` 1,500 ms have passed), `SWARM_PREPARING_TEXT`
  "Preparing the particles...". `boot.ts` polls the flag in `afterFrame` and says the text through
  the caption, as the lens's preparing caption does; it clears it only if the caption still holds it.
- Tests: `tests/app/preparing.test.ts` (4).
- In the app (production build `shots/small3/dist`, port 5341, GPU Chromium 1440 by 900,
  `shots/small3/run.mjs swarm roche-jupiter`, the caption's text read every animation frame, stopped
  afterwards): the caption showed from 0.02 s to 1.52 s after the load (62 frames), across the one
  long frame, 500 ms at 1.05 s, and was then cleared; no other caption, no page error.
- `npm run check:task -- T14`: see the report.

Decision log of Rev 10:

- 2026-12-05 (Rev 10). Polled each frame rather than a listener added to the swarm: `engine.ts` is T33's, and the flag is a cheap WeakMap read.
- 2026-12-05 (Rev 10). The caption stays at least 1.5 s: the wait is under a second, and a caption gone as soon as the picture moves again cannot be read.

## Rev 9 (2026-12-05): visitor QA, sheets that leave the picture, labelled tabs, warp advice, Build your own

With T13 Rev 6, T15 Rev 6, T20 Rev 6 and T12 Rev 7. Before: `shots/qa2pass-keep/` (`ph-port-strip.png`,
`ph-land-grid.png`, `thr-own-grid.png`, `build-spin099.png`, `thr-sgr-aim1.png`).

- **Sheets at a small size first.** An open narrow sheet is marked `eg-sheet` with `data-sheet-size`
  `half` or `full`; it opens at `half` and a new title-bar button (kit icons `expand`, `shrink`) makes
  it full size and back. Held upright, `half` is at most `--eg-sheet-half` (46dvh) tall; held sideways
  (`orientation: landscape` inside the narrow query) it is a column `--eg-sheet-side` (min(26rem,
  48vw)) wide at the right, from the top bar's foot (`--sheet-top`, set by `useBarsHeight`) to the
  window's foot, and the foot keeps to its left (`:root[data-eg-sheet="side"] .eg-bottom`). Full size
  is the old sheet.
- **The picture moves into view** (`useSheetFrame`, pure `viewShift` in `layout.ts`): while a sheet is
  at its small size the canvas and `.eg-labels` move by a transform (`--eg-view-dx`, `--eg-view-dy`) so
  the middle of the picture is in the middle of what is left: up above a half sheet, left beside a
  column. The canvas keeps its size (the lens pass costs the same); pointers are measured from its box
  (T11's `input.ts`), the tool overlay and labels follow it. No transition with reduced motion.
- **Tabs.** Each tab keeps its name: under the icon, or beside it at 40 px tall below 421 px of height
  (a phone held sideways showed icons only); icons only below 301 px (the 400 percent zoom case of
  Rev 7). `title` on every tab. `TabBar`: the edge with tabs beyond it fades and carries an arrow button
  ("More panels", "Earlier panels") that scrolls a page; the open sheet's tab is scrolled into view.
- **Distinct icons.** `PANEL_ICONS` in `lazy.tsx` draws Missions with `flag` and Photo and clip with
  `camera` (both, and the Select tool, named `target`); the top bar's missions fallback is `flag`.
- **Warp advice** (`WarpNote` in `TimeBar.tsx`, words in `timeText.ts` `adviceText`, `factorText`):
  inside the measured bars, above the time bar, so a sheet and the toasts keep clear of it; Undo for
  applied advice, Yes and No thanks for an offer; gone after 15 s or any warp the visitor sets. The
  boot tells the store `setWarpOffersOnly(true)` while the tour or the missions panel is open.
- **Build your own** (`isBuildScenario`, `holeToEdit` in `guides.ts`): `app.openScenario` of a
  scenario in the `build` group opens the editor (not on a phone while a guided sheet is up), selects
  the scene's hole when the first snapshot holding it arrives, and asks the editor for its inspector
  (`requestInspector`, T15 Rev 6); any other load withdraws the request.

Checks: `npm run check:task -- T14` PASS (12 files, 141 tests; new `tests/ui/shell/sheet.test.ts`,
`tests/app/build-and-advice.test.ts`). Build `npm run build -- --outDir shots/phone2/dist`, served with
`ERGOSPHERE_DIST=shots/phone2/dist node scripts/serve.mjs 5339`, GPU Chromium (`shots/phone2/qa.mjs`):

| | before | after |
|---|---|---|
| 412 by 915, Catalog open | sheet over about 85 percent | sheet 421 px tall from 381 px; picture moved up 226 px, hole in view; a drag above the sheet turned the camera |
| 412 by 915, full size | | sheet 659 px from 143 px; picture not moved |
| 915 by 412, Catalog open | sheet the full width | column 416 px wide at the right, 354 px tall; picture moved left 208 px; bars 499 px wide; a drag beside it turned the camera |
| tabs, 915 by 412 | icons only, Missions and Photo alike | 12 tabs with names, 40 px tall, arrow "More panels" |
| tabs, 412 by 915 | Sound, Photo, Physics notes off screen, no sign | arrow "More panels" over a faded edge |
| Build your own | catalog closed, editor shut | editor open on the hole's inspector (phone) or the hole selected (1440 by 900) |
| mass 10 to 4e6 | 1 ms per second stayed | 1 second = 6.7 minutes, note with Undo (Undo gave 1 ms back) |
| star thrown at the 10 solar-mass hole, 1440 by 900 | nothing visible for minutes | 1 second = 8.3 minutes, "comes closest in about 12 seconds instead of 70 days" |

No page error, nothing overflows at any of the three sizes. `npm run smoke` (`ERGOSPHERE_DIST=shots/phone2/dist
node scripts/smoke.mjs --port 5339`): 143 passed, 0 failed. Screenshots `shots/phone2/after-*.png` looked at.

Reported, not done: after the throw the gas took over the pace ("Reaching about 720 milliseconds per
second: the gas needs small steps"), so the approach still took longer than the advice said (T22's
pacing). In emulation, the first tap after a touch drag dispatched through the DevTools protocol is
lost, in the build of 18:55 as much as in this one; not seen on a device, cause not found (T11 or
the emulation).

Decision log of Rev 9:

- 2026-12-05 (Rev 9). The picture is moved by a transform rather than drawn with an offset centre: the camera (T11) and the lens pass (T04) have no off-centre projection, and a transform moves the canvas, the names and the tool overlay together while every pointer is measured from the canvas's own box.
- 2026-12-05 (Rev 9). Held sideways the small sheet is a column reaching the window's foot, with the bars beside it, not above the bars: 412 px tall left about 250 px of sheet otherwise.
- 2026-12-05 (Rev 9). A scroll hint and an arrow rather than a "More" tab: every tab stays one press away and nothing new has to be learnt.
- 2026-12-05 (Rev 9). Panel icons are overridden by id in the shell because the panels' files belong to T30 and T32, which were being worked on; they may take `flag` and `camera` themselves.

## Rev 11 (2026-12-05): release QA, the boot, the diagram note, captions under notices

- **The boot** (with T04 Rev 11, T01 Rev 4, T06 Rev 11): no change in `src/app`; the first picture
  is 3.8 s instead of 11.8 s on a cold load (median of four), because the lens's first view program
  is the only long link left and no program needs a first-draw build. Numbers in T04 Rev 11.
- **The diagram note** (`shots/qa3/q3-ph-land-gw-6s.png`: on a phone held sideways it ran on under
  the Waves column). `.eg-mid` keeps clear of a side column (`:root[data-eg-sheet="side"]`), the
  text wraps (`.eg-tag__text`), and a close button ("Hide this note") puts it away until diagram
  lines are next switched on. Checked at 915 by 412 with Waves open on `gw150914`: the note spans
  6 to 493 px, the column starts at 499 px (before: 236 to 679 px, under it); after the close button
  it is gone (`shots/boot/ui-after-land-gw*.png`, scratch `shots/boot/ui.mjs`).
- **Captions and notices** (`shots/qa3/q3-thrsgr-three-5s.png`: the throw's caption behind the gas
  notice). The toasts' floor (`--toast-bottom`) is now the caption's top while it has text, else
  the bars' (`toastFloor` in `layout.ts`; the caption is watched for size). Checked at 1440 by 900
  after a throw: before, the toast covered the caption (738 to 776 px over 713 to 778); after, the
  toast stack ends at 705 px with a caption from 713 px, at 743 with a one-line caption at 751, and
  at the bars (776) with none. The gas notice itself did not come in the after run: another plan's
  change since, in the working tree (`isPlunge` in `src/sim/systems/tde/system.ts`), swallows a
  plunging star whole.
- Tests: `tests/ui/shell/sheet.test.ts` (`toastFloor`, 3). `npm run check:task -- T14`: PASS (13
  files, 148 tests).

Reported, not done: the wave grid's legend drawn in the picture (T26) still takes about a third of
a phone's picture held sideways.

Decision log of Rev 11:

- 2026-12-05 (Rev 11). The diagram note stays at the top of the picture: at the foot it would sit under a half sheet held upright; beside a column it now keeps to the picture's visible part.
- 2026-12-05 (Rev 11). The note's dismissal is not saved: it says something new each time diagram lines are switched on.
- 2026-12-05 (Rev 11). Notices stack above the caption by moving the toasts' floor (a CSS variable the kit already reads) rather than putting the caption into the kit's toast stack: the caption is a live region of its own, in the foot's flow.
- 2026-12-05 (Rev 9). The warp note sits inside the measured bars: outside, the camera's toast covered its Undo (seen at 1440 by 900).

## Rev 12 (2026-12-05): release-candidate test, the top bar at medium widths, a shared link

- **The top bar from 900 to 1,279 px** (`shots/rc/size-900x700.png`, `resize-900x700.png`): with
  their words the camera switch, the tools and the guides need about 1,020 px, and below that the
  camera switch wrapped into a column over the title and the scene's name (at 1,100 px too, which
  the tester's note called fine: the name was cut to "T..."). Below `COMPACT_TOP_QUERY`
  (`(max-width: 1279px)`, `TopBar.tsx`) the three groups show icons only; each keeps its name as
  its accessible name, and its tooltip (`IconButton`) or title (`Segmented`). Measured on the
  production build with "A star on a tight orbit" open (scratch `shots/rcfix/sizes.mjs`): before, at
  900, 1,024 and 1,100 px the bar was 110 px tall in two rows and the name 0, 9 and 54 px wide (cut);
  after, at 900, 1,024, 1,100 and 1,279 px, one row 54 px tall, nothing overlapping, the name whole
  (147 px). 1,280 and 1,440 px are as before (words, 54 px); a phone at 412 by 915 measured the same
  before and after. On a coarse pointer (1,024 by 768 and 1,180 by 820, touch) every top-bar button
  is at least 40 by 40 px; on a fine pointer the camera switch's items are the kit's 28 px tall, as
  they were with words.
- **A shared link** (`shots/rc/share-linked.png`): a first visit by a link no longer opens the
  catalog (`withoutPanel` in `layout.ts`, applied in `boot.ts` once the link has loaded, not saved),
  and the first-visit hint stays away for that visit (`ShellContext.linked`, `Shell.tsx`). Checked
  with a link to "The S stars around Sagittarius A*" opened in a fresh browser: before, catalog open
  and hint shown; after, neither; a plain first visit still has both (scratch `shots/rcfix/share.mjs`,
  `after-share-linked.png`).
- Tests: `tests/ui/shell/layout.test.ts` (`withoutPanel`, 1).

Decision log of Rev 12:

- 2026-12-05 (Rev 12). Icons below 1,280 px rather than two rows: two rows would push the side rails and panels down on every window of that width, and the icons keep their names for the ear and the pointer. The wordmark stays: with icons there is room for it and the name at 900 px.
- 2026-12-05 (Rev 12). The breakpoint is a media query read in `TopBar.tsx`, not a CSS rule hiding the words: hidden words would leave the buttons without tooltips, and `IconButton` and `Segmented` already have an icons-only form with names.
- 2026-12-05 (Rev 12). A link's visit does not record the hint as seen and does not save the closed catalog: the next plain visit is still greeted as a first one would be.
