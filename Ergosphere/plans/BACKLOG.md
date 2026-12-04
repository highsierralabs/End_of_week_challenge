# Backlog

What Ergosphere still needs after its first version, kept current by the orchestrator through
the run. The top item whose dependencies are in and that fits what is left of the allowance is
taken next. An item with a plan file is worked from that file; an item marked "rev" is a
revision section in the plan that owns its paths (no path ever has two owners); an item marked
"new plan" needs a plan file written, with its own paths, before work starts. Each item is
roughly one unit: one agent, one sitting, one commit.

Written 2026-12-04 by the designer, before any code. The first version is T00 to T18
(architecture §11). Sizes are guesses.

## A. Requested features (the operator's answers; all of these ship)

In order. A1 to A4 can run side by side as soon as their dependencies are in; so can A5 to A8.

| # | Unit | Plan | Needs |
|---|---|---|---|
| A1 | The ship: geodesic probe, clocks, tides, through the horizon | T19 | first version |
| A2 | Throw tool: place and fling stars, planets, holes | T20 | first version |
| A3 | Stellar and tidal physics with the SPH reference | T21 | T02 |
| A4 | Merger physics: remnant fits, ringdown, waveform | T24 | T02, T07 |
| A5 | GPU fluid: the star as self-gravitating gas | T22 | A3, T08 |
| A6 | Merger and wave-history systems in the worker | T25 | A4, T08 |
| A7 | Gas rendering and the disruption panel | T23 | A5 |
| A8 | Several holes in the picture: the lensed pair through merger | T04 rev 2 | A6 |
| A9 | Wave visuals: rippling grid and wavefront slice | T26 | A6 |
| A10 | Wave panel: strain, spectrogram, remnant card | T27 | A6 |
| A11 | Sound: the chirp from the waveform, the ambient bed | T28 | A6 |
| A12 | Gas clouds as throwable fluid (the throw tool's hidden entry) | T20 rev 2, T22 | A2, A5 |
| A13 | Guided tour, stops 1 to 10, then the rest as features land | T29 | first version |
| A14 | Missions on first-version features, then ship, fluid, merger sets | T30 | first version |
| A15 | Phone mode and touch controls, with device results | T31 | first version |
| A16 | Smoke test grown to cover A1 to A15 | T17 revs | each feature |

## B. Physics depth (makes "real physics" truer)

1. **2PN, spin-orbit and spin-spin terms with spin precession** (T07 rev 2; Kidder 1995).
   Needed before spinning mergers can claim their remnant honestly: until then the merger system
   uses the spins as given, without precession, and the notes say so.
2. **Lensed gas volume** (T04 rev 3 with T23 rev 2): deposit the fluid into a 3D density and
   temperature grid around the hole each frame and integrate emission and absorption along the
   bent rays, replacing first-image splats near the hole. Gives the second image of the stream
   and a correct silhouette against the shadow.
3. **Fluid at scale** (T22 rev 2): hashed-grid neighbour search by a bitonic sort in
   fragment shaders and grid-pyramid self-gravity, behind the same interface; target 131,072
   particles on the development GPU. Only after measuring what the all-pairs version costs.
4. **The disk responds to what it is fed** (new plan, small): the analytic disk's accretion
   rate follows the fluid's measured accretion (a flare after a disruption that decays as
   `t^(-5/3)`), and a disk appears around a hole that had none. Light curve in the panel.
5. **A thicker, more honest disk** (T03 rev 2): finite opening angle with self-shadowing,
   limb darkening, the plunging region's faint emission, and returning radiation as a
   labelled option.
6. **Polarisation and the photon ring's sub-rings** (T04 rev): count disk crossings per ray
   and show the n = 1 and n = 2 rings separately in a debug or teaching view.
7. **Higher wave modes and memory** (T24 rev 2): the (3,3) and (2,1) modes for unequal
   masses, which change the chirp's sound and the kick's bookkeeping; ringdown overtone.
8. **Eccentric and hyperbolic encounters of holes** (T25 rev): bursts at periapsis in the wave
   history are already there; add capture by radiation and a scenario for it.
9. **Neutron stars** (new plan): a compact star kind with a radius, tidal disruption by a
   stellar hole only when the mass ratio is small, a kilonova note. Large; late.
10. **Light travel time in the picture** (T04 rev, experimental): draw fast bodies at their
    retarded positions. Only if the frozen-scene approximation proves visibly wrong in the
    merger scenes.
11. **Tidal heating and stretching of planets** (new plan, small): Roche limit for planets
    near a hole, break-up into a debris ring of test particles.
12. **Hawking temperature and evaporation time** as editor read-outs with a note on why
    they are irrelevant for every real hole (T15 rev, tiny).

## C. Content

1. **More known holes** (T09 rev 2): A0620-00, LMC X-3, M33 X-7, NGC 4258 (maser disk),
   Andromeda's, NGC 1277, Holmberg 15A, OJ 287's pair, the intermediate-mass candidates, more
   wave events (GW190814's mystery companion, GW170104), and the tidal disruption events
   ASASSN-14li and AT2018hyz as scenes. Every value from its paper.
2. **The Milky Way in the sky** (T05 rev 2): a diffuse band from a public-domain all-sky map
   (NASA's Scientific Visualization Studio "Deep Star Maps" is the candidate; confirm its
   terms and size), blended under the catalogue stars.
3. **Fainter stars** (T05 rev 3): Hipparcos or Tycho-2 to magnitude 8 or 9 as an optional
   download at the higher tiers, if the terms allow.
4. **Moons, dwarf planets and belts** (T09, T10 revs): the larger moons; the asteroid and
   Kuiper belts as a few thousand massless test particles on the GPU (new plan for the
   particle layer) so a passing hole visibly rakes them.
5. **Other planetary systems** as scenes: TRAPPIST-1, a hot Jupiter, a circumbinary planet.
6. **Star clusters**: a few hundred stars around an intermediate-mass hole (needs the
   worker's body limit raised and measured).
7. **A scenario gallery with thumbnails** rendered by the capture script (T18 rev, T17).
8. **More missions and a daily challenge seeded by date** (T30 rev).
9. **Tour in depth**: side branches on spin, on time, on detection history (T29 rev).

## D. Performance

1. **Measure first** (new plan, small): a perf script in the manner of the smoke test that
   prints per-pass GPU times at each tier for five fixed scenes; numbers recorded in
   `docs/`. Everything below is chosen from what it shows.
2. **A better upsampler for the lens pass** (T06 rev 2): edge-aware or temporal
   reprojection, so the scaled picture stays sharp on the ring.
3. **Ray-march cost**: bounding the march region on screen by a scissor around each hole's
   lens zone; early termination statistics; a cheaper integrator far from the hole.
4. **Shader compile time**: measure on ANGLE's D3D11 back end and in Firefox; split or
   simplify whatever takes over two seconds; cache nothing that the browser already caches.
5. **Worker throughput**: structure-of-arrays inner loops checked for allocation; a WASM
   port of the force loop only if the numbers call for it.
6. **Loading**: split the tour, missions, sound and fluid out of the first chunk; measure
   time to first picture on a throttled connection.

## E. Finish

1. **Visitor QA in a real browser** by an agent that built none of the views: every panel,
   tool and scenario at desktop and phone size, with a list of what a first-time visitor
   trips over. Then its fixes, routed to owners.
2. **Independent code reviews** (Codex) of: the Kerr module and its GLSL port; the
   integrator and forces; the fluid; the merger fits (every coefficient against its paper);
   the worker; the view layer. Findings to `docs/reviews/`, fixes as revisions.
3. **A physics audit of the notes**: every claim a visitor reads is true of the code as
   built, and every row of architecture §5.10 is in the app.
4. **Accessibility pass**: keyboard-only run of the tour and one mission; screen-reader
   names and live regions for events; contrast; reduced motion; captions for all sound.
5. **Firefox and Edge passes**, and what WebKit does as far as it can be run here.
6. **Photo mode**: hide the interface, fixed exposure, render at up to 8K by tiles, save PNG.
7. **Clip export**: record the canvas to WebM for sharing.
8. **Embed mode**: a URL flag that shows one scene with minimal chrome.
9. **Settings polish**: presets for quality, a visible frame-time meter, a "why is it slow"
   explanation.
10. **README, pictures, the lead clip, third-party notices, build cost.** Last.

## Defects and polish, by owning plan

(Empty at the start. Builders report defects outside their paths; the orchestrator lists them
here under the plan that owns the path.)
