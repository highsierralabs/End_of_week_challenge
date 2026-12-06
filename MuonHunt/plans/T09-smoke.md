---
id: T09
title: Smoke test, serving and captures
status: todo
owns:
  - scripts/smoke.mjs
  - scripts/serve.mjs
  - scripts/shot.mjs
  - scripts/clip.mjs
depends: [T07]
---
## Goal
architecture.md section 9, last bullet: the production build in GPU Chromium served from
`/muon-hunt/`, plus the screenshot and clip scripts used for the README.

## Approach
`scripts/serve.mjs` (a tiny static server under `/muon-hunt/`, exported `startServer`);
`scripts/smoke.mjs` runs the checks and prints one line each and `smoke: PASS|FAIL`;
deterministic, no wall-clock assertion without a wide margin; Chromium with GPU flags like the
other builds (`--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`, headless new).

## Done when
`npm run build && npm run smoke` passes on this machine.

## Progress

## Decision log
