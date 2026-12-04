---
id: T22
title: GPU fluid, self-gravitating SPH
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/sph/
  - src/sim/systems/tde/
  - tests/sph/
  - tests/sim/systems/tde/
  - dev/sph.html
  - dev/sph.ts
depends: [T00, T01, T02, T08, T21]
updated: 2026-12-04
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

- [ ] Particle textures, upload, re-basing
- [ ] Density pass against the reference
- [ ] Force pass (fluid terms) against the reference
- [ ] External field: Kerr and Newtonian
- [ ] Integrate, death and accretion tally
- [ ] Reduction and readback; time-step control
- [ ] Worker system: resolve, ghost, accrete, retire, partial survivor, swallowed whole
- [ ] Dev page, physics checks, performance measured
- [ ] Smoke checks handed to T17

## Revisions

- **Rev 2 (build-out):** hashed-grid neighbour search and grid-pyramid gravity for 100,000 or
  more particles behind the same interface. See `BACKLOG.md`.

## Decision log

- 2026-12-04. All-pairs sums first: exact self-gravity, no sort, no domain, nothing subtle.
  Measured cost decides whether and when the neighbour grid is worth building.
- 2026-12-04. The fluid lives on the main thread's GL context and the worker keeps a ghost
  body: WebGL2 has no compute in a worker that could share the particles with the renderer
  without copying them every frame.
