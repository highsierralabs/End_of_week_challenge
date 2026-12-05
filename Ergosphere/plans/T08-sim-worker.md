---
id: T08
title: Simulation worker
status: done
milestone: first-version
owner: Claude Code (T08 builder)
owns:
  - src/sim/core/
  - tests/sim/core/
depends: [T00, T07]
updated: 2026-12-05
---

# T08 Simulation worker

## Goal

The live world (architecture §4): a Web Worker that owns every body, advances them on request,
applies edits, runs plug-in systems, and answers each frame with a snapshot. Its core is a plain
class that also runs in Node, so scenarios can be tested headless.

## Approach

- **`SimCore`** (no worker APIs): holds the `World`, the integrator and forces from T07 and the
  systems from `src/registry/systems.ts`. `handle(cmd: SimCommand): SimSnapshot | Scene | void`.
- **`worker.ts`**: a thin shell: `onmessage` to `core.handle`, `postMessage` of the snapshot
  with its `Float64Array` transferred. **`client.ts`** (main thread): creates the worker with
  `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`, keeps at most one
  `advance` in flight, exposes `send`, a snapshot signal and an event stream. If a worker
  cannot be created, run the core on the main thread with a small budget and say so.
- **Advance.** `advance { until, budgetMs }`: step the integrator until `until` or until the
  budget is spent (check the clock between steps, never inside one). Report `warpAchieved` and
  the limiter. A paused world still answers, so edits show at once.
- **Events and bookkeeping** between steps:
  - *Capture*: a body inside a hole's horizon is removed; the hole's mass grows by the body's
    mass and its spin vector by the body's orbital angular momentum about the hole (in units of
    the new `M^2`), clamped to `SPIN_MAX`. Emit `capture`.
  - *Collision* of ordinary bodies: merge, conserving mass and momentum; the larger keeps its
    identity. Emit `collision`.
  - *Two holes touching* (separation below the sum of their horizon radii) when no system has
    claimed them: combine as above and emit `remnant` with a flag that the merger model was not
    used. T25 replaces this path by claiming pairs earlier.
  - *Escape*: bodies beyond a scene-dependent radius with positive energy are flagged, and
    removed only if they are probes or debris, never a body the visitor placed.
- **Systems.** Call each system's hooks in `order`: `accel` inside the force evaluation,
  `afterStep` between steps, `onCommand`, `onReport`, `snapshot`. A system that throws is
  disabled and reported in the snapshot; the world goes on.
- **Edits.** `addBody`, `removeBody`, `editBody` apply between steps and bump `rev`.
  `editBody` accepts partial patches in sim units; mass and spin edits on a hole are immediate
  (no attempt to conserve anything: the visitor is the cause). `exportScene` returns the live
  world as a `Scene` at the current time.
- **Determinism.** Given the same command sequence with the same `until` values and unlimited
  budget, the same state results. The seeded generator in `World` is the only randomness.
- **Trails.** The worker keeps a decimated history of each body's position (ring buffers,
  adaptive spacing by curvature) and ships the new points in `extras.trails`; T16 draws them.
- **Limits.** 64 massive bodies and 256 light ones; `addBody` beyond that is refused with a
  reason the UI can show.

## Interfaces

`src/sim/core/index.ts`: `SimCore`, `createSimClient(): SimClient`. `SimClient { send(cmd);
snapshot: ReadonlySignal<SimSnapshot | null>; onEvent(fn); exportScene(): Promise<Scene>;
dispose() }`.

## As built (2026-12-04)

Files in `src/sim/core/`: `core.ts` (`SimCore`), `world.ts`, `absorb.ts` (the rules for bodies
that meet), `trails.ts`, `shell.ts` (commands in, answers out), `worker.ts`, `client.ts`,
`index.ts`, `notes.ts`. Where this differs from the Approach above, this section is right.

- **For the app shell (T14).** `createSimClient({ cell: signal })`, with `signal` from
  `@preact/signals`. `src/sim` may not import the signal library (eslint), so the client holds
  `snapshot` and `mode` in whatever "cell" it is handed; without one they are plain values with
  `subscribe`, which no component redraws on. The client satisfies T13's `SimClientLike`.
  `mode` is `'starting' | 'worker' | 'main-thread' | 'failed'`.
- **Order.** Commands leave in the order sent. At most one `advance` is unanswered; a second
  waits in the client, with everything sent after it; a newer `advance` straight behind a waiting
  one replaces it. `exportScene()` therefore answers with the world after every command sent
  before the call and none sent after.
- **`advance`** always takes at least one step, checks the clock between steps only, and with
  `budgetMs: Infinity` (or a core without a clock) reads no clock at all. `limiter` is `'paused'`
  when no time was asked for, `'cpu'` when the budget ended it, else `'none'`; the app sets
  `'fluid'`. `warpAchieved` is simulation seconds per wall second since the previous answer,
  which confirms T13's reading of `warp`.
- **`load` also answers with a snapshot**, so a scene shows before the first frame. Edits answer
  with nothing; their effect is in the next snapshot.
- **`rev`** follows the contract, not the Approach above: it is bumped when a body is added or
  removed or its meta changes (a name, colour, disk, temperature, model, type, ghost flag), and
  not by an edit of mass, position, velocity, spin or radius. The worker sends `meta` only with
  the first snapshot of a revision; the client puts the last one back.
- **Events** reach `onEvent` listeners when their snapshot arrives. Refused commands, a worker
  that could not start, and a simulation that cannot go on are all `refused` events with a
  sentence to show.
- **`extras`**: `trails` (`TrailsExtra`: `epoch`, `restart`, `ids`, `counts`, `points` as x, y,
  z, t per point, absolute Float64) and `disabled` (ids of systems switched off after an error).
  For T16: `createTrailStore()` puts the payloads back together: `apply(snapshot)` for every
  snapshot, `get(id)` gives a ring of up to 256 points, `version` changes when anything did.
  `setOption { key: 'trails', value: false | true | 'resend' }`.
- **For systems (T19, T22, T25).** Hooks run in `order`: `afterStep` first, then `claims` is
  asked for every body, then the core's own rules. A claimed body gets no acceleration from the
  three laws (other bodies still feel it) and is skipped by capture, collision and escape; what
  a system adds in `accel` moves it. `onCommand` hears every command but `advance`, `report`
  and `exportScene`. Systems are created afresh at every `load`. A body a system adds with
  `world.addBody` is removed once it has escaped; bodies from a scene or `addBody` never are.
  A system that replaces `world.meta[i]` bumps `rev` by doing so. While a system with the id
  `merger` is running, the core combines two unclaimed comparable holes only when their
  horizons touch.
- **When bodies meet.** A body on a hole's geodesics (lighter than a thousandth of it, by the
  contract's rule) is swallowed inside the horizon and gives the hole `E dm` and `L dm`. A
  heavier body, or a second hole, is taken at the pair's last stable orbit: 6 total masses when
  bound, 4 when not (see the Decision log). Ordinary bodies merge on overlap, also when they
  met and parted inside one step.

Measured on 2026-12-04 (the tests print these):

| Check | Result |
|---|---|
| 1,000 uneven slices against one advance, 2.5 orbits at e = 0.5 | relative difference 6.2e-16 |
| 200 orbits in 20,000 pieces against one advance (slow) | 2.1e-11; energy drift 6.5e-16; 33,532 steps against 23,901 |
| Capture, light body, L = 3 M | mass gained 1.000016066 m (E = 1.000015065); spin as `L dm` to 5 digits |
| A system disabled mid-orbit | state within 9e-15 of the undisturbed run |
| Budget 1 ms, 64 bodies, a clock that moves 0.4 ms per reading | every advance 1 to 3 steps, `cpu`, time always forward |
| 320 bodies (slow, real clock) | 15 ms per step in one run, 21 in another where T07's integrator alone took 19 (22 force evaluations of 0.86 ms each); an advance with a budget of 8 ms takes one step, 14 ms |
| 320 bodies, paused | 0.21 ms per snapshot |
| Trail of a circular orbit | a point every 3.5 degrees, read from inside 11 steps per quarter orbit |
| Worker in Chromium, production build under `/ergosphere/` | ran; 124 snapshots in 123 frames, capture event, export before a later edit, no request outside the folder; the same page then ran the main-thread fallback |

## Checks (tests under `tests/sim/core/`, all on `SimCore` in Node)

- Load a two-body scene, advance in 1,000 uneven slices: the result equals one long advance to
  1e-12.
- Determinism: two runs of the same command list give identical `state` arrays.
- Capture: a light body aimed at a hole is removed, the hole's mass and spin change by the
  expected amounts, one `capture` event is emitted, `rev` bumps.
- Budget: with a budget of 1 ms on a heavy scene, `advance` returns in a few milliseconds
  with `limiter: 'cpu'` and time still advances monotonically.
- Edits between advances take effect; an edit to an unknown id is refused, not thrown.
- A system that throws in `afterStep` is disabled and named in the snapshot.
- `exportScene` then `load` reproduces the state.
- With T09 and T10 in (integration test, owned by T00): the solar-system scenario runs a year
  and Earth is back within a degree.

## Progress

- [x] `SimCore`: world, load, advance with budget
- [x] Events: capture, collision, hole pair, escape
- [x] Systems hooks
- [x] Edits and export (with contract change CCR-2: a star's model and type)
- [x] Trails
- [x] Worker shell and client, with the main-thread fallback
- [x] Notes (`notes.ts`: when bodies meet, bodies that leave, how fast time can run)
- [x] Checks: 78 tests in `tests/sim/core/`, 3 slow; `npm run check:task -- T08` and `--slow`
  pass (2026-12-04)
- [x] The worker seen running in Chromium (Playwright, headless) from a production build served
  by `scripts/serve.mjs` under `/ergosphere/`, through a scratch page in `shots/` that imports
  `client.ts`. Not tried: Firefox, Safari, a phone.
- [ ] Not done here: the solar-system integration check (T00's, needs T10's scenario).

## Revisions

### Rev 2 (2026-12-04): systems' extra state, and notices

- **`SimSystem.rates` (CCR-4).** `rates.ts` joins the live systems' sets, in system order, into
  the one `extra` the integrator carries. Two copies, and who holds the truth alternates: inside
  a step the joined array is the integrator's and is copied out to each system's own `state`
  before every force evaluation and before `afterStep`; between steps each system's own array
  is the truth and is copied in after `afterStep` and after every command. A system may
  therefore reset or resize its state there. A change of any `size()` or value is treated like
  a change of the world (integrator reset). The integrator is made anew at every `load`, because
  its arrays are sized by the systems' arrays. A rate that throws disables the system; a rate
  that is not a number holds its value still.
- **For T19.** The integrator chooses its step for the bodies alone: the extra state is carried
  on those substeps but takes no part in the error control. A rate that depends on the state
  itself and changes faster than the bodies do is not integrated well (dy/dt = -k y with k dt = 2
  in a single step: 28 percent off; with k dt = 6e-3 per step: exact to rounding over 152
  steps). Proper time, whose rate depends on position and velocity only, is not affected.
- **`notice` (CCR-5).** The fall-back to the main thread, a simulation that could not start, a
  worker error, a system payload that could not be sent, and a stuck or stalled step are now
  `notice` events. `refused` is kept for commands that were refused.
- T07 Rev 2 landed meanwhile: the close pass far from the origin now goes through (the test
  prints `limiter none`). The give-up after 64 frozen steps stays, tested with a force that
  changes sign at every evaluation.
- Checks: 88 tests and 3 slow; `npm run check:task -- T08 --slow` passes.

### Rev 3 (2026-12-04): the core out of the main bundle

- The build warned that the client's dynamic import of the core did nothing. Cause in these
  paths: `import { type SimCore } from './core'` in `shell.ts`. With `verbatimModuleSyntax` that
  form leaves an empty import of the module behind; `import type { ... }` leaves nothing. Fixed
  there, in `trails.ts` and in `rates.ts` (both reached the integrator the same way).
- The fallback is now one module, `local.ts` (the core with the registry's systems), and the
  client's only dynamic import. Nothing may import it statically.
- `ids.ts` holds `MERGER_SYSTEM_ID` and `EXTRA_DISABLED` with no code behind them; `core.ts`
  and `index.ts` still export both.
- Result of `npm run build`: no INEFFECTIVE_DYNAMIC_IMPORT warning. The core itself is still in
  the main chunk, because `src/sim/systems/merger/engine.ts` (T25) imports `MERGER_SYSTEM_ID`
  from `core.ts` and the app imports every system. Measured with that one import redirected to
  `ids.ts` in a scratch build, same tree, same minute: main chunk 787.98 kB (286.69 gzipped)
  becomes 772.31 kB (281.67), and `local` becomes a lazy chunk of 16.09 kB (5.80). The
  integrator and the forces stay in the main chunk either way: the throw tool's predictor and
  the systems import them.
- **`batch` (CCR-7).** `SimCore.handle` applies the edits of a batch in order and settles
  once: one restart of the integrator, one new revision in the next snapshot. A batch is not all
  or nothing: an edit that cannot be made is refused by itself, with its own `refused` event, and
  the rest are made, so a batch leaves exactly the world the same edits sent one by one would
  (tested). All or nothing was not chosen because undoing half a batch would mean reloading the
  world, which restarts every system, and because a shower of bodies over the limit should keep
  the ones that fit. Systems hear each edit of a batch through `onCommand`, not the batch. A
  batch may hold batches, eight deep; anything in it that is not an edit is refused. The client
  treats it as any other command, so `exportScene` ordering holds (tested).
- Checks: 93 tests; `npm run check:task -- T08` passes; the fallback was run again in Chromium
  from a production build (before the batch change, which does not touch the client).

### Rev 4 (2026-12-05): capture states, Penrose infall, probes (Codex review)

- **Defect 1.** `swallow` took any finite positive energy: a 1e-6 planet at r = 1.99 M inside a
  unit hole without spin, moving at (-0.3, 0.9, 0) (not slower than light there), made the hole
  2.9648e143 solar masses in one step (the momentum's old 1e-300 floor gave E = 2.96e149).
- **Defect 2.** A valid negative Killing energy was replaced by the rest mass: a timelike state
  with E = -0.26616 (chi 0.99, r = 1.38 M in the ergosphere) added +1e-6 instead of subtracting.
- **Fix.** Invalid states are REJECTED, not repaired: dtau/dt <= `MIN_CAPTURE_RATE` (1e-6, by
  T02's `properTimeRate`; T02 Rev 2 now also returns NaN momenta, also caught), non-finite
  constants, or a mass that would not stay positive. The hole then takes the rest mass and
  Newtonian angular momentum, and a `notice` event says why (`swallow` takes an optional
  callback; the core emits it). Valid states apply the signed E and L: Penrose-process infall
  lowers the hole's mass. Past-directed input cannot arise from a coordinate velocity in
  Kerr-Schild coordinates (t-slices spacelike), so only the timelike test is needed.
- **After.** Invalid repro: hole 1.00000100000, events notice then capture. Penrose repro: mass
  change -2.661597e-7 (E = -0.266160, L_z = -5.335186), horizon area up (Christodoulou 1970).
- **Probes** (with T07 Rev 5): a probe brings a hole nothing, never survives a collision with a
  body that pulls, moves nothing it hits; centres of mass use active masses.
- Notes: the Penrose process in the body; the invalid-state fallback in the approximations.
  Tests: `tests/sim/core/capture.test.ts`, `notes.test.ts`.

## Decision log

- 2026-12-04. The main thread drives time with `advance { until }`; the worker never runs
  ahead by itself. The fluid (T22) steps on the GPU in the frame, and the two must agree on what
  time it is.
- 2026-12-04. Snapshots are whole, not deltas: at most 320 bodies of a dozen numbers each.
- 2026-12-04. The integrator is stepped straight to each `until`. A frame shorter than the
  natural step therefore costs one short step (33,532 steps against 23,901 over 200 orbits in
  20,000 frames). Stepping ahead and answering from the step's polynomial would save that; it
  was left out because an edit would then have to rewind the world.
- 2026-12-04. `rev` follows the contract (meta, additions, removals), not this plan's "edits
  bump `rev`": a drag would otherwise resend the body list and redraw every list at pointer rate.
- 2026-12-04. A light body gives the hole the conserved energy and angular momentum of its
  geodesic (`E dm`, `L dm`, from T02's `momentumFromVelocity`), not its rest mass and `r x v`:
  at the horizon `r x v` is short of the conserved value by the factor `u^t`, about 1.5 for a
  fall from rest. Thorne (1974) is cited for `dM = E dm`, `dJ = L dm` from memory; not re-read.
- 2026-12-04. Capture and merging conserve the Newtonian momentum and centre of mass, because
  that is what T07's laws conserve. For a light body at a horizon this is off by a few tenths of
  `m c` (its coordinate speed there is about c whatever it had far away). In the notes.
- 2026-12-04. Comparable bodies are not combined at "the sum of their horizon radii" as the
  Approach says: they never get there. Under T07's first-order post-Newtonian law two holes
  falling together from rest turn round at 2.9 total masses, and a circular pair spirals in to
  3.8 and then flies apart (measured). They are combined at the innermost stable orbit of the
  pair when bound, 6 total masses, and at the marginally bound orbit when not, 4 (Bardeen, Press
  and Teukolsky 1972, through T02's functions, no spin). The same holds for a hole and a body too
  heavy for the geodesic law. With a `merger` system running the horizon rule stands, as T25's
  plan expects.
- 2026-12-04. `claims` is asked once per step, after `afterStep`, not inside the force
  evaluation; the acceleration the three laws gave a claimed body is cleared and the systems'
  `accel` hooks run after that.
- 2026-12-04. Collisions are looked for with T07's measures (`gap`, `approachRate`, `locate`)
  in the core's own loop, not with `overlapDuring` and `horizonCrossing`: those return the first
  pair found, and a claimed pair that stays overlapping (a ship held inside a horizon) would
  hide every other. A bound of twice speed times step skips most pairs.
- 2026-12-04. Escape is checked once per advance, not per step. "Far" is 20 times the largest
  distance of a placed body from the centre of mass at load or at an edit, and at least 1e4
  total masses. Only bodies a system made are removed.
- 2026-12-04. Trails keep a point when the direction of travel has turned 2.5 degrees, reading
  inside a step at half that; 256 points per body in the worker and in the store. A body's
  reflex wobble makes points too: the rule knows no length scale.
- 2026-12-04. The worker posts `ready` first. Until it has, the client keeps every command it
  posted, and sends them again to a core on the main thread if the worker fails or stays silent
  for 15 s. That core is loaded with a dynamic import and cuts every advance to 4 ms.
- 2026-12-04. There is no event for "a notice", so the fall-back to the main thread and a stuck
  simulation are told as `refused` events.
- 2026-12-04. An advance gives up, with one `refused` event, after 64 steps in a row from which
  the integrator wants a next step below 16 spacings of the clock. Without this an unlimited
  advance never returns when T07's step control collapses (reported; see `core.test.ts`,
  "always comes back").
- 2026-12-05. Rev 4: an impossible capture state is rejected (rest mass, notice), not repaired: rescaling a velocity would invent the energy it hands the hole. Negative E is applied with its sign.

## Rev 5 (2026-12-05, orchestrator, for T07 Rev 6)

After `rates.toSystems()` in `afterStep`, the spins the integrator advanced (the spin system's
extra state is `world.chi`) are recorded as seen, so they are not taken for an edit that resets
the integrator every step. Spin edits by commands, the merger's remnant spin and absorption are
still detected.

## Rev 6 (2026-12-05, T22 Rev 5's agent, review finding 4)

`accrete` takes a negative mass: gas from a spinning hole's ergosphere brings negative energy at
infinity, as a point body can since Rev 4. It is refused, with a `refused` event, only when it would
leave the hole with no mass (`core.ts`, `accrete`); a non-finite mass or angular momentum is refused as
before. Test: `tests/sim/core/core.test.ts`, "feeds a hole negative energy from its ergosphere"
(chi 0.99, dM -4.484314e-7, dJz -4.550150e-6; a mass of -2 on a hole of 1 refused). Seen failing
before the change (the old check refused any negative mass).
