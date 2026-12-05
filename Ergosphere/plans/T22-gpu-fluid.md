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
  3. *Integrate*: kick-drift-kick leapfrog with a single global time step per substep (Rev 4: a
     power-of-two step per particle, `blocks.ts`; the global step stays for checks).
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

## Results of Rev 4 (2026-12-05, development GPU, ANGLE D3D11, other agents sharing the GPU)

Production builds in `shots/t22r4/` served on port 5310 (scratch drivers `shots/t22r4/watch.mjs`,
`eval.mjs`, not tracked); scenario `tde-tight-orbit` (warp 2,000 s/s), 16,384 particles, gas
radiating its heat; "circular" is `stats.ring.circular`, the share of bound gas on orbits of
eccentricity under 0.3.

- **Pace** (simulated seconds per wall second, readings every 10 s of wall time):
  - before (Rev 3 code, `dist-before`): after the first return (4.1 h, 25 s of wall time) 8 to 37 s/s
    for a minute and a half, then 30 to 140; circular share 0.13 at 120 s of wall time, 0.47 at
    170 s, 0.70 at 230 s (6.6 h). An intermediate Rev 4 build in global mode
    (`ergosphereFluidBlockSteps = false`) gave the same: 0.46 at 170 s, 0.68 at 230 s.
  - after (per-particle steps, final build): 48 to 940 s/s, through the collisions 100 to 410;
    circular share 0.18 at 40 s of wall time, 0.49 at 50 s, 0.66 at 60 s, 0.72 at 70 s, 0.96 at
    90 s, 1.00 from 120 s (8.9 h): median radius 14.9 M, circularisation radius 14.1 M (2.0 r_p),
    eccentricity 0.16, H/R 0.017; nothing lost to bad numbers. An earlier build gave the same
    within 10 s of wall time. The time bar read "about 6.2 minutes per second" at 90 s against
    "about 48 seconds per second" before. Screenshots `shots/t22r4/after-*.png` and `before-*.png` (looked at: the fed
    disk T03 draws at the hole covers most of the ring at the default camera; reported).
  - Where the work goes (profiled per pass, `globalThis.ergosphereFluidProfile`): per tick on
    average 0.15 to 1.1 ms for the split density sums and 0.4 to 1.2 ms for the force sums, every
    other pass 0.003 to 0.05 ms; 4 to 30 ticks a frame.
- **Same results** (dev page `compare`, final code, the global runs being the reference; tolerances
  in `dev/sph.ts`): lone n = 1.5 star, 16,384 particles, 20 td: half-mass radius change 0.0237
  global, 0.0254 blocks (difference 0.0017, tolerance 0.02); 90 percent radius difference 3e-4;
  energy drift 4.0e-6 global, 1.3e-4 blocks (plan: 0.02); momentum 3.4e-8 and 1.4e-5 of M v_dyn
  (plan: 1e-4); 1,913 substeps in 15.7 s against 1,732 ticks in 11.4 s. beta = 1 disruption, 30 td:
  bound fraction 0.5010 global, 0.4984 blocks (0.5192 before BLOCK_ORBIT_SCALE, the bias that made
  it); fallback slope -1.552 and -1.562 (difference 0.010, tolerance 0.15); remnant share at 1 and
  10 td within 0.001 and 0.004; nothing lost to bad numbers. `compare`: pass.
- **Shared pool** (dev page `share`: three Sun-like stars at a hole of 4e6, each asking for the whole
  pool, as stars thrown one by one): three pools at once with 4,096, 8,192 and 4,096 particles (the
  first halved twice), bound fractions 0.496, 0.496, 0.481, mass budgets exact, nothing lost, two
  notices "To make room for this star, the gas already being simulated now uses fewer particles;
  this star is simulated with about 8,192." (and 4,096). Pass.
- **Three stars** (`tde-three-stars`, the scene another agent saw crash headless Chromium): two runs of
  90 and 100 s in the production build, no crash, nothing lost, the gas keeping up with the warp
  (about 50,000 s/s) until the gas returns; the longest pass, profiled, the force sums of a tick
  that kicks every particle: 3.5 ms (the 50 ms limit is far). The crash was not reproduced. Found
  on the way and fixed: a gas on long steps stood still for good once the frame's advance became
  shorter than its finest tick (the clock now refines to fit), and a cost model that a bad early
  timing could talk into issuing many frames' worth of ticks at once (ticks now also stop at twice
  the budget by the uncorrected estimate and at the budget in CPU time).
- **check:task T22**: PASS (11 files, 82 tests). **Smoke** (`--only fluid --port 5310`, the
  final build): 16 passed, 0 failed.
- **GPU self-test** (dev page, the app's `selfTest` and the smoke): 27 rows, none failing. New: one block tick
  with every particle kicked against one global substep: position 0 (of the radius), velocity 4e-8
  (of the star's speed), energy 6.6e-8 (tolerance 2e-5); the GLSL twins of blockStep, blockWakeEnd and
  blockSplitLog2 equal blocks.ts in all 120 cases.
- **Not the same: when the ring forms in simulated time.** With per-particle steps the circular
  share reaches 0.5 at 6.3 to 6.8 h of gas time in five runs (6.6 h in the final build), against
  5.7 to 6.0 h in three global runs (the end state agrees: radius about 2 r_p, eccentricity 0.1 to
  0.2, thin). Halving every step (BLOCK_SAFETY 0.5) and a four times finer
  orbital limit did not close it; one block run with every particle forced onto the finest step
  reached 0.5 at 6.25 h. The cause is not found (see the Decision log); the global runs differ
  among themselves by about 0.25 h.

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

- **Rev 4 (2026-12-05): per-particle (block) time steps, and several stars sharing the pool.**
  Done by a build-out agent. `FluidTextures`, `createFluid`, `createTdeDriver` and
  `fluidFrameBudgetMs` are unchanged; `FluidOptions.blockSteps` (default true), check-only
  `Fluid.blockTickExact`, `stats.steps`, `stats.blocks` are new.
  - `src/sph/blocks.ts`: the power-of-two hierarchy (Springel 2005, section 4.2; Price et al. 2018,
    section 2.3.4 and appendix A.6): `blockStep` (a kicked particle's next step: the largest power of
    two at most its stable step, at most twice its last, on its own grid, within BLOCK_LIMIT = 2 of
    its neighbours), `blockWakeEnd` (Saitoh and Makino 2009: a particle on a step more than
    BLOCK_LIMIT times a neighbour's new one is cut short), the block clock (finest tick from the
    readback, finer at any tick, coarser one level at a time where the grid passes, a new block
    every 2^12 ticks), `activeByLevel` (the frame budget's estimate). Tests: `tests/sph/blocks.test.ts`.
  - `src/sph/blocks.glsl.ts`: ten passes per tick (drift all; list the active particles by row
    counts and offsets; their density and force sums split over up to 4 x 16,384 fragments; gather,
    finish and kick the active ones, carry the rest; their next steps; list the wakers and wake their
    neighbours). The physics is the global passes' own functions (`passes.glsl.ts` now has
    `sphDensitySum`, `sphDensityFinish`, `sphForceSum`, `sphForceFinish`, `sphDriftEnd`); `coef.x`
    no longer holds the energy (the force pass takes it from the predicted state). New in the force
    sum under per-particle steps only: a particle closing in from outside the kernels bounds the
    step (time to reach the kernels plus a Courant time at the closing speed), the orbital step
    limit is BLOCK_ORBIT_SCALE = 0.25 of the global one and keeps shrinking down to one horizon
    radius (two for the global step; with two, plunging particles reached light speed and were
    counted lost in `tde-three-stars`). The clock refines to fit a frame's `until`; the ticks of a
    frame stop at the budget by the GPU timer's estimate, at twice it by the uncorrected estimate
    and at it in CPU time.
  - Pool sharing (orchestrator's request after visitor QA: three stars thrown at Sgr A*, two
    refused): a star that finds no room gets an equal share (the pool over the gas bodies, a power
    of two); the largest pools are halved at the next exact readback (every other live particle kept,
    twice as heavy, h times 2^(1/3)) and it is seeded then. Refused only when 8 pools exist, with a
    message that says the star flies on as a point.
  - Dev page: `compare` (block against global, lone star and beta = 1), `share` (three stars each
    asking for the whole pool at a hole of 4e6), `blocks=0|1` on the other checks.

- **Rev 5 (2026-12-05): fixes from Codex's review of the GPU fluid, and the fed disk's edge.** Done by a
  build-out agent. Each finding has a test written first and seen failing (the extracted functions were
  first written with the Rev 4 behaviour, run red, then fixed).
  1. *Pool sharing kept half the mass* (HIGH). Three newcomers queued before one readback took a
     16,384-particle star straight to 4,096, and the resize kept every other particle with twice the
     mass: half the star vanished uncounted, and alternating +-0.01 c velocities left +0.005 solar
     masses times c. Now `src/sph/share.ts`: `planRoom` (the old `planHalving`, pure) and
     `coarsenPool`, which cuts the live particles into `target` groups of close neighbours (a k-d
     split, sizes differing by at most one, whatever the factor), each becoming one particle at the
     group's centre of mass with its mean velocity, its mean internal energy plus the kinetic energy of
     the motion inside the group, and h' = (mean h^3 m'/m)^(1/3); every particle weighs live mass over
     kept; one uniform shift of velocity and position and one uniform change of u put momentum, centre
     of mass and kinetic plus thermal energy back on the true totals. Test `tests/sph/share.test.ts`:
     before 0.5 solar masses kept, momentum 0.0050, energy off by 0.50 of itself; after mass 1 to
     1e-12, momentum under 1e-9, energy to 1e-5, also with 14,043 live particles (groups of 3 and 4).
     GPU (dev page `share`, `together=1&stars=4`: a star, then three asking 4,096 queued together):
     16,384 to 4,096 particles of 1/4,096 each, four pools, every mass budget exact, nothing lost.
  3. *Stall at low warp* (HIGH). Two causes, both fixed. (a) The block clock refuses a tick under
     top/2^22 and the gas then waited for good: `fitTick` (`blocks.ts`) now answers `sync` when no
     legal tick fits, and `fluid.step` takes one global substep of the whole room (everyone kicked)
     and starts a new block (`Work.sync`, `stats.blocks.syncs`); the least room worth a step is now 8
     units in the last place of the gas's clock (`roomFloor`), not 1e-9 of it (5e-7 s a week in,
     more than a frame's advance at 1e-6). (b) Found in the app: an advance asked at the old warp and
     answered after the warp was lowered left the world ahead of the app's clock, and every later
     request fell behind it (T13 Rev 5). Tests: `tests/sph/blocks.test.ts` drives T13's clock, the
     block clock and the worker's hold together (warp 2,000 then 1e-6; 1e-6 from the start; 1e-6 a
     week in): before 0 s of simulated time in 600 frames, after 1e-5 s (the warp). In the app
     (`tde-star-torn-apart`, warp lowered from 1e5 to 1e-6 with the gas active): before, 0 s in 20 s
     of wall time; after, 9.9e-6 s in 10 s, one synchronising substep a frame.
  4. *Signed energy at a Kerr horizon* (MEDIUM). `reduce.ts`'s `swallowedBy` kept E only in (0, 4) and
     otherwise handed the hole the rest mass and Newtonian L. It now applies the point body's rule
     (absorb.ts, T08 Rev 4): valid when `properTimeRate` > MIN_CAPTURE_RATE and the constants are
     finite, E with its sign. Reports carry `rest` beside the signed `mass` (`TdePoolReport.accreted`);
     the driver sends any non-zero finite `mass`; T08's `accrete` takes a negative one unless it would
     leave the hole massless (T08 Rev 6); the fed disk counts `rest`. The reviewer's case (chi 0.99,
     (1.5, 0, 0), v (-0.5, 0, 0), 1e-6): before dM +1e-6, dJz 0; after dM -4.484314e-7, dJz
     -4.550150e-6 (tests in `reduce`, `driver`, `tde/system` and T08's `core` tests).
  5. *Neighbours kicked together 8 steps apart* (MEDIUM). The step pass flags a particle a waker also
     when its own step fell; the wake pass now cuts particles kicked at the same tick too (their new
     step starts now, so it stays a power of two, and they become wakers), runs BLOCK_WAKE_ROUNDS = 2
     rounds, and runs at a block's end as well (rebased time 0). `blockSelect` in `blocks.ts` is the
     TypeScript selector of passes 9 and 10. Tests: the reviewer's case (steps 4 at 8, stable 1 and
     8): before 1 and 8, after 1 and 2; the same at a block's end; random chains: within 2 over two
     hops, within 4 over four (a longer chain finishes at the next kicks). GPU self-test case 6
     (2,048 particles brought to step 4, then stable 1 for even texels and 8 for odd, 71,297
     neighbour pairs): largest ratio 8 with the wake rounds off (the Rev 4 behaviour for particles
     kicked together), 2 with them.
  6. *A surviving core lost its pull* (MEDIUM). The field left out every pool's `bodyId`; a condensed
     pool now stands for its body no more (`gasBodyIds` in `external.ts`), so the star, a point again
     once the worker releases it, pulls on its debris and takes what falls on it (it is in the body
     slots, which are also the absorption slots). Test `tests/sph/gasbodies.test.ts`.
  - *The wake pass's worst draw* (dev page `wake`: 16,384 particles, one tick that kicks everyone with
    every particle a waker, the draw timed by the CPU between two waits for the GPU, five runs): 3.9,
    3.9, 9.5, 8.1, 12.8 ms (others sharing the GPU); limit 50. Not tiled.
  - *The fed disk's edge* (orchestrator's request): observed in this build at 14.1 M = 2 r_p (not 40 M),
    i.e. on the ring itself (13 M), covering it at the default camera. Now FED_DISK_RING_SHARE = 0.65 of
    the ring, at least FED_DISK_MIN_M = 8 M: 9.2 M in `tde-tight-orbit`, the red ring visible outside
    the disk (screenshots `shots/t22r5/disk-before-100s.png`, `disk-after-100s.png`, not tracked).
  - New check-only API: `Fluid.blockScriptExact`; the step pass's `u_test` uniform (zero in the app).
  - Seen, not established: in two `tde-tight-orbit` runs the circular share reached 0.4 to 0.5 at 5.9 h
    of gas time, against 6.3 to 6.8 h in Rev 4's block runs and 5.7 to 6.0 h in its global runs. The
    reconciled limiter is a candidate for Rev 4's unresolved delay; two runs do not show it.

- **Rev 6 (2026-12-05): programs compiled and warmed before the first star (backlog D4).**
  On opening `tde-star-torn-apart` the passes were linked and first drawn in the same frames: the
  first draws waited for their links, and each program that writes two to four attachments was
  built again at its first draw (ANGLE Direct3D 11, T01 Rev 3), 60 to 350 ms each, back to back.
  `build` is split: `buildPrograms` makes the programs (no particle texture); `Fluid.prepare()`
  starts their links and resolves after the kit's `prepare` has warmed the multi-attachment ones,
  one per animation frame. The shell (T14 Rev 8) calls it when the worker first asks for a star to
  become gas and holds time until it resolves. Largest gap on opening the scene: 4,354 to 243 ms
  at the desktop tier (most of the old one was the lens's, T04 Rev 8), 546 to 431 ms at the phone
  tier. The largest single build left is the block force sums pass (27 kB, four attachments), about
  0.35 s: one shader, so it cannot be split further by scheduling.

- **Rev 7 (2026-12-05): a star heavier than a tenth of the hole is no tidal disruption (visitor QA
  finding 2), and the pace after a throw (orchestrator's question).** With T21 Rev 4 and T23 Rev 8.
  - `system.ts`: before deciding a pass by a hole, `tidalApplies(M, m*)` (T21): when the hole is not
    TIDAL_MASS_RATIO_MIN (10) times the star, the watch is recorded with `comparable: true`, fate
    `untouched`, state `passed`, no `resolve-star`, no ghost; the core moves the two as points
    (and captures at the horizon as it would any star). `TdeEncounter.comparable` (protocol.ts) and
    `comparableNotice(star, hole)`; the driver says it once per approach as a notice (the shell
    shows driver notices as toasts). The threshold is the one `HEAVY_RATIO` already uses for star
    on star, argued in T21 Rev 4. A Sun at the default 10-solar-mass hole is exactly at the line and
    is still a tidal encounter (a test holds both sides).
  - Pace, measured in the production build (`shots/gasvis/pace.mjs`, sim time every 0.5 s of wall
    time; units of the sim clock, 1 = 4.93 microseconds): "Build your own" (hole of 10, Sun-like star
    thrown, the shell's warp 8.3 minutes per second, closest approach promised in 9.8 s). `pacing`
    (StepResult.active) was false for the first 0.9 s while the worker waited for the programs
    ("Preparing the gas simulation", time held by the shell, not by the gas), true from 1.4 s when
    the 8,192 particles existed; from 1.4 to 11.6 s the clock ran at 0.85e8 to 1.3e8 per second,
    which is the warp (8.3 min/s = 1.0e8): the gas did not throttle the approach. The slowdown starts
    at the closest approach, 11.6 s: 7e6, then 1.4e5 to 2.3e5 per second (0.7 to 1.1 s of sim time
    per second), set by one particle (`activeByLevel` 1) 100 to 190 gravitational radii from the
    hole at 0.06 to 0.12 c on the finest tick (116 clock units, 12 M of the hole's time), 14 to 29
    ticks a frame. That is the orbital step limit of debris swinging past a 10-solar-mass hole, where
    a whole orbit takes milliseconds: real, not a pacing error. At Sagittarius A* the same throw kept
    the warp (1e8 per second) from the throw until the star was swallowed at 13.8 s. `active` is
    therefore already false until the star is resolved (`anyPool`); not changed. What would lift the
    stellar-mass case: taking particles that will surely cross the horizon early (their constants of
    motion are already what the hole gains), or a cap on how far a single particle may hold the
    clock; neither done here (reported).
  - Tests: `tests/sim/systems/tde/system.test.ts` (2: a 20-solar-mass star at a 10-solar-mass hole is
    comparable and never resolved; a Sun at a hole of 10 is still judged), `tests/sph/driver.test.ts`
    (1: the notice once, by name, nothing resolved, the step not active).

- **Rev 8 (2026-12-05): one encounter per star and perturber (final independent review, finding 1).**
  The watch was keyed by the star alone, so the first heavy body to come near took the star's only
  slot: a Sun with holes of 5 and 1e6 solar masses, the small hole first in the body array, got the
  small hole's `comparable` watch and the massive hole's disruption never fired (swapping the two
  gave `resolve-star` at beta 3.6). `system.ts` now keeps the watches by star and then by heavy body;
  each pair is judged, re-armed and forgotten on its own. When two pairs would turn the star into
  gas in the same step, `stronger` picks one: `disrupted` over `partial`, then the larger beta, then
  the heavy body's id that sorts first; the others are marked `passed`. The snapshot lists every
  pair, a star's acting one (resolved or swallowed) first, so readers that take the first encounter
  for a body (T30's `encounterOf`, T23's panel) get it. The fed disk's ring reads the pair of the
  hole being fed. Tests (`tests/sim/systems/tde/system.test.ts`, 3, each seen failing first): the
  Sun with a comparable hole of 5 and a hole of 1e6, both body orders, resolved by the massive one
  with both encounters listed; two disrupting holes (1e6 and 2e6), both orders, the same anchor.
  `npm run check:task -- T22`: PASS (13 files, 108 tests).

- **Rev 9 (2026-12-05): a plunge is swallowed whole, and the fed disk fades (visitor QA 3, finding 1).**
  At Sagittarius A* a Sun thrown straight in: the throw tool said "swallowed whole" (T20 Rev 7's
  `plunge` verdict: fate `disrupted`, no closest approach), the worker recorded `disrupted` and made
  gas, the gas fell in and the hole gained a disk at the cap, `{mdot: 100, outer: 13}`, which stayed
  and blacked out the sky. Measured before in the production build (`shots/qa3fix/plunge.mjs`): disk
  null at 8 and 16 s, `mdot 100` at 24 and 40 s.
  - `system.ts`: `isPlunge(w)` (fate `disrupted`, periapsis not above 0). Such a pass is handled as a
    star swallowed whole: state `swallowed`, the `swallowed-whole` event, no gas; the fate stays T21's
    `disrupted` with beta infinite, which the panel's plunge words key on. `feed` ignores gas of a
    plunging pass. After: state `swallowed`, disk null at 2, 8, 16, 24 and 40 s.
  - The fed rate follows the measured rate down over `FEED_FALL_SHARE` (0.5) of its rising time
    and is never held above the cap's rate (it used to sit 1e4 times above it for a dozen smoothing
    times); below `FEED_OFF` for `FEED_OFF_HOLD` (1) orbit at the ring, the disk goes. Its rate is
    never written as zero. Unit test: a 1e5-Eddington burst for one orbit, then nothing: below the cap
    after 0.07 orbits, gone after 6.3 (before Rev 9: about 17). An eighth of an orbit was tried first:
    in `tde-star-torn-apart` the disk came and went between readings 10 s apart; with half and the
    hold, 3 to 10 Eddington from 60 to 120 s, no gap.
  - A comparable pair (Rev 7) is flagged `comparable` only for a pass that comes within the tidal
    radius or to contact: Cygnus X-1's supergiant on its wide orbit raised the driver's notice ("if
    they meet...") over the opening picture (T10 Rev 8).
  - Tests: plunge into Sagittarius A* (swallowed, capture, no disk); the fade; the wide comparable
    orbit; the Rev 2 claim test now uses a deep pass (beta 4), since a radial fall is a plunge.
  - Notes `gas-feeds-disk`: the fade and the plunge.

- **Rev 10 (2026-12-05): one star, one event a step (final Codex review, finding 1, high).** Two
  holes could act on the same star in the same step: `watch` emitted `swallowed-whole` inside its
  loop over heavy bodies and `resolve-star` for another hole's disruption after it, so a visitor saw
  debris from a star the simulation had just declared swallowed (reproduced: `swallowed-whole` for
  hole B and `resolve-star` for hole A, both at t = 1). `system.ts` now collects the step's
  candidates first (the swallowing pass and the disrupting pass, each chosen by `stronger`) and acts
  on one: a swallow before a disruption, then fate, depth and id; every other pending pass of the
  star is marked `passed`. Tests (`tests/sim/systems/tde/system.test.ts`): a Sun with a hole of 1e6
  disrupting it at beta 2 and a hole of 1e5 it falls straight into, both body orders: one event,
  `swallowed-whole` by the plunging hole, one acting encounter (seen failing first on the old code:
  2 events). The Rev 8 test "picks the same hole in either body order" had the second hole moving
  with the star, which made the star plunge into it: it passed with both events, the defect itself.
  Its hole now moves past the star (`relVel` [0.04, -0.196, 0], about a parabolic pass at half its
  tidal radius) and it asserts both closest approaches are outside the horizon and no swallow.
  Not changed: a swallow decided in an earlier step does not stop a later disruption by another
  hole while the star is still a point (each pass is judged in one hole's field; the swallow may not
  happen in a pair of holes). `npm run check:task -- T22 --slow`: PASS (13 files, 112 tests; no
  slow tests found).
- **Rev 11 (2026-12-05): the fed disk fades in (release-candidate test).** In "A star on a tight
  orbit", about 11 s after opening, a white ring and glow appeared round the shadow between two
  samples half a second apart. Measured in the production build (GPU Chromium, ANGLE D3D11): the
  exposure meter and the gas's accumulation scale and probe did not move; the hole's disk went from
  none to `mdot` 100 (the cap) in one snapshot, and the picture's mean brightness from 4.4 to 7.5.
  The returning stream arriving is physical, but the smoothed rate's first fold after a burst of
  returning gas is already at the cap, so the disk switched on at full light. Now a fed disk rises
  over `FEED_RISE_SHARE` (a quarter) of an orbit at the ring in `FEED_RISE_TICKS` (24) steps,
  geometrically from `FEED_RISE_FROM` (1e-3 Eddington rates) to the rate it is fed at; every step
  of the rise is written (the `FEED_STEP` gate applies after it). In the app it now goes 0.001,
  0.003, 0.01, ..., 0.5, 0.9, 6, 100 over about 3.7 s at the scene's own speed, the mean brightness
  4.3, 4.4, 4.6, 4.7, 4.9, 5.0, 5.2, 6.0. The shadow's inside turning grey-blue at full rate is the
  post pass's bloom from the disk at 1,000 times the reference disk's light, not gas in front of it:
  with bloom off the middle of the shadow measured 0 (with it, 86); left as it is (plan T06's).
  New test in `tests/sim/systems/tde/system.test.ts` ("the fed disk coming up"); `src/sph/notes.ts`
  says the fade is for the eye.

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
- 2026-12-05. Rev 4: per-particle steps, not a faster global pass. Measured in `tde-tight-orbit`
  through the collisions (stats.steps): the particles' stable steps spread over 8 to 11 powers of
  two and the work per-particle steps need is 0.04 to 0.19 of the global step's; the neighbour grid
  (Rev 2) would not change that ratio.
- 2026-12-05. Rev 4: the active particles are compacted on the GPU (row counts, row offsets, a
  list) rather than chosen by the CPU from a readback: a particle's step is decided when it is
  kicked, several substeps before any readback could say so. Each active particle's sums are split
  over 2^s fragments (up to 4 x 16,384 in all): measured, with at most 16,384 fragments the split
  sums cost about twice their share of a global pass (with a few thousand particles active, a
  fragment loops over a quarter of the pool or more), so the fragments were spread four times
  wider. Inferred, not measured pass by pass after the change: the sums are bound by one
  fragment's loop length rather than by the number of fragments.
- 2026-12-05. Rev 4: a woken particle (Saitoh and Makino 2009) gets a step that is not a power of
  two (from its start to the next multiple of BLOCK_LIMIT times the waking neighbour's step) and
  its drift is corrected at the next substep so that its position is the leapfrog's for the
  shortened step; the new end lies on every grid the finest tick can reach before it, so the clock
  never skips it. The limiter's other half (a kicked particle within BLOCK_LIMIT of its
  neighbours) uses the neighbours' present steps, as Phantom does. BLOCK_LIMIT = 2 is Phantom's
  (Price et al. 2018, appendix A.6); Saitoh and Makino found 2 slightly better than 4.
- 2026-12-05. Rev 4: no safety factor on a particle's step beyond the Courant number (Phantom's
  choice, appendix A.6, eq. A2); the global step's 0.8 was for a step read back stale. Halving every
  step (BLOCK_SAFETY 0.5) changed neither the pace's order nor the ring's timing (Results).
- 2026-12-05. Rev 4: without a bound for particles closing in from outside the kernels, a cold
  stream on 10 s orbital steps and a ring on the same could pass through each other between kicks
  at 0.4 c (several smoothing lengths per step): neither sees the other in its Courant condition.
  The force sum is all-pairs anyway, so the bound costs one more texture read for pairs within a
  light-crossing of four of the particle's steps.
- 2026-12-05. Rev 4: the orbital step limit is a quarter of the global passes' under per-particle
  steps (BLOCK_ORBIT_SCALE): with the full limit the beta = 1 disruption's bound fraction was 0.519
  against 0.501 with one global step (under the global step no particle ever took the orbital
  limit); with a quarter, 0.498. The leapfrog with a step that changes from step to step has a
  secular error (Springel 2005, figure 5). The global passes keep SPH_C_ORBIT, which the self-test
  holds against external.ts.
- 2026-12-05. Rev 4, unresolved: the ring forms about 0.5 to 0.8 h of gas time later with
  per-particle steps than with the global step (Results). Not the step length (halving all steps
  and the orbital limit left it), not the passes themselves (a tick with everyone kicked equals a
  global substep to 4e-8). Left: stale density and pressure of neighbours on longer steps, and the
  third-law imbalance between a particle and a neighbour on a step up to twice as long; neither was
  isolated. What would decide it: the same run with BLOCK_LIMIT 1 (every neighbour on one step) and
  a Sedov-type test with the dev page's `compare`.
- 2026-12-05. Rev 4, pool sharing: halving the gas already there, rather than queueing the new star
  until room frees: a queued star flies on as a point past its closest approach and its disruption
  never happens; a halved pool only loses resolution. Halving needs the particles exactly as they
  are, so stepping stops until a readback taken with no substep since lands (a frame or two).
- 2026-12-05. Rev 4: `scripts/serve.mjs` run directly serves only `dist/` (the folder argument the
  brief mentions exists for `startServer` and as `ERGOSPHERE_DIST`); the measurements used the
  variable.
- 2026-12-05. Rev 3: a particle whose speed reaches c is buried as not finite (counted as lost).
  Newtonian pressure has no speed limit; hot gas near the hole pushed particles past c, the
  geodesic acceleration of a superluminal particle is meaningless and the error spread through its
  neighbours. No timelike geodesic outside the horizon has a Kerr-Schild coordinate speed of 1
  (ingoing light has exactly 1), so the guard touches nothing physical.
- 2026-12-05. Rev 5: a pool is coarsened by merging close neighbours, not by keeping a subset. Keeping
  one particle in k cannot keep the mass with one particle mass per pool unless the survivors weigh k
  times more, and then their velocities are a sample, not the groups' (the momentum the reviewer saw).
  Merging keeps mass exactly and momentum, centre of mass and kinetic plus thermal energy through the
  final uniform corrections; the self-gravity inside a group is the one thing lost (said in the notes).
- 2026-12-05. Rev 5: when no legal tick fits before the moment the gas may not pass, one global substep
  of the whole room, not a finer block: a block's ticks are dyadic and exact in Float32 only down to
  top/2^22, and a frame's advance at the lowest warp is far below any useful block. The global passes
  are the reference the block passes are held to, and a new block starts after them.
- 2026-12-05. Rev 5: two wake rounds per tick, not until convergence: each round is four draws, and
  without a readback the CPU cannot know when nothing changed. A chain of cuts longer than two hops
  is finished when the cut particles are next kicked (they then see neighbours on longer steps and
  wake them), which is Saitoh and Makino's own propagation.
- 2026-12-05 (Rev 8). Encounters are per star and perturber, and a tie between two disruptions in one step is broken by fate, then penetration factor, then id: never by body order, so a scene saved and loaded with its bodies reordered behaves the same.
- 2026-12-05 (Rev 9). A plunge is swallowed whole in the worker as in the throw tool: no gas, no disk; the fate stays `disrupted` so the panel's plunge words still apply. The fed disk falls twice as fast as it rises and is held one orbit below the floor before it goes, because the measured rate is bursty (an eighth flickered in the app).
- 2026-12-05 (Rev 10). Of a swallow and a disruption decided for one star in the same step, the swallow acts: each pass is judged in one hole's field, so which would come first is not known, and a swallow leaves nothing on screen that the other could contradict (debris after "swallowed whole" was the finding). Only one event per star per step.
- 2026-12-05 (Rev 11). A fed disk comes up over a quarter orbit at the ring, geometrically from a thousandth of the Eddington rate, rather than at once: the disk's light goes as the rate and the tone curve about as its logarithm, so an even rise (tried first) was white after its first step. Done in the worker (the disk's rate), not in the renderer, so the panel, the sound and the picture agree on one rate.
