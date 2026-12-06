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

