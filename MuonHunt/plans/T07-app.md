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
  (plan T09) covers it and passes (about 64 s, 80 checks, also the tour and the two-view 3D picture).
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
  wiring(), dispose() }`; `scene.dev` (renderer string, project, benchmark) is the scene's own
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
- **Daily hunt date** is today in UTC. Storage is `localStorage` in a try/catch, else null.
- **Splash.** The name in `index.html` fades in 0.18 s, the backdrop in 0.8 s, so the real title
  never shows twice; it goes when the scene has drawn a frame (or after 8 s). A late line appears
  after 12 s if nothing has happened.
- **Defects seen in other modules.** Fixed since by their owners: the level 1 3D picture (T02: a
  streak along the line of sight, a spot only from two telescopes at least 8 degrees apart), the
  result card arriving with the stone (T05, `REVEAL_MS`). Still open: `reveal` nudging the camera
  on every lab edit (T04, not re-checked after the scene rework); a 0.2 to 0.25 s main-thread hitch
  on each site change (T04, before the scene speed-up; not re-measured).
- **What is weak.** No phone or tablet was used; the phone is an emulation of 390 x 844 with touch
  events. Nothing was listened to by a person. The `muon-hit` ticks are tied to the scene's rate
  (at most about 12 a second), not to the real counts.
- **Co-edit for the guided tour (plan T10, 2026-12-05).** `boot.ts` passes `App` a `tour` prop:
  `{ scene, play }`, the real scene (the tour uses its `flyTo` and `reveal`) and `audio.play` (for the dig and
  the chime, which the store's own result would otherwise trigger). Nothing else in `src/app` changed; the
  wiring is not touched, so a tour is just store actions as far as it goes. `window.__muonhunt` is
  unchanged; the tour is checked by reading the interface and the store through it.
