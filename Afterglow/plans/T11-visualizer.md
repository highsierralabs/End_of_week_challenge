---
id: T11
title: Visualizer: stage, palettes, scenes
status: planned
owner: Opus
owns:
  - src/viz/
  - tests/viz/
  - dev/viz.html
  - dev/viz.ts
depends: [T00]
updated: 2026-12-03
---

# T11 Visualizer: stage, palettes, scenes

## Goal

The picture that moves with the song (architecture §8): a stage that runs one `VizScene` on a
WebGL2 canvas, a set of palettes, and the first scenes. A scene reads only the `VizFrame`
(`src/contracts/engine.ts`) and a `VizPalette` (`src/contracts/viz.ts`). It has to look good
enough to record and share: this is what a visitor sees in play mode and in the video they take
away. It is built against a synthetic frame source, so it does not wait for the audio.

Scenes are original compositions. The genre's common imagery (a low sun, a receding grid, a night
skyline, scan lines) is free to use; do not copy any particular game, film, album cover or the
operator's other projects.

## Approach

- `stage.ts`: `createStage(canvas: HTMLCanvasElement, getFrame: () => VizFrame, opts?): Stage`
  with `setScene(id)`, `setPalette(index)`, `start()`, `stop()`, `resize()` (ResizeObserver,
  device-pixel-ratio capped so the drawing buffer is at most about 1920x1080 on desktop and less
  on small screens), `renderOnce()`, `snapshot(): Promise<Blob>` (PNG), `dispose()`, and
  `readonly fps`. It handles `webglcontextlost`/`restored` (re-init the scene), pauses when the
  page is hidden, and under `prefers-reduced-motion` (or `opts.still`) keeps cameras and
  backgrounds still while levels and colours still respond. Needs `preserveDrawingBuffer` only
  for snapshots: render then read in the same task instead.
- A shared post pass in the stage (`post.ts`): render the scene to a half-float or RGBA8
  framebuffer, then bloom (a few downsampled blurs), a little chromatic offset and vignette, film
  grain and faint scan lines, tone-mapped to the canvas. Strength is a stage option so reduced
  motion and slow devices can turn it down. Scenes then only draw bright things on dark.
- `palettes.ts`: `PALETTES: VizPalette[]`, six or more, each a complete mood (for example dusk
  magenta and orange, deep-sea cyan and violet, ember red and gold, mint and pink on navy,
  monochrome amber, ice white and blue). `paletteForSong(index)` wraps safely.
- `gl.ts`: small helpers (compile and link with readable errors, full-screen triangle, uniform
  cache, framebuffer make and resize). No library.
- `scenes/`: at least three for the first version, each reacting clearly and differently to the
  music so that a viewer can tell the kick, the bass, the chords and the lead apart by eye:
  - `horizon`: a ground grid scrolling toward the viewer at a speed tied to the tempo, hills
    whose ridge is the spectrum, a banded sun that swells with the kick, stars that twinkle with
    hats, sky colour following `chordRoot`, a pulse on the grid lines with the bass level.
  - `scope`: the master waveform as a glowing phosphor trace with persistence (ping-pong
    framebuffers), spectrum bars mirrored below like a reflection, drum hits as flashes of
    geometry, lead notes as sparks placed by pitch.
  - `lattice`: a field of instanced shapes (bars, tiles or prisms) in perspective, one band per
    track coloured by role palette mapping, heights from `levels` and recent `notes`, the camera
    drifting through with the bar phase, a shock ring on each snare.
  Each scene: a single file exporting a `VizScene` factory, GLSL ES 3.00 in template strings,
  `precision highp float`, all colour from the palette, all motion from the frame (use
  `frame.beat` for anything that must stay in step and `frame.time` only for idle drift).
  Everything must also look alive when stopped (`playing` false): slow idle motion, no dead
  screen.
- `scenes/index.ts`: `SCENES: { id, label, create(): VizScene }[]`.
- `fake.ts`: `createFakeFrames(opts?: { bpm?, seed? }): (timeSeconds: number) => VizFrame`, a
  believable synthetic song (four-on-the-floor kick, backbeat, hats, a bass line, chord changes
  every bar, a lead phrase, spectrum and waveform shaped to match) used by the dev page, the
  tests and later the tour.
- `dev/viz.html` + `dev/viz.ts`: the stage full-window on fake frames, with keys or small
  buttons for scene, palette, play/stop, reduced motion and an fps readout.

## Interfaces

`src/viz/index.ts` exports `createStage`, `type Stage`, `SCENES`, `PALETTES`, `createFakeFrames`.

## Checks

- `tests/viz/` (Node): `createFakeFrames` gives frames whose every field is in its documented range over 60 seconds, with kick impulses on the beat; palettes are complete, in 0..1 and pairwise distinct; `SCENES` ids are unique; every scene's shader sources contain `#version 300 es` first and declare `precision`.
- In GPU Chromium by a script of your own in `shots/` (dev server on port 5241): every scene with every palette compiles and links with no GL errors or warnings and draws a non-blank frame (read pixels: more than 5% of pixels differ from the background, and no channel is saturated on more than 30% of pixels); a screenshot per scene at 1280x720 and at 390x844, playing and stopped, which you look at and improve at least twice; frame time on the development GPU at 1920x1080 is under 6 ms per scene (print it); context loss and restore (`WEBGL_lose_context`) recovers; reduced motion stills the camera.
- No allocation per frame in `render` beyond what WebGL calls need (reuse typed arrays).

`npm run check:task -- T11` passes.

## Progress

- [ ] gl helpers, stage, post pass
- [ ] palettes
- [ ] fake frames
- [ ] scene: horizon
- [ ] scene: scope
- [ ] scene: lattice
- [ ] dev page; browser checks; screenshots reviewed twice

## Decision log
