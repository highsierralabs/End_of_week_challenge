---
id: T04
title: Lens pass, the relativistic ray march
status: done
milestone: first-version
owner: T04 builder (Claude Code subagent)
owns:
  - src/render/lens/
  - tests/render/lens/
  - dev/lens.html
  - dev/lens.ts
depends: [T00, T01, T02, T03, T06, T16]
updated: 2026-12-05
---

# T04 Lens pass, the relativistic ray march

## Goal

The picture of architecture §5.2: for every pixel, a photon traced backwards through the Kerr
metric to the horizon, the disk, a nearby body or the sky. This is the layer the build is judged
by. First version: one hole, exact. The shader is written for `MAX_HOLES` from the start
(architecture §5.4); the several-hole picture is checked and tuned in revision 2.

## Approach

- **Layer.** `src/render/lens/layer.ts` exports a `RenderLayerDef` with `stage: 'lens'`. It
  draws one full-screen triangle into the lens target (colour, and first-hit distance in a
  second attachment).
- **Ray set-up.** Two camera models, blended by distance so there is no visible switch:
  - *Local*: pixel direction through the camera's tetrad to a photon momentum (T02), start at
    the camera. Used within about 1,000 M.
  - *Telescope*: for a distant camera, Float32 cannot hold both the distance and the impact
    parameter. The CPU computes in Float64 the direction to the hole, the distance and the
    impact-plane scale; the shader builds each ray's entry point on a sphere around the hole
    from the pixel's offset on the impact plane. Parallel rays with the perspective correction.
  - A hole smaller than half a pixel is skipped; its light bending of the sky is not visible.
- **Shortcut.** If the ray's flat-space closest approach to every hole exceeds the far limit
  (about 30 M, tier dependent), bend it by `weakDeflection` and sample the sky. No march.
- **March.** Fourth-order Runge-Kutta on T02's `geodesicRhs`, step `h = k * (distance to the
  nearest horizon)` clamped below and above, at most `budget.maxSteps`. Each step tests:
  - *Horizon*: inside `r+ (1 + eps)` of a hole (for a camera outside): black, stop. For a
    camera inside, continue to the step cap or the ring; a ray still inside at the cap is black.
  - *Disk*: sign change of height above the hole's equatorial plane, between the inner and
    outer radius. Find the crossing point by a secant step. Colour from T03 at `g T`; the disk
    is opaque, so stop. (The far side over the top and the under-side image are separate
    crossings found by other rays; nothing special is needed.)
  - *Spheres*: up to `MAX_SPHERES` nearby bodies as spheres; segment-sphere intersection per
    step. Stars emit a limb-darkened blackbody at their temperature; planets are lit by the
    brightest star along a straight line (an approximation: the light that lights them is not
    bent).
  - *Escape*: beyond the far sphere and moving outward: finish with the weak deflection for the
    rest of the way and sample the sky cube (T05) with the direction transformed back to the
    sky's frame. Scale brightness by `g^4` for the camera's own motion and potential (the sky
    is at rest far away), and shift each star's colour consistently with a per-texel
    temperature when T05 provides one.
- **Photon ring.** Rays that wind near the photon orbit need the most steps; the step rule must
  keep them stable. Under-resolved rings alias: jitter the sample position per frame and let
  T06 accumulate when the camera rests.
- **Uniforms.** From `FrameContext`: the camera (render units), the holes (mass, spin axis,
  position in render units, disk spec, table offsets), the spheres, the sky cube, the blackbody
  table, the budget. Everything is relative to `RenderFrame.origin`; no absolute coordinate.
- **Cost controls**, in the order the adaptive controller (T06) may use them: lens scale, step
  cap, far limit.
- **Inside the horizon**: no special case in the shader beyond the termination rule; check the
  view against T02's reference for a slice observer at `r = 1.5 M`, spin 0.
- **Dev page** `dev/lens.html`: one hole, sliders for spin, inclination, distance, disk rate;
  toggles for the debug views (step count heat map, `g` map, first-hit distance, which branch
  each pixel took).
- **Notes**: the shadow, the ring, why the picture is what a camera would record, single rays.

## Interfaces

`layer.ts` (the layer); `measure.ts`: `measureShadow(pixels, width, height)` returning the
shadow's width and height in pixels, used by tests and by T17; a `debugView` setting.

As built (2026-12-04), all in `src/render/lens/`:

- `layer.ts`: `layers` (one `RenderLayerDef`, id `lens`, stage `lens`), `LENS_LAYER_ID`. It
  writes colour at location 0 and, at location 1, the length of the ray's path to the first
  opaque hit in render units (`LENS_SKY_DISTANCE` for sky). It reads `lensJitter(ctx)` (T06).
- `constants.ts`: `LENS` (every tuned number), `LENS_DEBUG_VIEWS`, `LENS_OUTCOME`.
- `debug.ts`: `setLensDebugView(view)`, `lensDebugView()`. Views: `steps`, `redshift`,
  `distance`, `branch`, `nan`, `direction` (raw sky direction and outcome, for a float target),
  `grid` (a lattice in place of the stars), `off`.
- `measure.ts`: `measureShadow(pixels, width, height, { threshold, seedX, seedY })` gives
  `width`, `height`, `minX`..`maxY`, `area`, `diameter` (from the area), `centerX`, `centerY`,
  `clipped`; `pixelsPerM(distanceM, fovY, height)`. Measure a picture drawn with the debug view
  `branch` or `grid`: against the star map the sky is as dark as the shadow.
- `setup.ts`: `lensSetup(camera, holes, options)` (lens coordinates, Float64),
  `packLensUniforms`, `lensUniformValues`, `lensToScene`.
- `march.ts`: the Float64 mirror of the shader's ray logic: `lensRay(setup, x, y, { maxSteps })`
  and its parts (`lensRayBase`, `lensFarSky`, `lensMarchWeight`, `lensMomentum`, `lensEntry`,
  `lensStep`, `lensDoomed`, `lensCrossing`).
- `scene.ts`: `packLensDisks`, `packLensSpheres`, `packLensFrames`, `diskLogExposure`,
  `starLogExposure`, `skyLod`, and since Rev 2 `diskDisplayScale(params)` (the display view's
  brightness factor of one disk).
- `shift.ts`: `bodyRedshift(camera, holes, pos, vel)`: the shift factor the lens pass gives a
  body's light, for the bodies layer (T16) to use so that a star keeps its brightness at the
  hand-over.
- `notes.ts`: six notes under the feature `picture`.
- `volume.ts` (Rev 7): the gas volume's grid and atlas layout (`LENS_GAS_CELLS`, `lensGasTiles`,
  `lensGasTile`, `lensGasCellOf`, `LENS_GAS_BLOCK`, `lensGasBlocks`), the source the gas layer
  registers (`setLensGasSource`, `LensGasSource`, `LensGasFrame`, `LensGasVolume`) and the
  hand-over of the gathered light (`publishLensGas`, `takeLensGas`, `resetLensGas`).
- `dev/lens.html`: the page; `window.lensDev` has `set`, `settle`, `capture`, `probe`, `compare`,
  `shadow`, `badPixels`, `diskPairs`, `timing`, `burst`, `buildTime` (Rev 9), `runChecks`.
- Rev 9: `lens.glsl.ts` `LENS_PACK_CHUNK` (chunk `lenspack`), `LENS_UNPACK_FRAG`,
  `LENS_UNPACK_TEXTURE`; `march.ts` `lensShadowFront`; `constants.ts` `LENS.shadowSphereM`,
  `LENS.ringSamplesBound`, `LENS.ringSweep`, `LENS_RING_SAMPLES`.
- Rev 11: `LENS_FRAG` defines `LENS_GAS`, `LENS_GAS_ONLY`, `LENS_RING_BOUND`; `LENS_UNPACK_FRAG` has
  three outputs; `buildTime` on the dev page takes any set of defines.

## Checks

- Node: `measureShadow` on synthetic images; uniform packing; the telescope and local set-ups
  give the same entry point where they overlap (in Float64, mirroring the shader's arithmetic).
- On the GPU through `dev/lens.html` and then T17: shadow diameter of a spin-0 hole seen from
  1,000 M is `2 sqrt(27) M` to 1 percent; at spin 0.998 seen edge-on the shadow is displaced
  and flattened on the prograde side by the amounts T02's reference gives; the disk's
  approaching side is brighter by the factor the reference gives at three radii; a 64 by 64
  grid of pixels agrees with `traceRay` in outcome for at least 99 percent, and in sky
  direction to 1e-3 rad where both escape.
- No NaN anywhere on screen for a camera at 1.01 `r+`, on the spin axis, in the equatorial
  plane, and inside the horizon (a NaN-detecting debug view stays clear).
- Frame time on the development GPU at the desktop tier, 1440p: the lens pass within 10 ms for
  a hole filling a third of the screen. Print the measurement in the report.
- `npm run check:task -- T04` passes.

## Progress

- [x] Layer skeleton, uniforms, both camera models
- [x] March with horizon and escape; sky sampling
- [x] Disk crossing and colour
- [x] Spheres
- [x] Weak-field shortcut and sub-pixel skip
- [x] Debug views and dev page
- [x] Accuracy against the reference; no-NaN sweeps
- [x] Performance measured
- [x] Notes

Measured on 2026-12-04. Node: `npm run check:task -- T04` passes (63 tests in 6 files). GPU:
`dev/lens.html` driven by a Playwright script in headless Chromium on ANGLE Direct3D 11, a
discrete desktop card (the page's `runChecks`, `timing` and `burst`).

- Shadow, spin 0, from 1,000 M, in a 512 by 512 picture: diameter 10.3627 M from its area
  (10.3636 by 10.3636 M box) against 2 sqrt(27) = 10.3923: 0.29 percent small. That is the
  camera, not an error: the reference tracer puts the edge at 5.18065 M for the same camera,
  which rides the time slices and so falls inwards at about 2M/r.
- Shadow, spin 0.998, edge-on, from 1,000 M: edges at -2.127 and +6.982 M, height 10.364 M
  (one pixel is 0.055 M); the reference at infinity is -2.111 and +6.997, height 10.392, and
  0.3 percent less from 1,000 M. The mirror, by bisection: 6.975 and 2.119 against the
  reference tracer's 6.974 and 2.107.
- Shader against the reference tracer on 64 by 64 pixels (outcome; of those reaching the sky,
  how many within 1e-3 rad; median error): spin 0 from 1,000 M 100 percent, 3,548 of 3,648,
  4.0e-5; spin 0.998 edge-on 100 percent, 3,570 of 3,694, 3.7e-5; spin 0.9 at 60 degrees from
  30 M 100 percent, 3,808 of 3,870, 3.0e-5; spin 0.998 tilted 35 degrees from 12 M 100
  percent, 3,626 of 3,741, 9.0e-5; from inside the horizon (1.5 M, spin 0) 99.8 percent, 2,064
  of 2,388, 3.1e-4; phone tier from 400 M 100 percent, 3,945 of 4,080, 1.1e-4. The rays outside
  1e-3 graze the shadow and wind round the hole. Shader against its Float64 mirror: every
  outcome the same, median difference 1e-7 rad.
- Disk, spin 0.6, 75 degrees, 60 M, display view (total brightness): approaching over
  receding side 30.67 at 8 M on screen (reference 30.68), 12.97 at 12 M (12.97), 7.63 at 17 M
  (7.64), with the luminances themselves within 0.1 percent of the reference. (With the
  visible band of a 4,500 K surface, as first built, the same three ratios were 346, 126 and
  91, also matching the reference.)
- Bad pixels (256 by 256, the `nan` view) at 1.01 r+, on the axis, in the equatorial plane,
  inside the horizon with and without spin, from 1e7 M, and with two holes 24 M and 6 M apart: 0.
- Lens pass at 2560 by 1440, full lens scale, a hole filling a third of the screen with its
  disk: 2.5 to 3.0 ms by the GPU timer in four runs (2.6 to 3.2 ms by a blocking read after 21
  draws); spin 0.998: 2.8 to 3.5 ms; a 40 M disk seen from 110 M: 2.0 to 2.5 ms; half scale:
  0.7 to 0.9 ms; laptop tier 960 by 540: 0.6 ms; phone tier 206 by 458: 0.4 to 0.5 ms. The
  plan's budget was 10 ms. Other agents' jobs shared the GPU; single readings of 5 to 12 ms
  were seen while they ran and did not repeat.
- Shader compile, uncached: 3.2 s for the one-hole program, 6.1 s for the several-hole one.
- Closed form for rays that are not marched, against the reference: within 2.6e-4 rad beyond
  30 M from 1,000 M and more; within 2.3e-3 at 20 M with full spin; within 4e-3 from 40 to 60 M
  with a wide view.
- Hand-over with the bodies layer (T16), a star of radius 1.3 M crossing the 30 M boundary
  seen from 120 M at 1280 by 720, exposure locked: at rest, lit pixels 373 against 409, summed
  tone-mapped luminance 323 against 336, peak 0.914 against 0.918, centre 6.4 pixels apart;
  moving at its orbital speed (0.18 c, receding), summed luminance 233 against 336, because
  the lens pass shifts the star's light and the bodies layer does not.

Not done here: the smoke test's use of `measureShadow` (T17); a phone or an integrated GPU;
Firefox and Safari; the several-hole picture against a reference (revision 2).

## Revisions

- **Rev 2 (done 2026-12-04): the disk's brightness scale.** See the section below.
- **Rev 4 (done 2026-12-05): disk detail in the march, the several-hole program's freeze, the
  pair at merger looked at, the kerr chunk's Carter constant.** See the section at the end.
- **Rev 6 (done 2026-12-05): the sky's direction for a full-size lookup; the edge-on band
  looked into.** See the section at the end.
- **Several-hole picture (build-out, with T25; planned as "rev 2" before the revision above was
  made, and so named in `BACKLOG.md` A8 and plan T25):** tune step rule and termination
  for two to four holes, the hand-over to one remnant term during merger, and the label shown
  with it. Check against T02's superposed reference.
- **Rev 7 (done 2026-12-05): the lensed gas volume (backlog B2, called "rev 3" there; with T23
  Rev 6).** See the section at the end.
- **Rev 8 (done 2026-12-05): the freeze after the first picture.** See the section at the end.
- **Rev 9 (done 2026-12-05): merging holes drawn as blocks, the freeze on opening a pair, the
  phone's dotted ring (visitor QA, with T16 Rev 7 and T25 Rev 6).** See the section at the end.

### Rev 2 (2026-12-04): the disk's brightness scale

**Why.** The operator asked for a "physically rendered", rich and detailed picture. In the app
the disk read as a flat, evenly saturated orange saucer (`shots/t06-after-known-ton-618.png`):
no fall-off from the inner edge, little Doppler asymmetry, the lensed far side hard to read.
The physics was right (the shader matches the reference in every ratio); the scale was not.
T06 measured TON 618's exposure at 0.00 stops, so the post pass was passing the lens pass's
own numbers straight to its tone curve, which is linear to 0.76 and then a shoulder.

**What was wrong, measured.** The display view drew the unshifted hottest ring at radiance 4
(`LENS.peakRadiance`), whatever the view and the spin. For TON 618's disk (spin 0.5, 40 M,
5,500 K) seen from 120 M at 70 degrees, the luminance along the line through the hole was
8.3, 11.1, 5.3, 2.2, 0.73, 0.36 and 0.21 at 6, 8, 12, 17, 25, 32 and 38 M on the approaching
side and 0.10 to 0.44 on the receding side: with the colour's largest channel at 1.1 to 2.4
times its luminance, everything inside about 20 M was on or past the shoulder, so the hot
inner disk, the beamed side and the middle of the disk all came out the same bright orange.
The colour mapping does not clip (the tone curve keeps hue), and the flux is normalised per
disk correctly; the constant was the fault. A second fault showed when it was lowered: a disk
round a fast-spinning hole has its hottest ring deep in the hole's pull, and seen from along
the axis its brightest ring is at flux g^4 = 0.023 of the unshifted peak at spin 0.998 against
0.364 at spin 0.5, so one constant made Cygnus X-1's disk all but vanish.

**What changed.**

- The display view's scale is now per disk: `diskDisplayScale` in `scene.ts` puts the brightest
  ring of the disk *as seen from far along its axis* (flux times g^4 with g = 1/u^t, the gas's
  clock alone, no Doppler) at `LENS.faceOnRadiance` = 0.5. It is uploaded in the disk's float
  13, which was a flag (0 now still means true colour). Every ratio within a disk is kept;
  any view differs from the face-on one by the physics alone. Cached per hole slot so the frame
  does not redo the 257-radius search.
- True colour keeps the old rule with `LENS.peakRadiance` = 0.5 (was 4). Its visible light
  goes about as g T, a span of a few times, and at 4 all of it was past the shoulder.
- Notes `lens-disk` say how the scale is set and that a fast-spinning hole's disk is not
  drawn darker for it.

**Measured after** (lens output, `dev/lens.html`, spin 0.5, 40 M disk, from 120 M): largest
luminance 4.4 at 70 degrees, 5.3 at 85, 1.4 at 30; the lit pixels' median 0.07 in all three.
Spin 0.998 from 120 M: largest 69 at 80 degrees, 16 at 60, 2.4 at 30, median of the lit
pixels 0.015. The checks of the first version, run again on the GPU after the change, gave the
same numbers to every printed digit: shadow 10.3627 M (0.29 percent small, as before), spin
0.998 edges -2.127 and 6.982 M, outcome agreement 99.8 to 100 percent in the six grids with
the mirror agreeing to a median 1e-7 rad, approaching over receding 30.665, 12.969 and 7.632
against the reference's 30.680, 12.972 and 7.635, and no bad pixels in the eight NaN scenes.

**Looked at** (`shots/t04r2/`, not tracked; production build in GPU Chromium at 1440 by 900):
`before-*` and `after-*` for `known-ton-618` at 30, 60, 70, 80 and 85 degrees,
`known-sgr-a-star` at 30, 60 and 80, `known-cygnus-x-1` at 30, 60, 80 and 85, and the first
visit (`*-app-first-visit.png`); `after-ton-618-70-close`, `-85-close` (from 36 M),
`after-ton-618-75-d72M`, `-80-d72M` (from 72 M); dev page `d-*`, `e-*` (exposure trims tried
before choosing), `f-true-70-t0` (true colour before), `y-true-*` (true colour after),
`after-dev-*`. Against Luminet 1979 and the Doppler-and-beaming panels of James et al. 2015
(figure 15): the approaching inner edge is now the one near-white region, the disk falls off
outwards and the receding side is darker and redder; the photon ring is a crisp thin line
with a dark gap inside the far side's inner edge; the far side arching over the shadow shows
its own bright inner edge and darker outside; at 85 degrees the image of the far disk's
underside wraps below the shadow. `build-your-own` has no disk until one is added in the
editor, so it was not shot.

**Not changed, and why.**

- The supermassive display temperature (5,500 K, `src/scenarios/known.ts`, not this plan's)
  makes the outer two thirds of the disk 2,000 to 3,500 K in colour, which at the right
  brightness is brown. The stellar holes' 9,000 K reads as a white core and an orange disk.
  Reported to the orchestrator; not a lens-pass change.
- Bloom (T06) spreads the beamed spot of a spin-0.998 disk at 80 degrees and more (radiance
  70 to 95) over the shadow as a faint grey-blue haze, which goes with bloom switched off.
  T06's bloom conserves light by design; reported, not changed.
- The disk is still smooth: it is a thin Novikov-Thorne disk, and the pattern is T03's at
  8 percent.

## Decision log

- 2026-12-04. RK4 with a distance-scaled step rather than an adaptive embedded pair: a fixed
  cost per step and no per-pixel rejection loop suit a fragment shader; accuracy is checked
  against the Float64 reference instead.
- 2026-12-04. The disk is opaque and infinitely thin in the first version, so the march stops
  at the first crossing; no volume integration is needed for the picture to be correct.
- 2026-12-04. Lens coordinates. The shader works in its own frame: origin on the one hole (or
  the holes' centre of mass), axes turned so one hole's spin is +z, lengths in units of the
  total hole mass. The CPU subtracts and rotates in Float64, so no scene coordinate reaches
  GLSL whatever frame the pipeline chose, and the one-hole program calls `geodesicRhs` with no
  rotation per step. The hit distance is scaled back to render units on output.
- 2026-12-04. The march zone is a ball of 150 M (plus the holes' spread), not 1,000 M. In
  Kerr-Schild coordinates a ray's path far out is straight to M b^3 / (4 R^4) radians, so a
  camera outside the zone is carried to its edge along its own ray (the "telescope" model) and
  a leaving ray is finished in closed form. The two camera models are one: a camera a hair
  outside starts where a camera a hair inside stands (tested). The impact parameter is built
  from the parts of the camera's legs at right angles to the line to the centre, so it keeps
  its digits in Float32 from a million M and more.
- 2026-12-04. Momentum at the zone's edge. With dx/dlambda = q - 2 H P l and |l| = 1, a ray of
  coordinate direction v has q = -s v + 2 H P l, and the null condition gives exactly
  s = 1/sqrt(1 - 2H(1 - (l.v)^2)), P = (1 - s l.v)/(1 - 2H). This build's own algebra.
- 2026-12-04. Frame dragging on the way in. For a spinning hole the path of a photon on its way
  out is not straight in these coordinates: its coordinate velocity has a sideways part
  -(2 M a / r^2)(n x s). The entry point is moved by 2 M a (D - R)^2 / (R D^2) (n x s) and the
  direction turned by 2 M a (1/R^2 - 1/D^2)(n x s). Found by comparing the entry state with an
  integrated ray (0.013 M off without it at full spin, 2e-4 M with), then derived.
- 2026-12-04. Closed form for a ray leaving a hole: psi = alpha + (M/R)(1 - cos alpha)^2
  (2 + cos alpha)/sin alpha, with alpha the coordinate angle from the outward radial. Derived
  from the first-order orbit u = sin(phi)/b + (M/b^2)(1 + cos^2 phi). It is not Beloborodov's
  (2M/R) tan(alpha/2): that holds for the angle a static observer measures, and the two differ
  by (M/R) sin(alpha) cos(alpha).
- 2026-12-04. Closed form for a hole ahead: the camera's place on that same orbit, with the
  conserved impact parameter b (1 + (M/R) sin^2 beta) in place of the coordinate one (without
  that the arc sine near periastron is wrong by degrees), half of `weakDeflection` on each
  asymptote, and the series' third term (128/3)(M/b)^3 added here. A spinning lens is the same
  mass moved sideways by a (v x s) (Asada and Kasai 2000; sign and size pinned by a test).
- 2026-12-04. No seam at the far limit: the closed form is blended into marched rays over the
  last quarter of the far limit. The far limit stays the budget's (20 M on the phone tier):
  with the third term the closed form is within 2.3e-3 rad there, under one lens pixel of that
  tier, and the blend hides the rest.
- 2026-12-04. A hole whose shadow is under half a lens pixel is not marched, but it still bends
  the sky: its Einstein ring is far larger than its shadow. (The plan said its bending "is not
  visible"; from 1e5 M a star 1,000 M off the line of sight is still moved by four pixels.)
- 2026-12-04. Steps: 0.2 r on the way in, 0.2 r^1.3 (at most 0.5 r) on the way out, 0.3 of that
  for a ray still below the capture radius. The way in is the photon's way out, where its
  Kerr-Schild momentum changes as 4M/r; Simpson's rule on 1/r^2 has a relative error of
  k^4 (1 + k)/24 per step, which is why 0.5 r there cost a milliradian. Typical ray: 12 to 25
  steps.
- 2026-12-04. Capture. With one hole and no nearby body, whether a ray that starts inwards
  ends on the hole is decided before the march from its constants: the minimum of the radial
  potential R(r) outside the horizon, at the largest root of r^3 + (a^2 - a L - K/2) r + M K/2.
  That is the exact shadow, and a lost ray is followed only to the disk's inner edge (not at
  all without a disk); before this, rays inside the shadow of a hole at spin 0.998 took 135
  steps on average and a few came back out. Otherwise: lost on coming inside nine tenths of
  the way from the horizon to the smallest photon orbit, or on moving inwards below it (which
  also covers the inside of the horizon, where the radius of a ray from outside can only grow).
- 2026-12-04. A ray that runs out of steps is black. It is bound for the sky (its fate is
  known), but its direction is not, and noise at the ring looked worse than a hairline.
- 2026-12-04. Disk crossings are found on the parabola through a step's start, its starting
  velocity and its end, and the photon's L_z is interpolated in place of its momentum (it is
  conserved round one hole): on long outward steps the chord was 0.07 M off in radius.
- 2026-12-04. The disk's outermost 3 percent fades out and is composited as partly
  transparent, so its edge is not jagged and has no black rim. Decoration, said so in the
  notes. (First 10 percent; in the app, with a 40 M disk, that read as a blur.)
- 2026-12-04. Every ray that could cross a disk is marched: a hole's far limit is at least
  1.15 times its disk's outer radius and the zone holds it. As first built, rays beyond the
  far limit met the disk on a straight line, and with the scenarios' 40 M disk against the
  30 M far limit the join showed as a seam across the disk 30 M either side of the hole
  (seen by T14 in the app). The straight-line disk test is gone from the shader.
- 2026-12-04. Display view: brightness is the disk's total output, peak radiance times the
  flux relative to its peak times g^4 (Luminet 1979's law), with the colour of the display
  temperature shifted by g. True colour is still the visible band of a blackbody at g T. The
  first build took both from the blackbody table at g T; at a display temperature of a few
  thousand kelvin the visible band goes as about g^6 and (flux)^1.5, which made one side of
  the disk hundreds of times the other and a high-spin disk a white glare (seen in the app
  with GRS 1915+105). This departs from the letter of architecture 5.3 ("keeps every ratio
  exact"): the ratios kept are now the bolometric ones. Reported to the orchestrator.
- 2026-12-04. Exposure. The hottest ring of the brightest disk, unshifted, is radiance 4
  (`LENS.peakRadiance`), in display and in true colour: a fixed exposure would put a true-colour
  disk at 1e5 and clip the only gradient it has. Stars and planets in the lens zone use the
  bodies layer's scale and look (T16: the Sun's surface at 8, its limb darkening, `planetLook`,
  `lampOf`, the `planetsurface` chunk), so `depends` now names T16 and T06.
- 2026-12-04. A ray whose line passes within 4 M of a nearby body's surface is always marched:
  the closed form gives where a ray ends, not the bent path that decides whether it meets the
  body (light at 30 M is pulled about 2 M sideways on its way in).
- 2026-12-04. Two programs from one shader. The one-hole program is in the first batch; the
  several-hole one (6 s to compile) is started a moment after the layer is made and compiles
  in the background, and a scene that needs it sooner waits for it. A fallback picture with
  the heaviest hole alone was tried and dropped: the pipeline stops drawing a still scene, so
  the fallback stayed on screen.
- 2026-12-04. The sky is sampled with `textureLod` at a level from the lens pixel's size, not
  with `texture`: inside this much branching the implicit derivatives are undefined.
- 2026-12-04. The layer rebuilds its uniforms only when the snapshot, camera, view, sky, size
  or far limit changed (identity and time), so the pipeline's 32 still frames reuse them. A
  moving frame allocates about a hundred small arrays in the set-up; the shader's inputs are
  preallocated.
- 2026-12-04 (Rev 2). The display view's brightness is scaled per disk so that its brightest
  ring seen face-on (flux g^4 with g = 1/u^t) is radiance 0.5 (`LENS.faceOnRadiance`,
  `diskDisplayScale`). Anchoring on the unshifted peak at 4 put everything inside about 20 M
  on the tone curve's shoulder; anchoring it at 1 fixed spin 0.5 but left a spin-0.998 disk
  16 times dimmer, because its hottest ring sits deep in the hole's pull. The face-on view is
  camera-independent, and every view differs from it by the physics. The equivalents of 1.46,
  0.73, 0.51 and 0.36 were looked at first through the exposure trim (0, -1, -1.5 and -2 stops
  on the old scale); 0.5 keeps the beamed edge white at 60 degrees and more and the outer disk
  on the linear part of the curve, and at 0.36 the disk began to read as dull brown.
- 2026-12-04 (Rev 2). True colour keeps the unshifted-peak rule at 0.5 (was 4). Its span is a
  few times (visible light goes about as g T), so the peak sits at the shoulder and the span
  below it shows.
- 2026-12-04 (Rev 2). The disk's float 13 carries the display scale instead of a 0/1 flag; 0
  still means true colour. Nothing outside this plan reads it.
- 2026-12-05 (Rev 4). The several-hole program is warmed by one draw into a one-texel target of
  the lens formats, outside the frame and after the first picture, not by a draw into a texel of
  the real lens target inside the frame: the in-frame version ran before the first picture was
  on screen in one run of two and delayed it by 2.4 s.
- 2026-12-05 (Rev 4). The footprint's higher-order-image factor counts a plane crossing only
  near the hole (weight 1 inside 4 M, 0 beyond 10 M): counting every crossing faded the texture
  of the large image under the shadow seen nearly edge-on, whose ray first crosses the plane
  beyond the disk's outer edge.
- 2026-12-05 (Rev 4). The shadow's 5 percent step at the merger hand-over is left to the merger
  model: the lens pass draws the masses the snapshot gives and has no business easing them.
- 2026-12-05 (Rev 5). The rate factor multiplies the cached face-on scale rather than entering
  the cache: the scale's 257-radius search depends on spin and edges only, and the rate changes
  every frame during a flare.
- 2026-12-05 (Rev 6). The lens pass hands the sky's direction to the pipeline instead of
  resolving stars itself at full resolution: a full-resolution march would cost four times the
  lens pass at half scale, and the direction is smooth wherever only sky is seen.
- 2026-12-05 (Rev 6). The factor is written only for a pixel that is sky alone, not split off
  from a pixel that is part disk (the outer edge's fade): those few pixels keep the lens colour,
  and the colour output did not have to change.
- 2026-12-05 (Rev 6). The edge-on band of the QA shot is the disk seen from inside 1.33 of its
  outer radius: measured against asin(outer / distance) at three distances; nothing changed.
- 2026-12-05 (Rev 7). The gas's light leaves the march by a fourth output into a target of the
  lens layer's own, and the gas layer adds it to its splats before its key and stretch, rather
  than being added to the lens colour: the display stretch is non-linear and keyed on the
  brightest gas in view, so only one stretch over both kinds of gas keeps the hand-over at the
  grid's edge from popping. The fourth attachment lives on a framebuffer of the layer's own that
  holds the pipeline's three lens textures at their places; the pipeline's target is untouched.
- 2026-12-05 (Rev 7). The grid is a 2D atlas of slices (`cells` slices of `cells`^2, square),
  not a 3D texture: one instanced draw fills it through the kit's targets, at the cost of two
  filtered fetches per sample instead of one. Two RGBA16F attachments: emission and
  emission-weighted velocity, and emission times log2 of the shown temperature.
- 2026-12-05 (Rev 7). The grid is centred on the hole nearest the fluid's anchor and is twice the
  tier's far limit wide, never wider than that hole's `far`: every ray that can pass through it
  is marched. 64 cells on the desktop tier (0.94 M), 40 on the laptop (1.25 M), 80 on ultra
  (1 M), none on the phone.
- 2026-12-05 (Rev 7). g in the volume is the photon's own: `gCam / (u^t (1 - q.v))`, with the
  ray's momentum q mixed along the step and u^t from the kerr chunk's `properTimeRate` of the
  nearest hole, the arithmetic of `lensSphere`. That is T23's splat rule (temperature times g,
  brightness times g^4) along the bent ray; the second image gets its own Doppler shift.
- 2026-12-05 (Rev 7). Empty space is skipped by an occupancy grid of 4^3-cell blocks built each
  frame from the atlas (block plus a one-cell rim, 216 fetches a texel): a sample in an empty
  block jumps to the block's far side along the chord. The first version, sampling every cell,
  cost about 1 ms at 80 M and 3 ms with the camera inside the grid at 2560 by 1440 (noisy:
  other agents' jobs); with the skipping 0.8 to 0.9 ms in both views.
- 2026-12-05 (Rev 7). With gas in the volume, a ray known to end on the hole (`lensDoomed`) is
  marched to the capture radius instead of stopping before its first step, so gas in front of the
  shadow is gathered; it is lost as soon as it turns outwards, which a doomed ray cannot do (the
  march's own capture rule had let a few out before the shortcut existed). Without gas the
  shortcut is as before. The Float64 mirror (march.ts) has neither the gas nor this branch: they
  change no outcome.
- 2026-12-05 (Rev 7). Emission only, no absorption: T23's gas is optically thin and its splats
  hide nothing, so the volume does not either. Absorption would need an opacity the fluid does
  not provide; left out and said in the notes.
- 2026-12-05 (Rev 7). Debug view `splats`: the ordinary picture with the volume off, for
  comparing the two at one paused moment (`probe('lensDebug', 'splats')`).
- 2026-12-05 (Rev 9). A lost ray's hit distance is the near side of a sphere of sqrt(27) of its
  hole's masses (`lensShadowFront`, shader and mirror), not where the march gave up: the trails and
  diagrams tested against it were cut along the plane through the hole's centre, and their cut ends
  outlined a half disc with stair-steps. The lens picture itself was round all along (debug view
  `branch`, `shots/merger2/c-bd-gw15*-branch.png`). Things within 5.2 M of a hole and in front of
  it are now hidden too; said in the notes.
- 2026-12-05 (Rev 9). The several-hole program writes one RGBA32UI texel (`LENS_PACKED`, chunk
  `lenspack`) into a raw-GL target of the layer's own, unpacked by `LENS_UNPACK_FRAG` into the lens
  attachments. Programs split by hole count (the kerr chunk's loops at 2 for a pair) were built and
  measured first: opening GW150914, 5,850 and 5,983 ms against 6,533 and 5,050 before, no gain;
  reverted, the kerr chunk is as it was. Integer, not float, packing: halves bit-cast into a float
  target could be flushed as denormals.
- 2026-12-05 (Rev 9). The packed path has no gas volume (one output); gas round several holes is
  drawn as splats, as before Rev 7. The `direction` debug view loses its branch in alpha there.
- 2026-12-05 (Rev 9). Up to four rays (`LENS_RING_SAMPLES`, all tiers) for a pixel whose centre ray
  swept more than 1.25 pi round a hole without being lost; colour averaged, everything else from
  the centre ray, the full-size sky kept only when every ray was sky alone. One call site of
  `lensTrace` in a loop broken by a uniform, so the program does not grow by a second march.
  1.15 pi was tried: no visible difference on the phone, more pixels.

## Rev 3 (2026-12-05, orchestrator)

T02 Rev 2 added the (128/3)u^3 term to `weakDeflection` itself, so the lens pass no longer adds
it: the extra term is removed from `march.ts` and `lens.glsl.ts` (it was counted twice). The
Carter constant and radial potential T02 now provides in the `kerr` chunk are not yet used here.

## Rev 4 (2026-12-05): disk detail, the several-hole program's freeze, the pair at merger

**1. The disk's fine structure (T03 Rev 2) in the march.** `lensDisk` takes the ray's direction
and the width a pixel covers at the crossing and hands `diskModulation` the pixel's footprint on
the disk (across, and stretched by one over the cosine of the slant along the ray's direction in
the plane), so streaks finer than about two pixels fade instead of sparkling. The footprint is
the path length times the lens pixel's angle, times e^pi (`LENS.imageDemagnification`) for each
earlier pass through the equatorial plane within about 4 to 10 M of the hole (a squeezed
higher-order image). `u_diskPhase` is 4 vec4 per hole (`diskModulationPhase`, 16 floats).
`LENS.patternPeriodM` is gone.

**2. The several-hole program froze the page for 2.4 to 2.9 s** the first time a two-hole scene
opened, eight seconds after boot with its link long finished (measured: frame gaps around
`load('gw150914')`). On ANGLE's Direct3D 11 back end the pixel shader is also built for the kind
of target at the first draw, and that blocks the GPU process. The layer now draws the program
once into a one-texel target with the lens target's formats, outside the frame, 1 s after the
lens pass has drawn 20 frames (counted in frames because the first draw is queued about 2 s
before the first picture shows). Measured, production build, GPU Chromium on Direct3D 11:

| | before | after |
|---|---|---|
| Open `gw150914` after boot: load plus 30 frames | 2654 to 3084 ms | 203 to 358 ms |
| Worst frame gap during that | 2389 to 2886 ms | 12 to 42 ms |
| Ready (first picture) after page load | 4.3 to 4.5 s | 4.4 to 6.4 s (other agents' load varied) |
| A pause after the first picture | none | 2.5 to 2.8 s, about 1 s after it, in some runs absorbed |

The pause moves; it is not removed. A visitor who opens a merger within the first five seconds
still meets it there.

**3. The pair at merger (backlog A8), looked at frame by frame** in `gw150914` and
`merger-giants` (`shots/look/mf-*`, `mg-*`, the grid debug view, every frame through the
hand-over): the holes stay where the snapshot puts them, the secondary reaches the primary's
place on the last two-hole frame and the remnant takes over in the next, with no jump of
position. The one step: the shadow's equivalent diameter goes 45.2, 47.7 (the two terms on one
spot, mass M1 + M2), 45.1 px (the remnant, 4.8 percent lighter) in two frames, in both scenes.
That is the merger model handing over its masses at once (T25's paths), not a lens defect;
reported to the orchestrator. The new note `lens-pair` says the pair is a superposition, the
last orbits are illustrative, and the shadow steps by about 5 percent at the hand-over.

**4. Carter constant and radial potential from the `kerr` chunk** (T02 Rev 2): `lensDoomed`
calls `carterConstant` and `radialPotential` (GLSL), and its mirror calls `radialPotential`
(TypeScript); the local copies are gone. The dev page's checks gave the same numbers to every
printed digit as before: shadow 10.3627 M, spin 0.998 edges -2.127 and 6.982 M, outcome agreement
99.8 to 100 percent in the six grids, mirror median 2.6e-8 to 6.3e-7 rad, approaching over
receding 30.665, 12.969, 7.632, no bad pixels in the eight scenes.

**Gate.** `npm run check:task -- T04`: PASS (66 tests in 6 files). `npm run smoke`: 120 passed.

## Rev 5 (2026-12-05): the display brightness follows the accretion rate

The disk's float 13 is now `diskDisplayScale(params) * displayBrightness(spec)` (`scene.ts`):
a disk fed at `DISPLAY_REFERENCE_MDOT` (0.1) looks as before; one fed faster or slower is drawn
brighter or dimmer in proportion, and its shown temperature moves as the fourth root (T03
Rev 3). A star disruption's flare now shows in the default view. Test in `scene.test.ts`; note
`lens-disk` updated. Gate PASS (67 tests).

## Rev 6 (2026-12-05): the sky's direction for a full-size lookup; the edge-on band

**1. Stars at reduced lens scale** (visitor QA, with T05 Rev 3 and T06 Rev 6, which hold the
measurements). The shader writes a third output, `o_sky` at location 2: the escaping ray's
direction in the sky cube's axes (`skyFromLens * skyDir`) and the sky's factor g^4
(`lensSkyFactor`), the factor only where the pixel is sky and nothing else (no disk crossing
with any opacity, no body, no NaN, a sky present, debug view `off`), else zero. The colour
output is unchanged, sky included, so dev pages, captures of debug views and every place the
pipeline falls back to the lens colour look as before. A target with two attachments (the dev
page's) drops the third output. The pipeline uses it to draw the sky at full size, the stars as
points. Checks after the change: `npm run check:task -- T04` PASS (67 tests); the app's self-tests
pass; no bad texels in any capture.

**2. The orange band across the screen** in `shots/qa-keep/09-edge-spin998.png` (asked by the
orchestrator): looked into, **not a defect**. The scene is Build your own with the editor's
default disk (`DEFAULT_DISK`, outer edge 30 M) and the camera about 40 M from the hole (the
editor showed "shadow from here about 14.8 degrees"; 2 asin(sqrt(27) M / D) gives D of about
40 M) a little above the disk's plane. From 40 M, a disk of 30 M radius seen edge-on reaches
asin(30/40) = 48.6 degrees either side of the hole, and the 1600x900 window at fovY 0.8 rad
shows 36.9 degrees either side: the near part of the disk is a thin line to both screen
edges, as a real thin disk would be. Measured on `dev/lens.html` (spin 0.998, one degree above
the plane, 30 M disk, fovY 45.8 degrees, 1600x900, the `branch` view): the disk's pixels reach
36.9 degrees (the screen's edge) from 40 M, 28.7 degrees from 60 M against 30.0 predicted, and
16.9 to 17.1 degrees from 100 M against 17.5 (the outermost 3 percent fades and lensing pulls the
edge in a little); outside those angles there is no disk pixel. The plane-crossing test checks
the radius against the outer edge at every crossing (`lensDisk`), and rays not marched never
meet a disk (no infinite plane anywhere). Shots: `shots/sky2/edge-a-d40-*.png`, `-d60-*`,
`-d100-*`.

## Rev 7 (2026-12-05): the lensed gas volume (backlog B2, with T23 Rev 6)

**Why.** The debris of a disrupted star was drawn as splats moved to their first lensed image
(T23, T02's `lensmap`). Near the hole that misses the second image of the stream and gets the
shadow's silhouette wrong: splats of gas behind the hole were lifted round it into a clumpy
crown over the shadow (`shots/b2/before-*`).

**What changed** (decisions in the log above).

- `volume.ts` (new): the grid, the atlas layout, `LensGasSource` (the gas layer fills the grid
  when asked), and the hand-over of the gathered light (`publishLensGas` / `takeLensGas`, one
  take per publication, so a frame whose lens pass did not draw hands the gas layer nothing).
- `layer.ts`: each frame with fluid, before the march, picks the grid (`gasGridOf`: the hole
  nearest the fluid's anchor, half edge = the tier's far limit, at most that hole's `far`), asks
  the source to deposit, builds the occupancy grid (`LENS_GAS_COARSE_FRAG`), and draws the march
  into its own framebuffer (the pipeline's lens textures plus `gasOut` at attachment 3); then
  publishes `gasOut`. Without fluid, on the phone tier or with the debug view `splats`, nothing
  of this runs and the draw is as before.
- `lens.glsl.ts`: `lensGasStep` per march step (the chord's piece inside the grid's sphere and
  before whatever ends the step; a partly transparent disk crossing dims what lies behind it),
  `lensGasSlice`, `lensGasTile`, `lensGasEmpty`, `lensGasClock`; output `o_gas` at location 3;
  doomed rays marched to the capture radius while gas is on; uniforms `u_gasOn`,
  `u_gasEmission`, `u_gasColour`, `u_gasGrid`, `u_gasAtlas`, `u_gasBlocks`, `u_gasBlockAtlas`.
- `constants.ts`: debug view `splats`. `notes.ts`: `lens-picture` says what the march gathers
  and how it is approximated.

**Measured** (production build `shots/b2/dist`, GPU Chromium on ANGLE Direct3D 11, desktop tier,
2560 by 1440, lens scale 1, `tde-tight-orbit` paused at about 15,000 s, the volume switched on
and off by the debug view four times each at one moment; pass times are the pipeline's running
means; other agents' jobs shared the GPU):

| Camera | lens pass, volume | lens pass, splats only | gas layer, volume / splats |
|---|---|---|---|
| 80 M, 0.3 rad up | 3.16 to 3.28 ms | 2.25 to 2.47 ms (one 3.81) | 0.57 / 0.55 to 0.57 ms |
| 30 M (inside the grid) | 4.63 to 4.92 ms | 3.82 to 3.97 ms | 0.60 / 0.90 to 0.91 ms |

The deposit and the occupancy pass together: about 0.1 ms (3.95 to 3.99 against 3.80 to 3.86 ms
with the march's sampling switched off in a test build). Within the plan's 10 ms.

Light kept at the hand-over: the gas layer's accumulated light summed over the screen at one
paused moment, 9.08e6 with the volume and 9.04e6 without (0.4 percent; the volume adds the
second images). In Node, a particle laid into the grid by the deposit's arithmetic and summed
along straight rays by the march's sends 0.9998 (h = 0.3 M) and 1.0005 (h = 1.6 M) of its
splat's light (`tests/render/gas/volume.test.ts`).

**Looked at** (`shots/b2/`, not tracked): `a5-tde-tight-orbit-a*-d80-e0.08.png` against
`*-splats.png` at the same moment from four sides, and `a5-...-d150-e0.7`: the stream's far side
arches over the shadow, a thin second image runs along the shadow's lower edge, and the shadow is
a clean dark disc where the splats had put a crown of beads over it; the stream crosses the
grid's edge with no step. `after-*` and `before-*` are the final build and the build before this
revision at about 15,000 s (the stream moves fast, so their moments differ by 260 s).
`tde-star-torn-apart` (pass at 47 M, outside the grid) and `known-asassn-14li`: the volume
engaged without fault, but no frame caught their gas near the hole before the fed disk's glare
(T22's disk feed, drawn by this pass) dominated the exposure.

**Gate.** `npm run check:task -- T04`: PASS (73 tests in 7 files). The app's 31 GPU self-tests
pass; `npm run smoke` on this build: 139 passed, 0 failed.

**Not done.** Absorption. The march's mirror has no gas. Shader compile time after the change was
not measured.

## Rev 8 (2026-12-05): the freeze after the first picture (backlog D4, with T01 Rev 3)

**Found** (scratch probe in `shots/d4/`, not tracked: every WebGL call timed, frame timestamps, a
Chrome trace with the `gpu.angle` category; production build, GPU Chromium on ANGLE Direct3D 11,
other agents sharing the GPU). The 3.6 to 5.2 s with no frame about 1.5 s after the first picture
(docs/performance.md) was Rev 4's warm-up draw of the several-hole program: the next synchronous
call after it waited 6.3 s. ANGLE builds a pixel shader at link time for one attachment only, so a
multi-attachment program is built again at its first draw, on the GPU process's main thread (T01
Rev 3). Rev 4 had only moved that stall from "opening a merger" to "every first visit". Also found:
the gas volume's four-attachment framebuffer (Rev 7) made the one-hole program build a second time
when gas first appeared: 4.1 to 4.4 s with no frame on opening `tde-star-torn-apart` at the desktop
tier.

**Change.**
- No warm-up draw. The several-hole program is linked in the background after 120 lens draws where
  the GPU compiles in parallel (free for the page), and first drawn only when a scene has two or
  more holes. Until it has linked, the march draws the heaviest hole alone with the one-hole
  program; then `prepare.ts`'s flag goes up (the shell captions it), and 400 ms later it is drawn.
  Its build still stalls the browser then: that cannot be split or moved off the GPU process's
  thread on Direct3D 11 without making the lens write one attachment.
- The march always draws through the layer's own four-attachment framebuffer (an `r8` stand-in
  for the gas attachment while there is no gas), so gas never asks for a second build. The pipeline
  (T06 Rev 8) warms the one-hole program with four attachments before the first picture.
- `lens-pair` note: the heaviest-hole picture while preparing is listed as an approximation.

**Measured** (largest frame gap, ms; TON 618 from the first picture to +10 s, scenes from opening
to +12 s; desktop tier in 1440 x 900, phone tier in a phone window; one run each, busy GPU):

| Case | before | after |
|---|---|---|
| TON 618 first visit, desktop | 4,724 at +1.4 s | 73 |
| TON 618 first visit, phone | 5,094 at +1.4 s | 61 |
| open gw150914, desktop / phone | 0 (paid at boot) | 4,712 / 4,711 at +0.43 s, captioned |
| open tde-star-torn-apart, desktop | 4,354 | 243 |
| open tde-star-torn-apart, phone | 546 | 431 |

**Not done.** The several-hole program's first-draw build (2.4 to 2.9 s on an idle GPU, about
4.7 s here) remains, now at the moment a visitor opens a scene with two or more holes, announced by
the caption. To remove it the program would have to write one attachment (the link-time build
then serves the draw), or be smaller: its `geodesicRhsHoles` loops over `KERR_MAX_HOLES` in T02's
chunk, so a pair-only variant needs T02. Not measured: Firefox and other ANGLE back ends.

**Gate.** `npm run check:task -- T04`: PASS (74 tests in 8 files, `prepare.test.ts` new); `npm run
smoke` on the build: 142 passed, 0 failed.

## Rev 9 (2026-12-05): merging holes drawn as blocks, the freeze on opening a pair, the dotted ring

Visitor QA (`shots/qa2pass-keep/`, not tracked): GW150914's two shadows had stair-stepped edges and
the remnant was "a black rectangle with a notched edge"; opening a scene with two holes froze the
page about 4.7 s; the phone's photon ring was dotted. With T16 Rev 7 (trails) and T25 Rev 6 (the
remnant's name, three holes' warp). Decisions in the log above.

**1. The blocks were not the lens picture.** Drawn bare (overlays off, debug view `branch`) the
shadows are smooth, the two holes' and the remnant's alike (`shots/merger2/c-bd-gw15p-branch.png`,
`-gw15r-branch.png`). The shapes came from what is drawn flat over the picture and tested against
the lens's hit distance: a lost ray wrote about the hole's centre, so every trail ring and wave-grid
line was cut on the plane through the centre and at the shadow's rim, and against a dark sky the
cut ends were the only outline the shadow had: nested rings cut one after another made the stairs,
and a grid 40 px apart made the rectangle. Now a lost ray writes the near side of a sphere the
shadow's size (`lensShadowFront`, `LENS.shadowSphereM`), and the trails fade out across it (T16
Rev 7). The wave grid (T26) is still cut, now on that sphere: its lines end round the shadow.

**2. The freeze.** The several-hole program writes one packed integer attachment and a small pass
spreads it (`LENS_PACK_CHUNK`, `LENS_UNPACK_FRAG`, `LENS_UNPACK_TEXTURE`; layer: `packedFramebuffer`,
`unpack`; a four-attachment fallback where the integer target cannot be made). Largest frame gap
from opening to +12 s, production build, GPU Chromium on ANGLE Direct3D 11, busy GPU, one run per
cell unless two are given:

| Scene | before | after |
|---|---|---|
| gw150914, desktop | 6,533; 5,050; 5,333 ms at +0.44 s | 17; 17; 17; 383 ms |
| gw150914, phone | 4,933 ms | 17 ms |
| merger-three-holes, desktop | 5,083 ms | 17 ms |
| gw190412, desktop | not run | 17 ms |

The caption still shows while the program links (a few seconds on a busy GPU, the heaviest hole
drawn alone meanwhile); frames keep coming. The packed path has no gas volume.

**3. The ring.** Pixels whose ray swept more than 1.25 pi round a hole take up to four rays
(`lensTrace`, `LENS.ringSamplesBound`, `LENS.ringSweep`, `LENS_RING_SAMPLES`, uniform
`u_ringSamples`). Phone, TON 618, running (`shots/merger2/c-b-tonrun-01.png` against
`c-a-tonrun-01.png`): the ring was a row of separate dots, now a thin line with faint beading. Lens
pass by the GPU timer, TON 618 running, six readings each, busy GPU: phone (309 x 687, scale 0.5)
0.43 to 0.75 ms before, 0.92 to 1.06 after; desktop (1440 x 900) 1.34 to 3.42 before, 2.50 to 3.48
after. Within the plan's 10 ms.

**Looked at** (`shots/merger2/`, not tracked): GW150914 before and after the merger at desktop
(`c-a-gw15-03.png`: smooth spirals, the smaller hole a round silhouette; `c-a-gw15-06.png`: the
remnant round, trails fading into it, labelled "Merged hole") and phone (`a-gw15ph-06.png`, a D
shaped shadow under the grid's near half); GW190412 (`c-a-gw19-02.png`); three holes
(`a-h3-03.png`, `l-all.png`, `l-nogrid.png`); TON 618 on the phone.

**Gate.** `npm run check:task -- T04`: PASS (77 tests in 8 files). On this build the app's 33 GPU
self-tests pass and `node scripts/smoke.mjs` 143 passed, 0 failed.

**Not done.** The unpacking pass's own first-draw build was not timed apart (no gap above 383 ms
was seen). Firefox and other ANGLE back ends not tried. The dev page's `buildTime` reported no
first-draw cost for any program, which contradicts Rev 8's app measurements; not explained.

## Rev 10 (2026-12-05): star spheres in the display view; gas light that does not depend on the steps

**Star spheres (with T16 Rev 8).** `packLensSpheres` takes `display` (6th argument; the layer
passes `!ctx.view.trueColour`) and writes a star's factor, `starDisplayScale(T)` from
`src/render/bodies/appearance.ts`, in `sphereKind.w` (1 in true colour). `lensSphere` multiplies the
star's limb-darkened blackbody by it. The hand-over check of `dev/bodies.html` passes for a 5,800 K
and a 30,000 K star (numbers in T16 Rev 8). Test: `scene.test.ts` (w is 1 without `display`, the
factor of 9,000 K with it).

**Gas brightness and the march's steps (final review, medium).** `lensGasStep` started, in every
step, a comb of samples a sample spacing apart at the pixel's offset, and each sample paid a whole
spacing: one cell of even gas crossed in one step gave one cell of light, in four quarter steps four
cells (offset 0.125) or none (0.75). Now the step's piece inside the volume is cut into intervals of
the spacing (the last one shorter), each sampled once at the pixel's offset within it and weighted by
its own length; an empty block still skips to its far side, where the next interval starts. Float64
mirror `lensGasMarch` (`volume.ts`). Tests (`volume.test.ts`): one cell of even gas gives 1 cell of
light in one step, in four quarter steps and in three uneven steps, at offsets 0, 0.125, 0.5, 0.75
and 0.999 (to 1e-12); gas brightening linearly over ten cells gives the exact integral, 70, at offset
0.5 however the path is cut, and within 4 of it at 0.125; an empty block of four cells before two
cells of gas gives 2 with the path cut either way; the shader contains the interval's sample and
weight. Not checked on the GPU against the mirror (no self-test shader for it); the smoke test's
self-tests and `gasVolumeWeight` pass.

**The paused pair's preview (final review, high).** Fixed in the pipeline (plan T06 Rev 10): while
`lensPreparing()` is up the still-frame average does not complete, so this layer is drawn, and polls
`severalUsable`, every frame. No change in `layer.ts`.

- `npm run check:task -- T04`: PASS (8 files, 82 tests). `npm run smoke -- --only selftest --port
  5342` on this build: 50 passed, 0 failed.

Decision log of Rev 10:

- 2026-12-05 (Rev 10). Intervals of equal spacing from the piece's start, not a lattice fixed along the whole ray: a fixed lattice needs the distance marched so far carried into every step; equal intervals weighted by length already make even gas independent of the cuts, and smooth gas agrees to the sampling error of a cell.
- 2026-12-05 (Rev 10). After an empty block the next interval starts at the block's far side; the part of an interval before a sample found empty is taken as empty too: the occupancy grid marks a block empty only when it and the cell round it hold no gas.

## Rev 11 (2026-12-05): the first picture in about 4 s (release QA: 12 to 14 s)

**Found** (scratch probe `shots/boot/measure.mjs`, not tracked: every link, its completion and every
first draw per set of attachments timed in the page; production build, a new GPU Chromium with a
fresh profile per run, ANGLE Direct3D 11, 1440 x 900). The boot waited for one program: the one-hole
lens, 65 kB with the gas volume and the ring's extra rays, linked in 5.8 s, then its warm-up draw
into four attachments (T06 Rev 8) stopped the GPU process for another 5.9 s. Every other program at
boot had linked by 0.8 s. Link times of the shader's variants alone (`dev/lens.html` `buildTime`,
fresh browser each, two runs): one hole with the gas, four outputs 6.3 s; one hole packed, no gas
4.9 to 5.1 s; the same with one ray a pixel 3.8 to 3.9 s; the gas alone (below) 1.4 s; several holes
packed 5.9 to 6.1 s. Dropping the sphere code did not help (7.1 s with the ring's rays, 3.3 s without:
the compiler's choices, not the code's size, decide).

**Change.**
- Every march program writes one output, so no first-draw build anywhere: the one-hole march is
  packed too (`LENS_PACKED`) and spread by the unpacking pass, now three outputs straight into the
  lens target (the `r8` stand-in and the layer's four-attachment framebuffer are gone).
- `LENS_GAS` compiles the gas volume; without it the shader has none. `LENS_GAS_ONLY` makes the gas
  program: one ray a pixel, writes the gas's light alone into `gasOut` (one output), drawn after
  the colour march in frames with gas near a marched hole. `LENS_RING_BOUND` overrides the ring's
  ray count.
- Programs: the first view's (`LENS_SINGLE`, `LENS_PACKED`, `LENS_RING_BOUND` 1), the only one the
  boot waits for; then, one at a time in the background where the GPU compiles in parallel, the
  one-hole program with the ring's rays (from the 10th lens draw; it takes over once linked), the
  gas program (tiers with a volume), the several-hole one (from the 120th draw). A scene that needs
  one starts it at once; until the gas program is ready the gas is drawn as splats alone. Without
  parallel compile (Firefox) the ringed program is made at once and drawn from the first picture.
- Fallbacks where the packed target cannot be made: `LENS_SINGLE` or several, three outputs, no gas.

**Measured** (production builds `shots/boot/dist-before` and `shots/boot/dist`, served on 5345;
fresh browser per run; ready = the first picture, page time):

| | before | after |
|---|---|---|
| First picture, desktop, 4 runs | 11.7 to 12.0 s, median 11.8 | 3.65 to 3.91 s, median 3.78 (an earlier build: 3.77 to 4.30, median 3.97) |
| Largest frame gap, 10 s after it | 84 to 113 ms | 85 to 89 ms (85 to 109 in the earlier build's four) |
| First picture, phone window, 2 runs | 11.8, 12.1 s | 3.67, 3.67 s |
| Firefox (headless, 2 runs) | 14.1, 17.9 s | 6.8, 7.8 s |
| Open `gw150914` 1 to 6 s after: largest gap | 14, 29 ms | 11 to 27 ms |
| Open `tde-star-torn-apart` 6 or 15 s after | 267 to 404 ms | 259 to 400 ms (T22's gas preparation, as before) |
| Lens pass with the gas volume, `tde-tight-orbit` near 4.2 h, desktop | 3.9 to 5.0 ms | 3.6 to 3.9 ms (colour and gas programs together) |

The gas volume engages (`ergosphereGas.volume` true, 8,192 particles) and looks as before at the
same moment (`shots/boot/look-before-off.png`, `look-after-off.png`, with `-splats` for the splats
alone). The gap of about 88 ms just after the first picture is in both builds (the first frames).
In Firefox the frame interval itself is 50 to 170 ms headless, in both builds.

**Gate.** `npm run check:task -- T04`: PASS (8 files, 84 tests). `npm run smoke` on this build
(port 5345): 143 passed, 0 failed.

**Not done.** The first view draws one ray a pixel near the photon ring for about 5 s after the
first picture (the ring's dots on the phone tier come back for that time). The ring program's link
competes with the gas and several-hole ones only in turn, so a two-hole scene opened in the first
10 s or so shows the heaviest hole alone a little longer than before. Not measured: other ANGLE back
ends, a real phone.

Decision log of Rev 11:

- 2026-12-05 (Rev 11). One output per march program rather than warming four-output ones later: a warm-up after the first picture is a multi-second freeze (Rev 8), and the link of a one-output program is the whole cost and runs off the page's path.
- 2026-12-05 (Rev 11). The gas in a program of its own rather than packed with the colour: colour, distance and the sky's direction already fill the 128-bit texel, and the pipeline reads the colour in sky-only texels too (Catmull-Rom neighbours). Measured: two programs together cost less than the one before (3.6 to 3.9 against 3.9 to 5.0 ms).
- 2026-12-05 (Rev 11). One ray a pixel for the first view only where the GPU compiles in parallel: there the ringed program takes over without a stall; without parallel compile its link would block the page then, so it is made before the first picture.
- 2026-12-05 (Rev 11). Background links one at a time: started together they slowed a scene's own compiles (the fluid's) when it opened in the first seconds (one gap of 545 ms seen, against 260 to 400 with them in turn).

## Rev 12 (2026-12-05): a paused scene takes up the ringed and gas programs (release polish, final review)

The final review found that a paused one-hole scene kept the first view's coarse photon ring for
good: the average finished within about 0.7 s, the lens stage was then not drawn, and the program
with the ring's extra rays, ready about 5 s later, was never used (the same for the gas program).
The layer now registers a check with `addLensUpgradeCheck` (prepare.ts) that answers, drawn or not,
whether a better program is ready that its last draw did not use; the pipeline (T06 Rev 12) starts
the average again on a yes. Measured at the phone tier, paused at once: before, the average reached
32 at 0.7 s and stayed; after, it reached 32 at 0.6 s, started again at 4.8 s when the ringed
program was ready, and reached 32 at 5.3 s, once.

Not done (item 4 of the polish brief): the dotted ring of the first ~5 s while the scene moves at
the phone tier. Rays a pixel are a uniform under the compile-time `LENS_RING_BOUND`, so two rays at
the phone tier alone would raise the first view's bound for every tier and lengthen the first
picture's one wait (Rev 11 measured 3.8 s at one ray against 4.9 s at four); a blur would soften
the whole picture. Left as it is. Also not done: the dev page's direction probe (final review, low)
needs a float-output program variant.

`npm run check:task -- T04`: PASS (8 files, 84 tests).

Decision log of Rev 12:
- 2026-12-05. The pipeline asks the layer every frame instead of the layer drawing on its own: only the
  pipeline knows whether the lens stage is drawn this frame.
- 2026-12-05. The check is yes for one draw only (that draw takes the program up), and no for a program
  that failed or threw on use, so a paused scene does not redraw for ever.
