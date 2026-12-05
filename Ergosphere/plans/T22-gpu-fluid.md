---
id: T22
title: GPU fluid, self-gravitating SPH
status: done
milestone: build-out
owner: builder agent (Claude Code), taking over a draft by an earlier builder
owns:
  - src/sph/
  - src/sim/systems/tde/
  - tests/sph/
  - tests/sim/systems/tde/
  - dev/sph.html
  - dev/sph.ts
depends: [T00, T01, T02, T08, T21]
updated: 2026-12-05
---

# T22 GPU fluid, self-gravitating SPH

## Goal

The operator's star eating (architecture §5.7): the star as tens of thousands of
self-gravitating gas particles on the GPU that stretch, come apart, fall back and form a disk,
under the exact gravity of the hole. Several stars and clouds at once.

## Approach

- **Storage.** One particle pool of `budget.fluidParticles` texels shared by all resolved
  bodies. Float textures (RGBA32F; RGBA16F is not enough for positions, so on a device without
  32F colour targets the fluid is unavailable and the star stays a point with a notice):
  position + smoothing length; velocity + internal energy; density + pressure + pool id +
  alive flag; acceleration + `du/dt`. Ping-pong pairs.
- **Units and origin** (architecture §6): per frame the CPU picks an anchor (the hole
  disrupting the largest pool) and gives every pass the anchor-relative positions of the
  massive bodies in Float32 after subtracting in Float64. Particle positions are
  anchor-relative. When the anchor changes, one pass re-bases all particles.
- **Passes per substep**, each a fragment shader over the particle texture, tiled with T01's
  `drawTiled` so no draw call exceeds the budget:
  1. *Density*: all-pairs loop over the pool (`for` over texels with a constant bound and an
     alive test), kernel from T21's chunk; update the smoothing length towards the value that
     holds a target neighbour mass.
  2. *Forces*: all-pairs again: pressure gradient (symmetric form), artificial viscosity with
     the Balsara switch, softened self-gravity, `du/dt`. Then the external field: for each
     hole within range, T02's `geodesicAccel` (the `kerr` chunk) with the particle's own
     velocity; for other massive bodies, Newtonian gravity. Law weights as in the contracts.
  3. *Integrate*: kick-drift-kick leapfrog with a single global time step per substep.
     Particles inside a horizon, or inside a star or planet, are flagged dead and their mass,
     momentum and angular momentum written to an accretion tally texture.
  4. *Reduce* (every few frames): a mip-style reduction of the minimum time-step criterion,
     the accretion tally, bound and unbound mass, and centre of mass per pool, read back with
     T01's asynchronous readback. The time step used is the last one read, with a safety
     factor, never one from the future.
- **Time.** The fluid sets the pace while it is active: the app asks it how far it can go this
  frame (substeps times the time step, within its millisecond budget), and the worker is
  advanced by the same amount. The time bar shows "limited by the fluid".
- **Resolve and retire** (worker half, `src/sim/systems/tde/system.ts`):
  - Watch every star and cloud against every hole and heavy star with T21's `fate`. On
    approach within a few tidal radii, with the periapsis of the current orbit deep enough to
    matter, emit `resolve-star`; the main-thread half uploads T21's particle set at the body's
    position and velocity, and the body becomes a *ghost* that follows the pool's centre of
    mass from the reports (so planets still feel it) and is not drawn.
  - `swallowed-whole`: never resolved; the body is captured as a point and the event carries
    the reason for the UI.
  - On reports: apply accretion to the hole (`accrete`), update the ghost; when a pool is
    essentially all accreted or dispersed beyond a radius, retire it and free its texels. A
    surviving core (partial disruption) is turned back into a point star with the bound mass.
  - If the pool is full, the oldest dispersed pool is retired first; if still full, the new
    star is resolved with fewer particles and the UI says so.
- **Stability rules** (AGENTS.md GLSL rules apply): floors on density and smoothing length;
  clamp accelerations; no NaN may be written (a NaN particle is flagged dead and counted); a
  particle that leaves to beyond a far radius is retired as unbound.
- **Dev page** `dev/sph.html`: a star alone (does it hold?), two stars colliding, a disruption
  at chosen `beta`, with energy, momentum and step-time read-outs.

## Interfaces

The particle textures handed to the renderer follow `FluidTextures` in the contracts (which
channel holds what); keep any further textures private. `src/sph/index.ts`: `createFluid(gfx, budget): Fluid` with `resolve(spec, particles)`,
`step(snapshot, wallBudgetMs): { advanced: number }`, `textures` (for T23), `reports()`,
`stats`, `dispose`. The worker system as a `SimSystemDef`.

As built (2026-12-04): `createFluid(gfx, budget, options)` returns `Fluid` with
`resolve(spec, particles, at?)`, `step(snapshot, wallBudgetMs, until?)`, `textures`
(`FluidTextures`, null while there is no gas), `reports()`, `refusals()`, `pools()` (`PoolView`:
masses in the core, bound, unbound, swallowed, energies, momenta), `fallback(poolId)`,
`radiusOf`, `retire`, `reset`, `stats`, `dispose`, plus check-only `substepExact`,
`debugRead`, `refresh`. `createTdeDriver(fluid, send)` does the talking each frame
(`frame(snapshot, budgetMs, until)`, `notices()`, `reset()`); `fluidFrameBudgetMs(targetFps)`;
`FLUID_ALL_PAIRS_MAX`; `runFluidSelfTest(gfx)`; `parabolicApproach` (`src/sph/orbits.ts`) for
scenes. Worker side: `src/sim/systems/tde/system.ts`; its read-out `snapshot.extras.tde` is
`TdeExtra` (`scene`, `encounters` with tidal radius, beta, fate and state, `resolving`,
`fluid`, `heard`); payloads `TdePayload` (`ready`, `pools`, `refused`).

## Checks

- GPU against T21's reference (through T01's self-test harness and the dev page): density and
  acceleration of a 2,048-particle star agree particle by particle to Float32 tolerance.
- A lone `n = 1.5` star of 16,384 particles holds its radius within 5 percent for 20 dynamical
  times; total energy drifts under 2 percent; momentum under 1e-4 of `M v_dyn`.
- A `beta = 1` disruption of a Sun-like star by a 1e6 solar mass hole: the star is destroyed;
  between 40 and 60 percent of the mass is bound afterwards; the measured fallback slope
  between two and ten return times is within 0.3 of -5/3; some mass has accreted and the
  hole's mass grew by exactly that amount.
- `beta = 0.5`: a core survives and is turned back into a star.
- A hole of 1e9 solar masses: `swallowed-whole`, no pool allocated.
- With spin 0.9 and an inclined orbit the returning stream's plane precesses (a measurable
  change in the debris angular-momentum direction), and does not with spin 0.
- Performance on the development GPU at the desktop tier: at least two substeps per frame at
  60 fps with 16,384 particles while the lens pass runs; no draw call over 50 ms (print the
  timings). At the phone tier's 2,048 particles the same on the software-emulated phone size.
- No GPU reset in a ten-minute run.
- `npm run check:task -- T22` passes.

## Progress

- [x] Particle textures, upload, re-basing (`layout.ts`, `fluid.ts`: seed pass, anchor shift in the drift)
- [x] Density pass against the reference
- [x] Force pass (fluid terms) against the reference
- [x] External field: Kerr and Newtonian (CCR-6: geodesic weight 1 at every distance)
- [x] Integrate, death and accretion tally
- [x] Reduction and readback; time-step control
- [x] Worker system: resolve, ghost, accrete, retire, partial survivor, swallowed whole
- [x] Dev page, physics checks, performance measured
- [ ] Smoke checks handed to T17 (written below; T17 and T14 have not taken them yet)
- [x] Wired into the app (T14 applied the `src/app/boot.ts` diff); a disruption observed in the
  real app on the dev server: scenario `tde-star-torn-apart`, panel and stream seen in screenshots

## Results of the checks (2026-12-04, development GPU through ANGLE D3D11, headless Chromium)

Run on the dev page through `window.sphDev.run(name, params)` (scratch driver
`shots/t22-eval.mjs`, not tracked). Sun-like star (1 solar mass, 1 solar radius), hole of 1e6
solar masses without spin unless said; td is the star's dynamical time sqrt(R^3 / G M).

- **GPU against the Float64 reference** (`selftest`, 2,048 particles, n = 1.5 star with a stirred
  velocity field; worst error over all particles, tolerance in brackets): density 7.1e-7 of
  itself (2e-5); Omega 2.1e-7 (5e-5); zeta 3.6e-6 of its largest (2e-4); div v 4.4e-7 (2e-4);
  Balsara 1.7e-7 (2e-3); du/dt 2.9e-7 (5e-4); corrected smoothing length 3.0e-7 (5e-5);
  potential energy 7.7e-9 (1e-5); acceleration 5.8e-6 of surface gravity (2e-4); stable step
  4.9e-8 (1e-3). Near a spinning hole (chi 0.9 tilted, 2.5 tidal radii) with a planet beside
  it: total acceleration 8.3e-7 of itself (2e-5), stable step 4.5e-8. T21's kernel test 7.7e-7.
- **A lone n = 1.5 star, 16,384 particles, 20 td** (`lone`): half-mass radius within 2.6
  percent, 90 percent radius within 2.2 percent (plan: 5); total energy drift 3.9e-6 (plan: 2
  percent); momentum 2.9e-8 of M v_dyn (plan: 1e-4); thermal over potential energy 0.501 at
  the start and 0.500 at the end (virial 1/2 for n = 1.5); 1,908 substeps in 15.4 s.
- **beta = 1, n = 1.5, 16,384 particles** (`disrupt`, read 30 td after the pass): destroyed (no
  core settles; the remnant melts from 0.31 of the star at 1 td to 0.085 at 30 td and 0.004 at
  3,500 td); bound 0.5015, unbound 0.4985 (plan: 0.4 to 0.6); fallback slope -1.56 between 2
  and 10 return times (plan: -5/3 within 0.3); no mass lost to bad numbers. The same at beta 1.2
  (bound 0.503, slope -1.67, no core made a star) and for an n = 3 star at beta 2 (bound 0.502,
  slope -1.63).
- **Accretion** (one run to 3,500 td, 927 s wall, 92,101 substeps): the gas first returns near
  1,300 td; by 3,500 td 1.04 percent of the star crossed the horizon; the hole grew by
  0.0107186000 and the `accrete` commands summed to 0.0107186005 solar masses (they differ by
  4e-10, the rounding of adding small numbers to 1e6). A compact star (hole of 2,000 solar
  masses, beta 1.5, gas back in about 100 td): hole grew 0.00123002993178, commands 0.00123002993190.
  A plunge (5e7 solar masses, 4,096 particles): 0.99371 accreted, hole gain over commands
  1 - 7e-10.
- **Partial passes** (`partial`): beta 0.6 leaves a star of 0.952 (Guillochon and
  Ramirez-Ruiz 2013 fit: 0.949), beta 0.7 a star of 0.714 (fit: 0.755); each is a point star
  again, with the mass it kept, the rest stays gas.
- **Above the Hills mass** (`swallow`, 1e9 solar masses): `swallowed-whole`, no pool, the core's
  `capture` at the horizon.
- **Spin** (`spin`, beta 1.5, orbit tilted 60 degrees, 4,096 particles, 6 td after the pass):
  the bound debris's angular momentum turned 0.0200 rad with spin 0.9 and 9.2e-6 rad without.
- **Several stars at once** (`multi`, three Sun-like stars from three directions, 4,096
  particles each): three pools live at once; bound fractions 0.502, 0.504, 0.504; mass budgets
  exact; no core made a star; no mass lost.
- **Cost** (GPU timer, one band each, other agents sharing the GPU): density 2.3 to 4.7 ms and
  forces 3.2 to 5.7 ms at 16,384 particles; longest single draw 5.7 ms (limit 50). With the
  app's budget of 11.7 ms a frame: 2 substeps a frame when the GPU is idle (5.4 ms each), 1.1
  on average when others were using it (8.4 ms each). Not measured with the lens pass running at
  the same time; T04 measured that at 2.5 to 3.5 ms. Phone tier on SwiftShader (software, on
  the CPU), 2,048 particles: density 52 ms, forces 618 ms in 32 bands (longest draw 19 ms):
  0.04 substeps per frame, so the plan's phone check is not met under software emulation.
- **In the real app** (dev server on the T22 port, T14's wiring, T23's gas layer and panel):
  scenario `tde-star-torn-apart` seen in screenshots at 4 and 20 s of wall time: at 4 s the
  panel showed 42 percent still a star, 29 bound, 29 leaving; at 20 s (13.7 days after the
  pass) "torn apart completely", 1 percent still a star, 50.1 percent bound, 49.3 leaving, the
  measured return rate on the t^-5/3 line, a red stream beside the hole, and the time bar saying
  "the gas needs small steps". Six loads of the scenario in a row: the gas started at 0.7 to 1.0
  td each time with all 16,384 particles alive and nothing lost.
- **Ten-minute run** (`soak`): 600 s, 103 disruptions one after another (beta 1, 1.5 and 2 in turn, 16,384 particles, 6 td each), 54,289 substeps, no lost context, no mass lost to bad numbers.

## Results of Rev 3 (2026-12-05, development GPU, ANGLE D3D11, production build on port 5306)

- `npm run check:task -- T22`: PASS (10 files, 70 tests; no slow tests). GPU self-test in the
  app (`selfTest`): 23 rows, none failing; the new case "shock heat radiated" du/dt 2.7e-7
  (tolerance 5e-4), acceleration 5.8e-6 (2e-4).
- `tde-tight-orbit` (Bonnerot et al. 2016's RI5e.8 and RA5e.8 orbit, 16,384 particles, geodesic
  periapsis 7.0 M, beta 6.7), bound gas outside the core read by `stats.ring` after 240 s of wall
  time (sim time about 6.4 h radiating, 10 h keeping its heat; the first gas returns at about 4.1 h):
  - radiates its heat: 78 percent of the bound gas on orbits of eccentricity under 0.3, mean
    eccentricity 0.24 (0.79 at the start), median radius 13.6 M = 1.9 r_p, circularisation radius
    13.6 M, thickness H/R 0.031; 1.0 percent of the star swallowed, nothing lost.
  - keeps its heat: 22 percent near-circular, eccentricity 0.55, median radius 65 M (beyond the
    star's semi-major axis, 47 M), H/R 0.79: a thick, extended torus; 10.5 percent swallowed.
  These are the two outcomes of their section 3.2 (thin ring at the circularisation radius
  against a thick torus between it and the semi-major axis); the ring here is still settling
  (their RI5e.8 settles by about 8 periods of the star, 22 h).
- Pace: once the stream strikes itself the step falls to 0.04 to 0.3 s (stepSetBy: neighbours
  closing at 0.4 c at 7 to 24 M), 10 to 60 simulated seconds per wall second, so a settled ring is
  not reached in a minute (see the Decision log). Cost while it runs: density 2.2 to 3.7 ms, forces
  2.9 to 4.5 ms per substep, 1 to 2 substeps per frame, frame 10 to 15 ms (mean of the pipeline).
- Before the light-speed guard the run that keeps its heat blew up at 4.6 h (particles at 7e6 c,
  u 1e14 c^2, the step 2e-8 s, the pool emptied by 11 h); with it, two particles (0.00024 of a
  solar mass) were removed in 240 s and the run went on.
## Smoke checks for T17 (`93-fluid`)

- `10-selftest`: add the fluid's rows (`runFluidSelfTest(gfx)` from `src/sph/index.ts`, 2,048
  particles, about 1 s) beside T21's kernel row in the app's `selfTest` (T14's `boot.ts`).
- `93-fluid`, once T14 has wired the fluid: load a scene with a hole of 1e6 solar masses and a
  Sun-like n = 1.5 star on a parabolic orbit with periapsis one tidal radius, started at 3.3 tidal
  radii (`parabolicApproach` in `src/sph/orbits.ts` gives the state). Expect a `resolve-star`
  event within a few frames, `snapshot.extras.tde.encounters[0]` with fate `disrupted` and state
  `resolved`, `extras.tde.fluid === true`, the star's `meta.ghost` true, no NaN texels in the
  captured frame, and frame time within the tier's budget while the gas is stepped.
- A star thrown at a hole of 1e9 solar masses: a `swallowed-whole` event and no `resolve-star`.

## Revisions

- **Rev 2 (build-out):** hashed-grid neighbour search and grid-pyramid gravity for 100,000 or
  more particles behind the same interface. See `BACKLOG.md`. (Not started.)

- **Rev 3 (2026-12-05): cooling, the fed disk, the light curve's data, cloud check, and the
  second review's fixes.** Done by a build-out agent; T21 Rev 2 and T23 Rev 3 hold the other halves.
  - Review fixes, each with a test written first and seen failing (finding 4's test documents the
    old answer through `fate` without the new flag):
    1. A star is claimed by the worker from the moment it is asked for (`claims` holds every
       ghost; an unreported ghost flies on in a straight line from its `resolving` state). Test:
       a radial fall through the hole in one advance has `resolve-star`, no `capture`, the star
       still listed (`tests/sim/systems/tde/system.test.ts`).
    2. A heavy pass keeps the band count it started with across frames (`src/sph/bands.ts`,
       `drawBands`). Test with the reviewer's 30.1 then 29.9 ms: every row drawn once.
    3. Core-removal marks only accumulate; a drift records what it applied and only the end of
       that substep clears it, and only if nothing was marked since (`src/sph/mask.ts`).
    4. The tde system passes the geodesic integration's plunge/turn verdict to T21's `fate`.
    5. Hole and body slots are held for a body that left until a readback requested after it left
       has been counted; deaths in the slot are read against that body's last state
       (`src/sph/slots.ts`; `requestReadback` passes the attribution field).
  - **Cooling** (`FluidOptions.shockHeating`, `Fluid.setShockHeating`, `src/sph/cooling.ts`): the
    force pass splits du/dt into the reversible p dV part and the viscous (shock) part and keeps
    `u_shockHeat` of the second. The driver applies the visitor's choice every frame
    (`coolingMode`, default `efficient` = 0; `adiabatic` = 1). GPU self-test case 3 compares with
    T21's `shockHeating: 0`.
  - **Feeding the disk** (worker, `system.ts`): `pools` reports' `accreted` are summed per hole
    into an exponential average over one orbit at the ring (2 r_p); in Eddington units (T03's
    `eddingtonAccretionRate`) it is written into the hole's `meta.disk` (a new meta entry, so a
    new snapshot revision) when it moves by more than 10 percent: a hole without a disk gains one
    (outer edge at the ring, display 6,500 K) above 0.01 and loses it below 0.003; a hole with a
    disk gets its own rate plus the fed one and gets its own disk back afterwards; capped at 100.
  - **For the panel and checks** (`fluid.ts`): `accretion(poolId)` (cumulative swallowed mass per
    readback, thinned to 512 points), `PoolView.closest`/`closestAt` about the pool's own hole,
    `stats.accreted`, `stats.shockHeating`, check-only `ring(poolId)` and `stats.ring` (shape of
    the bound gas: circular share, eccentricity, circularisation radius, H/R) and
    `stats.stepSetBy` (which particle set the time step).
  - **Gas clouds (backlog A12)**: the throw tool's cloud is already resolved by this system and
    seeded by the driver with T21's `sampleCloud`; tests added (worker and driver).

## Decision log

- 2026-12-04. All-pairs sums first: exact self-gravity, no sort, no domain, nothing subtle.
  Measured cost decides whether and when the neighbour grid is worth building.
- 2026-12-04. The fluid lives on the main thread's GL context and the worker keeps a ghost
  body: WebGL2 has no compute in a worker that could share the particles with the renderer
  without copying them every frame.
- 2026-12-04. Taken over from an earlier builder's uncommitted draft (stopped by a usage limit).
  Kept: the passes, the reduction, the driver, the worker system, the self-test, the dev page.
  The draft had already made the geodesic law weight 1 at every distance (CCR-6) in both
  `external.ts` and `passes.glsl.ts`; the Node test `tests/sph/external.test.ts` now holds the
  shader source to it (no blend, no `smoothstep`) and the GPU self-test holds the arithmetic.
- 2026-12-04. All-pairs measured at 16,384 particles: density about 2.3 to 3.3 ms, forces about
  3.2 to 4.2 ms by the GPU timer, one band each (well under the 50 ms per draw). That fits, so the
  plan's fallback (the neighbour grid, Rev 2) is not needed for the desktop tier. The pool is
  capped at `FLUID_ALL_PAIRS_MAX` = 16,384 whatever the tier asks: the ultra tier's 32,768 would
  cost four times as much, about 23 ms a substep.
- 2026-12-04. The worker turns no star into gas until a main-thread fluid has sent a `ready`
  report since the scene was loaded (`TdePayload` kind `ready`, read-out `TdeExtra.fluid` and
  `heard`; the driver resends while the read-out says it has not been heard). Reason: the worker
  system is in the registry, the app shell does not yet create the fluid, and without this a
  star thrown at a hole became an undrawn ghost forever. Without a fluid the fate is still
  judged and shown and the star flies on as a point.
- 2026-12-04. `fluidFrameBudgetMs(targetFps)` gives the gas 0.7 of a frame (11.7 ms at 60 fps):
  two substeps of 16,384 particles, about 5 ms left for the lens pass (T04 measured 2.5 to
  3.5 ms) and the rest.
- 2026-12-04. Core rules, from measured remnant traces (n = 1.5, 1e6 solar masses): the window
  over which a core must hold its mass to 2 percent went from 1.5 to 3 dynamical times
  (`CORE_SETTLED_TIMES`), and a core that has grown more than 5 percent above the least it has
  been (`CORE_REGROWTH`) is never made a star again. At beta = 1.2 the remnant fell to 0.11 of
  the star at 1 td, the stream collapsed back into a clump of 0.16 by 3 td that held for about
  1.5 td and then melted at 4 to 5 percent per td (same at 4,096 and 16,384 particles); the old
  window made that clump a star in the three-star check, and a compact star at beta = 1.5 (hole
  of 2,000 solar masses) became a star of a few percent. Survivors at beta 0.6 and 0.7 only ever
  lose mass.
- 2026-12-04. The plan's partial check at beta = 0.5 sits exactly on T21's onset for n = 1.5
  (Guillochon and Ramirez-Ruiz 2013: mass lost about 2e-4 of the star there). The geodesic
  periapsis put beta a hair under 0.5, the fate was `untouched` and no gas was made. The check is
  run at beta 0.6 and 0.7 instead, where the fit predicts 5 and 25 percent lost.
- 2026-12-04. The plan's beta = 1 check uses n = 1.5: an n = 3 star is destroyed only from
  beta 1.85 (T21). An n = 3 star at beta 2 is run as well.
- 2026-12-04. The fallback slope is measured from the particles' orbital energies (T21's
  `fallbackFromParticles`, the frozen-in rate of Lodato, King and Pringle 2009) between 2 and 10
  most-bound return times, read at 30 td. The gas itself first returns at about 1,300 td, so
  running to 10 return times (22,000 td) for a direct count was not done; one run to 3,500 td
  measured the first accretion instead.
- 2026-12-04. Found by watching the real app (T14 wired the driver from the diff above), not by
  the dev page, whose rig advances the worker in small steps:
  - At the scenario's warp one `advance` can carry the worker from before the watch radius to
    beyond the closest approach, so the star was seeded where the snapshot had it, already past
    the hole, whole, and was soon made a star again. The worker now lists every star waiting for
    its gas with its state at the moment it was resolved (`TdeExtra.resolving`), the driver
    resolves from that list (once per scene, id and time; the events only when the list is
    absent), and `Fluid.resolve(spec, particles, at)` starts the gas at that moment. The app
    holds the worker (`max(snapshot.t, fluid.time)`) until the gas catches up. Six loads in a row
    all seeded at 0.7 to 1.0 td, with the worker up to 6.3 td ahead.
  - The first snapshots after a load can reach the watch radius before the fluid's `ready`. A pass
    judged then waits in state `approaching` and is resolved as soon as `ready` arrives while the
    star still falls in; it is `passed` once it moves outward.
  - Pool ids are body ids, the same on every load of a scenario. The worker numbers its scenes
    (`TdeExtra.scene`); the driver drops its gas when the number changes and tags `pools` and
    `refused` reports with it; the worker ignores reports about another scene. Without this a
    report about the last load's gas retired this load's star.
  - The mask that removes a condensed core from the gas survived the pool being freed and killed
    the next star seeded in the same texels; `free` now clears the pool's marks.
  - A remnant of a destroyed star was made a star again when two readbacks a few dynamical times
    apart happened to agree: the steadiness test now also needs `CORE_SETTLED_READS` = 4
    readbacks, and a core is made a star only within `CORE_DECIDE_TIMES` = 30 td of the gas's
    closest approach (the remnant at beta = 1 melts ever more slowly and would pass late).
- 2026-12-04. `reduce.ts` asks T02's `isTimelikeVelocity` before `momentumFromVelocity` (T02 Rev 2
  returns NaN for a velocity at or past light speed); the fallback (rest mass, x cross v) was
  already there for a NaN.
- 2026-12-05. Rev 3, cooling: the efficient-cooling limit drops the viscous heating (T21's
  `shockHeating` = 0) rather than relaxing toward a floor temperature on a dynamical time. It
  needs no per-particle store and no stellar-entropy estimate, an undisturbed star is exactly as
  before, and it is Bonnerot et al.'s (2016) "every increase of thermal energy is instantaneously
  radiated away" in its entropy form. The fluid's own default stays adiabatic (the checks above
  were run that way); the app's default, through the driver, is efficient.
- 2026-12-05. Rev 3, measured in the real app (`tde-tight-orbit`, 16,384 particles): with either
  choice the global step falls from about 100 s to 0.04 to 0.3 s once the stream strikes itself:
  the particle that sets it (`stats.stepSetBy`) sits at 7 to 24 M with neighbours closing at 0.35
  to 0.5 c (signal speed 0.7 to 1.0 c, h 0.04 to 0.2 M). That is the shock, resolved, not a fault;
  with one time step for all particles it holds the whole gas to 10 to 60 simulated seconds per
  wall second through the first crossings. Individual (block) time steps would lift it; the
  neighbour grid (Rev 2) would not. Recorded as a backlog item for the orchestrator.
- 2026-12-05. Rev 3, the disk feed is smoothed over one orbit at 2 r_p, not over a viscous time:
  the picture should answer within a visit, and Bonnerot et al. (2016, section 4.4) estimate a
  viscous time shorter than the circularisation time when cooling is inefficient. The notes say
  the disk follows the horizon crossings faster than a real disk would.
- 2026-12-05. Rev 3, slots: a body that wants a slot while every slot is held for one that left
  waits unfelt for a readback (a few frames); with MAX_HOLES and 8 body slots this needs more
  heavy bodies near the gas than the scenes have.
- 2026-12-05. Rev 3: a particle whose speed reaches c is buried as not finite (counted as lost).
  Newtonian pressure has no speed limit; hot gas near the hole pushed particles past c, the
  geodesic acceleration of a superluminal particle is meaningless and the error spread through its
  neighbours. No timelike geodesic outside the horizon has a Kerr-Schild coordinate speed of 1
  (ingoing light has exactly 1), so the guard touches nothing physical.
