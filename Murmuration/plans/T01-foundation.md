---
id: T01
title: Foundation and simulation core
status: done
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
- 2026-12-11: `package.json` (exact pins, no runtime dependencies), `tsconfig.json`, `eslint.config.js`,
  `vite.config.ts`, `vitest.config.ts` written; `npm install` wrote `package-lock.json` (131 packages).
- 2026-12-11: `src/sim/types.ts` and `src/sim/index.ts` written before the rest, then `rng.ts`, `grid.ts`,
  `flock.ts`, `falcon.ts`.
- 2026-12-11: tests in `tests/sim/` (`grid`, `flock`, `falcon`): 13 tests, every "Done when" item has one.
  `npm run check` passes (typecheck, lint, 3 test files, 13 tests).
- Measured: one 4000-bird step (flock and autopilot falcon) takes about 6.8 ms in Node on the build
  machine (405 ms for 60 steps, after 30 warm-up steps). The 3 s bound holds with a wide margin; the
  0.3 s target is missed by about a third.
- Measured, 4000 birds, default parameters, 60 s: undisturbed, the flock is a compact cloud with rms
  half extents of about (16, 10, 12) m, nearest-neighbour spacing about 2.5 m, wheeling through most
  of the box; with the autopilot falcon it spreads to about (45, 13, 40) m, about a third to a half
  of the birds alarmed at any time, and the falcon passes within 5 m of the centroid in every 10 s.

## Decision log
- `Vec3` is `{ x, y, z }` (an object of three numbers). Architecture 5 uses the name without
  defining it.
- `index.ts` also exports `defaultParams()`, `DEFAULT_PARAMS` and `LIMITS` (speed limits, floor,
  outer box, perception radius). Additions to the contract, nothing removed or changed.
- State the step needs between calls (grid, generator, time, the second alarm buffer, the
  autopilot's mode and timer) lives on the same objects as hidden fields of an internal type that
  extends `Flock` or `Falcon`. So a `Flock` or `Falcon` must come from `createFlock` or
  `createFalcon`, not from an object literal.
- **Grid cell is 6 m, not the 12 m of architecture 5,** and the query walks shells of cells outward
  (own cell, then 27, then 125, which reaches the 12 m perception radius), stopping when the 7 found
  are certainly the nearest or 64 candidates have been examined. Reason: at flock density a 12 m
  cell puts several hundred birds in the 27 cells, so a 64-candidate cap would return whichever
  birds happen to be scanned first, not the nearest. With no cap the query is exact (tested against
  brute force). The scan direction alternates by bird and by step, so the cap favours no side.
- Separation acts below 4 m, not 3 m: it sets the spacing, and 3 m gave a very small flock.
- The roost does not pull within 30 m of itself (height counted 2.5 times, depth 1.5 times); beyond
  that the pull grows and is limited. A pull that acts everywhere squeezed the flock into a ball
  whatever the cohesion slider said, and the cohesion test failed.
- Speed stays within 8 to 18 m/s always. "Alarmed birds fly faster" is done by raising the cruise
  speed from 11 toward 17 with `alarm`, not by raising the limit.
- Birds are updated in place in index order (only `alarm` uses two buffers, as architecture 5 asks).
  It is deterministic for a seed.
- `stepFalcon` with a target never slows below 14 m/s, so with a still pointer the falcon circles
  the target point instead of hovering.
- `setCount` clamps to 0..capacity. `stepFlock` and `stepFalcon` do nothing when `dt` is not positive.
- The fear test holds a still falcon at the flock's centroid each step (the flock moves at 8 m/s or
  more, so a point fixed in the world is not "in the flock's middle" for long).
