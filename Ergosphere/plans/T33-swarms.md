---
id: T33
title: Swarms, belts, rings and clusters of test particles
status: done
milestone: build-out
owner: builder agent (Claude Code)
owns:
  - src/swarm/
  - src/render/swarm/
  - tests/swarm/
  - tests/render/swarm/
  - dev/swarm.html
  - dev/swarm.ts
depends: [T00, T01, T02, T06, T07, T10, T16]
updated: 2026-12-05
---

# T33 Swarms: belts, rings and clusters

## Goal

The operator asked to "place a black hole inside or near a solar system to see how it affects
planets". A solar system is more than nine planets: this plan adds swarms of massless test
particles (backlog C4 and C6), thousands to tens of thousands by tier, that feel every massive
body of the snapshot and pull on nothing: the asteroid belt, the Kuiper belt, Saturn's rings and
the stars round an intermediate-mass hole, so a passing hole visibly rakes them.

## Approach

- **Where it runs.** On the main thread's GL context, inside the render layer `swarm` (scene
  stage): each frame the layer first steps the particles to the snapshot's time, then draws them.
  Nothing is added to the worker and nothing is sent back: the particles pull on nothing.
- **Storage.** Two RGBA32F attachments in a ping-pong pair, 256 texels wide: position relative
  to the anchor and a population code (0 = swallowed); velocity in c and the particle's own clock
  as a lag behind the frame (<= 0). A data texture holds each particle's look. Without RGBA32F
  targets there is no swarm and the notes say so.
- **Units and origin (architecture section 4).** One length unit L per swarm (1 au for the
  belts, Saturn's radius for the rings, 1e-3 pc for the cluster); time unit L / c; masses as
  lengths. Positions are relative to the anchor: the swarm's host body (the Sun, Saturn, the
  cluster's hole), else the heaviest hole, else the scene origin. Each frame the anchor's motion
  is subtracted on the CPU in Float64 and applied as one small shift. The camera and every body
  reach the shaders relative to the anchor, never as scene coordinates.
- **Bodies between snapshots.** For each body the layer keeps its position and velocity at the
  previous and the new snapshot and the shader interpolates its path with a cubic Hermite curve
  (exact for a straight line, fourth order in the frame time), so a particle's substeps see the
  body where it is at that substep. Up to 4 holes and 12 other bodies (the strongest at the
  swarm), the rest are left out.
- **Forces.** A hole pulls by T02's `geodesicAccel` (the `kerr` chunk) in its own spin frame with
  the particle's velocity relative to the hole: the contract's `lawWeights` gives a massless body
  geodesic weight 1 about any hole (CCR-6). Every other body pulls by Newton's law. A particle
  inside a horizon (Kerr-Schild radius under r+) or inside a star or planet is swallowed.
- **Integrator.** Kick-drift-kick leapfrog with an adaptive step per particle, each particle on
  its own clock: h = eta min_j min(sqrt(r_j^3 / M_j), r_j / |v - v_j|), eta = 0.03, cut to reach
  the frame's end exactly, at most a tier's cap of substeps per frame (phone 16, laptop 32,
  desktop 64, ultra 128); a particle that needs more falls behind and catches up later, its lag
  stored with it. One force evaluation per substep. A Float64 twin of the step (`src/swarm/
  integrate.ts`) is the reference the GPU is compared with.
- **Content (`src/swarm/specs.ts`, `sample.ts`).** Sampled from published distribution
  parameters, no catalogue shipped:
  - asteroid belt: a from 2.06 to 3.27 au with the 3:1, 5:2 and 7:3 Kirkwood gaps cleared;
    e from Malhotra and Wang (2017) Model 1 (a Rayleigh vector of width 0.0786 plus a fixed vector
    of length 0.101); inclination Rayleigh in i, width unverified (see Decision log);
  - Kuiper belt: the CFEPS model of Petit et al. (2011): hot (sigma_i 16 degrees), stirred cold
    (2.6 degrees) and kernel components in their fractions, plus plutinos at 39.4 au (Gladman et
    al. 2012: e Gaussian 0.18 +- 0.06, sigma_i 16 degrees);
  - Saturn's rings: C, B and A rings from the PDS Rings Node's table, circular orbits in Saturn's
    equator (pole from the IAU WGCCRE report);
  - a cluster of stars round Omega Centauri's hole: mass 4e4 solar masses (Haberle et al. 2024,
    best-matching models 3.9e4 to 4.7e4), stars in a Bahcall-Wolf cusp (density r^-7/4) inside
    the hole's sphere of influence, velocities from the isotropic distribution function of that
    cusp in the hole's potential.
- **Scenarios (`src/swarm/scenarios.ts`).** "A hole through the asteroid belt", "A hole rakes
  the Kuiper belt", "A hole skims Saturn's rings", "Stars round Omega Centauri's hole". Each scene
  carries a marker body id; the swarm spec is kept here keyed by scenario id (the chosen design,
  CCR-10 declined: see the Decision log).
- **Rendering (`src/render/swarm/`).** Points, one per particle, moved to their first lensed
  image by T02's `lensmap` chunk with T16's blend (`lensWeight`, a GLSL twin in `swarmlens`), depth-tested against the scene's
  depth buffer (lens distance plus bodies) with the scene stage's logarithmic depth, additive.
  Size 1.5 to 3 device pixels whatever the distance; brightness so that a belt seen whole reads
  as a band and seen from inside as separate dots.

## Interfaces

- `src/swarm/index.ts`: `SWARM_SPECS`, `swarmSpecFor(meta)`, `sampleSwarm(spec, count, seed)`,
  the Float64 reference (`createSwarmField`, `swarmAccel`, `swarmStepSize`, `swarmAdvance`), the
  sampling functions (`sampleBelt`, `sampleRing`, `sampleCusp`).
- `src/render/swarm/layer.ts`: layer `swarm`, scene stage, order 25; `swarmStats` (particles,
  alive, swallowed, lagging, GPU ms of the step and the draw).
- Scenarios `swarm-asteroid-belt`, `swarm-kuiper-belt`, `swarm-saturn-rings`, `swarm-omega-cen`.

## Checks

- Float64 reference, frozen potential: energy of particles round a static Sun conserved to 1e-4
  over 100 orbits; Jacobi constant in the circular restricted three-body problem (Sun and a
  Jupiter-mass body) to 1e-3 over 20 orbits; a close hyperbolic pass by a 10 solar mass hole at
  50 M agrees with a tight-step reference to 1e-3 in the outgoing velocity.
- GPU against the Float64 reference on the dev page: the same particles over the same frames,
  position error relative to the orbit under 1e-4 for bound orbits; energy drift on the GPU
  measured and printed.
- Sampling: the belt's mean e and the cusp's virial ratio against their sources.
- In the real app (production build, port 5318): each scenario loads, particles drawn, a hole
  visibly disturbs them; screenshots in `shots/t33/`; GPU time of the step and the draw at the
  desktop and phone tiers printed.
- `npm run check:task -- T33` and `npm run plans:check` pass.

## Progress

- [x] Plan
- [x] Specs, sampling, Float64 reference and its tests (`src/swarm/`, `tests/swarm/`)
- [x] GPU step, draw, layer (`src/render/swarm/`)
- [x] Scenarios and notes
- [x] Dev page and GPU checks (`dev/swarm.html`)
- [x] Real app: screenshots and costs
- [x] Contract change (scene carries its swarm) requested; declined by the orchestrator as CCR-10 (see the Decision log)

## Results (2026-12-04, development GPU through ANGLE D3D11, headless Chromium)

- `npm run check:task -- T33`: PASS (4 files, 28 tests). `npm run plans:check`: PASS.
- Float64 reference (`tests/swarm/integrate.test.ts`), round a fixed Sun, a = 2.7 au, frames of
  a fiftieth of an orbit, 100 orbits: worst energy error 1.9e-7 (e = 0), 1.6e-4 (e = 0.15), 5.5e-4
  (e = 0.3), about 240 steps per orbit. Circular restricted three-body problem (Sun and a Jupiter
  of 1e-3 at 5.2 au, particle at 3 au, frames of a thousandth of Jupiter's orbit, 20 orbits):
  Jacobi constant to 7.1e-7. Close pass by a hole of spin 0.7 (b = 400 M at 0.05 c, turned 99
  degrees): outgoing velocity within 1.9e-3 of a run with steps 40 times shorter.
- GPU against the reference (dev page, same fields, starting from the same Float32 numbers):
  energy over 100 orbits 1.2e-5, 1.8e-4, 5.5e-4 for e = 0, 0.15, 0.3 (CPU 6e-8, 1.6e-4, 5.5e-4);
  Jacobi constant over 20 orbits of Jupiter 5.5e-6, 1.7e-5, 3.7e-6 at 3, 2.2, 3.8 au (CPU about
  7e-7); the close pass's outgoing velocity within 8.3e-7 of the CPU's; a plunging particle
  swallowed on both.
- Cost (GPU timer, dev page, belt round a Sun with nine bodies and a hole, one substep a frame):
  step 0.03 to 0.04 ms and draw 0.04 to 0.08 ms for 4,096 to 32,768 particles on the development
  GPU. On SwiftShader (software, the phone stand-in): step about 2 ms, draw about 20 ms into a
  1600 by 900 target. In the app (layer's GPU time, `scene:swarm`, step and draw): desktop tier,
  16,384 particles, 0.03 to 0.13 ms in the four scenes, 0.29 ms in the cluster at warp 1e9; phone
  tier (412 by 915 window, pixel ratio 2.6, real GPU), 4,096 particles, 0.1 to 0.23 ms.
- Real app (production build in `shots/t33/dist` served on 5318; screenshots `shots/t33/*.png`,
  looked at): the belt is a band with its gaps; after the pass (20 s) it is pulled off-centre and
  the inner planets' orbits are bent round the moving Sun. Saturn's rings seen open, with the
  Cassini division and the far side hidden behind the planet; after the pass (5.2 days) they are
  oval and spread. The Kuiper belt is stirred and the Sun dragged. The cluster is a dense swarm
  round the hole. No page errors, nothing swallowed in the scenes' first 20 s, 0 to 2 particles
  lagging a frame.
## Revisions

- **Rev 2 (2026-12-05, backlog B11 with T21 Rev 3 and T34).** Debris of torn planets.
  - `src/swarm/debris.ts`: `sampleDebris(source, count, seed)` lays out test particles through a
    torn planet (an n = 1 polytrope for a giant, uniform for a rocky body, via T21's
    `polytropeRadiusOfMass`), each with the planet's velocity: the frozen-in picture, whose energy
    spread G M R / d^2 (Stone, Sari and Loeb 2013, eq. 3) shears the cloud into a stream.
    `DEBRIS_COUNTS` (2,048 to 16,384), `debrisSeed`, `debrisColour`, `debrisRadiusOfMass`.
  - `src/render/swarm/debris.ts`: layer `swarm-debris` (scene stage, order 26, in `layer.ts`'s
    list): reads `extras.roche` (T34's protocol), one swarm engine per torn planet, up to four,
    anchored to the primary, unit the Roche limit; `debrisStats` (also `globalThis.ergosphereDebris`).
  - `src/render/swarm/draw.ts`: the point drawing shared by both layers (moved out of `layer.ts`,
    no change in what it does; the belt was checked in the app afterwards).
  - Tests `tests/swarm/debris.test.ts` (6): pieces fill the planet with its velocity; the n = 1
    half-mass radius against the closed form; energy half-spread 0.95 to 1.02 of G M R / d^2
    (rocky), 0.8 to 1.02 (giant), and T21's `energySpread` at the tidal radius; 47 to 53 percent
    bound after a parabolic pass.
  - Real app (production build on 5325, `shots/b11/`): Jupiter torn at about 2 days, a crescent
    a day later, at 11 days the bound half on a loop round the hole and the rest streaming away.
    GPU time of `scene:swarm-debris`: 0.04 to 0.45 ms on the desktop tier (8,192 pieces), 0.3 to
    0.4 ms on the phone tier (2,048) on the development GPU.

- **Rev 3 (2026-12-05, independent review findings 1 to 4).**
  - *Photos taken while time runs* (`layer.ts`, `debris.ts`, `engine.ts`, `swarm.glsl.ts`). The
    pipeline draws every tile of a photo from one held snapshot (T06 Rev 6 `holdFrame`) while
    screen frames step on between tiles; the layer read the held, older time as a rewind and laid
    the belt out again (debris: cleared every cloud). `FrameContext` says nothing of captures, so
    the layers key on snapshot identity: a draw of a snapshot they have already stepped past is a
    held frame and only draws. A still draw (`dt` 0: a capture or a redraw) of the instant the
    particles are at pins them (`SwarmEngine.pin`, a copy of the position texture, made on first
    use) with the anchor and field, so every later tile draws that instant. Before (production
    build on 5332, belt after the pass, 4K tiled photo with time running): the swarm's frame count
    fell from 2,872 to 1,054 across the photo and the screen showed a fresh, undisturbed belt
    (`shots/r4/before-A-after.png`); after: 2,908 to 3,994 and the disturbed belt carries on.
  - *Tile viewport* (`draw.ts`). The step rebinds the scene target, and `gfx.bind` resets the
    viewport to the tile; `stageViewport` reads the pipeline's viewport first (only when the stage
    is not the whole target, as T23's gas layer since its Rev 5) and `drawSwarmPoints` sets it
    again after its bind. Before, the review's top-left tile of 7,680 x 4,320 drew through
    (0, 0, 1,696, 1,600) instead of (0, -2,720, 7,680, 4,320). In the app, 4K tiled photo against
    one whole 3,840 x 2,400 capture, time paused: mean absolute difference 22.0 with 1,671,888
    pixels off by more than 40 before; 0.086 and 1 pixel after.
  - *Second-order step for Kerr* (`integrate.ts`, `swarm.glsl.ts`). The closing kick used the
    half-kicked velocity in the velocity-dependent geodesic acceleration: first order. It now
    takes the force at the predicted velocity v0 + h a0 (Heun's method for the velocity, still one
    force evaluation a step; the same arithmetic as before where the pull is Newton's).
    Prograde circular orbit at r = 10 M, a = 0.9 M (BPT 1972 eq 2.16): after one orbit 1.79,
    0.897, 0.448 M at 256, 512, 1,024 steps an orbit before (order 1.0); 0.0134, 0.0035,
    0.0009 M after (order 1.9 to 2.0); after ten orbits 1.887, 0.477, 0.120 M (order 1.98,
    1.99). The close pass against its tight-step reference: 2.4e-4 (was 1.9e-3). GPU checks on
    the dev page all pass: Kepler energy over 100 orbits 1.2e-5, 1.8e-4, 5.5e-4 (unchanged),
    Jacobi 5.5e-6, 1.7e-5, 3.7e-6 (unchanged), close pass GPU against CPU 4.5e-6.
  - *The host keeps its slot* (`field.ts`). Holes were ranked by mass alone: a unit host and four
    holes of 100 at 1e6 to 4e6 left the host out, and a particle 1.9 M from it lived inside its
    2 M horizon. Holes are now ranked like the other bodies, by pull at the anchor, the anchor
    first.
  - Tests: `tests/render/swarm/layer.test.ts` (new, 3: a recording stand-in for the kit; each
    failed before its fix), `tests/swarm/integrate.test.ts` (convergence order), and
    `tests/swarm/field.test.ts` (2). Notes updated for the step and the host.
  - Contract request for the orchestrator: a `capture` flag (or the held snapshot) in
    `FrameContext` would replace the identity test; the pin would then be taken only for photos.

- **Rev 4 (2026-12-05, the freeze investigation; with T01 Rev 3's `gfx.prepare`).** `engine.ts`: the
  step, point and pin programs are made once per kit (`swarmPrograms`, a WeakMap on the kit) and
  shared by every engine; the debris layer made an engine per torn planet (and a spare) and each
  linked the same three programs again. They are handed to `gfx.prepare([...])` once, which links
  them off the page's path and warms the two-attachment step program into a 1 x 1 target one frame
  later; `SwarmEngine.ready` is that promise settled, so no engine steps (and no cloud is laid out)
  before. An engine's `dispose` leaves the shared programs. `swarmPreparing(gfx)` says whether the
  preparation is running, for a caption: a layer has no way to show one, so it is offered to the
  shell (reported). Test: `tests/render/swarm/engine.test.ts` (three engines, three programs made, one
  prepare, none ready before it settles). Measured in the production build (`roche-jupiter`, every
  animation-frame gap over 25 s, `shots/gasvis/freeze.mjs`): before, 417 ms (and 50 ms) at 12.4 s,
  the frame the torn planet's cloud first stepped; after, the cloud appears at 12.2 s with no gap
  over 17 ms, and the one stall left, 383 ms, is at 0.9 s, while the scene loads (the warm-up of the
  step program: one build, which no scheduling can split). `npm run check:task -- T33`: PASS (7
  files, 41 tests).

## Decision log

- 2026-12-05. Rev 3: a held photo frame is recognised by snapshot identity (one the layer has
  stepped past), because `FrameContext` carries no capture flag; a still draw (dt 0) pins a copy
  of the positions, so a redraw while paused also costs one texture copy per snapshot. A held
  frame that arrives with no pin (the screen stepped between `holdFrame` and the first tile)
  draws the particles as they are, a frame or so late, rather than lay them out again.
  Second-order kick by predicted velocity, not a second force evaluation: same cost, and
  identical to the leapfrog for Newton's law. Holes ranked by pull at the anchor, host first.

- 2026-12-05. Rev 2: an engine for debris is compiled ahead as soon as a scene has a planet.
  Observed: laid out while its programs compiled, a cloud's first step covered about 700 L/c, the
  particles lagged hundreds of steps, and on the GPU (not on the Float64 twin) they were flung far
  out. Not root-caused; probably the Hermite paths of the bodies evaluated far outside the frame
  for a lagging particle. The same can happen to a belt after a long stall; not seen so far.
- 2026-12-05. Rev 2: the debris unit is the Roche limit and the anchor the primary; a camera
  too close to the hole sees none of it a day later (8 Roche limits out), so the scene looks
  from 1.5 au.

- 2026-12-04. The swarm steps inside its render layer, not in the worker: WebGL2 offers no
  compute in a worker sharing textures with the renderer, and test particles never need to
  report back.
- 2026-12-04. The cluster is a Bahcall-Wolf cusp, not a Plummer sphere as the brief suggested.
  A Plummer sphere's own gravity holds it together, and test particles feel no each other; round
  the hole alone, a density with a flat core (power 0) has no isotropic equilibrium: the cusp's
  distribution function is proportional to E^(gamma - 3/2) / Gamma(gamma - 1/2), negative for
  gamma < 1/2 (this build's algebra from Eddington's formula). Omega Centauri's whole cluster
  orbits in about a million years, too slow even at the top warp; inside the hole's sphere of
  influence orbits take tens to thousands of years.
- 2026-12-04. Leapfrog with a step chosen per substep, not a fixed step per frame: a close pass
  needs the step to shrink within the frame. Measured: energy errors bounded (no growth seen over
  100 orbits) at about 240 steps an orbit.
- 2026-12-04. The swarm's lens blend is a GLSL twin of T16's `lensWeight` in this plan's
  `swarmlens` chunk rather than T23's `gas` chunk: `src/render/gas/gas.glsl.ts` imports
  `src/sph/index` (a barrel), which would pull the fluid into the first load (reported).
- 2026-12-04. Hosts anchor the swarm (the Sun, Saturn, the cluster's hole), not the hole: a ring
  particle stays precise relative to Saturn; a pass within a few M of a small hole is blurred
  (seven digits at 3 au is about 30 km). The notes say so.
- 2026-12-04. The asteroid belt's inclination width (7 degrees) is UNVERIFIED: no fitted width
  was found in Malhotra and Wang (2017) or Terai and Itoh (2011).
- 2026-12-04. The holes are chosen for what they show: 1 solar mass at 100 km/s through the belt,
  1 solar mass at 20 km/s through the Kuiper belt, half Saturn's mass 350,000 km from Saturn; a
  hole close enough to tear the rings must be comparable to Saturn and pulls Saturn aside too.- 2026-12-04. CCR-10 (a `swarms` field in the scene) was declined by the orchestrator: the worker
  rebuilds scenes on export, so the field would have to pass through T08's core and the store.
  The chosen design is the marker body. The marker is each scenario's own hole (`belt-hole`,
  `kuiper-rake-hole`, `ring-hole`, `omega-cen-hole`), a real body with a plain name in the
  editor, so no extra body is added that the physics or the editor would have to ignore. Because
  it is a body, the swarm comes back with save, share links and undo. Once a swarm is laid out it
  stays while its host is in the scene, even if the marker hole is swallowed, merged or deleted. A
  reload of a scene without the marker has no swarm.