---
id: T17
title: Smoke test and capture scripts
status: done
milestone: first-version
owner: claude-opus (took over from the first builder, 2026-12-04)
owns:
  - scripts/smoke.mjs
  - scripts/smoke/
  - scripts/serve.mjs
  - scripts/shot.mjs
  - scripts/clip.mjs
depends: [T00, T14]
updated: 2026-12-05
---

# T17 Smoke test and capture scripts

## Goal

`npm run smoke`: prove the built site works the way a visitor meets it (architecture §10), and
keep proving it as build-out plans add features. Plus the scripts that take screenshots and
clips for review and for the README.

## State

The scaffold's `scripts/smoke.mjs` (0.1) and `scripts/serve.mjs` exist and pass: they serve
`dist/` under `/ergosphere/`, boot the page in GPU Chromium at a desktop and a phone size and
check the hook, WebGL2, sideways overflow, outside requests and page errors. This plan replaces
the body of the smoke test once the shell (T14) is in. It can be written against the hook
contract before then.

## Approach

All through the real page and `window.ergosphere` (`ErgosphereHook` in the contracts; ask T00
for additions). One ASCII line per check, `smoke: PASS` or `FAIL`, exit code.

First-version checks, desktop size (1440 by 900):

1. Boots under the subfolder; no request leaves it; no page error (kept from 0.1).
2. Shader self-tests (T02, T03 through T01's harness): GLSL against the Float64 reference,
   worst relative error printed and bounded.
3. Loads Sagittarius A* from the catalog by clicking it. Captures a frame at a fixed size with
   the disk off: the shadow's diameter is `2 sqrt(27) M` at spin 0 within 2 percent (set spin
   through the editor's field, not the hook).
4. Disk on, camera at 80 degrees inclination: the approaching side is brighter than the
   receding side by at least the factor the reference predicts minus a margin; the image is
   not black, not saturated, and has no NaN texels (the pipeline exposes a count).
5. The sky: with no hole in view, the brightest texel sits at Sirius's projected position.
6. Loads the intruder scenario, runs to a set simulation time at high warp: energy conserved to
   1e-8, at least one planet's semi-major axis changed, the achieved warp reported, no body at
   NaN.
7. Editor: change a planet's mass by typing a value with a unit; the snapshot shows it; undo
   restores it.
8. Share link: copy, open in a new page, the scene is the same.
9. Every control in every open panel has an accessible name.
10. Frame time at the desktop tier: median under 16.7 ms over 300 frames with the hole filling
    a third of the screen (printed; asserted with a wide margin, since the machine may be busy).

Phone size (412 by 915, touch): boots at the `phone` tier, loads a hole, a one-finger drag
orbits and a pinch zooms (synthesised pointer events), a panel opens as a sheet, nothing
overflows, no page error.

Then once on the software renderer (`--use-angle=swiftshader`): the page boots and either
draws at the lowest tier or shows its plain explanation; it must not hang or throw.

Each build-out plan adds its checks in a section of its own in this file and in the script,
through a revision of this plan (the plan's builder writes the check; this plan's owner merges
it): the ship's clock, a throw, a disruption with fallback, a merger with a chirp and remnant
values, the wave displays, sound starting on a gesture, every tour step, every mission's
goal being reachable.

**Capture scripts**: `shot.mjs` (`--url`, `--out`, `--size`, `--wait`) and `clip.mjs` (frames
to a GIF through the ffmpeg that Playwright installs, or a WebM), both driving the built site
in GPU Chromium. Output goes to `shots/` (not tracked) unless told otherwise.

## Checks

- `npm run build && npm run smoke` passes on the development machine, three runs in a row.
- Breaking a physics constant on purpose (the factor 27, the Doppler sign) makes the smoke test
  fail at the named check; restore it afterwards. Record that this was tried.
- The script leaves no server or browser running, also when a check throws.

## As built (2026-12-04)

Where this differs from the Approach above, this section is right.

- `scripts/smoke.mjs` (1.0) opens the windows (desktop and phone on the GPU, then the software
  renderer), runs the boot and closing checks itself, and runs every file in
  `scripts/smoke/checks/` whose name starts with two digits, in name order. A check exports
  `{ id, where, needs, run(t) }`; `needs` are feature ids from the page's `features` probe, and a
  check whose feature is absent prints `skip` and why. `--list`, `--only a,b`, `--port`,
  `ERGOSPHERE_DIST` (another build folder). A failed picture is kept in `shots/smoke/`.
- `scripts/smoke/harness.mjs` (launch, open and watch a page, the hook in short, panels, the
  editor, the time bar, touch), `image.mjs` (capture, dark-region size, brightness, PNG writer),
  `geometry.mjs` (quaternions, a camera pose at a given angle from a spin axis). Nothing imports
  from `src/`: a check must not pass because the app and its test share a mistake.
- Checks: `10-selftest` (every GPU self-test passes; kerr, disk, sph, scenedepth, hdrsafe and
  tonemap required), `20-shadow`, `30-disk`, `40-dynamics` (the intruder), `50-editor`,
  `60-share`, `70-controls`, `80-frametime`, `85-touch` (phone), and the build-out checks
  `90-merger` (T25), `91-ship` (T19; its fall merged from T19's draft), `92-throw` (T20),
  `93-fluid` (T22/T23; skipped until the page has `sph`).
- `scripts/shot.mjs` (screenshot, or `--picture` for the frame alone) and `scripts/clip.mjs`
  (WebM through Playwright's recorder; no GIF), both serving `dist/` on their own port (default
  5293) and closing everything in `finally`.
- Not done: plan item 5 (the brightest texel at Sirius's position). Nothing asserts it yet.

Measured on 2026-12-04, development machine, `npm run build && npm run smoke`: shadow
10.3627 M against 10.3923 (-0.29 percent, T04's figure to four digits); disk approaching over
receding 5.61, 3.96 and 3.29 at 8, 12 and 17 M; intruder 3.83 years in 6 s at warp 2e7, energy
drift 7.4e-13; GW150914 merged in 5.3 s at warp 0.2 into 63.04 solar masses, spin 0.683, 3.16
radiated; ship clock 38.2 percent against 0.3826 (Bardeen, Press and Teukolsky), horizon reached in
3.8 s and the ride ended with no bad texel; frame time
median 6.1 ms; boot 4.5 to 6.8 s cold, 2.2 to 3.2 s for the phone and the share page; the whole
run 61 to 81 s (84 checks pass, the fluid's skipped).

## Progress

- [x] `serve.mjs`
- [x] Boot checks at both sizes (0.1)
- [x] Hook-driven first-version checks (not the sky's Sirius check)
- [x] Software-renderer run
- [x] `shot.mjs`, `clip.mjs`
- [x] Deliberate-break trial recorded

## Rev 2 (2026-12-05): the build-out checks

- `serve.mjs` serves `.webmanifest` as `application/manifest+json` (T31).
- `93-fluid` needs `tde` and `gas` (it needed `sph`, which nothing registers, so it always
  skipped); checks the fluid's self-test rows, then plays `tde-star-torn-apart`: disrupted, live
  gas, GPU substeps rising, the gas layer drawing, no bad texel, swallowed and lost mass within the
  star's.
- `80-frametime` times the frames the app drew (the hook's `loop` probe) and asserts they advance;
  the browser's own animation frames went on with the renderer stopped.
- `60-share` sets a camera, the observer, view settings and a planet's radius, then compares the
  whole normalized scene, value by value.
- `85-touch` chooses Fly and pushes the stick (the camera moves), then aboard `ship-low-orbit`
  presses Prograde (the worker's engine goes to thrust) and Engines off.
- New `94-tour` (one stop beyond the first: no page error, lit picture, a scene) and
  `95-missions` ("Swallowed whole" set by keyboard to about 1.6e8 solar masses, played to
  "Mission complete").

## Rev 3 (2026-12-05): serve a named folder, and the capture check (polish unit)

- `serve.mjs` 1.3: `node scripts/serve.mjs [port] [folder]`, in either order (a whole number is
  the port); the folder argument wins over `ERGOSPHERE_DIST`, which still works; a relative
  folder is taken from `Ergosphere/`; a folder that does not exist stops it with a sentence.
  `serveArgs(args, env)` is exported.
- `scripts/smoke/checks/96-capture.mjs` (T32's proposal): in a window of its own with downloads
  allowed, a 4K photo of TON 618 (file name `ergosphere-ton-618-t+...-3840xH.png`, the PNG
  decoded to that size, mean brightest channel within 15 percent of the canvas's), then a 3 s
  clip of GW150914 (a `.webm` of more than 100 kB that a `<video>` reads as longer than 2.5 s).
  Skipped without the `capture` panel.
- Run (2026-12-05, `npm run build -- --outDir shots/polish/dist`, then
  `ERGOSPHERE_DIST=shots/polish/dist` and port 5322): smoke PASS, 139 passed, 0 failed, 116.9 s.
  Capture: 3840 x 2400 PNG, 1.55 MB, 6.0 s; brightness 16.1 against the canvas's 16.7 (ratio
  0.961); clip 1,057 kB WebM, 2.90 s, 1440 x 900. `serve.mjs shots/polish/dist 5322` answered
  200; a missing folder exits 1 with its sentence. `npm run check:task -- T17`: PASS.
## Decision log

- 2026-12-04. The smoke test measures physics in the picture (the shadow's size, the bright
  side), not only that something is drawn: a wrong sign still draws a pretty disk.
- 2026-12-04. `scripts/smoke/` added to `owns`: the per-feature checks live there, one file each,
  so a build-out plan's check is a new file and not an edit of a shared list.
- 2026-12-04. Shadow tolerance 1 percent, not the Approach's 2: the camera's own offset is 0.29
  percent (T04, matched by its Float64 tracer), and the area of a 190-pixel disc is good to
  about 0.2 percent; 1 percent still lets through no error worth the name. The edge is taken
  halfway between the shadow's middle and the background, because bloom lifts the rim above any
  fixed "black" level (a level of 8 measured 5.78 M).
- 2026-12-04. The disk check compares small boxes on the middle row either side of the hole, with
  bloom and the disk pattern off and the exposure 2.4 stops down (through the settings dialog),
  after 90 frames for the automatic exposure: with 4 frames or the exposure untouched the bright
  side clips and the ratio shrinks to about 1.5. Which side approaches is worked out from the
  spin and the camera axes, not assumed. Bound 2, measured 3.3 to 5.6.
- 2026-12-04. Energy bound 1e-8 as the Approach says; the intruder drifted 7.4e-13 in 3.8 years.
  The semi-major axis "changed" is printed and only asserted to be non-zero: the planets'
  osculating elements move under each other's pull anyway.
- 2026-12-04. Frame time fails only above a 50 ms median (target 16.7 printed): the gate's machine
  may be busy, and headless Chromium paces frames its own way.
- 2026-12-04. Deliberate breaks, made in a copy of `dist/` (shots/, not the source, which other
  agents are editing): the Doppler sign in `diskRedshift` flipped made `disk` fail (0.18, 0.25,
  0.30) and the disk self-test fail; the Kerr-Schild `H` scaled by 1.1 made `shadow` fail
  (10.6354 M, +2.34 percent) and the kerr self-test fail. The literal 27 in `lensDoomed` changed
  to 25 did **not** move the shadow: it is a cubic discriminant in an early-out test, not the
  shadow's size, and a wrong value there only makes rays march further.
- 2026-12-04. A check that gestures on the picture first closes every open panel (any button
  named "Close ...") and declines an offered tour (`clearPicture` in the harness): after the
  merger check the Waves panel covers the bottom of the picture, and the throw's drag landed in
  it. Panels are found by their names, so a new one needs no change here.
- 2026-12-04. T19's draft ship check (`shots/t19-smoke-check-ship.mjs`) is merged into
  `91-ship.mjs`: the fall through the horizon to the end of the ride, sped up three presses so it
  takes about 4 s to the horizon.
- 2026-12-04. The smoke test serves a copy of `dist/` taken when it starts (a temporary folder,
  removed at the end): once, another agent's rebuild during a run replaced the hashed files and
  a lazily loaded chunk answered 404 to a page that had booted from the old ones.
- 2026-12-04. A page that answers 404 (no build) fails at once instead of after the boot timeout;
  a control that is not there fails after 10 s, not Playwright's 30.
- 2026-12-05 (Rev 2). The missions check plays "Swallowed whole": its warp makes the fall about 20 wall seconds; the orbit missions take minutes.
- 2026-12-05 (Rev 2). The tour check enters one stop beyond the first, as the integration brief asked; T29's own script walks them all.
- 2026-12-05 (Rev 3). `serve.mjs` takes the folder as an argument too, in either order with the port, because two agents passed one expecting it to be served; a folder argument wins over `ERGOSPHERE_DIST` and a missing folder is an error, not a server of 404s.
- 2026-12-05 (Rev 3). `96-capture` opens its own window with downloads allowed and reads the files the browser saved, so it tests what a visitor gets; its PNG reader is written in the check, not imported from src/, as image.mjs does.
