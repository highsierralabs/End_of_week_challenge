---
id: T09
title: Smoke test, serving and captures
status: done
owns:
  - scripts/smoke.mjs
  - scripts/serve.mjs
  - scripts/shot.mjs
  - scripts/clip.mjs
  - scripts/drive.mjs
  - scripts/xbrowser.mjs
depends: [T07]
---
## Goal
architecture.md section 9, last bullet: the production build in GPU Chromium served from
`/muon-hunt/`, plus the screenshot and clip scripts used for the README.

## Approach
`scripts/serve.mjs` (a tiny static server under `/muon-hunt/`, exported `startServer`);
`scripts/smoke.mjs` runs the checks and prints one line each and `smoke: PASS|FAIL`;
deterministic, no wall-clock assertion without a wide margin; Chromium with GPU flags like the
other builds (`--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`, headless new).

## Done when
`npm run build && npm run smoke` passes on this machine.

## Progress
- 2026-12-05 Written: `serve.mjs`, `smoke.mjs`, `shot.mjs`, `clip.mjs`, and `drive.mjs` (what the
  three share: launching, a page that collects every problem, the steps of level 1, the 3D picture
  as the scene reads it, a "fresh level" test; added to `owns` above). `npm run check:task -- T09`
  lints them.
- 2026-12-05 **PASS**: `npm run build && npm run smoke`, three runs in a row, 80 checks, 63.6, 64.4
  and 63.7 s, the same counts every time (2,749,299 muons and +30.7 sigma on level 1 after a week).
  An earlier run was blocked on the level 1 3D picture (plan T02); after its rebuild the check was
  changed as the orchestrator asked: with one telescope the picture is a streak (its strongest voxel
  1.5 m from the line from the telescope through the room, limit 3 m; 1,027 voxels bright enough to
  show; no spot offered), and a new level 3 check (telescopes on the queen and gallery pads) wants
  a spot within 4 m of the chamber (observed 0.2 m after 14 days).
- 2026-12-05 (visitor-QA round) **PASS**, 115 checks, about 76 s. New sections: **routes** (the title has
  no hash; the campaign is #campaign and a level #level=<id>, one history entry each; the Expeditions
  button goes up without adding an entry; Back from a level is the campaign and from the campaign the
  title; Forward walks down again to a fresh level; the daily hunt is #daily and Back from it is the
  campaign), **deep links** (a reload at a level stays on it; Back goes to the campaign and the title),
  **lab addresses** (the lab is #lab/block and leaving clears the hash, a reload after leaving is the
  title; a share link opens its lab and keeps its address; Back from it is the title with the hash cleared;
  leaving it by its Title button does not bring it back on reload; a made-up and a truncated link land on
  the title with "That link could not be opened" and a clean address), **daily** (Los Angeles, 20:44 on 5
  December, which is already 6 December in UTC, with the page's clock fixed: the date is 2026-12-05, the
  hunt is daily-2026-12-05 and says "Daily hunt: 5 Dec", no ISO date on screen), **camera and focus**
  (zooming and turning by hand moves a point 144 px; Try again brings it back to 0.0 px; the 3D view is a
  Tab stop in play, not while How it works is open, and again after), **scene fails** (the stage canvas
  refuses WebGL while a probe canvas does not: the plain page with the scene's own sentence, no menu, the
  detail collapsed, no other error), and the **cold start** (the first page of the fresh browser must be
  ready within 8 s and its loading screen gone 3 s after; the `mh:*` marks are printed). Adapted to the
  rest of the build: the tour's Escape now returns the visitor to the title they started it from (its last
  button still opens level 1), the Sound button is one "Sound" with a pressed state, level 1's confidence
  meter is 'after' (the check follows the level's own `meter`). The camera check was mutation-checked:
  with the camera reset disabled it fails at 143.8 px. `--only=name,name` runs just those sections.
- 2026-12-05 (review-fix round) **PASS**, 146 checks, about 92 s. Added: bare `#lab=` and `#challenge=` links
  get the "could not be opened" line and a clean address; **site changes** (after the scene has prepared the
  other sites, entering each of the five sites holds the main thread under 300 ms; observed 1 to 3 ms); the
  cold-start guard tightened to ready within 3 s (observed 0.9 s) and the loading screen gone 1.5 s later,
  with the marks printed. A typed deep address followed by a reload now has the campaign below the level
  (the **deep links** section covers it).
- Checks (desktop 1920 x 1080): boot with no page error, console error, failed request or request
  outside the folder; the renderer string (observed: ANGLE, NVIDIA GeForce RTX 4070 SUPER,
  Direct3D11) is not a software one; the worker engine; the title (wordmark, menu, not a blank
  PNG, 55 frames a second); campaign to level 1 by clicking; a click on the pad ring in the 3D view
  places the telescope on the first allowed pad; the 1 week button counts (day 7, 2.7 million
  muons) while the scene draws 200+ frames; the Excess picture's strongest region is within 8
  degrees of the room (observed 0.8) and the radiograph canvas is not blank; the 3D picture has
  visible voxels and is a streak along the line to the room, with no spot; dragging the marker in
  the 3D view moves the claim; the confidence meter reads above 4 sigma on the room; Dig is right
  with at least 2 stars; the stone opened (reveal ran and finished); the dig sounds were asked for; a
  frame costs under 60 ms (observed 5 ms); Next expedition opens level 2.
  Then: level 3 with two telescopes (a spot near the chamber); the guided tour (the Tour button
  opens "1 of 11"; the arrow key steps to stop 6, where the real game has a telescope and counts;
  Escape closes it and leaves a fresh level 1 with the saved progress and storage unchanged; the
  whole tour with ten presses of Next ends on "Play level 1", whose button closes it and leaves the
  same fresh level and the same storage); a lab share link restored in a fresh browser context (site,
  room, telescope; the room arrives hidden), a changed address hash opening another lab in the same
  page, a hash that is not a lab link ignored; sound (no audio context before the first gesture,
  running after it, one click mutes, the mute survives a reload, with the browser's autoplay rule
  on); `validation.html` and `sky.html` load with no error and link back (skipped with a note if
  absent); no WebGL 2 (init script returning null from `getContext`): the plain page, its two links,
  the hook's reason; a blocked worker script: the same-thread engine counts and nothing alarming is
  said; a phone (390 x 844, touch, device scale 2): low quality, no sideways overflow on the title,
  the campaign list, level 1, the picture tab and the marker controls, a tap on the pad ring
  places a telescope, a tap counts a week, buttons at least 30 px; the server saw no request
  outside `/muon-hunt/` in the whole run; the run took under 180 s (observed about 64).
- Flaky: nothing seen in the three runs. The checks with real waits are the tour's (800 ms after each
  press of Next, 450 ms between arrow keys, 2.2 s at stop 6) and the pad click, which first waits
  for the camera to stop moving; counts are seeded, so the numbers do not move.
- `shot.mjs`: named states (title, campaign, level-start, placed, counting, picture, picture3d,
  claim, result, lab, phone-title, phone-level, phone), `shots/<state>.png`.
- `clip.mjs`: the lead clip, with a drawn pointer, real-time frames, GIF by ffmpeg with the first of
  a ladder of sizes that fits 4 MB. Two cuts, `--cut tour` (the default) and `--cut plain`. The tour
  cut was judged better by eye: the camera comes down from the stars to the block and in to the
  telescope, the radiograph forms from nothing to +30.7 sigma, the sight line and marker, and the stone
  opening on the room, all in the tour's own camera work, where the plain cut has a still camera. It
  clicks the tour's dots to the best stops and leaves out the dull stretches (the dark curtain, the
  start of the flights). Observed: 720 x 406, 6 fps, 3.74 MB, 10.6 s, recorded at 1280 x 720 so the
  interface is legible. The plain cut was 800 x 450, 8 fps, 3.69 MB, 15 s. A 1280-wide GIF of either
  is 10 to 25 MB whatever the palette: the camera moves and the muon rain changes nearly every pixel
  of every frame.

## Decision log
- `serve.mjs` copies `dist/` into `shots/.serve-*/muon-hunt/` first, so a build running at the same
  time (another agent's, say) cannot change what a test is looking at, and matches file names
  exactly (case sensitive, as Pages is). `close()` removes the copy. Request paths outside
  `/muon-hunt/` get a 404 and are listed in `outside`.
- Console warnings are collected and counted but do not fail a run (the GPU driver sometimes
  comments on a read-back); console errors, page errors, failed requests, HTTP 400 and up, and any
  request outside the folder do.
- Limits are wide on purpose: 20 s to boot, 15 frames a second, 60 ms a frame, 180 s in all.
  The off-axis limit (8 degrees: a 3 m room 18 m up is about 5 degrees across), the streak limit
  (3 m from the line) and the level 3 spot limit (4 m) are the brief's "right place" and "within a
  few metres".
- The test reads the room from the level in the store (it is a test) and counts in whole weeks
  until a peak shows, so it does not depend on one exact number of days when the level designer
  retunes. Counts are seeded by level id, so a run repeats. "The telescope's middle" for the streak
  is the origin of the strongest sight line (the engine's own, half way between the planes).
- "Strongest voxel" is read the way the scene reads it: the largest difference among voxels seen
  well (coverage above 0.15).
- The tour's storage check compares every localStorage key and the stars in the store before and
  after; the tour is allowed to change nothing.
- The GPU flags are `--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`; the autoplay override
  the dev pages use is not set, so the sound check sees the browser's real rule.
- `--keep` leaves the clip's frames in `shots/clip/frames/`.
- **Edit by the T05 owner (2026-12-05, plan T05 revision 3).** The `sound` section's first check said "no audio context
  exists before the first gesture". The context is now made when the page is idle, asleep, so the check reads
  "at most one context, and nothing started in it": a hook on `AudioScheduledSourceNode.prototype.start` counts the
  sources started before the first click (none may be). Headless Chromium lets that context be `running` before a
  gesture (its autoplay policy), so the state is not part of the check; the unlock flag in `createAudio` is what keeps
  it silent. The challenge section (T11) and `MUONHUNT_DIST` are unchanged.

## Cross-browser
Added 2026-12-06 by the cross-browser pass (visitors use Firefox and Safari; everything before was
Chromium on one GPU). Command: `npx vite build --outDir shots/xb/dist --emptyOutDir`, then
`node scripts/xbrowser.mjs --dist=shots/xb/dist [--only=chromium,firefox,webkit] [--quality=webkit:high]`.
It serves the build the way `smoke.mjs` does (`serve.mjs`, `/muon-hunt/`), and for each engine records the
renderer string, what WebGL 2 offers, console messages, page errors, failed requests and the time to
ready; plays level 1 (campaign, a telescope by clicking its ring and by its chip, a week, the radiograph
read through `window.__muonhunt`, Save picture as a real download, the 3D picture, mark and dig, result);
the camera (wheel, drag, edge of the window, Shift+Tab to the 3D view, arrow keys, the focus ring, Safari's
gesture events); sound; the tour's first stops; the lab, a share link opened in a fresh context, a changed
address hash, the Copy button with no clipboard and with one that refuses; routes (Back, Forward, reload,
bookmark); the daily hunt in another time zone; validation.html and sky.html; the plain page without WebGL 2,
a scene that will not start, a blocked worker, a browser with no module workers, a lost and restored
context; a phone-sized window by touch. It keeps PNGs in `shots/xb/<browser>-<name>.png` and compares each
with Chromium's as a 32 x 18 block average (a number for colour, bloom and layout differences; the eyes
decide the rest). It does not replace `smoke.mjs`, which stays Chromium-only and the gate.

### Environment (observed 2026-12-06)
Playwright 1.64.1 with Chromium 156 (GPU, RTX 4070 SUPER through ANGLE/D3D11), Firefox 157.0 (Windows, ANGLE
on D3D11; it reports its GPU as a GTX 980 "or similar", which this machine does not have; why was not looked into) and WebKit 27.2 (Playwright's build for Windows). All three were already installed.
All three hand out WebGL 2, and EXT_color_buffer_float is there in all three, so the scene is drawn with half
floats and 4 samples in each (Firefox has no EXT_color_buffer_half_float; it does not need it).

### Results
- `xbrowser.mjs` PASS in all three: Chromium 90 checks, Firefox 90, WebKit 88 (+1 warning: no Web Audio).
  `MUONHUNT_DIST=shots/xb/dist npm run smoke` PASS (94 s) with the changes below; `tsc`, `eslint .` and
  `vitest run` (1185 tests) clean.
- The pictures agree: the mean block difference from Chromium is 0.4 to 1.4 (of 255) for every screenshot of
  Firefox and 0.4 to 2.8 for WebKit; the layout is the same to a few pixels (system font metrics move a line
  of text by 2 to 4 px); the 3D scene (colour, bloom, glow, depth, the 3D picture's ray march) looks the same.
- Slower in Firefox: the scene is made in 1.6 s there against 0.7 s in Chromium (no
  KHR_parallel_shader_compile); ready in 2.2 s against 1.2 s, inside the smoke test's 3 s cold-start limit.

### Changes
- `src/render/scene.ts`: the renderer name is read from `RENDERER` first and the `WEBGL_debug_renderer_info`
  extension is asked for only when `RENDERER` says "WebKit WebGL" (Chromium, Safari), because Firefox logs a
  deprecation warning for the extension and gives the real name without it. Chromium's string is unchanged.
- `src/render/scene.ts`: `gesturestart` / `gesturechange` / `gestureend` on the canvas are cancelled, and
  `gesturechange` zooms the camera when no pointer is down. Safari on a Mac reports a trackpad pinch as these
  events (Chromium and Firefox send a wheel event with the control key, which the wheel handler already takes)
  and zooms the whole page unless they are cancelled. On iOS a pinch also fires them, but its two fingers are
  already tracked as pointers, so only the cancelling applies there. Tested with events of the same names
  (all three engines); a real trackpad is not available here.
- `src/ui/styles.css`, one block appended at the end ("cross-browser", each rule says who it is for):
  (1) `@supports not (height: 1dvh)`: the three `100dvh` max-heights again in `vh`; (2) `@supports
  (-webkit-touch-callout: none)` (iOS and iPadOS only): text inputs and selects 16 px, because iOS zooms the
  page when a field under 16 px takes focus and the share link is focused as it appears; (3) `touch-action:
  manipulation` on buttons, selects, summaries, labels, links, tabs and switches, so two quick taps are not a
  double-tap zoom on iOS (sliders keep `pan-y`); (4) `#stage` takes no text selection and no iOS callout on a
  long press. None of these changes a pixel in Chromium or Firefox (the block differences above were taken with
  them in) and by construction none does in desktop Safari. (2) to (4) cannot be seen here (no iOS); they are the
  usual remedies for known iOS behaviour (from memory, not verified) and are marked untested below.
- `scripts/xbrowser.mjs` (new), added to `owns`.

### What the proxy showed, and what it cannot
- **Playwright's WebKit for Windows shows a WebGL canvas blank after its drawing buffer changes size** (any
  window resize, and every step of the frame-time governor, which resizes). Reproduced with a 20-line page of
  its own (`gl.clear` in `requestAnimationFrame`, then `canvas.width = ...`: the screenshot is the page's
  background colour afterwards, whatever the context attributes, WebGL 1 or 2; only a CSS-only resize
  survives). The page's own `readPixels` and frame counter are fine; so it is the compositing or the
  screenshot path of that build, not this game, and says nothing about Safari. `xbrowser.mjs` holds WebKit at
  `?quality=high` (`--quality=webkit:high`) so that nothing resizes during its run; without it, WebKit's
  screenshots go blank as soon as the governor steps.
- That build also paces the full scene at a median of 25 to 29 ms between animation frames (a bare page: 16 ms;
  a clear-only WebGL page: 9 ms) although a frame costs 3 to 6 ms (the `benchmark` figure), so the governor
  steps down there (to level 4 within 6 s of a count starting in one run, and back at level 0 by the 10 s mark). In Chromium and
  Firefox it stayed at level 0 at 1600 x 900 in every run here.
- That build has **no Web Audio at all** (`AudioContext` and `webkitAudioContext` are undefined), and no
  `requestIdleCallback` or `OffscreenCanvas`. The game goes on silently (the Sound button still toggles,
  nothing is logged); the sound check records a warning and cannot test sound there. Safari's audio rules
  (resume inside a gesture, the `interrupted` state) are not covered. The 40 ms timer after the first gesture
  in `audio.ts` relies, as far as I remember, on WebKit carrying a gesture over to short timers; not verified.
- Not covered: real Safari on macOS or iOS (Metal, not ANGLE/D3D11; its WebGL extension set; its memory
  limits; Low Power Mode's 30 Hz timers; the toolbars that change the viewport; touch and `touch-action`
  details; double-tap zoom; the long-press callout; input zoom), Firefox on another GPU or OS, Firefox's
  strict tracking protection, an iPad. A drag let go outside the window cannot be driven (Playwright's
  Firefox sends nothing for a position outside the page), so it is tried to the window's edge only.
- The built bundle holds six class static blocks (three.js's maths classes; counted in `index-*.js`), so the
  oldest browsers that run it are, from memory, Safari 16.4, Firefox 93 and Chrome 94; an older Safari would
  get a syntax error and keep the loading splash,
  whose small print says to reload after 12 s. `index.html` is not this plan's file; recorded for the orchestrator.

### Decision log (cross-browser)
- A browser build that cannot do something the game needs is left alone where the game already copes
  (no Web Audio, no module workers, a blocked worker, no WebGL 2, a lost context all have their paths and
  `xbrowser.mjs` proves each in all three engines); nothing was added only to please one test.
- No `loseContext()` change: Firefox logs "WebGL context was lost." (a warning) for the start-up probe's
  deliberate release; harmless, kept, because the probe's context should not wait for garbage collection.
- Found, not mine, left for the owners: `src/ui/LabEditor.tsx` selects the share link with `select()`, which does
  not select on iOS (from memory; `setSelectionRange(0, value.length)` is the usual remedy); `src/ui/savepic.ts`
  revokes its blob address after 2 s, which a slow iOS Safari download may not survive (a longer delay is commonly
  advised); both are untested here, and the download itself works in all three engines here.

