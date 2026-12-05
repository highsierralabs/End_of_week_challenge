# Performance (backlog D1)

Where the time of a frame goes, scene by scene and tier by tier, measured on the production build.
For whoever picks the next performance work (backlog D2 to D6) and for the builders of the lens
pass (T04, T06), the fluid (T22, T23), the post stage (T06) and the boot (T14): read the tables,
then "What dominates" and "Recommendations". The script that made the numbers is
`scripts/perf.mjs` (plan T17 Rev 4); run it again after a change and compare.

**Since these measurements (later on 2026-12-05).** The three recommendations below were acted on.
The stall after the first picture was traced to ANGLE D3D11 rebuilding multi-output shader programs
at their first draw and removed (largest frame gap on a first visit 4.7 s -> 73 ms; T04 Rev 8,
EOWC-FIX-20261205-228). The lens programs now write one packed output each and the first view's
program leaves out the gas volume and the photon ring's extra rays, so a cold first picture takes
about 3.8 s instead of 11.8 s (Firefox 7.8 s; EOWC-FIX-20261205-245). The desktop tier's fluid is
8,192 particles (CCR-12), where a disruption keeps pace. The tables below were not re-run after
those changes.

## How to run it

```sh
npm run build -- --outDir shots/perf/dist     # a build of your own, so nobody's rebuild changes it under you
node scripts/perf.mjs                         # every scene at every tier, 300 frames each (about 7 minutes)
node scripts/perf.mjs --scenes tde,gw-merger --tiers desktop --frames 600
node scripts/perf.mjs --json shots/perf/results.json   # every number, for a comparison script
node scripts/perf.mjs --view '{"bloom":false}'         # a what-if: a view setting changed after each scene opens
node scripts/perf.mjs --list                  # the scenes
```

It serves the build under `/ergosphere/` on port 5327 (`--port`), drives GPU Chromium through the
page's test hook, and closes the server and the browser when it ends, also on a failure.
`--wait-idle <s>` waits up to that long for the GPU to go idle before each tier.

What it measures, per scene and tier, as median and 95th percentile over the frames:

- **GPU time per pass**, from the pipeline's own timer queries (`EXT_disjoint_timer_query_webgl2`),
  one result per pass per frame: the lens (`lens:*`), the sky resolve and compose
  (`pipeline:resolve`), every scene layer by id (`scene:gas`, `scene:swarm`, `scene:bodies`,
  `scene:gw.slice`, ...), the post layers (`post:post.bloom`, `post:post.exposure`,
  `post:post.output`), the overlays, and the fluid (`sph ticks`, or `sph density` and `sph force`
  where the fluid times them apart). The "total" is the median of each frame's sum, over the frames
  in which every pass was timed, so the per-pass columns need not add up to it.
- **CPU time per frame**: the main thread's time in the frame's animation callbacks.
- **Frame interval**: the time between the browser's animation frames, and frames per second
  drawn by the app.
- **Worker step**: the simulation worker's time to answer one `advance`, from the command's
  arrival to the snapshot posted back.
- **Simulation seconds per wall second**, against the warp asked for.
- **Opening**: the longest frame interval while the scene opened, which shows a freeze.

How: an init script in the page wraps `requestAnimationFrame`, `Map.prototype.set` (to learn which
pass each timer query belongs to, from the graphics kit's timer records) and WebGL2's
`getQueryParameter` (each timer result the app reads); the worker's message handler is wrapped from
outside. Nothing in `src/` was changed or imported. Vsync is on: Chromium runs without
`--disable-gpu-vsync`, so frames are paced by the display, as a visitor's are.

## The run of 2026-12-05

- **Machine.** NVIDIA GeForce RTX 4070 SUPER, Chromium 156 (Playwright 1.64.1), ANGLE on
  Direct3D 11, headless. The display paced frames every 6.9 ms (144 Hz), so "every frame on time"
  is 144 fps here, not 60.
- **Other GPU load was present.** Before every tier, `nvidia-smi` read the GPU at 59 to 100
  percent busy with other programs (other agents' browsers among them), and it did not go idle
  within the 60 s the script waited. Timer queries count elapsed GPU time, so time the GPU gave to
  another program inside a pass is counted in that pass. Read the GPU numbers as upper bounds, and
  the spread between runs as the size of that noise.
- **What was measured.** A production build made at commit `7e676e8`, with uncommitted changes in
  other plans' paths in the working tree (24 paths, none of them this plan's); three full runs,
  while the repository moved on to `f9fd00b` (29 to 63 uncommitted paths, other agents working).
- **Windows.** Ultra, desktop and laptop tiers in a 1440 x 900 window at pixel ratio 1; the phone
  tier in a phone window (412 x 915 CSS pixels at ratio 2.6, capped by the tier to 1.5: a 618 x
  1373 canvas).
- **Numbers.** Each cell is the median over the three runs of that run's median / 95th
  percentile, in milliseconds. The total's bracket is the lowest and highest of the three runs'
  medians.

### Scenes

| Id | Scene | Set up |
|---|---|---|
| ton618 | TON 618 at the first view | a fresh page with no link and no last session, as a first visit opens: 72 M, 80 degrees from the spin axis |
| cygx1 | Cygnus X-1 edge-on | 30 M, 90 degrees from the spin axis, 50 degree field |
| gw-inspiral | GW150914, inspiral | as opened, at the scene's warp of 0.05 |
| gw-merger | GW150914, merger | sped up to the merger model's hand-over, then back to warp 0.05: the plunge and ringdown |
| tde | Tidal disruption, live gas | `tde-star-torn-apart` after the star has become gas |
| swarm | Asteroid belt swarm | `swarm-asteroid-belt` as opened |
| intruder | Solar system with an intruder | `intruder` as opened |

### GPU time per frame (ms, median / 95th percentile)

| Scene | Tier | Lens target | Lens | Resolve | Gas | Swarm | Fluid | Post | Total [run range] |
|---|---|---|---|---|---|---|---|---|---|
| ton618 | ultra | 1440 x 900 | 3.69 / 5.30 | 0.07 / 0.09 | - | - | - | 0.06 / 3.96 | 4.47 / 6.70 [4.41-7.27] |
| cygx1 | ultra | 1440 x 900 | 3.03 / 5.82 | 0.06 / 0.08 | - | - | - | 0.08 / 5.02 | 4.43 / 9.28 [4.15-5.62] |
| gw-inspiral | ultra | 1440 x 900 | 9.82 / 13.16 | 0.08 / 0.09 | - | - | - | 0.06 / 0.09 | 10.53 / 14.63 [6.43-11.08] |
| gw-merger | ultra | 1440 x 900 | 8.67 / 12.84 | 0.08 / 0.10 | - | - | - | 0.06 / 0.09 | 9.29 / 13.49 [6.88-10.75] |
| tde | ultra | 1440 x 900 | 0.14 / 0.15 | 0.06 / 0.10 | 0.27 / 2.43 | - | 9.37 / 13.00 | 0.06 / 1.52 | 10.18 / 14.11 [9.28-12.67] |
| swarm | ultra | 1440 x 900 | 0.14 / 2.60 | 0.07 / 0.09 | - | 0.04 / 1.30 | - | 1.94 / 7.89 | 3.07 / 6.11 [2.79-3.26] |
| intruder | ultra | 1440 x 900 | 0.13 / 2.38 | 0.07 / 0.09 | - | - | - | 0.07 / 6.90 | 2.33 / 5.87 [2.30-3.42] |
| ton618 | desktop | 1440 x 900 | 4.59 / 8.67 | 0.07 / 0.09 | - | - | - | 0.06 / 0.80 | 4.95 / 9.21 [4.04-6.97] |
| cygx1 | desktop | 1440 x 900 | 4.73 / 9.18 | 0.06 / 0.08 | - | - | - | 0.07 / 3.97 | 5.50 / 10.65 [3.26-6.42] |
| gw-inspiral | desktop | 1440 x 900 | 8.70 / 13.31 | 0.07 / 0.09 | - | - | - | 0.06 / 2.97 | 9.09 / 14.04 [4.97-10.86] |
| gw-merger | desktop | 1440 x 900 | 6.53 / 11.50 | 0.07 / 0.09 | - | - | - | 0.06 / 2.35 | 7.00 / 12.02 [4.25-10.22] |
| tde | desktop | 1440 x 900 | 0.14 / 0.15 | 0.06 / 0.10 | 0.27 / 1.14 | - | 9.38 / 15.46 | 0.06 / 1.76 | 10.21 / 16.62 [8.30-12.68] |
| swarm | desktop | 1440 x 900 | 0.14 / 2.11 | 0.07 / 0.09 | - | 0.03 / 0.05 | - | 2.04 / 6.06 | 2.85 / 5.04 [2.79-4.00] |
| intruder | desktop | 1440 x 900 | 0.14 / 2.06 | 0.07 / 0.09 | - | - | - | 1.90 / 6.10 | 2.77 / 5.13 [2.53-3.65] |
| ton618 | laptop | 1080 x 675 | 3.38 / 7.04 | 0.08 / 0.09 | - | - | - | 0.07 / 4.21 | 3.98 / 7.81 [3.97-5.13] |
| cygx1 | laptop | 1080 x 675 | 2.54 / 3.61 | 0.07 / 0.08 | - | - | - | 1.79 / 4.95 | 4.67 / 6.52 [4.57-5.49] |
| gw-inspiral | laptop | 1080 x 675 | 4.72 / 8.02 | 0.08 / 0.10 | - | - | - | 0.07 / 3.39 | 6.22 / 8.42 [5.63-7.49] |
| gw-merger | laptop | 1080 x 675 | 5.07 / 9.39 | 0.08 / 0.10 | - | - | - | 0.07 / 1.17 | 5.71 / 9.85 [4.62-5.96] |
| tde | laptop | 1080 x 675 | 0.12 / 0.15 | 0.08 / 0.09 | 0.21 / 1.46 | - | 6.31 / 9.07 | 0.06 / 1.15 | 6.88 / 9.22 [6.36-9.95] |
| swarm | laptop | 1080 x 675 | 0.10 / 2.09 | 0.08 / 0.09 | - | 0.02 / 0.04 | - | 1.98 / 5.87 | 2.63 / 4.97 [2.59-3.23] |
| intruder | laptop | 1080 x 675 | 0.10 / 1.93 | 0.08 / 0.10 | - | - | - | 1.96 / 5.57 | 2.79 / 4.78 [2.44-3.29] |
| ton618 | phone | 309 x 687 | 0.30 / 4.47 | 0.06 / 0.06 | - | - | - | 0.05 / 7.73 | 2.68 / 6.72 [2.52-3.04] |
| cygx1 | phone | 309 x 687 | 1.73 / 4.69 | 0.04 / 0.05 | - | - | - | 1.67 / 6.13 | 3.79 / 6.69 [3.56-4.87] |
| gw-inspiral | phone | 309 x 687 | 2.19 / 3.35 | 0.06 / 0.06 | - | - | - | 1.62 / 7.01 | 4.38 / 7.04 [3.95-5.25] |
| gw-merger | phone | 309 x 687 | 1.76 / 2.92 | 0.06 / 0.06 | - | - | - | 1.50 / 5.21 | 3.61 / 5.46 [3.32-5.19] |
| tde | phone | 309 x 687 | 1.15 / 2.38 | 0.06 / 0.06 | 0.22 / 0.23 | - | 4.02 / 11.27 | 0.05 / 1.73 | 5.45 / 7.00 [4.96-6.11] |
| swarm | phone | 309 x 687 | 0.06 / 1.80 | 0.06 / 0.06 | - | 0.02 / 0.03 | - | 1.98 / 6.13 | 2.78 / 4.80 [2.40-3.54] |
| intruder | phone | 309 x 687 | 0.06 / 1.85 | 0.06 / 0.06 | - | - | - | 1.97 / 6.19 | 2.76 / 4.70 [2.63-3.57] |

Every other pass (the bodies, trails, the wave grid and slice, the labels, the diagram overlays,
`post.exposure` and `post.output` at their medians) stayed at or under 0.03 ms. A dash is a pass
with nothing to draw in that scene (it measured 0.00). The lens held its rest scale throughout
(1.0 at ultra and desktop, 0.75 at laptop, 0.5 at phone; step caps 400, 300, 200, 128): the
adaptive controller aims at 60 fps and never needed to lower it. The fluid had 16,384 particles at
ultra and desktop (the all-pairs cap, `FLUID_ALL_PAIRS_MAX`, below ultra's budget of 32,768), 8,192
at laptop and 2,048 at phone.

### CPU, frames, worker and simulation time

| Scene | Tier | CPU per frame (ms) | Frame interval (ms) | Frames/s | Worker step (ms) | Sim s per wall s (asked) | Opening: longest interval (ms) |
|---|---|---|---|---|---|---|---|
| ton618 | ultra | 0.50 / 0.90 | 6.9 / 7.0 | 144 | 0.20 / 0.30 | 5.0e6 (5e6) | 4,368 |
| cygx1 | ultra | 1.60 / 2.00 | 6.9 / 7.0 | 144 | 0.20 / 0.30 | 1.0e4 (1e4) | 21 |
| gw-inspiral | ultra | 1.50 / 1.90 | 13.8 / 27.8 | 76 | 0.20 / 0.30 | 0.050 (0.05) | 42 |
| gw-merger | ultra | 0.70 / 1.10 | 7.1 / 20.9 | 86 | 0.30 / 0.50 | 0.050 (0.05) | 56 |
| tde | ultra | 0.80 / 1.10 | 7.0 / 27.9 | 78 | 0.20 / 0.30 | 1.3e3 (1e5) | 563 |
| swarm | ultra | 1.30 / 2.00 | 6.9 / 7.0 | 144 | 0.40 / 0.60 | 2.0e6 (2e6) | 444 |
| intruder | ultra | 1.10 / 1.60 | 6.9 / 7.0 | 144 | 0.40 / 0.60 | 5.0e6 (5e6) | 7 |
| ton618 | desktop | 0.50 / 0.80 | 6.9 / 7.0 | 144 | 0.20 / 0.30 | 5.0e6 (5e6) | 4,396 |
| cygx1 | desktop | 1.60 / 2.20 | 7.0 / 13.9 | 124 | 0.20 / 0.40 | 1.0e4 (1e4) | 35 |
| gw-inspiral | desktop | 1.50 / 1.90 | 7.0 / 27.7 | 85 | 0.20 / 0.40 | 0.050 (0.05) | 35 |
| gw-merger | desktop | 0.70 / 1.10 | 7.0 / 20.8 | 106 | 0.30 / 0.50 | 0.050 (0.05) | 49 |
| tde | desktop | 0.90 / 1.40 | 7.0 / 27.7 | 82 | 0.20 / 0.30 | 1.2e3 (1e5) | 486 |
| swarm | desktop | 1.20 / 1.70 | 6.9 / 7.0 | 144 | 0.40 / 0.50 | 2.0e6 (2e6) | 451 |
| intruder | desktop | 1.00 / 1.40 | 6.9 / 7.0 | 144 | 0.40 / 0.50 | 5.0e6 (5e6) | 7 |
| ton618 | laptop | 0.50 / 0.80 | 6.9 / 7.0 | 144 | 0.20 / 0.30 | 5.0e6 (5e6) | 4,021 |
| cygx1 | laptop | 1.60 / 2.10 | 6.9 / 7.0 | 144 | 0.20 / 0.30 | 1.0e4 (1e4) | 28 |
| gw-inspiral | laptop | 1.30 / 1.80 | 6.9 / 7.0 | 142 | 0.30 / 0.40 | 0.050 (0.05) | 21 |
| gw-merger | laptop | 1.10 / 1.60 | 6.9 / 7.0 | 144 | 0.30 / 0.50 | 0.050 (0.05) | 35 |
| tde | laptop | 1.30 / 2.10 | 7.0 / 13.9 | 117 | 0.20 / 0.30 | 1.0e5 (1e5) | 653 |
| swarm | laptop | 1.20 / 1.60 | 6.9 / 7.0 | 144 | 0.40 / 0.50 | 2.0e6 (2e6) | 451 |
| intruder | laptop | 1.00 / 1.50 | 6.9 / 7.0 | 144 | 0.40 / 0.50 | 5.0e6 (5e6) | 7 |
| ton618 | phone | 0.50 / 0.80 | 6.9 / 7.0 | 144 | 0.20 / 0.20 | 5.0e6 (5e6) | 3,667 |
| cygx1 | phone | 1.40 / 1.70 | 6.9 / 7.0 | 144 | 0.20 / 0.30 | 1.0e4 (1e4) | 14 |
| gw-inspiral | phone | 1.00 / 1.30 | 6.9 / 7.0 | 144 | 0.20 / 0.30 | 0.050 (0.05) | 21 |
| gw-merger | phone | 0.60 / 1.00 | 6.9 / 7.0 | 144 | 0.30 / 0.40 | 0.050 (0.05) | 7 |
| tde | phone | 1.20 / 1.60 | 6.9 / 7.1 | 133 | 0.20 / 0.30 | 1.0e5 (1e5) | 639 |
| swarm | phone | 1.00 / 1.40 | 6.9 / 7.0 | 144 | 0.30 / 0.50 | 2.0e6 (2e6) | 417 |
| intruder | phone | 0.90 / 1.20 | 6.9 / 7.0 | 144 | 0.30 / 0.40 | 5.0e6 (5e6) | 7 |

For TON 618 the "opening" is the few seconds just after the page's first picture (the scene is the
one the page boots into). The fluid ran 1.1 substeps a frame at ultra and desktop, 5.3 at laptop
and 4.5 at phone.

## What dominates each scene

- **TON 618 at the first view.** The lens, 3.4 to 4.6 ms at full size, under 0.3 ms at the phone
  tier (where the tall window stands the camera 2.4 times further back, so the hole is small).
  Everything else is under 0.1 ms. The cost that matters is not in a frame: **about 4 s with no
  frame at all, starting about 1.5 s after the first picture, at every tier and in every run**
  (3.6 to 5.2 s). A CPU profile of that stretch (a scratch run, not part of the script) showed the
  page's main thread 97 percent idle, and blocking the faint-star file did not remove it, so the
  page is waiting on the browser's GPU process. Most likely cause (inferred, not verified): shader
  programs compiled after the first picture, such as the fluid's, whose code loads then.
- **Cygnus X-1 edge-on.** The lens, 2.5 to 4.7 ms at full size. Fits a 144 Hz frame at the
  median; misses it at the desktop tier's 95th percentile.
- **GW150914, inspiral and merger.** The lens, by far: 6.5 to 9.8 ms median and 11.5 to 13.3 ms at
  the 95th percentile at ultra and desktop, about twice the single-hole scenes (two holes, more of
  the picture's rays bent long enough to march many steps). That held in five of the six run and
  tier pairs; in one desktop run every lens number was low (3.3 to 3.9 ms) and GW150914 was level
  with TON 618. These are the only scenes besides the
  disruption that drop frames at 144 Hz (76 to 106 fps); every frame would still fit at 60 Hz.
  The wave slice and grid cost 0.03 ms.
- **Tidal disruption.** The fluid: 9.4 ms a frame at ultra and desktop (16,384 particles, one
  substep a frame), 6.3 ms at laptop (8,192, five substeps), 4.0 ms at phone (2,048). The gas layer
  that draws it costs 0.2 to 0.3 ms. Because the gas sets the pace of time, **at ultra and desktop
  the disruption plays at about 1.2e3 simulated seconds per wall second against the 1e5 asked:
  about 1.3 percent of the speed asked, about 80 times slower than at the laptop tier on the same
  GPU**, where it keeps up. Opening the scene freezes the picture for about 0.5 to 0.65 s.
- **Asteroid belt swarm and solar system with an intruder.** Nothing is expensive. The swarm layer
  draws its particles in 0.02 to 0.04 ms; the lens early-outs in 0.06 to 0.14 ms. The largest
  number is the bloom's timer, about 2 ms, which is a puzzle (next point). Opening the swarm
  freezes the picture for about 0.4 to 0.5 s.
- **The bloom's 2 ms is probably not its work.** At the same canvas size the bloom pass measures
  0.04 to 0.06 ms in the hole scenes and 1.6 to 2.5 ms in the light scenes (swarm, intruder, and
  at the phone tier everything but TON 618 and the disruption), and in the light scenes the
  per-pass numbers are bimodal from frame to frame. Its work is the same in all of them, so the
  extra is most likely a wait counted inside its timer (inferred, not verified: candidates are the
  exposure meter's read-back of the smallest bloom level, presentation back-pressure when the GPU
  runs far ahead of the display, or other programs' GPU work). Turning the bloom off in the
  intruder scene (`--view '{"bloom":false}'`, one trial run) took the median total from 2.4 to
  0.25 ms; it changed no frame rate, which was 144 fps either way.
- **The CPU and the worker are nowhere near a limit.** The main thread spends 0.5 to 1.6 ms a
  frame, the worker 0.1 to 0.5 ms a step (at most 7 percent of its time), and every scene reached
  the warp asked except the disruption at ultra and desktop, held back by the GPU's gas. A WebAssembly
  port of the force loop (backlog D5) is not called for by these numbers.

## Recommendations, by gain

1. **Find and move the 4 s freeze after the first picture** (T14, with T22 if it is the fluid's
   shaders). Every visitor meets it, on every tier, in the first seconds of the visit. First
   confirm what the GPU process is doing (a Chromium trace with the `gpu` category, or load the
   page with the fluid's code held back); if it is shader compilation, compile with
   `KHR_parallel_shader_compile` and do not ask for a program's status until it is complete, or
   compile the fluid only when a scene with a star or a cloud opens, behind the progress line.
   This is backlog D4's work; this measurement says it comes first.
2. **Run the disruption at 8,192 particles on the desktop tier, or let the particle count follow
   the measured cost** (T22, with T00 for `TIER_BUDGET` in `src/contracts/render.ts`, which is
   frozen). At 16,384 the gas manages about one substep a frame and the scene plays at about 1.3
   percent of the speed asked, at 78 to 82 fps; at 8,192 on the same GPU it plays at full speed at
   117 fps. The gain is about 80 times in simulated time per wall second (30 to 140 times across
   the runs) for the scene the build-out was most about.
3. **Bound the lens march in the two-hole scenes** (backlog D3, T04 and T06): a scissor around each
   hole's lens zone and early termination for rays that leave it. GW150914 spends 6.5 to 9.8 ms in
   the lens at ultra and desktop and misses frames on a 144 Hz display. A smaller and cheaper gain
   in the meantime: let the adaptive controller aim at the display's own refresh when the visitor
   asks for it; today it aims at 60 fps and so never lowers the lens scale on this GPU.

Not recommended from these numbers: work on the worker (D5) or on the CPU side of the frame. The
bloom puzzle above is worth one look by T06 on an idle GPU before anyone optimizes the bloom: its
measured cost there is probably a wait, not shading.

## What these numbers are not

- Not an idle GPU: other programs kept it 59 to 100 percent busy. The medians moved by up to a
  factor of two between runs in the lens-heavy scenes (see the run ranges). The freeze after the
  first picture (3.6 to 5.2 s) and the slow disruption at ultra and desktop (7.2e2 to 3.1e3
  simulated seconds per wall second against 1e5, while laptop and phone kept up) were there in
  every run; the lens ordering held in five of six run and tier pairs.
- Not a phone: the phone tier ran on the desktop GPU in an emulated phone window. Real devices are
  `docs/phone-qa.md`'s business.
- Not first-load or network time (backlog D6), and not shader compile time as such (D4).
