---
id: T00
title: Foundation, contracts and integration
status: in-progress
owner: orchestrator (Claude Fable 5.2)
owns:
  - src/contracts/
  - tests/contracts/
  - tests/integration/
  - src/dsp/registry.ts
  - package.json
  - package-lock.json
  - tsconfig.json
  - vite.config.ts
  - vitest.config.ts
  - vitest.slow.config.ts
  - eslint.config.js
  - scripts/check-task.mjs
  - architecture.md
  - AGENTS.md
  - CLAUDE.md
  - README.md
  - plans/BACKLOG.md
  - docs/reviews/
depends: []
updated: 2026-12-03
---

# T00 Foundation, contracts and integration

## Goal

Give every other task something fixed to build against: the toolchain, the frozen contracts in
`src/contracts`, the working guide, the plan set, and the one file that lists the instruments
and the rack (`src/dsp/registry.ts`). Then integrate: route defects, commit each unit, keep the
build releasable.

## Approach

- Toolchain copied from the stack the repository's earlier builds pinned, plus Preact.
- Contracts written by the orchestrator before any builder starts: `music.ts` (time, pitch,
  scales, the swing function), `params.ts` (`ParamSpec`, the mixer strip's table), `song.ts`
  (the song as plain JSON), `dsp.ts` (`Instrument`, `FxRack`, drum lanes), `engine.ts` (engine
  messages, `EngineCore`, `VizFrame`, `AudioHostApi`), `viz.ts` (`VizScene`, palettes).
- `registry.ts` starts with a placeholder tone instrument and a pass-through rack so the engine
  and the host can make sound before T02 to T05 land; each real module replaces its placeholder.
- `scripts/check-task.mjs` reports the gates for one plan's paths, so parallel agents are not
  blocked by each other's half-written files.

## Checks

- `npm run check` and `npm run build` pass on the scaffold.
- `npm run plans:check` passes.

## Progress

- [x] Toolchain installed, pinned, building (JSX for Preact verified in a production build)
- [x] Contracts written and typechecked; unit tests for the swing function, scale snapping, parameter mapping
- [x] `architecture.md`, `AGENTS.md`, plans T00 to T18
- [ ] `registry.ts` with placeholders
- [ ] Real instruments and rack registered as they land
- [ ] README

## Contract change requests

Each request is recorded here with who asked, what changed and why.

- 2026-12-03, orchestrator, before T07 started: `AudioHostApi` gained `play(..., once)`, `onEnded`, `positionNow` and an `AbortSignal` on `renderWav`. The video export has to play a song exactly once and know when it ended; the playheads need a position between engine frames; a long render must be cancellable.

- 2026-12-03, orchestrator, after the independent review (`docs/reviews/engine-review-20261203.md`),
  comments only, no type changed. `ArpSettings` now says what "down" and "upDown" mean (the
  first engine's reading, which the review's finding 29 showed the old wording did not say) and
  that the gate is 0..1 with a 1 ms floor (finding 13). The header of `engine.ts` no longer says
  that what is exported is what was heard: an export is the same engine and song from a fresh
  start (finding 6).

## Decision log

- 2026-12-03. One AudioWorklet running our own DSP rather than Web Audio nodes: the same code is
  then testable in Node and gives an export identical to playback.
- 2026-12-03. Clips are note lists for every instrument; a drum hit is a note whose pitch is the
  lane index. One clip type keeps the engine, the share codec and the editors' storage uniform.
- 2026-12-03. Instrument and effect parameters are data (`ParamSpec` tables published by each
  DSP module), so the panels and presets need no knowledge of a synth ahead of time and the DSP
  tasks can run in parallel with the UI tasks.
- 2026-12-03. The pump is an envelope restarted by kick notes, not an audio sidechain: exact,
  cheap, identical in export.
- 2026-12-03. Snare, clap and tom room is inside the drum machine, because one track has one
  mixer strip and the gated room must not reach the kick.
- 2026-12-03. Preact with signals for the studio UI; raw WebGL2 for scenes; Canvas 2D for the
  note editors.
