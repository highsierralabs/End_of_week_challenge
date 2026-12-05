---
id: T06
title: Frame pipeline and post-processing
status: done
milestone: first-version
owner: T06 builder (Claude Code subagent)
owns:
  - src/render/pipeline/
  - src/render/post/
  - tests/render/pipeline/
  - tests/render/post/
  - dev/post.html
  - dev/post.ts
depends: [T00, T01, T05]
updated: 2026-12-05
---

# T06 Frame pipeline and post-processing

## Goal

The frame of architecture §7: build the `FrameContext`, run the registered layers stage by
stage into the right targets, keep the frame rate by adapting resolution, and turn HDR radiance
into a picture.

## Approach

- **Pipeline** (`src/render/pipeline/`).
  - `createPipeline(gfx, layers: RenderLayerDef[])`. Layers come from `src/registry/layers.ts`;
    the pipeline does not import any layer by name. A layer that throws in `create` or `draw`
    is disabled and reported once; the frame goes on without it.
  - Targets: lens colour + first-hit distance (scaled); scene HDR + depth (full size); the
    post chain's own; the canvas. Allocate lazily, resize in place.
  - The pipeline fills every field of `FrameContext` (contracts): besides camera, snapshot and
    targets, that is `sky` (handed over by the app shell with `setSky`), `fluid` and `gw`
    (handed over the same way when those features exist, else null), `selection`, and
    `lensSpheres`: the indices of the up to `MAX_SPHERES` stars and planets nearest a hole
    within the lens zone, which the lens pass draws and the bodies layer skips.
  - `RenderFrame` choice each frame: origin at the focused hole, else the heaviest hole within
    view, else the camera's focus body; `unit` that hole's mass (or a scene length if there is
    no hole). Changing origin between frames must not make anything jump: all layers read the
    frame from the context every frame and keep no positions in render units between frames.
  - `render(snapshot, camera, view, dt)`: lens stage; upsample lens colour and distance into
    the scene target (bilinear for colour, nearest for distance; a sharper upsampler is a
    build-out item); scene stage with depth from the lens distance; post; overlay stage onto
    the tone-mapped image.
  - **Adaptive resolution.** A controller on the smoothed frame time (GPU timer when present):
    lower the lens scale within the tier's range when over budget, raise it slowly when under;
    then the step cap. Hysteresis so it does not oscillate. While the camera and the scene are
    still, raise to the tier's maximum and accumulate jittered frames (a running average of the
    lens target), resetting on any change. Expose what it is doing for the debug HUD.
  - Device pixel ratio capped per tier.
- **Post** (`src/render/post/`), as layers in the `post` stage:
  - *Bloom*: threshold-free, energy-conserving mip chain (downsample with a 13-tap filter,
    upsample with a tent), mixed in at a small weight. It stands for glare in a camera's optics
    and can be switched off.
  - *Exposure*: log-average luminance of the frame (from the smallest bloom mip), eased over
    time, with a manual trim in stops from `ViewSettings`. Lock option for the tour and clips.
  - *Tone curve*: a hue-preserving filmic curve (compress luminance, then desaturate highlights
    towards white so a very bright disk goes white, not a clipped primary). Choose between a
    published neutral curve and an ACES-style fit by looking at the disk at three exposures;
    record the choice and the formula's source. GLSL chunk `tonemap`.
  - *Output*: sRGB transfer, triangular dither of one code value to hide banding in the dark
    sky.
- **Capture.** `capture(width, height): Promise<ImageData>` renders one frame at a given size
  for screenshots, share cards and the smoke test's measurements, independent of the adaptive
  scale.
- **Debug HUD data**: per-pass timings, lens scale, step cap, tier, frame of reference.

## Interfaces

`src/render/pipeline/index.ts`: `createPipeline`, `Pipeline { render, resize, capture, stats,
dispose }`. `src/render/post/layer.ts` exports the post layers as one list. `TONEMAP_CHUNK`.

As built (2026-12-04). Import from the two `index.ts` files.

- **`createPipeline(gfx, layers, { tier, onLayerError?, now?, timeSource? })`** returns a
  `Pipeline`: `render(snapshot, camera, view, dtSeconds)`, `resize(cssWidth, cssHeight,
  devicePixelRatio)`, `capture(width, height)`, `stats()`, `compile(onProgress)`, `setTier`,
  `setSky`, `setFluid`, `setGw`, `setSelection`, `setFocus`, `setLensScale`,
  `setAccumulation`, `dispose`.
  - `render` calls `gfx.timers.frame` itself; the app shell must not call it as well.
  - `resize` sets the canvas's drawing buffer (pixel ratio capped by the tier) and redraws
    the last frame in the same task. Call it from the resize observer and nowhere else set
    `canvas.width`.
  - `capture` gives a `CapturedFrame` of the contracts (`hook.ts`: RGBA, top row first, with
    `badTexels`), not an `ImageData` as this plan first said: the hook needs the count, and
    `new ImageData(frame.data, frame.width, frame.height)` is one line for whoever wants one.
    It draws the last frame given to `render` again, so it rejects before the first frame.
  - `compile` is `gfx.compile` that never rejects for a shader: it returns the failures. A
    layer whose shader failed is switched off when it first draws.
  - The pipeline keeps the last snapshot for `resize` and `capture`. If the app hands a
    snapshot's buffer back to the worker, `resize` skips its redraw and `capture` rejects
    until the next `render`.
- **For a layer.** Its stage's target is bound, viewport set, blending, depth test and culling
  off, when `draw(ctx)` is called; the context object is reused every frame, so keep nothing
  from it.
  - *Lens stage*: two outputs, colour at location 0 and the coordinate distance of the first
    opaque hit at location 1, already cleared to black and to `LENS_SKY_DISTANCE` (1e30).
    `lensJitter(ctx)` is the sub-pixel shift, in lens texels, to add to `gl_FragCoord.xy`:
    zero unless the pipeline is averaging still frames. The step cap is
    `ctx.budget.maxSteps`, which changes from frame to frame: make it a uniform.
  - *Scene stage*: the HDR target already holds the lens picture, and its depth buffer the
    hit distance. Draw with `gfx.state({ depthTest: true, depthWrite: true })` and write
    `gl_FragDepth = sceneDepth(d)` (chunk `scenedepth`, `SCENE_DEPTH_CHUNK`), `d` being the
    fragment's coordinate distance from the camera in render units.
  - *Post and overlay stages*: the finished 8-bit picture, the canvas or a capture's target.
- **Chunks**: `tonemap` (`TONEMAP_CHUNK`: `tonemap(vec3, int curve)`, `tonemapCurve`,
  `linearToSrgb`, `ditherTriangle`, `ditherAmplitude`), `scenedepth` (`sceneDepth`,
  `lensDistanceSafe`, the constants), `hdrsafe` (`hdrSafe` for a float and a vec3: NaN,
  minus infinity and negatives to 0, anything above 65000 to 65000). The pipeline registers
  the last two when it is created; a dev page without a pipeline registers them itself.
- **`postControls(gfx)`** (`src/render/post/index.ts`): `lockExposure(stops?)`,
  `unlockExposure()`, `resetExposure()` (call it when a new scene is loaded, so the first
  frame is measured at once instead of eased to), `exposureStops`, `meteredStops`,
  `settings` (bloom weight and spread, dither, curve: for dev pages), `bloomLevels`.
- **Self-tests** for the hook's `selfTest`: `runPipelineSelfTest(gfx)` and
  `runPostSelfTest(gfx)`, each giving `SelfTestResult[]`.
- **Pure helpers**, also exported: `chooseFrame`, `chooseLensSpheres`, `holeInView`,
  `canvasSize`, `sceneDepth`, `hdrSafe`, `tonemap`, `linearToSrgb`, `meterLuminance`,
  `easeExposure`, the controller (`createAdaptive`, `updateAdaptive`, `restScale`).
- **Notes**: `src/render/post/notes.ts`, four notes under the feature `picture`
  (`post-exposure`, `post-tone`, `post-bloom`, `post-refine`).
- **Dev page** `dev/post.html`: `window.postDev` with `runChecks()`, `adaptive(w, h, tier,
  overload)`, `timings(w, h, frames)`, `loseAndRestore()`, `picture(w, h, look)`,
  `ramp(trim)`, `stats()`. `?clock=wall` makes the controller use the time between frames.

## Checks

- Node: the controller on recorded frame-time traces settles without oscillating and respects
  the tier's range; frame-of-reference choice over a table of scenes; the tone curve as a pure
  TypeScript mirror is monotonic, maps 0 to 0, preserves hue for in-range colours and tends to
  white; exposure easing.
- On the GPU (`dev/post.html` with a synthetic HDR test card and, when T04 is in, the hole):
  no banding in a dark gradient; bloom conserves energy to 2 percent; a layer that throws is
  disabled without stopping the frame; resizing the window never shows a stale or stretched
  frame.
- With T04 and T05 in: 60 fps at the desktop tier at 1440p on the development GPU with the
  controller active; print the scale it settles at.
- `npm run check:task -- T06` passes.

## Progress

- [x] Pipeline, targets, stages, frame-of-reference choice
- [x] Lens upsample and depth hand-over to the scene stage
- [x] Adaptive controller and still-frame accumulation
- [x] Bloom, exposure, tone curve, output
- [x] Capture
- [x] Dev page and measurements
- [ ] The check "with T04 and T05 in: 60 fps at the desktop tier at 1440p". NOT RUN: the lens
  layer (T04) does not exist yet. Whoever lands T04 runs `window.postDev`'s counterpart on the
  real picture, or `pipeline.stats()` in the app, and prints the scale the controller settles
  at. What could be measured without it is below.

## Measured (2026-12-04)

In headless Chromium driven by Playwright, on the development machine: a discrete desktop GPU
through ANGLE on Direct3D 11, with GPU timer queries, on a 165 Hz display; and the same checks
on the software renderer (SwiftShader). The picture was the synthetic test card of
`src/render/post/testcard.glsl.ts`, not a black hole.

- `npm run check:task -- T06`: PASS (typecheck 0 errors, lint clean, 3 shader files with 0
  findings, 7 test files, 121 tests).
- `dev/post.html`, 15 checks: all pass on Direct3D 11 and on SwiftShader, and again after a
  simulated context loss and restore (Direct3D 11).
  - GLSL against TypeScript: `tonemap` worst error 2.0e-7, `linearToSrgb` 1.2e-7, the dither
    hash exact, `sceneDepth` 4.6e-8, `hdrSafe` exact including NaN and both infinities.
  - Dark ramp: column means are 0.058 code values from the ideal with dither, 0.253 without;
    longest run of equal pixels along a row 16 with, 51 without.
  - Bloom: the bloom image holds 0.41 to 0.49 percent less light than the scene at 1280x720,
    1279x719 and 824x1830 (the plan asks for 2 percent). The smallest level, which the
    exposure meter reads, is about 3 percent low: its edge texels reach past the frame.
  - Bad texels: a patch of NaN, minus infinity and negative texels in the lens target changes
    0 pixels of the picture and leaves 0 bad numbers in any bloom level, at lens scale 1 and
    0.5; with plus infinity added the bloom levels still hold 0 bad numbers. `capture` counted
    300 bad texels with the patch and 0 without.
  - Depth: a bar nearer than the test ring shows over it, a farther one is hidden behind it
    and shows beside it, at lens scale 1 and 0.5. An overlay square of colour 64,128,191 reads
    back as exactly that with the exposure three stops up.
  - Resize: after each of five resizes the picture was already in place at the new size when
    read back before any new `render` call. 400x300 CSS pixels at device ratio 3 became
    800x600 at the desktop tier (cap 2).
  - Capture: 640x360 from a 1280x720 canvas, byte-identical whether the on-screen lens scale
    was 0.3 or 1.
  - Still frames: 32 frames averaged, then the lens stage stopped being drawn; a change
    restarted it.
  - Exposure: the first frame was exposed at -4.310 stops, which is what metering the same
    texels on the CPU gives; unchanged forty frames later.
  - A layer throwing in `draw` was switched off and reported once; all five frames were drawn.
- Cost of the pipeline and the post stage by themselves at 2560x1440, GPU time: 2.0 to 2.8 ms
  in three runs (bloom 1.2 to 1.6, the lens-to-scene passes 0.2 to 0.8, exposure 0.2 to 0.4,
  output 0.1 to 0.2). At 1280x720: 0.4 ms in two runs, 2.2 ms in one. Not measured on an
  integrated or a phone GPU.
- The controller, with a lens stage made artificially heavy (cost in proportion to lens
  pixels and to the step cap), 2560x1440:
  - GPU clock, desktop tier, 36 ms at full scale: scale 0.574, load 0.75 of the budget, no
    change in the last 300 frames; back at 1.0 about 200 frames after the load was removed.
    (The Node model of the same load settles at 0.565.)
  - GPU clock, desktop tier, 53 ms at full scale: scale 0.5 (the tier's minimum), load 0.84.
  - GPU clock, laptop tier, 239 ms at full scale: scale 0.35 and step cap 100 (both floors),
    load 0.84 of the 30 fps budget; back at 0.75 about 400 frames after.
  - Wall clock (`?clock=wall`), desktop tier, 53 ms at full scale: scale 0.5 after one probe
    to 0.52 was undone; back at 1.0 about 270 frames after the load was removed.
  - Wall clock, laptop tier, 240 ms at full scale: scale 0.35, step cap 108.

## Revisions

### Rev 2 (2026-12-04): a dark sky stays dark

**Reported.** In the app, with no disk or star on screen, the stars were large white discs
with halos (`shots/t14-desktop-solar.png`).

**Cause, measured in the app** (production build, GPU Chromium, 1440x900): the automatic
exposure of the solar-system scene was 9.86 stops up, about 930 times. The meter did what it
was written to do, bring a frame's log-average to mid-grey, and a frame of sky has almost no
light in it. The sky map is drawn for an exposure of 1 (plan T05: magnitude 0 peaks near 5,
magnitude 6.5 near 0.013), so every star was saturated over several pixels and the bloom
spread 930 times its light.

**Change.**

- `EXPOSURE_SKY_STOPS = 0` (`src/render/post/exposure.ts`): the automatic exposure may close
  down from the exposure the scene is drawn for and never opens past it.
  `autoExposureStops(metered) = min(0, exposureStops(metered))` is what the exposure layer
  now aims for. The whole build is drawn around "radiance 1 is white at exposure 1" (the
  sky as above, the lens pass's disks with their hottest ring at 1, star surfaces at 8), so 0
  stops is the one fixed reference they share. A camera behaves the same: its exposure has a
  longest shutter time and a widest aperture, and a night sky photographed at that limit is
  black with points on it, not grey. The visitor's trim is still added on top.
- `ADAPT_BRIGHTEN_S` 1.2 to 0.6 seconds, so that leaving a bright scene does not take four
  seconds.
- `pipeline.stats().exposure` (`stops`, `metered`, `locked`): the app's `stats` probe and the
  debug display can now read the exposure. The pipeline reads the post stage's record for it
  and still draws the post layers like any others.
- The visitor's note on exposure says the exposure only closes down, and why.

**Measured after, same scenes** (`shots/t06-before-*.png`, `shots/t06-after-*.png`; the
"before" build is the same code with the limit switched off).

| | before | after |
|---|---|---|
| Solar system: exposure, stops | 9.86 | 0.00 |
| Solar system: white runs along pixel rows; median and widest, px | 1718; 3 and 11 | 5; 2 and 3 |
| Solar system: mean level of the picture, of 255 | 17.0 | 1.0 |
| TON 618: exposure, stops | 1.27 | 0.00 |
| TON 618: exposure over three seconds, lowest to highest | 1.27 to 1.28 | 0.00 to 0.00 |
| At the Sun's surface (radiance 8 filling the frame) | -3.46 | -3.46 |
| Sky to Sun: within a quarter stop of the end | about 1.2 s | about 0.9 s |
| Sun to sky: within a quarter stop of the end | 4.0 s | 1.6 s |
| Reversals of direction during either hand-off | 0 | 0 |

- **Stars stay points.** At the reference the widest saturated run is 3 pixels. Under the
  automatic exposure it cannot be more: the exposure only goes down from there. With the
  visitor's trim a star's saturated radius grows as the square root of the logarithm of the
  exposure (it is a Gaussian patch), so slowly; +3 stops was not measured in the app. The
  bloom moves a fixed twentieth of a star's light, so its halo is in proportion at any
  exposure; before, it was the same twentieth of 930 times the light.
- **No pumping.** The exposure cannot hunt: the meter reads the scene before exposure, so the
  exposure never feeds back into what it measures. What is left is one eased approach, which
  the hand-off rows time. The scene switches snap (`resetExposure`), as before.
- **Gate.** `npm run check:task -- T06` PASS (125 tests in 7 files). The 15 dev-page checks
  pass again on Direct3D 11.
- **Not done.** No Sagittarius A* or build-your-own scene was looked at. TON 618's disk is now
  shown at exactly the lens pass's own scale (it was 1.27 stops over): whether that is the
  look wanted is T04's and the orchestrator's call; the meter no longer decides it. The sky at
  the reference is dark (mean level 1 of 255): if it should be brighter that is
  `SKY_FLUX_V0` (T05) or a default trim, not the meter.

### Rev 3 (2026-12-05): the 8-bit fallback's sky, and a post stage that fails to present

**Reported** by an independent code review (Codex), two defects; both reproduced before the fix.

1. *Distance on a GPU without float targets.* The lens target's distance attachment and the
   full-size distance target ask for R32F and fall back to normalized R8. The distance pass
   wrote the sky as `LENS_SKY_DISTANCE` (1e30), which R8 clamps to 1, and the compose pass read
   1 as a real hit one render unit away: everything the scene stage drew farther than that
   failed its depth test against empty sky.
2. *Post fallback suppressed.* The plain copy to the screen ran only when no post layer drew
   without throwing. Bloom draws only into its own levels and exposure draws nothing, so with
   `post.output` failing both still counted and the screen was left blank or stale.

**Change.**

- The distance pass stores **0 for sky** (every format holds 0; `lensDistanceSafe(0)` is the
  sky) and a real distance only below `u_skyFrom` = `distanceSkyFrom(lensFormat,
  distanceFormat)` (`depth.ts`): 1e30 with 32-bit floats, 65504 with half floats (where the
  lens stage's 1e30 arrives as 65504 or infinity), 0 when either target is not a float format.
  It replaces the `u_usable` switch. TypeScript twin of the arithmetic: `encodeLensDistance`.
  The lens target is still cleared to, and T04 still writes, `LENS_SKY_DISTANCE`: no change
  outside T06's and T01's paths was needed. Consumers checked: only COMPOSE_FRAG reads the
  distance target; T16 (`bodies`), T23 (`gas`) and T26 (`gw`) include `scenedepth` only for
  `sceneDepth` and never sample `targets.lensDistance`; T04's shader writes its attachment and
  does not read it back.
- `markPresented(ctx)` (exported from `index.ts`, like `lensJitter`): a post layer calls it
  after it has drawn the finished picture into the stage's target; `post.output` calls it
  after `drawFullscreen`. The pipeline resets the flag before the post stage and draws the
  plain copy whenever it is still false. The contract has no field for it, so it lives on the
  pipeline's own context object, as the jitter does.
- T01 (`src/gfx/formats.ts`) gains `FormatInfo.largest`, which the pipeline reads instead of
  hard-coding 65504; see T01's Rev 2.

**Measured** (production build, `scripts/serve.mjs` on a port of its own, GPU Chromium on
Direct3D 11, 1440x900; the float-target extensions hidden from the page by a Playwright init
script, which the kit then reports as no float targets: lens target RGBA8 + R8 at 720x450). The
"before" build is the same tree with HEAD's versions of the six changed source files. Scene:
the solar system; camera at 4 and 40 body radii from each body (the frame's unit is then the
body's radius); a 320x200 capture; mean of the brightest channel, of 255.

| | Sun at 4 | Earth at 4 | Mars at 4 | Jupiter at 4 | Sun at 40 |
|---|---|---|---|---|---|
| float targets, before | 65.1 | 19.3 | 19.4 | 10.5 | 4.7 |
| no float targets, before | 3.4 | 4.0 | 2.2 | 1.9 | 3.6 |
| no float targets, after | 51.8 | 21.4 | 22.0 | 12.5 | 5.7 |
| float targets, after | 65.1 | 18.2 | 16.0 | 9.8 | 4.6 |

Before, with no float targets, every body was gone and only sky remained (about 2 to 4).
After, the bodies are back; the remaining differences from the float rows are the 8-bit
picture and the planets' motion between runs (simulation time differs). Mercury at 4 radii
was 6.3 without float targets against 20.1 with them in the "after" runs; not looked into.

With `post.output` made to throw (an init script that throws from `useProgram` for the program
whose shader declares `u_bloomWeight`): `post.output` was switched off and reported in both
builds; the screenshot before the fix shows the diagram overlays on black
(`shots/t06r3-before-float-broken.png`), after it the sky, the Sun and Jupiter through the
plain copy (`shots/t06r3-after-float-broken.png`). Not run on SwiftShader, and no real GPU
without float targets was tried.

**Gate.** `npm run check:task -- T06`: PASS (typecheck 0 errors in T06's paths, 13 elsewhere;
lint clean; 3 shader files, 0 findings; 7 test files, 134 tests).

### Rev 4 (2026-12-05): bloom as a camera's point-spread function

**Reported** (T04 Rev 2): at spin 0.998 and 80 degrees and more, the disk's beamed spot
(radiance 70 to 95) laid a faint grey-blue haze over the shadow, gone with bloom off.

**Cause.** Bloom weight 0.05 with spread 0.65: wings falling as radius^-2.6, with two and a half
times the light of a sharp lens's, so a source a hundred times over white greyed a shadow
50 px away.

**Change** (`bloom.ts`). The two numbers now come from the diffraction pattern of a round
aperture. Its light outside radius v is J0(v)^2 + J1(v)^2 (Rayleigh), which far out tends to
2 / (pi v): the share beyond a radius falls as 1/radius, so each doubling holds half the light of
the one before, `BLOOM_SPREAD` = 0.5 (intensity as radius^-3). With the first dark ring at a
quarter pixel (`BLOOM_AIRY_RING_PX`, a fast lens a little sharper than its sensor) the share
beyond the chain's finest level, about 2 px, is `BLOOM_WEIGHT` = `airyOutside(2, 0.25)` = 0.0208.
Energy is still conserved (the filters did not change). The note `post-bloom` says so.

**Measured** (production build, GPU Chromium on Direct3D 11, 1440x900, exposure 0, mean of the
brightest channel in a box inside the shadow, of 255):

| | before (0.05, 0.65) | after (0.021, 0.5) | bloom off |
|---|---|---|---|
| Cygnus X-1 (spin 0.998), 85 degrees, 120 M | 18.2 | 4.5 | 0.0 |
| Cygnus X-1, 80 degrees, 120 M, a box that also takes in the ring | 29.1 | 13.0 | |
| TON 618, 80 degrees | 10.8 | 2.0 | |

Tried on the way (same view, 85 degrees): 0.05 and 0.5 gave 10.4; 0.05 and 0.4 gave 5.8.
Shots `shots/look/h-*`, `before-cygnus-x-1-85.png`, `after-cygnus-x-1-85.png` (not tracked).
Tests: the far-field share against Rayleigh's formula by Bessel's integral (5.0 percent of the
share at 2 px, less farther out) and the Airy pattern's 83.8 percent inside its first dark ring.

**Gate.** `npm run check:task -- T06`: PASS (137 tests in 7 files).

### Rev 5 (2026-12-05): visitor QA, the sky's own reference exposure

Asked for by the orchestrator: with nothing bright in view the exposure rested at 0 stops, and a
hole with no disk was a black shadow on a sky of mean 0.4 of 255.

- [x] `exposure.ts`: `EXPOSURE_STARS_STOPS = 2.5`. The ceiling of the automatic exposure is
  `skyCeilingStops(high)`: up to 2.5 stops while the brightest metered patch, after the
  exposure, would stay at or below `STARFIELD_PATCH_MAX = 0.015`, and the old
  `EXPOSURE_SKY_STOPS = 0` with anything brighter (a disk, a star's surface) in view.
  `meterFrame` returns the metered luminance with the brightest patch; `autoExposureStops`
  takes the patch as an optional second argument (without it, the old behaviour).
- [x] `layer.ts` meters with `meterFrame`; the 8-bit path scales both numbers.
- [x] Tests: the ceiling opens for a star field (1e-3), opens partly in between, stays at 0
  with a patch at or above 0.015, and a bright frame closes down exactly as before.
- [x] Note `post-exposure` says it.

Measured on 2026-12-05 (production build, GPU Chromium 1440x900, picture only, mean of 255):
exposure alone, before the stars of T05 Rev 2 and the aimed cameras: Gaia BH1 0.38 to 1.01,
Build your own (then without a disk) 0.36 to 0.98. Scenes with a disk unchanged: Cygnus X-1
11.94 and 11.96, M87* 26.98 and 27.09. Stars stay points (looked at). The merger scenes now
draw T26's wave slice, which I saw brighter in the after build (mean 0.72 to 11 to 19); the
slice arrived from another agent between my builds, so how much of that is this change was
not separated.

### Rev 6 (2026-12-05): visitor QA, stars smudged at reduced lens scale; a sharper upsampler (backlog D2)

**Reported.** On the phone tier the stars looked like smudges; the brief's diagnosis was the lens
pass's half resolution, upscaled. **Measured, a second cause that dominated:** the phone tier's
512 sky cube has texels of 2/512 = 3.9e-3 rad at a face's centre, about six pixels of a
618x1373 phone canvas (fovY 0.8), and a star in it is a Gaussian of 0.75 texels, about eleven
pixels at half maximum. Sampling that cube at full resolution would still have given smudges.

**Change** (with T04 Rev 6 and T05 Rev 3).

- [x] The lens target has a third attachment, RGBA32F, cleared to 0 each lens frame: the escaping
  ray's direction in the sky cube's axes and the factor on the sky's radiance (g^4), above 0 only
  where the texel is sky alone (T04 writes it). `LENS_FORMATS` in `pipeline.ts`.
- [x] The compose pass (`COMPOSE_FRAG`) looks the sky up again at full size wherever the four lens
  texels around a pixel are all sky alone, their factors within 2 of each other and their
  directions within `SKY_SPREAD_PIXELS` = 8 unlensed lens pixels (`skyResolve`, chunk
  `skyresolve`, TypeScript twin in `resolve.ts`). It interpolates the four directions (the
  still-frame shift `ctx.jitter` is taken out, so refining frames stay registered), takes the
  pixel's footprint on the sky from their differences, and draws the stars there as points from
  the sky's lookup table (T05 Rev 3) with a Gaussian of 0.6 footprints
  (`SKY_POINT_FOOTPRINTS`); where four of those standard deviations pass the table's reach it
  blends to the cube at the footprint's mip level (`skyPointBlend`). Everywhere else (disk,
  bodies, the shadow's edge, the squeezed images next to it, debug views) the lens colour is
  used as before. On at every lens scale while there is a sky with float targets: the cube's
  texels are coarser than a pixel on the phone and laptop tiers and on a desktop at pixel ratio 2.
- [x] D2: the lens colour is upsampled by Catmull-Rom (Keys 1981, a = -0.5) in nine bilinear taps,
  clamped to the four nearest lens texels so that it cannot ring round the photon ring or a
  star's face; bilinear as before when the lens target is screen size.
- [x] Self-tests (`runPipelineSelfTest`): `skyResolve` and `catmullRomWeights`, its mip level, and
  the sky's `starPoints` (compiled with the pipeline's chunks), each GLSL against TypeScript.
- [x] Notes: `post-refine` says the stars are looked up again for every screen pixel.

**Measured** (production builds `shots/sky2/before-dist` and `shots/sky2/dist`, served on port
5315, GPU Chromium on Direct3D 11, the development desktop GPU; the phone tier is a 412x915
window at pixel ratio 2.6 on that GPU, canvas 618x1373, lens 309x687; a capture at the tier's
best lens scale; stars counted as local maxima above 40 of 255 in the top 30 percent of the
picture, with the median count of pixels above half a star's peak in a 7x7 box, 49 meaning a
blob wider than the box):

| | stars before | after | median peak | half-max area, px |
|---|---|---|---|---|
| Gaia BH1, phone | 15 | 244 | 47 to 85 | 49 to 11 |
| TON 618, phone | 3 | 240 | 47 to 61 | 49 to 4 |
| M87*, phone | 5 | 197 | 48 to 60 | 49 to 4 |
| Gaia BH1, laptop tier, 1440x900, scale 0.75 | 364 | 661 | 53 to 72 | 24 to 8 |
| Gaia BH1, desktop, 1440x900, scale 1 | 928 | 915 | 62 to 73 | 9 to 7 |

GPU time, mean of the pipeline's timers while the camera was kept moving (lens pass / the
resolve passes, ms; other agents shared the GPU, and the lens pass varied by 0.3 ms between
runs of the same build): desktop 1.80 / 0.068 before and 1.81 / 0.135 after (Gaia BH1), 1.39 /
0.064 and 1.72 / 0.111 (Cygnus X-1); laptop 1.88 / 0.151 and 1.08 / 0.087, 1.40 / 0.258 and 1.10
/ 0.278; phone 1.41 / 0.118 and 1.39 / 0.222, 1.29 / 0.135 and 1.37 / 0.236, TON 618 1.51 / 0.173
and 1.28 / 0.279, M87* 1.05 / 0.131 and 1.11 / 0.177. The resolve costs 0.05 to 0.11 ms more; a
change in the lens pass from the extra attachment is not separable from the noise. Not
measured on a phone's own GPU. Self-tests on the GPU: `skyResolve` worst 5.2e-7 (tolerance
1e-5), its mip level 1.8e-7 (1e-4), `starPoints` 2.6e-7 relative (2e-3). Bad texels in every
capture: 0.

Looked at (`shots/sky2/`, not tracked): `before-*` and `after2-*` full pictures, `*-stars.png`
(a corner of sky, enlarged 4x) and `*-ring.png` (the middle, 4x) for desktop, laptop and phone,
Gaia BH1, Cygnus X-1, TON 618, M87*. On the phone the arcs round Gaia BH1 are now thin and
sharp where they were broad streaks; next to the shadow the picture is the same as before (the
fallback). D2 is a small gain: the photon ring of TON 618 on the phone is a dotted line in both
builds, because the lens pass samples it too coarsely, which no upsampler can repair; at rest
the still-frame average smooths it as before. Clamped Catmull-Rom shows slight steps along the
shadow's edge in a 4x enlargement where bilinear was soft. `after-*` (without points) showed
that the full-size lookup from the cube alone left the phone's stars unchanged.

**Gate.** `npm run check:task -- T06`: PASS (150 tests in 8 files).

## Decision log

- 2026-12-05 (Rev 9). A companion star is let clip in the display view by widening the meter's
  floor (16 stops under the brightest patch, not 4), not by ignoring a top share of the patches:
  a quantile flips the floor by several stops the moment the star's share crosses it, while the
  log-average with a low floor grows smoothly with the star's share (tested, star 1 to 50 of 50
  patches). The floor still guards against a black frame; the ceiling of Rev 2 and Rev 5 does
  the rest. True colour keeps 4 stops: the camera exposes for the brightest thing, as before.
- 2026-12-05 (Rev 9). The glare ceiling applies only on the way up and in exposed units. The way
  down is what the meter reads, so limiting it there would have fed the exposure back into its
  own measurement; and a ceiling in scene units would have kept a star's glare when the exposure
  closes down for a star that fills the frame. 64 (six stops over white) leaves the disk's beamed
  spot untouched (TON 618's shadow 4.1 of 255 before and after) and takes the star's extra haze
  in Cygnus X-1's shadow from about 3.5 to about 2 of 255; a lower ceiling was not tried.
- 2026-12-05 (Rev 9). A star's face is left white at exposure 0 here, not compressed in the post
  stage: what a star's surface is drawn at is T16's and T04's (`starRadiance` is shared by the
  bodies layer, the lens pass and the gas), and the tone curve is the same for every pixel. The
  change that would make the star white-blue is in Rev 9's report to them.
- 2026-12-05 (Rev 6). The sky is looked up again at full size in the compose pass from the lens
  rays' directions rather than marched at full size: a direction is smooth across a lens texel
  wherever the four around a pixel are sky alone and close together, and interpolating it costs
  four texel fetches. Where they are not (the shadow's edge, a disk, the squeezed images next to
  the shadow, beyond 8 lens pixels of spread) the lens colour stands, which is the old picture.
- 2026-12-05 (Rev 6). Stars as points from the catalogue, not a larger cube: the phone tier's
  cube is fixed by the contract's budget (512), and a cube as fine as a phone's pixels would
  need about 3,200 texels a side (some 500 MB). The width on the sky is 0.6 of the pixel's
  footprint along the axis the lens magnifies least, so a tangential arc keeps the unlensed
  star's radiance and grows by the magnification (tested: flux times 6 for an arc magnified 6
  times, times 4 for 2 by 2).
- 2026-12-05 (Rev 6). The direction is stored in 32-bit floats: in half floats its steps are about
  2.4e-4 rad, a third of a texel of the desktop cube. Read with texelFetch, so no filtering of
  32-bit floats is assumed.
- 2026-12-05 (Rev 6). The still-frame shift is subtracted from the place a pixel reads the
  directions at, so all 32 refining frames give the same full-size sky; the average of the lens
  colour is kept for everything else.
- 2026-12-05 (Rev 6). Catmull-Rom with a clamp to the four nearest texels for D2, not an edge-
  directed filter: the clamp is what keeps a bright ring from ringing, and a thin ring that the
  lens pass under-samples cannot be restored by any upsampler. `depends` now names T05: the
  pipeline includes the sky's chunks `skystar` and `skypoints` and reads `points` from the sky.
- 2026-12-05 (Rev 5). The stars' exposure is a ceiling the meter may reach only while the
  frame's brightest patch is as dim as a star field, not a larger `SKY_FLUX_V0`: brighter
  stars would also have been brighter against every disk, and the scenes with a disk keep
  their look.
- 2026-12-05 (Rev 5). 2.5 stops: stars to about magnitude 6 as clear points and the brightest
  blooming a little, with the frame still black between them (looked at in the app). 0.015
  for the patch: a sky of stars alone meters about 0.001 (estimated from the catalogue's total
  flux; not read back), a disk covering a few percent of a patch is above it.
- 2026-12-04. Overlays after tone mapping: a diagram line should have the colour the theme
  gives it at any exposure.
- 2026-12-04. The lens stage alone runs at reduced scale; rasterized layers are cheap at full
  size and keep small bodies crisp.
- 2026-12-04. Scene depth is logarithmic in coordinate distance from the camera:
  `sceneDepth(d) = log2(d / 1e-9) / 100`, clamped. Distances here span a centimetre to a
  parsec and no near and far plane fits that; a logarithm gives about four parts in a million
  everywhere in 24 bits. Every scene-stage layer writes `gl_FragDepth` with it.
- 2026-12-04. The hit distance goes to full size in a pass of its own (nearest texel, into an
  R32F target that is also `targets.lensDistance`), and the depth buffer is filled from that.
  A kit target owns its textures, so colour and distance cannot be one target the scene layers
  draw into.
- 2026-12-04. `FrameContext` has no field for the sub-pixel shift, so the lens layer asks
  `lensJitter(ctx)`. A contract change (a `jitter` field) would be cleaner; requested in the
  report, not needed to build.
- 2026-12-04. Still frames: the first frame of an average is not shifted and its hit
  distances are kept for the whole average, so the edges the scene stage tests against do not
  shimmer. The average is a blend in place (weight 1/n) in one RGBA16F target, capped at 32
  frames, after which the lens stage is not drawn until something changes. "Still" is exact
  equality of everything the lens stage reads; a scene with gas in it is never still.
- 2026-12-04. At rest the lens scale goes to the tier's maximum unless the controller's
  numbers predict more than four frame budgets per frame there; then to the largest scale
  that stays under four. A weak GPU must still answer the next touch.
- 2026-12-04. The controller: thresholds on a slowly smoothed load (GPU clock: lower above
  0.85 of the budget, raise below 0.6, aim 0.72; wall clock: lower above 1.12, probe upward
  after 90 frames under 1.04), twelve frames of cooldown after any change, lens scale first
  and then the step cap, raised in the reverse order. A raise followed by a miss within 150
  frames is undone exactly and its level is a ceiling for 30 seconds, doubling to 4 minutes.
  One long frame never moves it (a sample counts as two budgets at most, weight 0.1); three
  frames over 250 ms in a row do.
- 2026-12-04. The wall-clock controller treats a load under 0.52 as visible headroom (a
  display faster than the target shows it): the ceiling is lifted and raises do not wait.
  0.8 was tried first and made a 165 Hz display, whose loads are 0.36, 0.73 and 1.09, retry
  the same failing raise every two seconds; 0.52 is under half of 1.04, so a raise from there
  cannot land over the budget.
- 2026-12-04. The step cap goes no lower than half the tier's, and the `ultra` tier (range
  1.0 to 1.0) does not adapt at all: the visitor chose it for its quality.
- 2026-12-04. Tone curve: the **neutral** one, the compression and desaturation of the
  Khronos PBR Neutral tone mapper (K_s = 0.76, K_d = 0.15) applied to the peak channel,
  without that specification's first step (an offset for a surface's 4 percent mirror
  reflection, which emitted light does not have). Compared with Narkowicz's ACES fit on the
  test card's ring and ramps at -3, 0 and +3 stops (`shots/t06-card-*.png`): highlights are
  alike (at 1, 2 and 4 times white the neutral curve stores 241, 251, 253 and the fit 232,
  245, 252), but the fit's toe takes the faintest patches to black (8 stops under white: 13
  against 4) and it brightens mid-greys, and here faint stars matter and the disk's colours
  are computed, not graded. **Judged on a synthetic ring, not on the real disk**: look again
  when T04 is in. The fit stays in the chunk (`curve = 1`) so that the comparison can be
  repeated from the dev page.
- 2026-12-04. The curve works on the largest channel, not on luminance: the scaled colour
  then cannot leave the gamut, which a luminance curve allows for saturated blue.
- 2026-12-04. Exposure is metered on the CPU from an asynchronous readback of the smallest
  bloom level (about 50 texels, every sixth frame): the metering rule is then plain
  TypeScript with tests. The very first frame is read back synchronously so that it is not
  shown at a wrong exposure. A readback that was started before `resetExposure` is dropped
  (seen: a stale one moved the exposure by 0.07 stops).
- 2026-12-04. The meter is the log-average of Reinhard et al. 2002 with one change: texels
  more than 4 stops under the brightest count as 4 stops under it. A plain log-average of a
  bright disk on a black sky is far below the disk and burns it out. The test card (16 stops
  of range) is exposed at -4.3 stops by it. To be looked at again on the real picture.
- 2026-12-04. Bloom: each level is mixed into the one above it in place by alpha blending
  (share 0.65), not added, so the bloom image has the frame's total light; mixed into the
  picture at 0.05. The down chain runs even with bloom off, because the meter reads it.
- 2026-12-04. `hdrSafe` maps plus infinity to 65000, not to 0: in a half-float target an
  infinity is usually a value that was too bright to store, not garbage.
- 2026-12-04. Dither: triangular, one code value, a new pattern each frame, the same pattern
  for frames with no time in them (captures). Its strength falls to nothing within half a
  code value of black and of white, or one pixel in eight of a black sky would be stored as 1.
- 2026-12-04. If no post layer is working, the pipeline copies the scene to the screen with a
  square-root transfer: wrong in exposure and colour, but not a black page.
- 2026-12-04. A source could not be re-read: the equation numbers of Reinhard et al. 2002 and
  the citation for triangular dither (Lipshitz et al. 1992) are from memory and marked so in
  the code. The Khronos constants and formulas, Narkowicz's coefficients and the bloom
  filter's weights were read on 2026-12-04; the hash constants are from memory and only their
  statistics matter (tested).
- 2026-12-04 (rev 2). The automatic exposure has a ceiling at 0 stops, the exposure every
  layer draws for, instead of a clamp on the easing or a sky mask in the meter: one number,
  no knowledge of which texels are sky, and the target itself is limited so the exposure
  never heads for a value it may not reach. Seen in the app: 9.86 stops up on a frame of sky.
- 2026-12-04 (rev 2). The meter's floor (texels more than 4 stops under the brightest) stays:
  it still matters for frames brighter than the reference, a star's face beside black sky.
- 2026-12-04 (rev 2). `pipeline.stats()` reports the post stage's exposure by reading
  `postControls(gfx)`. That is the one place the pipeline imports from the post folder; it
  reads and never drives.
- 2026-12-04 (rev 2). A production build cannot be asked for the exposure except through the
  hook's `stats` probe, and the dev server reloaded the page in the middle of two runs
  (probably another agent saving a file; not confirmed), so app measurements were made on
  builds in folders of their own
  (`npx vite build --outDir shots/<name>`, served with `scripts/serve.mjs`'s `startServer`).
- 2026-12-05 (rev 3). The full-size distance target stores 0 for sky, not 1e30: 0 is the one
  sentinel every fallback format (R8, R16F, R32F) holds exactly, and `lensDistanceSafe`
  already read it as sky, so no reader changes. A stored distance counts only below the
  smaller of 1e30 and the largest value both formats hold (`distanceSkyFrom`).
- 2026-12-05 (rev 3). The plain copy runs when no post layer called `markPresented`, not when
  none drew without throwing: success of a layer is not presentation (bloom and exposure never
  touch the output). Opt-in by the presenting layer, because the pipeline knows no layer by
  name and the contract has no field for it.
- 2026-12-05 (rev 4). Bloom from an Airy point-spread function (weight 0.021, spread 0.5) with
  its first dark ring at a quarter pixel, instead of a dimmer copy of the old shape: the spread
  sets the wings' slope and diffraction fixes it at radius^-3; the ring size is the one free
  choice and a quarter pixel is a fast lens (about f/1.4 with 4 micrometre pixels). With the
  ring at one pixel (weight 0.083) the haze would have been worse than before. The bloom's
  near field is the chain's blur, not the Airy rings; said in the note.

## Rev 7 (2026-12-05, orchestrator, for T32)

`capture(w, h, options)` can draw a window of a larger picture (`whole`, `x`, `y`, `maxSteps`,
`lensScale`): the lens camera gets the window's field of view and a pixel-grid offset through
`lensJitter`, the scene and overlay stages draw at the whole size through the viewport, and post
sees the tile. `holdFrame()` freezes the frame so all tiles show one instant. Plain
`capture(w, h)` is unchanged. Known gap: the gas layer rebinds the scene target and resets the
viewport, so gas is misplaced in tiled photos until T23 restores it.

## Rev 8 (2026-12-05): warm the multi-attachment programs before the first picture (backlog D4)

`compile()` now also awaits `gfx.prepare()` (T01 Rev 3) once every program has linked: each
program that writes two or more attachments (the one-hole lens with four, the gas deposit with
two) is drawn once into a 1 x 1 probe, one per animation frame, while the page still shows its
progress line. On ANGLE Direct3D 11 that first draw rebuilds the shader and stalls the GPU process;
the lens's build happened at the first frame before as well, so the boot is no longer, but the gas
deposit's no longer stalls the first disruption. Test: `compile` calls `prepare` after `compile`
(`tests/render/pipeline/pipeline.test.ts`). Measurements are in T04 Rev 8.

## Rev 9 (2026-12-05): a companion star in view no longer hides the disk

**Reported.** With any part of a companion star in view (Cygnus X-1, LMC X-3, M33 X-7, framed in
view since T10 Rev 6), the automatic exposure dropped by 6 to 8 stops and the disk nearly
vanished; a +2.5-stop trim did not bring it back.

**Cause.** The display view draws a disk at a display scale (its brightest ring face-on at radiance
0.5, T04 Rev 2) and a star's face at its own radiance, `starRadiance(gT)` (T16 Rev 2): about 166 in
luminance at 15,500 K and 554 at 31,000 K. The two are not on one scale. The meter counted every
patch at least 4 stops under the brightest, so with a star in a corner every patch of the frame
counted as at least 500 / 16, and the exposure went to about log2(0.18 / 44) = -7.9 stops.

**Change.**

- [x] `exposure.ts`: `METER_DISPLAY_RANGE_STOPS = 16`, `meterRangeStops(trueColour)`;
  `meterLuminance` and `meterFrame` take the range (default `METER_RANGE_STOPS` = 4, as before).
  `layer.ts` meters with the range of the view the frame was drawn in. In the display view the
  floor is then near the sky's own level, so the frame is metered as a plain log-average: a star in
  a corner clips to white, as a highlight does in a camera, and the exposure starts to close down
  only once a star covers about a third of the frame. True colour is metered as before.
- [x] `bloom.ts`, `post.glsl.ts`: in the display view each texel the bloom's way up reads is held
  under `bloomCeiling` = `BLOOM_DISPLAY_CEILING` (64) divided by the exposure factor in use (the
  last frame's), hue kept (`bloomLimit`, chunk `bloomlimit`). Without it a star's glare at exposure
  0 laid a blue haze over the frame. The way down, which the meter reads, is not limited, so there
  is no feedback. True colour: no ceiling (`BLOOM_NO_CEILING`, 65000).
- [x] Self-test: `bloomLimit` GLSL against TypeScript, a fourth output of `POST_SELF_TEST`.
- [x] Tests (exposure.test.ts, bloom.test.ts): a star in six of fifty patches gives 0 stops in the
  display view and -7.9 in true colour (hand-computed); thirty of fifty close the display view
  below -4.5; the exposure never rises as the star's share grows; an evenly lit frame meters the
  same in both views; the ceiling's values and its hue.
- [x] `dev/post.ts`: the bloom's energy check runs in true colour (the ceiling takes light out by
  design); the exposure check meters with the view's range and the brightest patch, as the layer.
- [x] Notes: `post-exposure` explains the companion star, and that in true colour a camera
  exposed for the star loses the disk; `post-bloom` names the ceiling.

**Measured** (production builds `shots/expo/before` and `shots/expo/dist`, `scripts/serve.mjs` on
port 5340, GPU Chromium on Direct3D 11, 1440x900, overlays off, the exposure three seconds after
loading; picture: mean of the brightest channel and share of pixels at 40 or more, of 255).

| | exposure, stops, before | after | picture mean before / after | lit, percent |
|---|---|---|---|---|
| Cygnus X-1 | -7.98 | -0.16 | 32.3 / 51.4 | 12.6 / 32.9 |
| Cygnus X-1, trim +2.5 | -7.98 | -0.20 | 34.9 / 67.8 | 13.6 / 42.8 |
| Cygnus X-1, true colour | -7.98 | -7.98 | 33.0 / 33.0 | 12.8 / 12.8 |
| LMC X-3 | -6.38 | 0.00 | 29.1 / 49.3 | 11.4 / 28.9 |
| LMC X-3, true colour | -6.37 | -6.37 | 30.8 / 30.8 | 11.0 / 11.0 |
| M33 X-7 | -7.89 | -0.45 | 28.7 / 48.6 | 11.1 / 32.3 |
| M33 X-7, true colour | -7.90 | -7.89 | 29.3 / 29.4 | 11.0 / 11.1 |
| TON 618 (true colour: the same stops, 14.6 / 14.6) | 0.00 | 0.00 | 15.8 / 15.8 | 13.3 / 13.3 |
| Solar system, Gaia BH1, Sun and black hole, precessing orbit, ASASSN-14li | 2.49 to 2.50 | 2.49 to 2.50 | same to 0.01 | |

- **Looked at** (`shots/expo/before-*.png`, `final-*.png`, not tracked): before, a pale blue star and
  a disk barely above black; after, the star white with a white-blue limb and glow, the disk at
  the lens pass's own scale, the shadow black. True colour unchanged. Gaia BH1 (no disk): stars
  as points on a black sky, as before.
- **The shadow.** Mean of a 7 by 7 box on the hole, of 255: Cygnus X-1 15.3 with the star in view;
  12.8 (before) and 13.1 to 13.2 (after) with the camera turned so the star is out of view, which
  is the disk's own glare at exposure 0 (spin 0.998, Rev 4). Without the ceiling it was 16.5, and a
  sky box beside the star 24.9 against 17.4 with it. LMC X-3 2.2, M33 X-7 2.1, TON 618 4.1 (4.1
  before). Bloom off: 0.
- **No pumping.** No reversal of direction in any of the three-second traces. M33 X-7 opens at
  -2.76 stops and eases to -0.45: the first frame after loading shows the star over about 40
  percent of the frame (`shots/expo/a3-first-m33-x-7.png`), and the scene moves on.
- **Self-tests on the GPU:** `bloomLimit` worst 6.9e-8 (tolerance 2e-5); the other post and
  pipeline self-tests as before.

**Gate.** `npm run check:task -- T06`: PASS (159 tests in 8 files). `npm run smoke` on this build
(`ERGOSPHERE_DIST=shots/expo/dist`, port 5340): PASS, 143 checks.

**Not done, found, for others.**

- *For T16 and T04 (not changed: their files).* The star's face stays white at exposure 0, with
  only its limb white-blue. To make it white-blue in the display view, hold a star's disc-centre
  luminance at the Sun's: in the display view multiply `starRadiance(g T)` by
  `k = min(1, STAR_SUN_RADIANCE / Y(starRadiance(T)))` (Y the BT.709 luminance; k from the
  unshifted T so Doppler ratios across a star are kept), in `src/render/bodies/pack.ts` (line 200)
  and in the lens pass's star spheres, which must match it (T16 Rev 2's hand-over); true colour
  unchanged. Through this tone curve the 31,000 K centre would then store (231, 236, 255) instead
  of (255, 255, 255), 15,500 K (232, 238, 255); the Sun and cooler stars are unchanged. Computed
  with the TypeScript twins, not drawn. The glare ceiling would then rarely act.
- *Dev page, before this revision too.* `dev/post.html`'s picture checks (dark ramp, exposure,
  bad texels, depth, resize, capture, still frames, a layer that throws) read a black picture:
  8 fail, identically with HEAD's versions of every file this revision changed (run against a dev
  server on port 5340). Not looked into. The self-tests and the bloom's energy check pass.
- *Before this revision too.* Loading a sky-only scene right after a scene with a disk sometimes
  meters the old scene's frame first (solar system after TON 618: first frame 0 stops, then eased
  to 2.5 over about two seconds; seen in one of four loads in each build).

## Rev 10 (2026-12-05): a paused pair no longer stays on the one-hole preview (final review, high)

**Reported.** With a stationary camera the still-frame average finished (32 frames) before the
lens's several-hole program had been flagged for its 400 ms (T04 Rev 8); the lens stage was then
skipped, and with it the only call that polls readiness: 180 frames at 120 Hz drew 33 one-hole
frames and no several-hole one.

**Change** (`pipeline.ts`). While `lensPreparing()` (from `src/render/lens/prepare.ts`) is up, a still
frame sets the average's count to 0: the average does not complete, the lens stage is drawn every
frame, unshifted, and each such frame replaces the colour and the distance. The first frame with
every hole starts with the flag still up (the layer lowers it just before its draw), so it too
replaces both, and the average builds on it from there.

**Test** (`pipeline.test.ts`): a stand-in lens layer that raises the flag on its first draw and is
ready on its 60th: the lens stage is drawn 60 + 31 times in 124 frames (33 without the change, the
reported number), the average ends complete, and the distance pass runs on each of the first 60
frames and never after.

- `npm run check:task -- T06`: PASS (8 files, 160 tests). Not measured in the browser with a paused
  pair (the unit test drives the pipeline's real logic with the stand-in layer).

Decision log of Rev 10:

- 2026-12-05 (Rev 10). The pipeline reads the lens's own flag rather than the contract gaining a "not settled" field on `RenderLayer`: the contracts are frozen, and the flag already exists for the app shell.

## Rev 11 (2026-12-05): what `compile()` waits for (with T04 Rev 11)

No change of behaviour: `compile()` still links every program made so far and warms those with
several outputs. Since T04 Rev 11 that is the first view's programs only, and the lens's march
programs write one output each, so the warm-ups are the small ones (the lens's unpacking pass, the
gas deposit: about 0.1 s together, measured). The first picture went from 11.8 s to 3.8 s (median of
four cold loads; numbers in T04 Rev 11). Comment in `pipeline.ts` updated. `npm run check:task --
T06`: PASS (8 files, 160 tests).

## Rev 12 (2026-12-05): restart a still average when the lens has a better program (with T04 Rev 12)

`pipeline.ts`: beside `lensPreparing()`, a still frame whose average has begun asks
`lensUpgradeWaiting()` (src/render/lens/prepare.ts) and starts the average again on a yes, so a
paused scene takes up the ringed and gas programs when they are ready (final review). Measured
numbers in T04 Rev 12. `npm run check:task -- T06`: PASS (8 files, 160 tests).

Decision log of Rev 12:
- 2026-12-05. Asked only once the average has begun (`accumulated > 0`): a frame that starts a new
  average draws the lens stage anyway.
