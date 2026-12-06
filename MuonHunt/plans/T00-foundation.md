---
id: T00
title: Foundation (configuration, contracts, data)
status: done
owns:
  - package.json
  - package-lock.json
  - tsconfig.json
  - eslint.config.js
  - vite.config.ts
  - vitest.config.ts
  - src/contracts/
  - src/data/
  - scripts/check-task.mjs
  - tests/contracts/
depends: []
---
## Goal
The shared ground every other task builds on: the toolchain, the frozen contracts, the two data
files and the plan checker. Owner: the orchestrating session.

## Decision log
- Contracts are frozen. A change is made only by the orchestrator and recorded here.
- `src/data/range-table.ts` was generated from the PDG standard-rock table; `src/data/weather.json`
  is a subset (date, mean pressure, overflow rate) of the RHACO aggregates already published in
  `Cascade/`. Neither is edited by hand.

## Progress
- 2026-12-05 Written.
