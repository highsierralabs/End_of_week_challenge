---
id: T04
title: The 3D scene
status: done
owns:
  - src/render/
  - dev/
  - tests/render/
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

## Follow-up 5 (2026-12-06, weaker machines)
Measured in headless Chromium on the RTX 4070 SUPER box: the GPU as it is, the GPU with the page's CPU
throttled 4 and 6 times (CDP `Emulation.setCPUThrottlingRate`), and a software renderer
(`--use-gl=angle --use-angle=swiftshader`), at 1920x1080, 1366x768 and a phone (390x844, device pixel ratio
3). Scripts and raw numbers: `shots/aq/` (`measure.mjs`, `levers.mjs`, `govrun.mjs`, `swplay.mjs`, `cold.mjs`,
`abbench.mjs`, `pixeldiff.mjs`, results in `shots/aq/results/`). The level is level 1 with a telescope, 21 days
counted and the 3D picture shown. Frame cost is `dev.benchmark` (GPU waited on after each frame).
- **Before, what is slow.** GPU: 3.2 ms (A/B, 4 alternating launches, 1080p, picture shown); frame gaps stay at
  the display's 6.1 ms with the CPU throttled 4 or 6 times (benchmark 6 to 15 ms, still far under a frame at
  60 Hz). Software, 1080p: **1339 ms a frame on the title, 1373 with the picture (0.7 to 0.9 frames a second)**,
  1366x768 756 to 816 ms, the phone's low build (585x1266 pixels) 91 to 101 ms. Opening level 1 held the page
  2.0 s (1.2 s at 768) and a week of counting took 10 s (the page is busy drawing). A click on a pad ring in
  the 3D view was missed (the camera had not moved yet). What costs, one thing at a time (software, 1080p,
  picture shown, ms a frame; base 1042 to 1062): **4-sample multisampling 527 without it (half the frame)**;
  with it off and the buffers 8 bits a channel 396; bloom at half size 952, quarter 933, none 914; the
  picture's march at half the steps 1001; sand without ripples 927; 3 shadow taps 1012; muon streaks at a third
  1053 (nothing); render scale .85 798, .7 633, .55 440. Taking each part of the scene out in turn, only the sand
  (about 400 ms) moved the frame: the rest (about 900 ms) is the film (buffers, multisampling, bloom, final
  pass), which is why scale and multisampling lead the ladder.
- **Adaptive quality.** `src/render/governor.ts` (pure, an injectable clock), `src/render/quality.ts` (the
  ladder), applied by `scene.ts`. `createScene(canvas, { quality, adapt, phone })`: `adapt` is `'top'` (the
  default: the picture as it was, no governor), `'auto'` (the governor) or `'floor'` (the cheapest level, fixed);
  `phone` starts `'auto'` one level down. The page's `?quality=high|low|auto` maps to them
  (`src/app/env.ts`, `readSceneQuality`): high = the high build at level 0 fixed; low = the low build at the last
  level fixed; auto (the default) = the build from the device as before, governor on. The level is
  `scene.stats().level` and `scene.quality()` (`DevSceneApi` only; the frozen contract is untouched): level,
  its name, adapt mode, film, pixel ratio, the governor's smoothed ms, change and failure counts.
  - **What is fed to it.** The time a draw cost, taken as the gap between the animation frame that drew and the
    next one (JavaScript, driver, a slow GPU's back-pressure; never under one refresh). A gap after no draw (idle
    sleep, a frame skipped to hold the rate down) is not given. Not counted: a hidden tab, the wake from the idle
    sleep, a resize or a new pixel ratio (`hold()`, the next 4 frames or 600 ms), a new site or a mode change (2 s),
    the first 2.5 s after start, a frame over 6 s (a stall). A resize or a new screen also makes the governor
    forget which levels failed.
  - **Thresholds.** A verdict is the mean of the last 1.5 s of frames with the worst tenth left out (the median
    under 6 frames); it needs 3 frames over 1.35 s or 2 frames each over 104 ms. Smoothed over **26 ms** (under
    about 38 frames a second) is slow; at or under **19 ms** is healthy. A slow verdict steps down after **two in
    a row** (a screen opening is a second of slow frames), or at once when it is over 208 ms (a software
    renderer); one level when under 52 ms, else as many as the cost table says bring it under 21 ms (cost per
    level, software 1080p: 1, .91, .44, .28, .16, .11). Two steps down in a row that each bought under 8 percent
    are taken back and no more are taken until the frames get a quarter slower (a display held at 30 Hz, a busy
    machine). Healthy for **10 s** at a level: try one up; its first window is a probation: slow again and it goes
    back, and that level waits twice as long (10, 20, 40 ... up to 240 s); a level that turns slow later counts
    the same. So changes get rarer and never cycle; 26 unit tests (`tests/render/governor.test.ts`), among them a borderline machine for ten
    minutes (at most two changes), a failing level (waits double), a 30 Hz display, hidden and idle.
  - **The ladder** (level: what changes; each also on the low build, whose own saving stays underneath):
    0 full, as it was; 1 bloom at half size, half the steps in the 3D picture; 2 no multisampling (the biggest
    saving; edges lose smoothing, lines are unchanged); 3 render scale .85, sand without ripples and grain,
    8 shadow taps; 4 scale .7, bloom a quarter, 8-bit buffers (sun and glows clip at white), 6 taps; 5 scale .55,
    half the muon streaks, 3 taps. The scale is a share of the device ratio and never below half a pixel per CSS
    pixel; the canvas is drawn again at once after a change so it is never shown empty. Software 1080p, ms a
    frame by level: 1028, 937, 455, 285, 168, 117. Looked at (`shots/aq/img/lvl*`): desktop 0, 2 and 5
    (title and picture) and phone 3 and 5; the desktop levels 1, 3 and 4 were shot but not each read. Level 2 is the
    same picture to the eye; 5 is soft, the sand plain and the lines stair-step at the edges, and the **pad name tags
    (drawn in the canvas) are blurred**, still readable; the phone at 3 is already a little coarse.
  - **Top level unchanged.** Same frame, the level with the 3D picture, before against after: 118 of 2.07 million
    pixels differ by more than 2/255 (largest 23); the same build twice 0.7 s apart differs in 430 to 580 (largest
    145: twinkling stars and the pulse). Frame cost 3.16 ms before, 2.61 after (median of 4 alternating launches):
    the first of the two film buffers is no longer multisampled (it only holds full-screen passes, so it changes
    no pixel).
- **After.** GPU, all nine GPU configurations: frame gaps and frames a second as before (title 55, idle play 45,
  counting 140 to 155, picture 27); level 0 held throughout (the phone starts at 1 and is back at 0 within
  about 20 s); the CPU throttled 6 times: the governor stays at 0 (frames stay at 6.1 ms) and, earlier in
  development, a 1.5 s stretch of 74-ms frames while a level opened sent it from 0 to 5: hence the two-window rule
  and the holds. Software: the governor goes 0 to 5 about 9 s after load at 1080p (2.5 s start hold, a 2 s hold
  at the first site, two 1.3 s frames) and stays: **1080p 96 to 116 ms a frame (8 to 10 a second), 1366x768 63 to
  89 ms (10 to 14), the phone 33 to 43 ms (22 to 27)**; with real clicks (`shots/aq/swplay.mjs`, 1080p): Campaign
  opens in 245 ms, level 1 in 264 ms (was 2.2 s and 4.0 s), a click on the pad ring places the telescope, a week
  counts in 2.1 s (10.2 s), the 3D picture builds in 0.7 s, no console error. Hidden tab and idle sleep:
  nothing drawn, the governor did not move (`shots/aq/idlehidden.mjs`). Cold start (5 fresh profiles each):
  median ready 959 ms before and after, `createScene` 734 and 737 ms. `npm run smoke` on this copy
  (`MUONHUNT_DIST=shots/aq/dist`): PASS, 94 s.
- **A device with no half-float framebuffer** (review item): `src/render/film.ts` builds a framebuffer of the real
  format and sample count and asks it (`checkFramebufferStatus` and `getError`) before anything is built:
  half floats with 4, 2, 0 samples, then 8 bits a channel with 4, 2, 0, then `SceneInitError` (the plain page).
  The sand bake uses the same probe for float and half targets (CPU bake otherwise). The cheap film is also the
  ladder's lever at levels 4 and 5. Tried in Chromium by making the browser report the buffers incomplete
  (`shots/aq/filmfault.mjs`): no multisampled half floats gave half/0 samples, no half floats gave 8 bits with 4
  samples (the picture draws, the sun clips), nothing gave the plain page. Not seen on a real device that lacks it.
- **Context restore** (review item): the camera pose (goal and home), the return pose and the opened bodies are
  kept at loss and put back after the rebuild, with no sweep and no camera move; animation starts only when the
  tab is visible and the context exists. Checked with `WEBGL_lose_context` (`shots/aq/ctxloss.mjs`): the room
  stayed open and its screen position moved 0.06 px.
- **Claim drag** (review item): the method (plane or screen) is chosen at pointer-down, changes only when the other
  is the only one that works (with hysteresis, 0.12 to stay and 0.16 to return) and re-anchors on the marker and
  the pointer as it goes, so it never jumps (`tests/render/claim.test.ts`, including the reported 800x600 case).
  The dashed drop line's distances are made once (they are in the geometry's units, so scaling does not change them).
- **Programs** (review item): the `usedTimes` pin is gone. The materials of the warm-up and of the sites built by
  `prepare` are kept undisposed for the life of the scene and let go by `dispose`, so a shader material made later
  finds its program. Programs after a whole level (open, telescope, count, 3D picture, marker, dig, reveal): 47 at
  the start and 47 at the end (it was 47 to 50, three linked again); worst frame gaps 212 to 224 ms in both (the
  interface, as in follow-up 4).
- **`smoothstep` domains** (review item): `sky.ts` uses `1.0 - smoothstep(-0.15, 0.0, d.y)`; the slice contour in
  `recon.ts`, the pit edge in `ground.ts` and `edgeLine` in `structure.ts` have a transition of at least 1e-4.
- **Pads close together** (QA item): pads within 3 m (queen and queen-north, 1.9 m) are drawn with rings about as
  wide as half the screen gap to the nearest of them (4 to 8.5 px, instead of 11.5), the ring the pointer will pick
  is drawn larger and on top, and the tags go to opposite sides (the pad on the left of the pair puts its tag on
  the left). A tag is a hit target of its own, only where it is drawn: a click on it picks its pad
  (`Picked.via = 'label'`), pointing at it lights it and hides the others so it does not move from under the
  pointer; elsewhere the rings are picked by nearest centre as before. Clicking each tag in the real app placed the
  right telescope (`shots/aq/padclick.mjs`); `tests/render/pads.test.ts`. At the default view the two rings are 8
  px apart on the screen: the tags, not the rings, are the way to tell them apart.
- **Not done / weak.** No real integrated GPU, phone or tablet was tried: the software renderer is a CPU-bound
  stand-in, and the cost table is its. The pad tags blur at the lowest scales. FXAA in place of multisampling was
  not tried. The governor reads the display's frame gaps, so a main thread busy with something else looks like a
  slow picture (the two-window rule and the holds are the defence); a tab throttled to 30 Hz is handled by the
  unhelpful-step rule, not by detecting the rate.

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
  nothing. (The old rule, "over 27 ms for four seconds lowers the pixel ratio, never below 1", is replaced by
  the governor of follow-up 5.)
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

## Review 5 (2026-12-06, an independent code review of the render side; six findings, all confirmed)
Scratch scripts and raw output: `shots/rg/` (`ctx2.mjs` the browser checks, `cold.mjs`, `abbench.mjs`, `governor_old.ts` the
governor as it was, kept to show the new tests fail on it). The browser checks ran on a copy of the build
(`npx vite build --outDir shots/rg/dist`) against the follow-up 5 build in `shots/aq/dist` as "before".
- **1. The latest step down is judged, at the floor too** (`governor.ts`). The floor check no longer returns before
  the run is judged: after any step down the next slow window says whether that step helped. A step that helped
  (bought 8 percent or more) moves the level a rollback returns to up to the level it landed on; two in a row that did
  not go back there. A step is judged once (`pending`), so a machine that stays slow at the floor after a step that
  helped is not rolled back by the windows that follow. Checked by test: a steady 30 Hz feed from level 3 is
  3, 4, 5, 3 (was 3, 4, 5 and stuck); 45 ms then 34 ms whatever the level is 1, 2, 3, 1 (was 1, 2, 3, 0); 50, 40, 33,
  33... is 1, 2, 3, 4, 2.
- **2. The wait before a step up is healthy time that was sampled, and a level that keeps failing is let alone**
  (`governor.ts`; this changes the wording of follow-up 5: "healthy for 10 s at a level" is now "10 s of healthy frames,
  in a row, that were fed"). `since` is gone. `fine` counts the time the healthy verdicts cover (first frame to last,
  so a window of sparse frames in the quiet play mode still counts its whole 1.5 s) and is reset by a hold (a hidden
  tab, a resize, the wake from idle), by any verdict that is not healthy (slow or in the 19 to 26 ms dead band), by a
  level change and by `forget()`. Start at level 1 with 24 ms frames for 15 s, then 17 ms: the step up comes 10 to 14 s
  after the 17 ms frames begin (it was the first healthy verdict); a minute hidden then needs a fresh 10 s. "Held up
  for a while" (a level that turns slow later counts as a failure) now means 6 s of sampled time at the level (`atLevel`),
  not wall time, so hidden time does not count. At the cap: a probe that fails after a wait that had already reached
  `maxDwellMs` marks the level held (`stats().held`, new). A held level is tried again only when the healthy frame time
  (a running average, about 10 s) is 20 percent under what it was when the wait first ran out, or after `forget()`.
  With the defaults a level is tried six times (waits 10, 20, 40, 80, 160, 240 s) and then no more: 5000 s more of the same
  machine make no change. 19 new tests in `tests/render/governor.test.ts` (45 in all); 13 of the new ones fail on the old
  file (`shots/rg/governor_old.ts`, run with `shots/rg/vitest.old.config.ts`). **Weak:** on a 60 Hz display the healthy
  frame is 16.7 ms whatever the load, so no improvement ever shows and a held level waits for a workload change
  (a resize, a new site or mode); that is the intent, but it is a limit of reading frame gaps.
- **3. A new site or mode is a new workload** (`scene.ts`). `setSite` and `setMode` (when it changes the mode) call
  `governor.forget()` and then `hold(2000)`. `forget()` clears the failed probes, the held levels, the futile cutoff and
  the count of healthy time; `hold` has to come second, because `forget` ends a running hold. The rebuild after a context
  restore is the same job and does not forget (`restoring`). Test: the governor test "a site at 35 ms stays blocked
  without forget() and steps down with it" (the scene call sites themselves need WebGL and are not unit-tested). `boot.ts`
  needed no change, so `plans/T07-app.md` has no entry.
- **4. The preparation target has the film's type** (`scene.ts` `prepare`). The one-pixel target is half-float on a half
  film and 8-bit on a byte film, and follows the film if a restore changes it. Checked with the browser reporting
  half-float framebuffers incomplete (so the film is 8 bits) and every texture allocation logged: one 1x1 RGBA16F
  allocation before, none after (`ctx2.mjs prepare`).
- **5. A context restore puts back what was last asked for** (`scene.ts`). The camera (goal and home), the return pose
  and the open stone are read when the context comes back, not when it was lost; at the loss only the animation stops and
  a flight or reveal in progress is finished, as when the tab is hidden. So a site, a mode, a `flyTo` or a `reveal` made
  during the outage is the latest word, an old site's camera cannot land on a new one (a snapshot that is taken at the
  restore always belongs to the site being rebuilt), and the stone is opened again whenever `asked.secrets` is set, not
  only if it was open at the loss. Checked in Chromium with `WEBGL_lose_context` (`ctx2.mjs site`, `reveal`): a site
  opened during the outage comes back with its opening view 0 px from where a plain site change puts it (140 px away before);
  a reveal made during the outage is open after the restore, 1 percent of pixels unlike a plain reveal and 40 unlike
  the closed stone (before: the other way round), and its promise resolves. Not a unit test: the logic lives in
  `createScene`, which needs a context.
- **6. The probe builds the scene's real target, and runs again at a restore** (`film.ts`, `post.ts`, `scene.ts`).
  `canRender(gl, format, samples, depth)` attaches the 24-bit depth renderbuffer three gives every target (with as many
  samples as the colour, as three's multisampled framebuffer has); `chooseFilm` probes the plain target the multisampled one
  is resolved into with its depth too. The sand bake's colour-only probes are unchanged (its targets have no depth). On
  `webglcontextrestored` the scene probes again before it rebuilds: a different result goes to a new `post.setFilm`
  (type and samples change, the buffers are made again at their next use) and the governor forgets; no film at all stops
  the animation, logs one error and waits for the next restore. 6 new tests in `tests/render/film.test.ts`. In Chromium with
  the browser made to report framebuffers that have a depth buffer and a multisampled colour buffer incomplete: the film at
  start is half floats with 0 samples (it was 4: the colour-only probe could not see it); a restore under that fault gives
  half/0, under "no half floats" 8 bits with 4 samples, under "nothing" a stopped scene (the canvas is left blank, console
  error). **Not done / weak:** the app is not told when the scene stops after a restore (the frozen `SceneEvent` has no
  such event, and a failure at start is the only path to the plain page); `WEBGL_multisampled_render_to_texture`, which
  three uses instead of renderbuffers on devices that have it, is not what the probe builds; the sand bake's float/half
  `caps` are not probed again at a restore; no real device that lacks any of this was tried, only a browser made to say so.
- **Checks.** `npm run check:task -- T04` and `-- T07` pass; `npm run check` passes (69 files, 1343 tests); `npm run smoke` on
  the copy (`MUONHUNT_DIST=shots/rg/dist`) passes in 94 s. Cold start, 5 fresh profiles each, two runs: median `ready` 954 and
  921 ms (range 917 to 978), `createScene` 730 and 740 ms, 47 programs at the start and 47 after a whole level. Steady frame
  cost, 4 alternating launches at 1080p with the 3D picture shown: 3.02 and 2.72 ms before against 3.10 and 2.64 ms after
  (medians of two sessions; the machine's own drift between the sessions is larger than the difference).
