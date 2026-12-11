---
id: T01
title: Foundation and simulation core
status: todo
owns:
  - package.json
  - package-lock.json
  - tsconfig.json
  - eslint.config.js
  - vite.config.ts
  - vitest.config.ts
  - src/sim/
  - tests/sim/
depends: []
---
## Goal
The toolchain, and the whole flocking simulation as a pure, tested module that T02 only has to draw.

## Approach
1. `package.json` first: name `murmuration`, version 1.0.0, private, MIT, `type: module`, engines
   `>=24.14.1 <25`, the pins in AGENTS.md, no runtime dependencies. Scripts: `dev` (vite), `build`
   (vite build), `preview`, `typecheck` (`tsc --noEmit -p tsconfig.json`), `lint`
   (`eslint . --max-warnings 0`), `test` (`vitest run`), `check` (typecheck, lint, test in that order),
   `smoke` (`node scripts/smoke.mjs`). Then `npm install`, which writes the lockfile.
2. Configs after the pattern of `../MuonHunt/` (read, do not modify): strict tsconfig with
   `noUncheckedIndexedAccess` and no JSX; eslint with typescript-eslint recommended, ignoring `dist/`,
   `shots/`, `node_modules/`, and forbidding `window`, `document`, `Math.random`, `Date.now` and
   `performance.now` in `src/sim/**`; vitest in the node environment over `tests/**/*.test.ts`; Vite with
   `base: './'`, dev on 127.0.0.1:5330 and preview on 5331, both `strictPort`, target es2022.
3. **Write `src/sim/types.ts` and `src/sim/index.ts` (signatures) before anything else in `src/sim`,**
   exactly as architecture 5 gives them, so T02 can compile against them while the rest is built.
4. `rng.ts` (mulberry32), `grid.ts` (counting-sort spatial hash, preallocated), `flock.ts` (create, reset,
   setCount, step with the rules, fear and the alarm wave), `falcon.ts` (pursuit and the autopilot cycle).
   No allocation inside `stepFlock` or `stepFalcon`.
5. Tune by numbers, not by eye (T02 has the picture): the tests below are the tuning targets.

## Done when
- `npm run check` passes with these tests in `tests/sim/`:
  - the grid's neighbour query matches a brute-force search on random points;
  - the same seed gives the same state after 200 steps; a different seed does not;
  - 1000 birds for 600 steps with a circling falcon: every value finite, every bird inside the outer
    bounds, every speed within the limits;
  - a stationary falcon in the flock's middle empties the space within half the fear radius, and with
    fear radius at its minimum far fewer birds are displaced;
  - `alarm` reaches birds outside the fear radius, and decays to near zero once the falcon is far away;
  - cohesion at 2 gives a smaller rms flock radius than cohesion at 0; separation at 2 gives a larger
    mean nearest-neighbour distance than separation at 0;
  - the autopilot falcon passes within 20 m of the centroid at least twice in 40 simulated seconds;
  - `setCount` up and down keeps the state finite and the count right;
  - 4000 birds for 60 steps finishes in under 3 s in Node (a wide margin; the target is about 0.3 s).
- The measured time of one 4000-bird step is written in Progress.

## Progress
- (none yet)

## Decision log
- (none yet)
