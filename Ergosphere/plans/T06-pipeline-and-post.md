---
id: T06
title: Frame pipeline and post-processing
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/render/pipeline/
  - src/render/post/
  - tests/render/pipeline/
  - tests/render/post/
  - dev/post.html
  - dev/post.ts
depends: [T00, T01]
updated: 2026-12-04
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

- [ ] Pipeline, targets, stages, frame-of-reference choice
- [ ] Lens upsample and depth hand-over to the scene stage
- [ ] Adaptive controller and still-frame accumulation
- [ ] Bloom, exposure, tone curve, output
- [ ] Capture
- [ ] Dev page and measurements

## Decision log

- 2026-12-04. Overlays after tone mapping: a diagram line should have the colour the theme
  gives it at any exposure.
- 2026-12-04. The lens stage alone runs at reduced scale; rasterized layers are cheap at full
  size and keep small bodies crisp.
