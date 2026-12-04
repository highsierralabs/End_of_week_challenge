---
id: T08
title: Simulation worker
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/sim/core/
  - tests/sim/core/
depends: [T00, T07]
updated: 2026-12-04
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

- [ ] `SimCore`: world, load, advance with budget
- [ ] Events: capture, collision, hole pair, escape
- [ ] Systems hooks
- [ ] Edits and export
- [ ] Trails
- [ ] Worker shell and client, with the main-thread fallback

## Decision log

- 2026-12-04. The main thread drives time with `advance { until }`; the worker never runs
  ahead by itself. The fluid (T22) steps on the GPU in the frame, and the two must agree on what
  time it is.
- 2026-12-04. Snapshots are whole, not deltas: at most 320 bodies of a dozen numbers each.
