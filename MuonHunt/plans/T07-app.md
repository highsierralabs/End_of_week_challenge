---
id: T07
title: App shell and wiring
status: done
owns:
  - src/app/
  - index.html
  - tests/app/
depends: [T01, T02, T03, T04, T05, T06]
---
## Goal
Boot the app and wire store, engine, scene, UI and audio together.

## Approach
`src/app/main.ts`: create the worker engine (fall back to the local engine if a worker cannot
start), the store, the scene, the audio; render the UI; mirror store signals into the scene with
effects (site, mode, detectors, exposing, peaks, recon view, claim marker, reveal) and scene events
into actions and sound; unlock audio on the first gesture; handle resize, insets, hidden tab, a
missing WebGL2 (a plain message), engine errors (a toast, not a blank page), the share hash.
Expose `window.__muonhunt` for the smoke test: `{ store, scene stats, ready }`.

## Done when
The production build plays level 1 start to result in a browser; `npm run check:task -- T07`.

## Progress
- 2026-12-05 Written and run end to end in GPU Chromium (RTX 4070 SUPER, ANGLE / Direct3D 11) from
  the production build, served under `/muon-hunt/`. Level 1 plays from the title to a result
  (campaign, a click on a pad ring in the 3D view, a week of counting, the Excess picture, the
  marker, Dig: right, 2 stars, 0.0 m, the stone opens). All eight levels, the daily hunt, the tour
  and the five lab sites start and count with no console message of any kind. `npm run smoke`
  (plan T09) covers it and passes (about 92 s, 146 checks, also the tour, the two-view 3D picture,
  the history, the daily date, the camera, the scene start failure and site entry times).
- Files, all under `src/app/`: `main.ts` (entry; sets `window.__muonhunt`), `boot.ts` (builds and
  connects everything, the failure paths, the splash), `wire.ts` (store to scene and sound, scene
  events to actions), `engine.ts` (worker engine with the same-thread engine behind it), `env.ts`
  (quality, UTC date, storage, a WebGL 2 probe), `fallback.ts` (the no-WebGL 2 page).
  `index.html` carries a first-paint splash (the dusk and the name) and an inline icon.
- Tests: 51 in `tests/app/` (wiring order and content against stand-in scene, audio and store;
  the engine fallback; the page probes). The browser side is the smoke test's.
- Timings, desktop 1920 x 1080: page load to `ready` (first frame drawn) 2.8 s in the smoke test
  (a fresh browser; the splash covers it); the scene draws 55 frames a second
  on the title; a frame costs 5.2 ms (GPU-synchronised, 40 frames); a site change (entering a
  level, leaving it) holds the main thread 200 to 250 ms (`scene.setSite`, plan T04), measured in
  `shots/app/hitch.mjs`.
- `window.__muonhunt` = `{ store, scene, engine, audio, renderer, quality, ready, failed,
  wiring(), router(), timings(), dispose() }`; `scene.dev` (renderer string, project, benchmark) is the scene's own
  extra member. `wiring()` returns counts the smoke test reads: site builds, reveals started and
  finished, muon ticks, the sounds asked for, caught errors.

## Decision log
- **One site effect, two orders.** Into a level: `setSite`, then `setMode('play')` (the camera
  glides from the title view and the stone turns from solid to glass). Into the title: `setMode`
  first, then `setSite` (so the camera starts at the title view instead of swinging round from the
  play view). The first boot is "into the title". `setSite` runs only when the site, or the open
  pads in play mode, changed; after each run `pushAll` sends detectors, counting, sight lines, 3D
  picture, marker and reveal again, because `setSite` empties the scene.
- **Every mirror is an idempotent effect** that reads its signals tracked, plus `pushAll` for the
  rebuild case; effects that throw are caught, counted and logged (`console.error`) and never stop
  the others. Sight lines are not resent when only an unrelated view setting changed.
- **The title site** is `SITES.pyramid`, shown in title mode behind the title and the campaign
  list. A lab on the pyramid with every pad open does not rebuild it.
- **Reveal.** After a dig the stone opens at once. In the lab the bodies change with every edit and
  slider tick, and each `reveal` replays the sweep and nudges the camera (plan T04), so edits are
  settled for 350 ms first and the same bodies are never shown twice. The nudge still compounds
  once per settled edit: reported, not fixed here.
- **Sound.** Derived from signals only: muted (also while the page is hidden), the wind while a
  level or the lab is open, `place` when a telescope is added, `page` when the screen or level
  changes, `click` when counting starts, and for a result `dig` at once (the stone starts to
  open), then, when the result card appears, `find` or `miss`, and 0.7 s later `star` when the
  answer is right with stars. The card waits `REVEAL_MS` (2.2 s, exported by `src/ui/ResultCard.tsx`
  and imported by `wire.ts`, not copied; no edit to `src/ui` was needed) for the stone, so the
  chime follows at that delay, or 0.4 s after the thud with reduced motion (`boot.ts` reads the
  media query and passes `cardDelayMs: 0`, as the card does not wait then). A visitor who presses
  "Show the result now" gets the card a little before the chime: the app cannot see the card. The first pointerdown, pointerup, keydown or touchend calls `unlock()`; the listeners
  go after the first one that browsers count as a gesture. The smoke test checks, with the
  browser's autoplay rule on, that no audio context exists before the first click, that it runs
  after it, that one click mutes it and that the mute survives a reload.
- **Engine.** `createResilientEngine`: a worker that cannot be made, or whose script cannot be
  loaded, moves the app to the same-thread engine on the first failed call and replays what that
  call needs (configuration, telescopes, barometer; recorded only after the old engine accepted
  them). Any other error goes through to the store, which turns it into a toast.
- **No WebGL 2** is probed on a detached canvas first; a failure of `createScene` itself gets the
  same page, with the error as a small detail line. Unhandled exceptions and rejections show one
  small notice (click to dismiss); the harmless ResizeObserver note is ignored.
- **Quality** is decided once at boot: low on a coarse pointer or under 760 CSS pixels wide.
- **Daily hunt date** is today on the visitor's own calendar (`todayLocal`; it was UTC until the
  visitor-QA round, which found "Daily hunt: 2026-12-06" at 21:44 Pacific on 5 December). The level
  the store gets is `dailyLevel(iso)` with its title replaced by "Daily hunt: 5 Dec" (`plainDay`); the
  interface's eyebrow already says "Today". The chamber now depends on the visitor's calendar date, so
  "the same for everyone today" (the briefing in `src/sites/daily.ts`, the campaign list) holds only
  within a time zone: reported. Storage is `localStorage` in a try/catch, else null.
- **Splash.** The name in `index.html` fades in 0.18 s, the backdrop in 0.6 s (0.8 before), so the real
  title never shows twice; it goes when the scene has drawn a frame (or after 8 s) and is removed
  0.65 s later. A thin line with a light sliding along it shows that something is happening: a
  transform animation, so it keeps moving while the main thread is busy building the scene. A late
  line appears after 12 s if nothing has happened.
- **History (`src/app/router.ts`).** Every screen has an address: none for the title, `#campaign`,
  `#level=<id>`, `#daily`, `#lab/<site>`, and the share link `#lab=<data>` as before. The history
  always holds a path from the title down (title, campaign, level; the lab and a share link hang off the
  title), with each entry's place in it in `history.state`. A store change pushes the missing entries
  when it goes deeper, `go`es back to an entry already in the path when it goes up (so the
  "Expeditions" button and Back end in the same place without growing the history), and replaces the
  current entry when it goes sideways (next level, another lab site). `popstate` calls the store's own
  actions; the store's answer is compared with the address and the entry rewritten if it could not be
  shown. A change the router caused never starts another. A reload of one of its own entries keeps the
  entries below it; a fresh page at a deep address gets its ancestors pushed under it. Leaving a lab
  clears its hash. A share link that will not open (or any `#lab=` the store refuses) lands on the title
  with a clean address and the line "That link could not be opened". An address the router does not
  know changes nothing on screen. 29 tests with a fake browser (push, replace, go, popstate, a deferred
  popstate), mutation-checked.
- **The toast for a bad link** is the app's own (`src/app/toast.ts`, a small line at the top of the
  page, on the body because the interface owns and redraws `#ui`) because `MuonStore.toast` has no
  setter. It uses `store.notify(text, kind)` if the store ever has one. Wanted from T05: either
  `openShareLink` says "That link could not be opened" itself, or a `notify`.
- **Camera.** Another level on the same site and pads (nothing is rebuilt), and Try again (the same
  level and site, the counts back to nothing), send the camera to the opening view with the scene's
  `resetView(900)` (`flyTo(site.view)` if a scene has none). A level that rebuilds the site, and the
  way into a level, are left to the scene.
- **Dialogs.** `src/app/modal.ts` watches `.hud[inert]` (what the interface sets while How it works, the
  large radiographs or the tour is open) and calls `scene.setInteractive(!open)`, so the 3D view is not a
  Tab stop under a dialog.
- **Scene start failure.** `createScene` throws `SceneInitError`; the app shows the plain page (the
  scene's own sentence, the steps, the links, and its `detail` in a collapsed line) and never a menu
  over a black window. The WebGL 2 probe stays in front of it for the common case.
- **Cold start (the first visit: empty cache and empty shader cache), measured with `mh:*` marks, five
  fresh browser launches each, 1920 x 1080, GPU Chromium, a local server.** Milliseconds from the start
  of the page, medians: JS fetched and evaluated 40; WebGL 2 probe (starts the GPU process) 137;
  `createScene` done 3,650 (3,500 of them inside it); store, wiring, address 1; interface drawn 10; first
  frame 37 later, so ready at about 3,700; loading screen gone about 4,370. Warm (cached page and shader
  cache): 50, 56, 208, 209, 219, 254, and gone at 920. So 95 % of a cold start is `createScene` building
  shaders on an empty shader cache, synchronously (it now also draws a probe site and warms every effect
  before it returns, plan T04). The app's part is about 0.2 s. Before and after this round, on the same
  scene code: ready 3,694 then 3,713 (no change: it is the scene's), loading screen gone 4,599 then 4,371
  (the shorter fade). Bundle (gzip, measured with gzip -9): page 1.7 KB, script 238 KB (three.js is 82 % of its source by
  size), styles 10.7 KB, worker 13.5 KB, physics and sites data 5 KB; the same-thread engine (7 KB gzip) is no longer fetched until a worker fails; the tour and the
  How it works dialog are 24 KB of the script and 6 KB of the styles (2.8 %): not split, because they
  are imported by `src/ui/App.tsx` (plan T05).
- **Defects seen in other modules.** Fixed since by their owners: the level 1 3D picture (T02: a
  streak along the line of sight, a spot only from two telescopes at least 8 degrees apart), the
  result card arriving with the stone (T05, `REVEAL_MS`). Still open: `reveal` nudging the camera
  on every lab edit (T04, not re-checked after the scene rework); a 0.2 to 0.25 s main-thread hitch
  on each site change (T04, before the scene speed-up; not re-measured).
- **Smoke guard for the cold start:** the first page of the smoke run is a cold start; it must be ready
  within 8 s and its loading screen gone 3 s later, and the marks are printed.
- **What is weak.** No phone or tablet was used; the phone is an emulation of 390 x 844 with touch
  events. Nothing was listened to by a person. The `muon-hit` ticks are tied to the scene's rate
  (at most about 12 a second), not to the real counts.
- **Co-edit for the guided tour (plan T10, 2026-12-05).** `boot.ts` passes `App` a `tour` prop:
  `{ scene, play }`, the real scene (the tour uses its `flyTo` and `reveal`) and `audio.play` (for the dig and
  the chime, which the store's own result would otherwise trigger). Nothing else in `src/app` changed; the
  wiring is not touched, so a tour is just store actions as far as it goes. `window.__muonhunt` is
  unchanged; the tour is checked by reading the interface and the store through it.
- **Co-edit for plan T11 (2026-12-05).** `src/app/router.ts`: a `challenge` route (`#challenge=<data>`), hung
  straight off the title like a share link; `shown()` reads a challenge level's address from its id;
  `show()` calls the store's `openChallenge` and, when the link is not valid, says the same line of words
  as a bad share link; a challenge already on screen is not started again. `RouterStore` gained
  `openChallenge`. `tests/app/router.test.ts` gained the cases. `scripts/smoke.mjs` gained the `challenge`
  section and `MUONHUNT_DIST`. Nothing else in `src/app` changed.

- **Review-fix round (independent review findings 4, 6, 13, 14, 15, and the scene's `prepare`).**
  - **Engine as a state machine** (`src/app/engine.ts`): worker, swapping, local, disposed. While swapping,
    other calls wait for the move and then run once on the new engine. Stop is carried through the move
    (every `stop()` bumps a counter; a count that was stopped before the failure was seen, or while the
    replacement was still loading, is not run again: its call ends with the new engine's own state, day 0,
    which is honest, because it has counted nothing; the store keeps its own tally). Dispose during the
    move disposes a replacement that arrives late and never tells it anything; the deferred engine used
    when a worker cannot be built does the same, and a stop before it has loaded counts nothing. A spare that
    cannot be loaded leaves the error to the caller and the next call tries again. 24 tests, 10 of them
    failing against the old engine.
  - **Router** (`src/app/router.ts`): every history entry carries the path it belongs to
    (`{ muonhunt, trail }`). A pop is resolved from the address: the entry's own path is taken up only when
    its place in it holds that address; an entry that does not hold together stands alone. A reload of an
    entry of its own keeps the recorded path (the old code indexed an older entry's number into the new
    path: after a block lab, `#campaign`, `#level=test-block`, a reload and Back x3, the address said
    `#campaign` and the test block was on screen). An address typed into an open page gets its ancestors
    made (the campaign above a level), the first in place of the typed entry. A bare `#lab=` or
    `#challenge=` goes through the store like any link and gets the "could not be opened" line. 41 tests.
  - **Marker** (`wire.ts`): free while no result has been submitted, including in a lab with its hidden
    things shown; locked by a result, and on a level or challenge once the stone is open.
  - **`scene.prepare(every site)`** is called once after the first frame. Entering a site now holds the
    page 1 to 3 ms (smoke, wide limit 300 ms). Cold start is 0.9 s (ready at 914 to 954 ms: script 110,
    probe 135, `createScene` done 860, interface 871, first frame 914); the smoke guard is ready within 3 s
    and the loading screen gone 1.5 s after.
  - **Frame gaps in a real cold session** (open a level, place the first telescope; unminified build,
    Playwright tracing and the CDP sampling profiler; scratch scripts `shots/app/longtasks.mjs`,
    `trace.mjs`). It is not the interface's JavaScript. The gaps and what is in them: (1) the first click,
    61 ms: `audio.unlock()` building the AudioContext, 41 to 67 ms of one task (src/audio; plus 12 ms
    layout); (2) the campaign panel appearing, 139 to 146 ms: no long main-thread task at all, 89 to 91 ms of
    GPU raster (`RasterDecoderImpl::DoEndRaster`) and 40 ms presenting it, from `.panel`'s
    `backdrop-filter: blur(16px) saturate(1.15)` and its large `box-shadow`: with the backdrop filter
    off the raster is 58 ms and the gap 73 ms, with the shadow off too 21 ms and no gap; (3) opening level 1,
    73 ms: a 33 ms main task (16 ms layout of the new screen; Preact diff about 24 ms, of which
    `CountDock` 16 ms, all of it `int()`, whose `toLocaleString('en-US')` builds an Intl object on its first
    call) plus 27 ms of GPU raster for the panels, and, on the scene side, the first draw of the new site
    building materials (`getProgram`/`getParameters`, about 84 ms over the window); (4) placing the first
    telescope: no main-thread task over 25 ms, 21 ms of raster, a 23 ms `setPlacements` in the engine worker
    (off the main thread), the scene's first use of the telescope's programs (about 10 ms). One-line fixes,
    for the interface agent: `.panel` and `.toast` in `styles.css`: drop `backdrop-filter` on the big
    panels (a more opaque glass background instead) and shrink the 60 px shadow; `format.ts`: `int()` should use
    one cached `Intl.NumberFormat` or a regex grouping, not `toLocaleString` per call. For the audio agent:
    build the context at idle after the first frame (it starts suspended) instead of inside the first click.
    For the scene agent: compile the play-mode materials of the new site during `prepare`.
- **Co-edit for plan T04 follow-up 5 (2026-12-06, adaptive quality).** The scene now keeps its own frame
  time affordable (a governor in `src/render/`), and the page chooses how. `src/app/env.ts` gained
  `parseQualitySetting(search)` and `readSceneQuality(win)` (`readQuality` and `pickQuality` are unchanged):
  `?quality=high` is the full picture and stays there, `?quality=low` the cheapest and stays there, and
  `auto` (no query, or any other word) lets the governor choose, a phone (coarse pointer or a narrow window)
  beginning one level down. `src/app/boot.ts` passes `createScene(canvas, { quality, adapt, phone })` (the
  build is still `high` or `low` from the device) and `window.__muonhunt` gained `qualitySetting`
  (`auto | high | low`); `quality` is still the build (`high | low`). The level in use is
  `scene.stats().level` (0 is the full picture) and `scene.quality()` has its name, the pixel ratio and the
  governor's counters. `wire.ts` is not touched. The tests for it are in `tests/render/quality.test.ts`
  (plan T04's), not in `tests/app/`.
- **Edit by the T05 owner (2026-12-06, plan T05 revision 4).** `src/app/boot.ts`: `unlockOnGesture` (now exported for its test)
  lets go of an event before any activation the browser counts (`navigator.userActivation`: Escape pressed first no longer uses up
  the one-shot listener while `resume()` stays pending) and keeps listening until the audio says it is `settled()` (awake, or
  meant to sleep), so a gesture whose wake-up did not take is tried again by the next. Test: `tests/app/unlock.test.ts`.
- **Co-edit for plan T05 "Resume" (2026-12-06): a run survives a reload, Back and Forward.** Two small edits, nothing else in `src/app`.
  `src/app/router.ts`: `RouterStore` gained an optional `fromAddress<T>(open: () => T): T`, and `show(hash)` now runs what it does for
  an address (`showRoute`, the old body, unchanged) inside it when the store has one. The page's own address on load and every pop
  (Back, Forward, the Android back button, a restored tab) go through `show`, so those starts, and only those, may pick up a run
  saved in this tab for the same screen; a click, Try again, Next and the tour call the store's actions directly and start fresh.
  A store without `fromAddress` (every fake in `tests/app/`) behaves exactly as before. `src/app/boot.ts`: imports `openSession` from
  `../game/resume` and passes `session: openSession(win)` to `createStore` (`sessionStorage` in a `try`, null where refused). Test:
  the router case is in `tests/game/resume.test.ts` ("which starts are answers to an address"); the rest is the store's, in the
  same file, and the browser check of plan T05's Resume section. `wire.ts` is not touched: a resumed run reaches the scene as an
  ordinary level start with its telescopes already placed (`setSite`, then `pushAll`).

## Review 5 (resume) (2026-12-06): the router, the engine's generation, the smoke section
Faults of an independent review of the history and the engine hand-over, each with a test that fails against the old code (`tests/app/review5.test.ts`,
19 tests, over the fake browser and store of `tests/app/routerkit.ts`, whose browser carries out a `go()` LATER, from the history as it is then, as a real
one does) and checked in my own build copy of the real app (`shots/rr/check.mjs`, port 5312). Plan T05 has the game side (its "Review 5").
- **Sibling routes take each other's place by their parent, not by what lies below.** `follow` replaces the current entry when the new address hangs from
  the same parent as the one on screen (`pathTo`: the campaign for levels and the daily hunt, the title for the lab, a share link and a challenge), whatever
  path was adopted under it. Open the lab, type `#level=test-block` (the history is title, lab, campaign, test block), press Next expedition: it was
  title, lab, campaign, test block, campaign, big void (Back twice landed on the test block); now title, lab, campaign, big void. A lab site switch over a typed
  level no longer pushes either. The old common-prefix rule is kept for every other move.
- **A `go()` is finished when the browser says so.** `follow` used to change its place and go on, so a store change that came before the popstate pushed an entry on
  the one the browser had not left, and the popstate then landed on the old screen and showed it again: Expeditions and at once another level ended on the old level.
  Now the traversal is `pending` until its popstate (or `TRAVERSAL_WAIT_MS`, 1.5 s, if none comes: it then believes the entry the browser says it is on); a store change
  meanwhile only sets `moved`, and is followed once, from wherever the store is, when the browser has landed. Our own landing does not show its address again. Any other
  popstate while waiting is the visitor's own Back or Forward, and the address decides. `path().at` still moves at once (the old test says so). The fallback timer is cleared
  by `dispose`. Real browser: Expeditions, then another level in the same task and with Playwright's clicks: the new level stays, the history does not grow, Back is the
  campaign and then the title.
- **Share identity in the route checks.** `#lab/<site>` over a shared lab of the same site opens the page's own lab (`sharedHash` is dropped before `openLab`; it used to
  be written back to the old share); the same share's address typed again while it is on screen is left be. `#daily` with a hunt of another date on screen (after midnight)
  starts today's: `RouterStore.today?()` (the store has it; a store without it behaves as before).
- **`ResilientEngine.generation`** (`src/app/engine.ts`): 0, and one more when the dead worker is replaced by the same-thread engine, bumped when the replacement is
  installed, before it is told where the old one stood. An addition to the client object (the `Engine` contract is unchanged); the store reads it
  (plan T05, "Review 5", item 2). Tests: 0 to begin with, 1 after the swap and once, 1 by the time the call that found the worker dead answers; with a real engine
  under a store in `tests/game/review5.test.ts`; and in the real app by killing the worker (an `error` event on it, from an init script that keeps the workers):
  `engine.kind` local, generation 1, 9 detector-days, a reload rebuilds the same counts to the muon.
- **`scripts/smoke.mjs`** (1.4): a `review 5` section (25 s): a record of 1500 days and a checkpoint (written into the tab before the app starts: the old page's own
  `pagehide` would write over one set from inside it), the replaced worker, a shared lab edited and reloaded and `#lab/block` over it, Clear the counts as the page
  goes, the history over a half-finished Back and Next expedition from a typed level, focus after Clear the counts, Try again, "Stay here" and Escape, "Jump to the
  radiograph" and the live region; and in the tour section, nothing of the tour in the resume slot.
- **`src/ui/App.tsx`** (T05's file): `holdSaves(true)` when the tour begins and `holdSaves(false)` when it ends, the one edit outside "focus only".
- **Checks (2026-12-06, my build copy `shots/rr/dist`).** `npm run check:task -- T05` (582 tests), `-- T07` (147), `-- T10` (94), `-- T11` (112) and `npm run check`
  (typecheck, lint, plans, 1,429 tests): pass. `MUONHUNT_DIST=shots/rr/dist npm run smoke`: PASS (118.6 s; the new section alone 25 s).
  `node scripts/axe.mjs --dir shots/rr/dist --port 5312`: `axe: PASS (155 runs, 118 checks, 0 failed)`, 0 violations. `node shots/rr/check.mjs` (scratch, not shipped): every
  section passes, including the real 365 + 36 day run (40 s of counting, 0.43 s to rebuild after a reload).
