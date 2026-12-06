---
id: T07
title: App shell and wiring
status: todo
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

## Decision log
