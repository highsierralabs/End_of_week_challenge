---
id: T04
title: The 3D scene
status: done
owns:
  - src/render/
  - dev/
depends: [T00]
---
## Goal
architecture.md section 6 and the `SceneApi` contract (`src/contracts/scene.ts`): the desert
expedition at dusk, the five sites drawn from their `SiteDef` bodies (no per-site hand modelling
that ignores the data), detectors, muon rain, sight lines, the reconstruction volume, the claim
marker, the reveal.

## Approach
- `src/render/scene.ts` exports `createScene(canvas, options?)`. three.js 0.187 on WebGL2.
- Sky: a gradient dome from indigo through plum to ember at a low western sun disc, stars fading in
  above; ground: dune heightfield flattened around the site, lit by the low sun with long soft
  shadows if affordable, warm sand with a rim light.
- Structures from the bodies: host solids as translucent "ghost" stone with procedural courses /
  strata, bright fresnel edges and a solid lower silhouette so the site reads against the sky;
  known voids (air bodies) as clearly outlined dark rooms with warm edge light; dense known bodies
  tinted. `title` mode may draw the structure nearly opaque.
- Pads: small ground rings with a vertical glint, clickable (raycast with generous hit area for
  touch). Detectors: brass frame with two glowing planes the size of the spec, a faint view
  pyramid when selected, flashing when muons arrive.
- Muons: instanced streaks, zenith angles distributed like cos^2, fading where they stop; a few
  that reach detectors emit `muon-hit` (at most 12 a second, and only while exposing or in title
  mode).
- Sight lines: soft beams from each peak's origin along its direction, cyan excess, magenta deficit.
- Recon: a 3D texture of delta (and coverage) raymarched in the analysis box; threshold; slice
  plane; cyan for positive, magenta for negative; fades well-unseen voxels.
- Claim marker: a glowing wire sphere with axis handles; draggable on the horizontal plane at its
  height, vertical handle for height; emits claim-move; clamp to the analysis box.
- reveal(): the secret bodies appear with a light sweep and a brief camera nudge.
- Post: bloom and filmic tone mapping (three's EffectComposer passes), vignette.
- Camera: damped orbit (own controls or three's OrbitControls), touch support, never below the
  ground; `setInsets` shifts the projection so the site stays in the clear part of the window.
- Performance: 60 fps at 1440p on an RTX 4070 SUPER; `quality: 'low'` for phones (pixel ratio at
  most 1.5, fewer particles, cheaper volume steps, bloom optional). Render only when something
  changed or something moves; pause when the tab is hidden.
- A dev page `dev/scene.html` + `dev/scene.ts` with buttons for every API call, using a small
  hand-made SiteDef (src/sites may not exist yet) and fake peaks and recon data.

## Done when
- The dev page shows every feature with no console errors (check it in Playwright Chromium with a
  screenshot and read it).
- `npm run check:task -- T04` passes.

## Progress
- 2026-12-05: done. `createScene(canvas, { quality?: 'high' | 'low' })` in `src/render/scene.ts`
  implements all of `SceneApi`; it returns the contract object plus a `dev` member (renderer
  string, a GPU-synchronised `benchmark(frames)`, `project`, `info`, `show`) that only the dev page
  and measurements use. Modules, all under `src/render/`:
  - `sky.ts` (gradient dome, low sun, thin lit clouds, stars, three far mountain ranges),
    `ground.ts` (dune grid with self-shadow, wind ripples, the structure's long shadow from a depth
    map taken at the sun, a pit when something lies below ground), `structure.ts` (ghost stone,
    dark lamp-lit rooms for air bodies, tinted known solids, the hidden bodies and the reveal),
    `camp.ts` (a small expedition camp for scale), `instruments.ts` (pads, telescopes, hover
    labels, picking), `muons.ts`, `beams.ts`, `recon.ts` (raymarched 3D texture and slice),
    `claim.ts`, `camera.ts` (damped orbit, flights, insets, stand-back distance), `post.ts` (bloom,
    filmic curve, vignette, dither), `shapes.ts` (the six shapes as meshes, outlines, bounds),
    `layout.ts` (scale, footprint, pit from a `SiteDef`), `lines.ts` (pixel-width lines), `glsl.ts`
    and `environment.ts` (the shared sky, haze and sun).
  - Imports from src/geometry: `containsPoint`, `raySegments`, `detectorFrame`, `directionFor`,
    `detectorOrigin`. Nothing else outside `src/contracts` and three.
  - The dev page: `dev/scene.html`, `dev/scene.ts`, `dev/fixtures.ts`. A button per API call; the
    five real sites from `src/sites` plus a site with all six shapes, and one with a cellar. URL
    switches for scripted shots: `site mode det select exposing peaks recon slice threshold claim
    reveal insets quality ui az el dist ty`.
- Checked in headless Chromium on the GPU (renderer string, observed: ANGLE, NVIDIA GeForce RTX
  4070 SUPER, Direct3D11), screenshots read by eye under `shots/scene/`: all five sites in play
  mode and in title mode; all six shape kinds (`shapes.png`); detectors, sight lines, the 3D picture, the
  slice, claim markers of both signs, the reveal, a pit; the pyramid with panels' insets; a phone
  size (390 x 844). No console errors or warnings in any of them.
- Frame cost (60 frames back to back, GPU waited on after each, pyramid with two telescopes,
  sight lines, the 3D picture and muons falling): 1920x1080 3.8 ms (worst 5.8); 2560x1440 4.7 ms
  (worst 5.5); 2880x1800 (a 1440x900 window at pixel ratio 2) 5.9 ms (worst 8.1); `quality: 'low'`
  at 1080p 2.9 ms; low at phone size (585x1266 pixels) 2.6 ms. This is the cost of a frame on this
  GPU, not the time a phone would take: no phone was tried.
- Behaviour checked by script (`shots/scene/interact.mjs`, `behave.mjs`, `sleep.mjs`): a click on a
  pad gives `pad`, on a telescope `detector`; dragging the claim gives `claim-move` and wheel and
  drag move the camera; `muon-hit` came at 10 a second with three telescopes exposing and not at
  all when not exposing; `flyTo(900)` resolved in 901 ms and `reveal` in 2400 ms; with reduced
  motion an idle play scene drew 0 frames in 3 s; 18 site changes in a row left the renderer's
  geometry and texture counts no higher than they began; after 50 s untouched play mode drew 0
  frames in 3 s and a mouse move woke it; after a forced GPU context loss and restore
  (`shots/scene/lose.mjs`) the picture came back with its telescopes, sight lines, 3D picture and
  claim (the browser logs a few "object does not belong to this context" warnings while the old
  objects are dropped).

## Follow-up (2026-12-05, from integration)
- **Reveal no longer compounds.** The camera nudges towards the hidden bodies only when they first
  open, from a recorded pose; showing a changed set again (the lab) updates the bodies at once,
  with no sweep and no camera move, and resolves immediately. `reveal(null)` flies back to the
  recorded pose unless the visitor, `flyTo`, `setMode` or `setSite` moved the camera since
  (`shots/scene/reveal.mjs`: five more reveals left the pyramid exactly where the first put it,
  hiding restored the start pose to the pixel, and a hide after a drag by hand left the camera where
  the visitor put it).
- **A site change is cheap.** Before: `setSite` held the main thread 183 to 238 ms (190 to 220 ms of
  it the dune grid: heights, normals and dune shade for 128 thousand vertices on the CPU), then
  the first frame cost 41 to 46 ms. Now: the grid is built once (it lies in site scales, so it is the
  same for every site) and the heights, slopes and dune shade are baked on the GPU into a float
  texture in about 2 ms (the CPU path stays for a browser that cannot draw to float targets: it was
  tested by hiding the extension and still takes the old 230 to 250 ms); the far ranges are built
  once and scaled; a built structure is kept for the last six sites; the canvas is no longer
  rebuilt when its size did not change. Measured at 1920x1080 (`shots/scene/timing.mjs`): first
  visit of a site `setSite` 1 ms (block, pyramid, vault) to 22 to 25 ms (cone and mine, whose rock
  surface is generated), first frame 8 to 9 ms; a return visit `setSite` 1 ms, first frame 8 ms.
  The baked height matches the CPU height the camera uses to 1.4e-6 of the site scale. Steady
  frame cost is unchanged (3.5 ms at 1080p, 4.7 ms at 1440p, same scene as above).
- **Hills and cones are rock with a cutaway.** A hill or cone (dome or frustum of rock, cinder,
  basalt, sand) is drawn as solid rock in strata and cinder, more heavily roughened, and cut open
  on the side the opening view looks from, with a ragged edge (noise in angle and height, a thin
  light line at the edge) that opens as the stone turns to glass; the inside is a dim rock wall,
  so the rooms and a revealed throat stand out. Masonry and concrete keep the glass look.
  Screenshots at 1920x1080 under `shots/scene/` (`t-*.png`, `s-*.png`): all five sites, title and
  play, the new 40 x 30 x 40 block, the 30 m cone with its crater, the mine with its drift, raise,
  stope and `mouth` pad, a revealed cone throat (`t-cone-play.png`).
- **Not done: hiding the 3D picture behind nearer rock.** It is raymarched without a depth test
  against the sand; doing it right needs the scene depth in the picture's shader, and I judged it
  not cheap.

## Follow-up 2 (2026-12-05, from visitor QA)
- **Pad names.** A quiet dark-glass tag with the pad's label sits beside every open pad ring (right
  of the ring, or left if that does not fit). Placed nearest first, never on another tag, only in
  the clear part of the window (so never over a panel), faded with distance from the opening view,
  and all hidden while a pad or telescope is hovered (its own name shows then). Tags are not
  pickable. `shots/scene/labels-*.png`.
- **The 3D picture at the opening view.** The raymarch thickens and brightens voxels that would
  be under seven pixels (up to five times) and has a glow of its own; the strongest spot gets a
  marker (a bright core of at least 24 pixels, a ring, dashed for denser) from the reconstruction's
  `voidPeak`/`densePeak` or else its brightest voxel; a picture appearing gets one pulse (a wave
  and a brightening, 1.6 s). The first picture after the button (not a rebuild: the scene had none
  before) moves the camera gently towards it when it would be under 42 pixels across.
- **The dark notch at the foot of the dome and cone** was a standing island of the shell left by
  the noisy side edge of the cutaway; the edge is now one unbroken span of angles at every height.
- **Keyboard.** The canvas is a Tab stop only in play mode, with a site, and while the app has not
  called `setInteractive(false)` (dialogs). Role `application`, label "3D view. Arrow keys orbit,
  plus and minus zoom."; a ring (ivory and brass) round the clear part of the window shows focus
  (`:focus-visible` only). Home resets the view.
- **`SceneInitError`.** createScene draws a made-up site once (every kind of thing it draws) before
  returning, and throws `SceneInitError` (`name`, a plain `message`, technical `detail`) if WebGL 2
  or a shader fails; a forced link failure was caught (`shots/scene/keys.mjs`). It costs about 120
  ms at start and leaves the window indigo until the app sets a site.
- **Opening view.** `resetView(ms?)` flies to `SiteDef.view` (title view in title mode); `setSite`
  always sets the opening view at once. Checked: after zooming, `resetView` and `setSite` both
  return the corner of the pyramid to the same pixel.

## Follow-up 3 (2026-12-05, cold start)
- **Cold start** (fresh Chromium profile and so an empty shader cache, headless GPU flags, 5 launches,
  the median of `ready`, `shots/scene/cold.mjs` on `npm run build`): before 3668 ms ready, of which
  `createScene` 3448 ms (37 programs built one after another, each at its first draw: sand 392, sky
  353, its bake 618, the stone 700 twice); after 939 ms ready (range 904 to 971), `createScene` 722 ms.
  Warm it was about 150 ms. Steady frame cost did not rise (3.6 ms at 1080p, 4.1 at 1440p, 2.7 low).
- **What did it.** (1) All programs are asked for together (`renderer.compile`, for the render
  target they will draw into, since a program is keyed by its output colour space) before the first
  draw, so the driver builds them side by side: 3668 to 1950 ms. (2) Noise is read from a 256 x 256
  tiling texture instead of hashed in each shader (sand, sky, stone, rooms), which cut those shaders
  a lot: to 1452 ms. (3) The sand bake is two small passes (heights, then slope and shade from those
  heights) instead of one shader holding the dune function 21 times (618 to 69 ms), and the stone's
  two layers share one program (double sided, each keeps its own faces; `forceSinglePass`): to 939 ms.
  The look changed a little where the noise is used (the clouds are broader and smoother).
- **Late programs.** None needs deferring, so the `SceneInitError` check stays whole and synchronous:
  everything the scene can draw is built and drawn once in `createScene`, and a failing program is
  still thrown from there (a forced link failure was caught again). A list of programs first used
  after the first frame in the real app shows only ones already built (each released and rebuilt
  because its last holder was disposed first: beams, secrets and telescopes now build their
  replacements before dropping the old, so they stay held).
- **First use.** No later-compiled feature remains, so first use costs only its own objects: in a cold
  scene alone the call and first frame were: telescope 11 ms, exposing 6, sight lines 6, 3D picture 8,
  slice 10, claim 5, reveal 9, title and play 4 to 5, a new site 16 to 23 ms after `prepare` (it was 42
  to 55 for the cone and mine, whose rock is generated). `prepare(sites)` (on the object createScene
  returns) builds every site's structure in small background slices; the app should call it once after
  the first frame. In the real app cold, opening a level and placing the first telescope showed frame
  gaps of 103 and 139 ms with each scene call under 2 ms and about 30 ms of JavaScript: that is the
  interface (panels and canvases), not the scene.

## Follow-up 4 (2026-12-05, first level and first telescope)
- **Measured** (fresh Chromium profile per run, headless GPU flags, `npm run build`, no profiler,
  `shots/scene/first2.mjs` and `sweep.mjs`): main-thread milliseconds of `setSite` plus the next
  frame the scene draws, after opening level 1 from the title with `prepare` done. Before: setSite
  0.8 to 1.1 and a first frame of 6.4 to 7.1, one program linked again (39 to 40); the first telescope
  frame 7.0 to 7.8 with 2 to 4 programs linked again. After: setSite 0.7 to 1.2 and a first frame of
  1.8 to 4.9 for the eleven levels (one session, each opened from the title); a telescope costs no frame over 1.1 ms and links
  nothing. Opening level 1 straight after `ready`, before `prepare` has built anything, costs setSite
  1.8 to 1.9 and a first frame of 1.8 to 2.3. Cold ready 932 ms (median of 5, range 897 to 985),
  `createScene` 704 ms; steady cost 3.35 ms at 1080p, 4.1 at 1440p, 2.1 on the low setting.
- **Not the scene.** Each level opening also shows one 20 to 24 ms callback: the interface's
  `measure` in `src/ui/App.tsx` (`getBoundingClientRect` on the freshly mounted screen). The
  `scene.setInsets` it calls took under 0.5 ms. A CPU profile of the same few seconds charged 38 to
  64 ms to `getProgram`/`getParameters`, which the frames do not show (the first frame was 6.4 ms
  then); inferred, not tested, that the profile's sampling overhead inflates call-heavy code like that.
- **What changed.** (1) `prepare` also draws each site it has built once, into a one-pixel target, eight
  objects at a time with a pause between: three works out a material's program and sends its geometry at
  the material's first draw, and `renderer.compile` does not save that (it leaves the first draw to call
  `getProgram` again; seen in a profile), so the draw is what moves the cost out of the first frame.
  (2) After the warm-up and again after `prepare`, each program gets one extra hold, so that disposing
  its last material (pad rings of the site left, a pit filled in) no longer deletes it and links it again
  at the next use. This keeps the programs of the warm-up's telescope, recon and claim, which used to be
  deleted at its reset: 47 programs at `ready` where there were 39. (3) A telescope taken away hands
  its brass and plane shader materials to a pool, and the next takes them: three forgets a shader's source
  with its last material, so the program's key changes and it is linked again (2 programs per telescope
  before, 0 now).
- **API note for the app.** `prepare(sites)` should be called once after the first frame, as
  `src/app/boot.ts` does. About a second of slices (11 sites), each a few milliseconds, then done; a
  level opened earlier is built by `setSite` as before. Nothing else is needed.
- **Observed, not mine.** The worst frame gap after `ready` in the real app is 145 to 152 ms, about 170 ms
  after `ready`, in every cold run. In a development-server profile the busiest function at that moment is
  `build` in `src/audio/audio.ts` (about 40 ms there); production was not profiled. The smoke test's
  check "no audio context exists before the first gesture" fails with the audio file as it is now (it makes the
  context once the first frame is out); that file is not in this task's edit set.
- `dev.info()` also returns `programNames` (name, id and the start of each program's key), to see
  which program a step adds.

## Decision log
- **Sun.** Low (5.6 degrees) and western: its azimuth is held between 150 and 212 degrees (from +x
  towards +z; roughly the sunset range at about 40 degrees north), and inside that range it sits
  behind and to one side of the site's opening view so the sun is in the frame and one wall of a
  structure catches the light.
- **Ghost stone.** Three layers back to front: far walls (a dim, darker backdrop so rooms read
  against them), then rooms and known solids, then the near faces (almost clear head-on, bright at
  grazing angles and along the courses). The foot is more opaque, so the site stands against the
  sky; the floor is drawn as a dim plan with a survey grid. `title` draws the same stone solid.
  Sand is lit through the glass under a ghost, so its floor is not a black slab.
- **Pads and telescopes are drawn over everything** (a second render pass with the depth buffer
  cleared) and are enlarged when they would be smaller than about 30 to 45 pixels: a 1 m telescope
  in a 230 m pyramid is a few pixels at the opening view. The contract says the planes are "the
  size of the spec"; they are, whenever the camera is near enough, and otherwise drawn larger. Said
  here and in the report; not said on screen.
- **Muon streaks are an illustration.** Directions follow cos^2 of the zenith angle (cos zenith is
  U^(1/3)); where a streak stops is drawn from a made-up range distribution against the
  `known` bodies (`raySegments` and `MATERIALS` densities), so more rock stops more of them. The
  rate, speed and ranges are chosen to be seen and are not the physics model. Streaks bound for a
  telescope come in through directions it accepts.
- **`SceneStats.frameMs`** is the smoothed gap between animation frames, which a smoke test can
  read, not the cost of drawing one (`dev.benchmark` gives that). It is 6 ms on this 165 Hz
  display, because the browser asks for frames that often.
- **Idle.** Play mode with nothing happening draws a light drizzle at about 30 frames a second;
  after 45 s untouched it stops and draws nothing until touched. Title mode and exposing draw
  about 60 a second; camera movement, flights and the reveal draw every frame. A hidden tab draws
  nothing. If frames take over 27 ms for four seconds the pixel ratio is lowered, never below 1.
- **Reduced motion** (the media query): no title orbit, no falling streaks except a few while
  exposing or in title mode, flights and the reveal finish at once.
- **Stand-back distance.** `SiteDef.view.distance` is taken as the design for a wide window; the
  camera stands further off (measured from the outline of the host, to the clear part of the window
  that `setInsets` leaves) so the whole site fits on a phone or beside two panels. Zooming is on
  top of that.
- **The camp** (two tents, crates, a lamp) is scenery for scale, placed beside the opening view
  clear of the bodies and pads. It is not in any `SiteDef` and is not a claim about any real site.
- **Ground below zero.** No current site has anything below ground; the scene supports it anyway
  (an opening in the sand with strata walls, the structure's floor opens over it, rooms below are
  hidden by the sand and seen through the opening). Checked with the dev page's cellar site only.
- **Fat lines** (outlines, markers) come from three's `LineSegments2`, so their width is in pixels
  and holds at any scale.
- **Gotchas found (observed).** (1) `pow(x, y)` with a negative `x` is NaN on this GPU path; MSAA
  can carry a varying just outside 0..1, so every `pow` base is clamped, and a single NaN pixel
  turned the whole frame black through the bloom. A guard pass before the bloom now drops NaN and
  infinity. (2) A mesh pinched to a point (a roughened dome's pole) has a zero normal; shaders
  never `normalize` a possibly-zero vector. (3) Faces lying exactly on the sand z-fight with it;
  downward faces are lifted by 0.12 percent of the site scale.
- **What is weak.** No phone or tablet was tried; the scene is only seen at 1920x1080, 2560x1440
  and a 390x844 emulation. The title and play views of the cone and the mine are less striking
  than the pyramid's (natural shapes read as smooth lumps or glass domes; the roughening is
  procedural and inward only). The reconstruction raymarch ignores the dunes (a ridge in front
  does not hide it). Sound-to-picture timing of `muon-hit` was not tested with the real audio.
