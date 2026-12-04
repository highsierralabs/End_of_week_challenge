---
id: T11
title: Visualizer: stage, palettes, scenes
status: done
owner: Opus
owns:
  - src/viz/
  - tests/viz/
  - dev/viz.html
  - dev/viz.ts
depends: [T00]
updated: 2026-12-04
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

- [x] gl helpers, stage, post pass
- [x] palettes
- [x] fake frames
- [x] scene: horizon
- [x] scene: scope
- [x] scene: lattice
- [x] dev page; browser checks; screenshots reviewed twice

## Decision log

- 2026-12-03 Reduced motion is done by the stage, not the scenes: in still mode scenes get a
  reused copy of the frame with `time` and `beat` frozen. Rule for every scene: positional
  motion (camera, scrolling, drift) comes only from `time` and `beat`; levels, impulses, notes
  and colour may change anything else. No contract field was needed.
- 2026-12-03 `setPalette(null)` (the default) follows `frame.palette`, the song's own; a number
  overrides it. `paletteForSong` wraps any number, NaN and Infinity included, to a palette.
- 2026-12-03 Palettes are treated as sRGB-ish and raised to 2.2 for lighting; the post pass
  tone-maps with the ACES fit and encodes 1/2.2. A palette colour at intensity 1 shows close to
  itself, and hot cores roll to white the way neon does.
- 2026-12-03 The scene target is RGBA16F with a depth buffer when `EXT_color_buffer_float` (or
  the half-float variant) allows, else RGBA8 (checked by framebuffer completeness).
- 2026-12-03 Scenes draw into whatever framebuffer is bound when `render` starts (the stage's
  HDR target). A scene with its own passes (scope) reads it with
  `getParameter(FRAMEBUFFER_BINDING)` and binds it again for its last pass.
- 2026-12-03 Waveform and spectrum reach shaders as one 512x2 R16F texture (`createFrameTexture`):
  uniform arrays of 512 floats would exceed phone uniform limits, and R16F filters linearly.
- 2026-12-03 Drum onsets are detected in the scenes from the impulse jumping up (and kept as an
  age in seconds), because shapes that expand need a time since the hit, not a decaying value.
- 2026-12-03 Scope triggers on the steepest rising zero crossing in the first 128 samples and
  shows 96 to 380 samples depending on width; without a trigger the persistence smeared the
  trace into a band (seen in the first screenshots). The live trace is drawn crisp on top; the
  persistence buffer holds only its afterglow, drum sparks and hat marks.
- 2026-12-03 Scope's kick ring and snare hexagon are drawn in the compose pass, not into the
  persistence: drawn there they stacked into a filled disc of rings at 60 fps.
- 2026-12-03 Lattice rows advance on sixteenth-note steps from `frame.beat` (a 48-row ring in an
  R16F texture), so the field moves at the song's speed at any frame rate; a row holds the
  maximum of its step while playing. Notes carry a role, not a track, so a note lands in the
  first lane with its role.
- 2026-12-03 Persistence decay in scope uses a nominal 1/60 s step when `frame.time` does not
  advance (still mode), or the buffer would integrate to white.
- 2026-12-03 Drawing buffer: device pixel ratio capped at 2, then at 1920x1080 pixels, or about
  1.1 million when the canvas's short side is under 600 CSS px.
- 2026-12-03 Stopped scenes stay alive from `frame.time`: horizon's grid creeps and stars
  twinkle, lattice's columns breathe, scope shows a slow standing wave and a low shimmer in the
  bars (a silent host would otherwise leave scope a flat line; seen in the screenshots).
- 2026-12-03 `post.end(strength, seed, palette)` takes positional arguments so a frame builds
  no object. Sampling the heap over 2000 frames per scene found 0.5 to 2.4 bytes per frame,
  attributed to Math call sites (taken to be V8 number boxing, not objects the code makes).
- 2026-12-03 Browser checks live in `shots/viz-check.mjs` (shots, checks, perf, lost, motion),
  `shots/viz-snap.mjs` and `shots/viz-alloc.mjs`; untracked scratch, rerun against the dev
  server on 5241.
- 2026-12-03 `createFakeFrames` returns a callable with `play(t)`, `stop(t)` and `seek(t, s)`
  so the dev page and the tour can show stopped and playing states; the returned frame object is
  reused, as the host's is.

## Revision 3 (2026-12-04): a fourth scene


### Goal

A fourth visualizer scene, different in kind from the horizon, the oscilloscope and the lattice:
a neon tunnel or highway flown through at the song's tempo, its rings or road markings struck by
the drums, its walls lit by each track's level in the track's colour, the chord root shifting the
hue within the palette. Registered in `src/viz/scenes/index.ts` (T11's file, edited under T11's
plan for this task only) so the scene picker, play mode and the video all offer it.

### Approach

Raw WebGL2 through the stage's existing helpers (`src/viz/gl.ts`, `post.ts`), fed the `VizFrame`
like the other scenes, following their structure. No per-frame allocation. Reduced motion stills
the camera.

### Checks

- `npm run check:task -- T11` passes; the scene passes whatever `tests/viz/viz.test.ts`
  asks of every scene.
- In GPU Chromium on a dev server, and with the software renderer: drawn, not blank, moves with
  the music, all eight palettes look deliberate; play mode and the phone's scene tab show it.

### Progress (revision 3)

- [x] Scene (`src/viz/scenes/tunnel.ts`, id `tunnel`, label `Tunnel`)
- [x] Registered and tested (`tests/viz/tunnel.test.ts`)
- [x] Browser checks, screenshots looked at (`shots/t11r3/`, dev server on 5264)

### Decision log (revision 3)

- 2026-12-04 One full-screen ray pass against an octagonal prism (8 face planes, nearest hit),
  not geometry: every line is analytic, so it antialiases with `fwidth` and fades each line
  pattern into its average coverage once it is finer than a pixel, and the far end stays clean.
- 2026-12-04 The camera travels `beat * RING` (one ring per beat), so a ring passes the camera on
  every beat at any frame rate. Stopped, it creeps on the clock; playing again, the creep eases
  back to a whole bar of rings, so the rings land on the beats again within about a second.
- 2026-12-04 Faces: 0 is the road (drums), 1..7 run up the right wall, over the ceiling and down
  the left. Up to four melodic tracks are mirrored left and right on the face pairs, cycling so
  every wall is lit; five or more take one face each. A ninth track (eight melodic) has no face.
- 2026-12-04 Each strip is a level meter cut into sixteenth-note segments: the segment at the
  camera is now, older steps travel away (an R16F 8x64 ring texture advanced on sixteenth steps
  of `frame.beat`, as lattice's rows are). Levels go through `x^0.7`, because a real mix's track
  levels sat low and the strips read dim in the studio (seen with the first demo).
- 2026-12-04 Kick and snare onsets (same rule as lattice, exported as `isOnset`) fire pulses
  that run down the tunnel striking the rings (kick) and washing the panels (snare). When
  `frame.time` stops advancing (still mode) pulses and note streaks hold a fixed place and only
  fade, so reduced motion shows no travelling light (measured: stopped still frames 1.5 s apart
  differ on 0.00% of pixels).
- 2026-12-04 Lead notes (arp when there is no lead) are streaks that appear 26 units ahead and
  reach the camera two beats later. The host keeps at most 32 notes and a busy song keeps their
  ages near one second, so a streak that took longer would never be seen.
- 2026-12-04 The chord colour walks the circle of fifths round four palette slots (primary, glow,
  secondary, accent), exported as `chordColor`, and tints the rings, the haze and the far light.
- 2026-12-04 The plan's Checks name `npm run check:task -- T21`; there is no T21 plan in
  `plans/`, so only `-- T11` was run. Measured on the development GPU: 0.60 ms a frame at
  1920x1080 (synced), context loss recovers, all eight palettes compile and draw with no GL
  errors and no saturated channel. Scripts: `shots/t11r3/snap.mjs`, `viz-check.mjs`, `studio.mjs`.
