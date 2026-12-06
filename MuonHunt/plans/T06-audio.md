---
id: T06
title: Synthesized sound
status: todo
owns:
  - src/audio/
  - tests/audio/
depends: [T00]
---
## Goal
`AudioApi` (`src/contracts/audio.ts`) with Web Audio only, no files: soft muon ticks (varied,
rate-limited to about 15 a second), a quiet desert wind that breathes, a warm chime for a find, a
low double thud for a miss, a rising three-note flourish for stars, a deep stone thud and grit for
digging, a paper rustle for a page, a small click, a soft thunk for placing a detector.

## Approach
`src/audio/audio.ts` exports `createAudio()`. Nothing is created before `unlock()`; safe to call
anything before it, and in a browser without Web Audio. A master gain with a limiter; muted means
suspended. Levels gentle: nothing harsh at full volume.

## Done when
`npm run check:task -- T06` passes (tests may use a fake AudioContext).

## Progress

## Decision log
