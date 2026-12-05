---
id: T23
title: Gas rendering and the disruption panel
status: in-progress
milestone: build-out
owner: T23 builder (agent)
owns:
  - src/render/gas/
  - src/ui/tde/
  - tests/render/gas/
  - tests/ui/tde/
depends: [T00, T01, T02, T03, T04, T06, T12, T21, T22]
updated: 2026-12-05
---

# T23 Gas rendering and the disruption panel

## Goal

Make the fluid visible and legible: the star as glowing gas that stretches into a stream and
winds into a disk, and a panel that shows what the debris is doing against what theory says.

## Approach

- **Layer** (`src/render/gas/layer.ts`, stage `scene`): draws straight from the fluid's
  particle textures (T22's `textures`), one instanced camera-facing splat per particle, no
  readback.
  - Splat radius from the smoothing length; Gaussian falloff; additive blending into the HDR
    scene target, so overlapping gas adds up to a column brightness.
  - Colour: temperature from specific internal energy (`T = (gamma - 1) u mu m_p / k`, with a
    stated mean molecular weight) through T03's blackbody table at `g T`, where `g` is the
    special-relativistic Doppler factor from the particle's velocity relative to the camera
    and the gravitational factor `sqrt(1 - 2M/r)` of the dominant hole (labelled approximate
    for spin). As with the disk, a display mapping keeps the range visible: debris spans from
    thousands to millions of kelvin, and true colour would make it all one white. Same switch
    as the disk.
  - Brightness per particle proportional to mass times an emissivity that rises with
    temperature and density (thermal emission of optically thin gas as the first model;
    labelled).
  - **Lensing**: within the lens map's range of a hole, displace each splat to its first image
    with T02's `lensmap` chunk (Beloborodov 2002); beyond it, straight. Depth-test against the
    lens distance target so gas behind the shadow is hidden. No second images; the notes say so.
  - A dense intact star must read as a star, not a fuzzy ball: while a pool is still compact,
    cross-fade from T16's sphere to the splats over the first moments after it is resolved.
- **Panel** (`src/ui/tde/panel.tsx`), shown while any pool is alive or was recently:
  - Mass budget as a stacked bar: still in the core, bound and returning, unbound, accreted.
  - Fallback rate against time on log axes (Canvas 2D): the measured rate from the particles'
    orbital energies (T21's `fallbackFromParticles`, fed by a low-rate readback of energies
    that T22 exposes) and the `t^(-5/3)` line; the predicted return time of the most bound
    debris and the Eddington rate marked.
  - Penetration factor, tidal radius, fate (disrupted, partial, swallowed whole) in words.
  - "Follow the stream" and "follow the core" camera buttons.
- **Scenarios** (`src/render/gas/scenarios.ts`): a Sun-like star and a 1e6 solar mass hole at
  `beta = 1`; a deep plunge at `beta = 3` around a spinning hole; a partial disruption; a red
  giant losing its envelope; a white dwarf and an intermediate-mass hole; three stars arriving
  one after another; a star against a 1e9 solar mass hole (swallowed whole, with the reason).
- **Notes**: reading the stream, why the debris heats where it strikes itself, what the colours
  mean, what is missing (no radiation pressure, no magnetic fields, splats not a lensed volume).

## Checks

- Node: temperature from internal energy against a hand value; the Doppler factor's limits;
  panel reducers (mass budget sums to the star's mass; rate curve from synthetic energies).
- On the GPU: summed radiance of a resting star's splats matches T16's sphere for the same
  star within 20 percent, so the cross-fade does not flash; splats behind the shadow are
  hidden; no flicker when the anchor or the frame of reference changes.
- 16,384 splats cost under 2 ms at the desktop tier on the development GPU (print it).
- In the browser: the `beta = 1` scenario shows a stream, a return and a ring of gas within
  two minutes at the scenario's warp; the panel's bars add up at every moment.
- `npm run check:task -- T23` passes.

## Progress

- [x] Splat layer from particle textures (`src/render/gas/layer.ts`, id `gas`, scene stage, order 30)
- [x] Temperature, Doppler, display mapping (`physics.ts`, `pack.ts`)
- [x] Lens displacement (T02's `lensmap` chunk) and the test against the lens stage's hit distance
- [x] Star-to-gas cross-fade (T16's own sphere shader, fading over 0.4 dynamical times)
- [x] Panel: mass budget, fallback plot, fate, camera buttons (`src/ui/tde/`, id `disruption`)
- [x] Scenarios (8, group `disruption`) and notes (4)
- [ ] Smoke checks handed to T17 (listed below, not yet taken up)
- [ ] GPU forms of two checks: summed radiance against the sphere, and no flicker when the
      anchor or the frame of reference changes (see Check results)

## Check results (2026-12-04)

- Node: `gasKelvin` 4.3553e6 K at u = 1e-6 c^2 by hand; Doppler 2, 0.5 and 0.8 at 0.6 c towards,
  away and across; mass budget sums to the star's mass at four stages; a flat energy spread
  gives slope -5/3 and agrees with the law bin by bin to 15 percent. PASS.
- Summed light of a star as particles against T16's sphere: ratio 1.0012 (n = 1.5) and 1.0006
  (n = 3), computed in Node over T21's particle sets with the layer's own arithmetic. NOT run on
  the GPU. Splats behind the shadow: seen hidden in the screenshots (the shadow shows through the
  wound stream in `tde-tight-orbit`), not measured. Flicker on a change of anchor: not tested.
- GPU cost of the layer at 16,384 particles, desktop tier, 1440 by 900 device pixels, ANGLE
  D3D11, pipeline timer `scene:gas` (splats, key and composite): 0.03 to 0.35 ms typical,
  0.79 ms at most with the camera 60 M from the hole inside the gas. PASS (under 2 ms).
- Browser, `tde-star-torn-apart`: stream from day 1, first return of gas at about day 25 to 30
  (reached after 30 to 40 s of wall time), the returning stream feeding a hot cloud round the
  hole by day 35 to 40 (60 to 120 s). A thin ring does NOT form in two minutes: the gas is not
  cooled, so the heated gas puffs up (as Price et al. 2024 find without cooling), and the gas
  sets the pace at about 3 to 6 hours a second once it returns. `tde-tight-orbit` shows the
  stream winding round the hole and crossing itself within about 60 s. The panel's bars add up
  by construction (`massBudget`) and read 50/50 bound and unbound in the run.
- `npm run check:task -- T23`: PASS (5 files, 17 tests).

## Check results, Rev 3 (2026-12-05)

- `npm run check:task -- T23`: PASS (5 files, 23 tests).
- Real app, `tde-tight-orbit`, screenshots in `shots/tde2/final-eff` (radiating) and
  `shots/tde2/final-adi` (keeping its heat), looked at against Bonnerot et al. (2016) figs 2
  (RI5e.8, thin narrow ring) and 5 and 8 (RA5e.8, thick torus): radiating, the stream winds into
  thin red loops round the hole that close towards a ring at about 2 r_p; keeping its heat, the
  gas turns blue-white and fills a cloud of about 65 M round the hole. The panel's light curve
  shows the swallowing rate at about 1e3 to 1e4 times Eddington with its t^-5/3 line, "Swallowed
  so far" about 1 percent of the star, and the hole's fed disk at 100 times Eddington (the cap).
- Gas layer GPU time `scene:gas`: 0.2 to 0.5 ms radiating; 3 to 4.7 ms keeping its heat with the
  camera inside the hot cloud (over the 2 ms of the Checks; it was not over before because no run
  had filled the view with gas).
## Smoke checks for T17

- Open `tde-star-torn-apart`; within 20 s the layer `gas` is enabled, `scene:gas` has a GPU time,
  and the picture has light within a few hundred pixels of the hole that was not there before.
- The `disruption` panel opens and shows "Tidal radius" and a filled mass bar.
- With "true colour" on, the gas still draws (only its colours change).

## Revisions

- **Rev 2 (build-out):** gas as a lensed volume in the ray march, with T04 rev 3. See
  `BACKLOG.md`. Done as Rev 6 below (with T04 Rev 7): the number 2 was taken by the time it was
  built.

- **Rev 3 (2026-12-05): the light curve, the cooling choice, the eating scene, and the second
  review's findings 6 and 7.** With T22 Rev 3 (cooling, disk feed, accretion history) and T21 Rev 2.
  - Panel (`DisruptionView.tsx`): "The gas's heat" (a segmented choice, `setCoolingMode`:
    "Radiates its heat", the default, or "Keeps its heat") with a sentence saying which is shown;
    "How fast the hole eats": the light curve (`lightCurve` in `model.ts`: T22's cumulative
    swallowed mass differenced over 24 bins even in log time since the closest pass, over T03's
    Eddington accretion rate, and a t^-5/3 line through the highest bin), the mass swallowed and
    the hole's fed disk rate as the worker set it. `RatePlot` skips a first-return mark that is
    not a number.
  - Finding 6: the layer's pool references and the link's histories follow the worker's scene
    number (`gasSceneOf`, `forgetGas`, `noteScene`) and are emptied on a frame without gas. Test:
    two scenes with a body `star` of different radii; the second gets the fresh reference.
  - Finding 7: the time since the closest pass is the fluid's own measurement about the pool's hole
    (`PoolView.closestAt`, `sinceClosestPass`); the layer's history notes each pool's own hole.
  - Scenario `tde-tight-orbit`: caption and blurb for eating (cooling shown, the other choice
    named); warp ten orbits of the star in 60 s.

- **Rev 4 (2026-12-05): debris as see-through glowing gas, and the fate in measured words (visitor
  QA finding 1; orchestrator's finding on `fateText`).**
  - Defect (QA `14-tde-3`, `14-tde-4`; reproduced in `shots/qa2/before-tde-3.png`): the debris of
    "A star torn apart" was an opaque salmon blob of overlapping discs over the hole and its label.
    Two causes, both in the composite: the logarithmic stretch (4.5 decades, top 2) made every
    splat a flat disc with a rim and lifted the large splats of thin gas (smoothing lengths of
    hundreds of M) to full brightness; and the colour was scaled to a luminance near 1, which for
    deep red asks for a red channel of about 4, clipped flat by the tone mapping.
  - Fix (`physics.ts` `gasTone`, `gasStretch`; `gas.glsl.ts` key and composite): brightness is the
    largest channel; the debris goes through a power of its brightness over the key (gamma 0.55,
    3.5 decades) with a soft shoulder (`GAS_TOP s / sqrt(1 + (s / 1.5)^2)`, top 0.85), added over
    the scene. Thin gas adds a little light and the stars and the shadow show through; up to the
    key the curve keeps contrast, so the gas in front of the shadow (half the column round it)
    shows it darker; only knots above the key reach the shoulder. Splat size is unchanged: the
    kernel's 2h support with a profile whose half-maximum matches the projected kernel's
    (tests/render/gas/physics.test.ts); a lone splat at the key now reaches half brightness at
    0.56 of its reach (0.85 under the old stretch).
  - Seen in the real app at 1440 by 900 (`shots/qa2/b1-t30.png`, `b1-t45.png`, `b1-d6000000000.png`,
    `tight-t25.png`, `tight-rad-t70.png`, `tight-adi-t70.png`), against Price et al. (2024) figs 1
    and 6 and Bonnerot et al. (2016) figs 5 and 10: a thin bright stream, a returning arc and a
    translucent red cloud round the hole through which stars, the hole's glow and its label show;
    radiating, a thin stream winding round the hole; keeping its heat, a faint blue-grey cloud.
    Not matched: the stream is beaded (16,384 particles against the papers' millions), and in the
    tight orbit the hole's fed disk (T22, drawn by the lens pass) is far brighter than the gas,
    and the picture's exposure then dims the gas.
  - `fateText` follows the measured fractions (the budget's share still a star): before the
    closest pass "It will come apart" (or "will lose its outer layers") with the share still a
    star; after it "Still a star: about 96% ...", "Partly torn: about 60% ... about 40% is still
    a star" or "Torn apart: about 98% ..."; without a measurement the depth's verdict, said as one.
  - `npm run check:task -- T23`: PASS (5 files, 25 tests). The GPU forms of the two open checks
    are still not run.
- **Rev 5 (2026-12-05): gas in tiled photos, and the fluid out of the first load (polish unit).**
  - `layer.ts`: `gfx.bind` resets the viewport to the target, which put the gas of a tiled photo
    (T06 Rev 6-7: the scene stage draws the whole picture through a viewport that places the
    window on the target) once per tile at the tile's own place. The layer now reads the stage's
    viewport when the frame's size is not the target's (a window; an ordinary frame neither
    queries nor allocates) and sets it again after binding its accumulation target and the
    scene target. In a window the key pass is skipped, so every tile shares the key of the
    whole picture last drawn on screen and no seam shows.
  - Measured with the photo panel (production build, GPU Chromium, `tde-star-torn-apart` a few
    seconds after the star came apart, camera 250 M out, paused): the 4K photo (6 tiles) against
    the same moment drawn whole at 3840 x 2400. Before: six copies of the stream, one per tile,
    1,158 pixels differing by more than 40 of 255. After: one stream where the whole picture has
    it, 9 pixels differing by more than 40 (of 9.2 million; star texels).
  - `gas.glsl.ts` takes `SPH_MAX_POOLS` from `src/sph/passes.glsl.ts`, `link.ts`,
    `src/ui/tde/model.ts` and `DisruptionView.tsx` take their types with `import type` from
    `src/sph/fluid.ts` and `layout.ts` and their values from `src/sph/cooling.ts` and the TDE
    protocol, not from the `sph/index` barrel. Under `verbatimModuleSyntax` an
    `import { type X }` stays a side-effect import of the barrel, which kept the whole fluid in
    the first load. The build no longer warns that `sph/index` is imported both ways; the fluid's
    chunk (about 24 kB gzipped) now loads after the first picture.
  - `npm run check:task -- T23`: PASS (5 files, 25 tests).
- **Rev 6 (2026-12-05): the gas near the hole as a lensed volume (backlog B2, with T04 Rev 7).**
  - Within the lens pass's grid (a cube round the hole, twice the tier's far limit wide, 64 cells
    on the desktop tier) each particle's light is split by one weight, `gasVolumeWeight`
    (`volume.ts`, GLSL twin in the `gas` chunk): the splat keeps 1 - w, the volume gets w. w is
    the pool's debris share (a star still whole stays splats, unstretched), times a fade from 0.7
    to 0.95 of the half edge measured at the particle's kernel's far side, times a fade for
    kernels wider than 1.5 to 2 cells (too diffuse for the grid's few slices).
  - `deposit.ts` (new): called by the lens layer through T04's `LensGasSource` before the march,
    with this frame's `packGas` uniforms. One instanced draw of 9 quads per particle (its
    kernel's cut through each of the slices it touches) into an atlas of two RGBA16F
    attachments: emission E per lens unit of path in the gas layer's accumulated units (the
    splat's light without g^4 and distance, times w, times T21's `sphKernel` per cell^3, times
    GAS_ACCUM_SCALE s^2 / c^3), E times the velocity in lens axes, and E times log2 of the shown
    temperature. Kernels narrower than a cell are widened to one cell.
  - The march (T04) gathers g^4 E coloured by the blackbody at g T along each bent ray, with g from
    the ray's own momentum. `layer.ts` takes what it gathered (`takeLensGas`), adds it into the
    gas's own target before the splats, and the key and the stretch then act on both: one display
    stretch for all the gas, so nothing pops at the grid's edge. `GAS_LENS_FRAG` does the add.
  - `selftest.ts` (new): `runGasSelfTest(gfx)`, gasVolumeWeight on the GPU against TypeScript,
    512 cases: worst 3.2e-7 (tolerance 1e-5) in GPU Chromium on Direct3D 11. Not wired into the
    app's self-tests: `src/app/boot.ts` is T14's (reported).
  - `gasStats.volume` says whether the volume drew part of the last frame. Notes `gas-lensing`,
    `gas-colours` and `gas-missing` say what the volume does and approximates.
  - Measured, light at the hand-over and GPU time: see T04 Rev 7. The gas layer's own time fell
    from 0.90 to 0.60 ms with the camera inside the grid (fewer splats).
  - `npm run check:task -- T23`: PASS (6 files, 29 tests).

- **Rev 7 (2026-12-05): the gas self-test is wired in (backlog D4 unit).** `runGasSelfTest` now
  runs in the hook's `selfTest` (T14 Rev 8); its header says so. No code of this plan changed. The
  gas deposit program (two attachments) is warmed before the first picture by T06 Rev 8.

- **Rev 8 (2026-12-05): torn stars visible from every disruption scene's camera (visitor QA
  finding 1), with T22 Rev 7 and T21 Rev 4.** Each QA case was taken apart in the real app with a
  check-only read-out (`globalThis.ergosphereGasDebug`: the key texel, lit key cells, and where the
  particles fall on screen, `gasStats.particles`):
  - *"A star torn apart": the stream left the picture.* With the camera 80 tidal radii out, the
    accumulation target was exactly 0 from day 3 to day 17; splats drawn with a constant colour
    after every cull still drew nothing, and the particles' screen coordinates were y = -1.2 to -1.5
    at day 2.6 and -2.8 to -5.9 at day 10 (off the bottom). Not the stretch, not the lens hand-over:
    the camera. Now `debrisViewDistance(M, star, k)`: twice the semi-major axis of debris returning
    after k most-bound return times at the edge of the half height, with `debrisDirection` (minus
    the Newtonian eccentricity vector) as the camera's offset of DEBRIS_VIEW_LEAD (0.5) half heights.
    Share of particles in view, before / after: day 2.4 0 / 1.0, day 12 0 / 1.0, 30 s 0.01 / 0.44,
    60 s 0.01 / 0.36 (the unbound half leaves for good). Scenes: torn apart k 1.5 with lead, deep
    plunge k 1 (no lead: the Newtonian direction is wrong there), partial k 1, red giant and white
    dwarf k 1.5 with lead, three stars k 1.5. `tde-tight-orbit` unchanged.
  - *"Three stars" at 33 s: an opaque disc.* The camera (30 tidal radii) was inside the debris: the
    5th to 95th percentiles of the screen coordinates were -1.3 to 1.1 and -1.7 to 1.8 with 1 percent
    in view, so a particle beside the camera drew a splat over the top of the screen. Now the camera
    of the rule above (0.77 to 1.0 in view through 70 s), and a splat's light fades out as its reach
    grows from SPLAT_FADE_FROM 0.2 to SPLAT_FADE_TO 0.45 of the screen's half height
    (`splatScreenFade`, GLSL in GAS_VERT).
  - *The key adapting to an outlier.* The key was the brightest of 64 x 40 single-pixel samples; a
    thin stream fell between them and the key stayed where an earlier bright cloud put it. Now a
    cell pass (`GAS_CELLS_FRAG`, at most GAS_KEY_CELLS 96 x 60 cells, every pixel read) keeps each
    cell's brightest and mean debris, and the key is exp(mean + GAS_KEY_SIGMA sd) of the lit cells'
    log brightness, never more than GAS_KEY_SPAN 8 decades under the brightest (`gasKeyLog`; 4 was
    tried and let a knot a million times brighter push a stream to 0.06). The key texel's green
    channel holds 1 - the top: `gasCoverTop`, sqrt(GAS_COVER_REF / c) when a share c above
    GAS_COVER_REF 0.1 of the cells has mean debris over GAS_COVER_LEVEL 0.03 of the key.
  - *Throwing a Sun-like star at Sagittarius A\*.* Measured: the throw of the QA script gives a
    plunging orbit (encounter beta Infinity, periapsis 0). The star is drawn (58 lit pixels, in view)
    while it falls, then swallowed whole-ish about 2.6 s of wall time after the gas starts: there is
    no stream to show. The panel now says so ("It falls straight in: ... swallowed before a stream
    can form"); the throw tool's own sentence ("The star is torn apart") is T20's (reported).
  - *A rotation defect found on the way:* `packGasVolume` wrote the lens rotation column-major and the
    kit transposes every matrix uniform, so the deposit used the inverse rotation for every turned
    lens frame (spinning holes). Now row-major; the test expected the column-major answer and was
    changed with it.
  - Panel: `fateText` takes `comparable` (T22 Rev 7: the star outweighs a tenth of the hole: "Not a
    tidal disruption ...", tidal rows hidden) and a plunge (beta Infinity) wording.
  - Notes: `gas-reading-the-stream` (the far camera, plunges, comparable masses), `gas-colours` (the
    key, the dimming, the faded splats, in body and approximations).
  - Tests: `tests/render/gas/visibility.test.ts` (8: the key against a knot, its guard, the cell grid,
    the dimming, the splat fade, the view distance against r_t^2 / (2 R*), the debris direction, every
    scene's camera), `tests/ui/tde/model.test.ts` (plunge and comparable words),
    `tests/render/gas/volume.test.ts` (row-major).
  - Results (production builds `shots/gasvis/before` and `shots/gasvis/dist`, port 5337, GPU Chromium
    on Direct3D 11, 1440 x 900; scratch drivers `shots/gasvis/*.mjs`; screenshots looked at, grids
    `b1-grid.png` before, `w1-grid.png`, `w2-grid.png`, `fin-grid.png` after; none tracked). Share of
    live particles in view (`gasStats.particles`), sampled at wall seconds:
    - torn apart: before 0 at 3 and 10 s, 0.01 to 0.02 at 25 to 70 s (nothing drawn from day 3 to 17,
      then large red blobs at the edge); after 1.0 at 5 s (4.6 days), 0.99 at 15 s, 0.44 at 33 s, 0.34
      at 60 s, 0.31 at 100 s, with a thin stream from the hole across the picture and the returning
      gas as a translucent cloud at the hole.
    - three stars: before 0.67, 0, 0.01, 0.03, 0.04 at 3, 10, 25, 45, 70 s (and the disc); after 1.0,
      1.0, 0.99 at 5, 15, 33 s, 0.83 at 100 s, three streams and the returning gas, no disc.
    - deep plunge 1.0 to 0.44, partial 1.0 to 0.49, red giant 1.0 to 0.49, white dwarf 1.0 to 0.32
      over 3 to 90 s (before: 0 for the deep plunge and the partial survivor's tails from 3 s on);
      tight orbit 1.0 throughout (unchanged).
    - the key's cover dimming acted once in these runs (top 0.97, white dwarf at 90 s).
    - `npm run check:task -- T23`: PASS (7 files, 38 tests). Smoke `--only fluid` on the build: 16
      passed, 0 failed; the gas layer 0.31 ms.

- **Rev 9 (2026-12-05): the gas of "AT2018hyz" stopped being drawn after about 30 s (orchestrator's
  defect, seen by two agents from two camera directions), and the display scale of a star's surface
  at the hand-over (orchestrator, with T16 Rev 8).**
  - Taken apart in the real app (production build `shots/hyz/dist`, port 5343, GPU Chromium on
    Direct3D 11, 1440 x 900, driver `shots/hyz/run.mjs`, `globalThis.ergosphereGasDebug`; a
    check-only `gasStats.debugPools` now shows each pool's ids and uniforms). Ruled out: the pool
    (after the core condensed at 2 s it was `at2018hyz-star~gas`, body `at2018hyz-star`, fade 1,
    stretch share 1, flux factor 1.89: drawn, not skipped), framing (0.97 of the 1,280 live particles
    in view at 30 s), the splat fade and culling (the vertex shader ran for them). Cause: the gas
    target is half float and the gas was added up at a fixed 2,048. The key fell from 7.6e-8 at 2 s
    to 3.4e-11 at 28 s and then froze there with no key cell lit: 3.4e-11 times 2,048 is the half
    float's smallest subnormal (6e-8), so every splat's light rounded to zero. A partial disruption
    leaves a sixth of the particles, and the far camera round a hole of millions of suns makes them
    faint; a full disruption sat nearer the floor than thought too (key 1e-8 at 40 to 90 s in
    `tde-star-torn-apart`, accumulated about 2e-5, in the subnormals).
  - Fix (`physics.ts` `gasAccumScale`, `GAS_ACCUM_KEY_LEVEL` 0.25, `GAS_ACCUM_MAX`; `layer.ts`;
    `gas.glsl.ts`; `deposit.ts`; `volume.ts`): the scale follows the key, read back without stalling
    every 6 frames and set at the end of a frame for the next, so the deposit into the lens volume
    (drawn first) and the splats of one frame share it. It holds the key at 0.25 in the target: the
    tone curve's floor is a normal half float and knots 250,000 times the key fit. Never below 2,048,
    and exactly 2,048 while a star still whole adds its own light (a star's centre needs it); on the
    frame that turns on, the lens volume's light is rescaled (`GAS_LENS_FRAG` `u_rescale`). The key
    texel is now in scene units. `GAS_KEY_MIN` 1e-12 to 1e-16: the AT2018hyz key reached 2e-14.
  - Display scale: in the display view the fading sphere is multiplied by T16's `starDisplayScale`,
    and so is the splats' flux factor (`pack.ts`), since the splats are pinned to the sphere's
    light; true colour and clouds unchanged. Tested in Node (15,500 K star); not looked at in the app
    (the disruption scenes' stars are Sun-like or cooler, factor 1).
  - Results (same build and driver; share of drawn particles in view and key cells lit, sampled at
    wall seconds; screenshots `shots/hyz/before-t*.png`, `after-t*.png`, `final-t*.png`, not tracked):
    - AT2018hyz before: lit cells 11 at 10 s, 0 from 28 s to 95 s (nothing drawn; in view 0.97 at
      30 s, 0.42 at 60 s, 0.31 at 90 s). After: lit 24 / 459 / 1,558 / 1,671 at 10 / 30 / 60 / 90 s,
      in view 1.0 / 1.0 / 0.45 / 0.39, key 7e-10 / 2.7e-12 / 1.4e-13 / 9e-14: the stream from the hole
      across the picture at every mark, and from about 40 s the returning gas as wide red lobes round
      the hole (large smoothing lengths, as in the other scenes' returning cloud).
    - `tde-partial` (core condensed, 381 particles left): drawn throughout, lit 7 to 766, key 1e-4 to
      1.3e-9. `tde-red-giant`: drawn throughout, lit 30 to 1,051, key 5e-7 to 6e-11. Neither went
      dark before (Rev 8 measured both), but both now run below where the fixed scale had precision.
    - `tde-star-torn-apart` (full, no core): lit 41 / 255 / 574 / 612 at 10 / 30 / 60 / 90 s, key
      1.2e-4 to 2e-8, in view 1.0 to 0.36; the thin stream and the translucent returning cloud as
      in Rev 8.
  - Tests: `tests/render/gas/accumulation.test.ts` (4: the measured key rounds to zero at the fixed
    scale and not at the new one, the floor and headroom, the fixed scale for bright keys and whole
    stars, the deposit scaled alike), `tests/render/gas/pack.test.ts` (the display factor).
    `npm run check:task -- T23`: PASS (8 files, 43 tests). Smoke not run.

- **Rev 10 (2026-12-05): the scale's probe and one scale a frame (final Codex review, findings 3
  and 4, medium).**
  - Finding 3: if every contribution rounds to zero in the half float, the key pass finds no lit
    cell and leaves the key as it was, so the scale (from the key) is never raised and the gas stays
    invisible after a sudden fall in its brightness. The key target is now 2 by 1: its second texel
    holds the frame's count of lit cells, written unblended (`GAS_KEY_FRAG`). `readKey` reads it with
    the key; `gasProbeFloor` (`physics.ts`) raises a floor under the scale by `GAS_PROBE_UP` (8) per
    read with none lit while the fluid holds gas, up to `GAS_ACCUM_MAX`, and lowers it by
    `GAS_PROBE_DOWN` (64) per read with some lit, to none; no probe while a star still whole adds its
    light. Unit test (a model of the layer's loop): debris seven decades under a stale key of 1e-8 is
    lit at the third read (scale 1.6e9), stays lit, and the floor goes, the scale settling on the
    key's own.
  - Finding 4: the lens pass's deposit used the last frame's scale, the splats a lower one when a
    star still whole came in. Both now take `gasFrameScale(accumScale, gasPoolsPlain(pools))`
    (`physics.ts`, `pack.ts`) from the same packed pools; the lens rescale is 1 unless the two packs
    differ. `gasStats.rescale` and `gasStats.probe` are new, for checks.
  - In the real app (production build `shots/rv6/dist`, port 5349, GPU Chromium on Direct3D 11,
    1440 x 900, drivers `shots/rv6/run.mjs` and `throw.mjs`, not tracked): lit cells at 10 / 30 / 60 s
    of wall time, AT2018hyz 30 / 539 / 1,975 (Rev 9: 24 / 459 / 1,558), `tde-star-torn-apart`
    42 / 463 / 848, `tde-three-stars` 30 / 66 / 109; gas drawn in every sample; the probe engaged
    only in the first second, before the first debris, and released within a read. A second Sun
    thrown into `tde-star-torn-apart` at 30 s (scale then about 1e6 to 2e7): with the old deposit
    scale (a build with only that line reverted) one frame had a lens rescale of 9.4e-5; with the
    fix, 0 of 706 frames had a rescale other than 1. Not tested: how long gas met again after the
    camera has looked away for over a second stays clipped (the probe then stands near
    `GAS_ACCUM_MAX`; by the constants the floor is gone in seven reads, about 0.7 s, and the key's own
    correction follows).
  - Tests: `tests/render/gas/accumulation.test.ts` (5 new). `npm run check:task -- T23`: PASS
    (8 files, 48 tests). Smoke not run.

## Decision log

- 2026-12-04. Splats with a first-image displacement before a lensed volume: it shows the
  stream wrapping the hole on day one of the fluid, and the volume can replace it later
  without changing the fluid.
- 2026-12-04. The panel and the layer reach the fluid through `src/render/gas/link.ts`
  (`linkGas(fluid)`, called by the app shell): AppServices and FrameContext do not carry the
  `Fluid`, and FluidTextures has no mass unit. Without the link both still work, with less.
- 2026-12-04. Brightness: thin thermal emission (rho T^(1/2) per mass) was tried first and the
  stream vanished a day after the pass. The picture now shows column density, as the published
  pictures do (Price et al. 2024, fig. 1; Bonnerot et al. 2016, figs 5 and 10), brightened by the
  eighth root of the specific energy, pinned so that a fresh star sends its sphere's light.
- 2026-12-04. Total light pinned to the star's: at thousands of M the debris is far below a
  pixel's worth. So the gas is added up in its own half-float target (times 2,048) and laid
  over the scene with a display stretch: the larger of the radiance and a log scale whose floor
  sits 4.5 decades under the brightest debris (a key from 64 by 40 samples, eased over frames).
  Stars still whole (core over 80 percent of the mass) are not stretched. Fixed floors and a
  mean key were tried and made the faint hot gas a flat glowing ball.
- 2026-12-04. Splat profile (1 - x^2)^4 over 2h, not a cut Gaussian: no rims under the log
  stretch. Particles wider than the camera's view of them are faded, not drawn as capped discs.
- 2026-12-04. Display temperature: the star's light temperature (about 4e6 K for n = 1.5) shown
  at its surface temperature, others by the fourth root of their ratio; shifts applied after,
  exactly. Kept ratios (the disk's rule) made the stream black and hot gas uniform blue-white.
- 2026-12-04. g per particle: the centre's full g from T04's `bodyRedshift` times the
  particle's own static-hole Doppler and gravitational factor over the centre's; g^4 on the
  brightness, the disk's display rule.
- 2026-12-04. Lensing: a periapsis-split use of Beloborodov's relation was written first (1.2
  percent from exact rays, and it put gas behind the hole at the Einstein radius). T02's Rev 2
  `lensmapApparent` turned out exact (3e-12 against the same rays,
  `tests/render/gas/image.test.ts`); the gas uses T02's chunk and the own map was deleted (one
  implementation). T16's "Open" note on behind-the-hole error is out of date.
- 2026-12-04. The gas tests only the lens stage's hit distance, not the scene depth buffer, so
  a planet drawn by T16 in front of gas does not hide it. Accepted for now.
- 2026-12-04. Added `tde-tight-orbit` (after Bonnerot et al. 2016, model RA5e.8: e = 0.8,
  beta = 5): a parabolic beta = 1 star returns after a month and forms no ring in a visit; a
  bound star's stream winds round the hole within hours of sim time.
- 2026-12-04. Scenario orbits from T22's `parabolicApproach` (imported from `src/sph/orbits.ts`,
  which `src/sph/index.ts` does not export).
- 2026-12-05. Rev 3: the light curve is drawn with the same plot as the return rate (`RatePlot`),
  in Eddington units with the Eddington line at 1, and its t^-5/3 line through the highest bin,
  not T21's fallback prediction: the scene that shows eating has a star that was already bound,
  for which the parabolic prediction (first return after 41 days) does not hold.
- 2026-12-05. Rev 3: the cooling choice lives in the panel, not in the scene: neither `Scene` nor
  `ScenarioDef` (frozen) can carry it, so it is a page-wide choice (`src/sph/cooling.ts`) that
  starts at "radiates its heat" for every scene and is kept across scene loads.
- 2026-12-05. Rev 3: the "Render layer gas was switched off: Cannot access '_' before
  initialization" seen once by the data agent: the likeliest cause is this unit's own mid-edit
  layer.ts, where for a few minutes a `const holes` declared later in `draw` shadowed the layer's
  `holes` array used earlier in it (tsc reported TS2448 at that moment; renamed `holeList`). A
  scan of value imports found no import cycle through `src/render/gas`, `src/sph` or
  `src/ui/tde`, and the production chunks import `main` only from lazily loaded ones.
- 2026-12-05. Rev 4: a power of the brightness with a shoulder, not a logarithm: the logarithm turned each splat into a flat disc and lifted thin gas to full brightness (the opaque blob of visitor QA). Brightness is the largest channel, not the luminance, so deep red gas is not scaled into clipping.
- 2026-12-05. Rev 4: the panel's fate sentence follows the measured share still a star, not the verdict of the depth; the verdict is said only before the closest pass or before the gas is measured.
- 2026-12-05. Rev 5: the layer puts back the stage's viewport after each bind rather than drawing its target with a viewport of its own: the pipeline alone knows where a window falls, and an ordinary frame then reads no GL state. The key is held in a window so the tiles of one photo share one stretch.
- 2026-12-05. Rev 5: sph types come in with `import type` from their own files; `import { type X }` from the barrel kept the barrel, and the fluid with it, in the first load.
- 2026-12-05. Rev 6: the deposit lives here and is called by the lens layer through a source this layer registers (`setLensGasSource`), because the lens stage draws before this layer: the volume must be filled before the march, and the pool uniforms are this plan's. `packGas` runs twice a frame (deposit and splats), deterministically, on the same memory.
- 2026-12-05. Rev 6: one weight for both ways of drawing, computed by the same chunk function in both shaders from the same uniforms, rather than a hard boundary: a particle straddling the edge is shared, and the light adds up to the splat's (0.9998 and 1.0005 in Node).
- 2026-12-05. Rev 6: particles with kernels wider than two cells stay splats instead of being squeezed into the deposit's nine slices or spread over hundreds of cells: diffuse gas is faint and its bending matters least; in `tde-tight-orbit` almost every particle inside the grid had h under half a cell (measured: 10,551 of 10,971 within 0.66 of the half edge at one moment).
- 2026-12-05. Rev 6: the velocity and temperature in a cell are emission-weighted means; temperature as the mean of log2 T so a few hot particles do not wash out a cell's colour.
- 2026-12-05. Rev 8: a camera standing far back, set from the debris's own orbits, rather than a minimum on-screen size for the gas: the stream was not too small or too faint, it was outside the picture (0 particles in view from day 3). A minimum size would not have brought it back; the far camera costs the close-up of the pass, which the panel's camera buttons give.
- 2026-12-05. Rev 8: splats wider than a share of the screen fade out instead of being capped in size: a capped splat keeps its light on a smaller disc and is brighter there, the opposite of what a particle beside the camera should look like; the light those particles carry is left out and the notes say so.
- 2026-12-05. Rev 8: the key from every pixel (cells keeping their brightest) and a percentile-like statistic, not the brightest sample: one sample grid missed thin streams, and the brightest anything is an outlier by construction. The dimming of a covered screen is a separate number in the same texel, so a sky full of faint gas cannot become a sheet even when the key is right for it.
- 2026-12-05. Rev 9: a scale that follows the key, not a float32 gas target: float32 blending needs EXT_float_blend (not on every phone) and would not help the lens volume's half-float atlas and T04's gathered-light target, which the same scale now keeps in range. The CPU sets it from an async read of the key a few frames old (the key moves under a tenth of an e-fold a frame) rather than a GPU texel, so the deposit's scale stays a plain uniform.
- 2026-12-05. Rev 9: the scale stays at 2,048 while a star still whole draws its own light: its centre (about 8, beamed to 30) overflows the half float at any larger scale; the debris of that moment is then as limited as before Rev 9.
- 2026-12-05. Rev 8: the deep plunge's camera has no lead: its debris direction is turned by tens of degrees from the Newtonian one at a periapsis of 16 M; centred, 57 to 91 percent of the particles stayed in view through 90 s.
- 2026-12-05. Rev 10: the probe raises a floor under the key's scale rather than replacing it, steps up by 8 and down by 64 per read: the key, eased at GAS_KEY_BLEND a frame, catches up with a probe that found faint gas before the floor is gone, and gas met again at too high a scale (it overflows, its key reads low) is back on the key's scale within about seven reads. The lit count is a second texel of the key target, not a read of the cell grid, so the read stays one small texel pair. The frame's scale is chosen from the packed pools in both passes, not stored from one for the other, because the lens pass may not run.
