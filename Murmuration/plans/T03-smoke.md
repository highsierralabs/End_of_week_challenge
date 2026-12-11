---
id: T03
title: Smoke test of the built site
status: done
owns:
  - scripts/
depends: [T02]
---
## Goal
`npm run smoke` proves the production build works the way a visitor meets it: from a subfolder, on the
GPU, by mouse and by touch.

## Approach
Can be written against the hook contract in architecture 7 while T02 is in progress; it can only be run
once T02 builds. The `smoke` script entry in `package.json` is T01's and already points here.
1. `scripts/serve.mjs`: a small static server on Node's `http` that serves `dist/` under `/murmuration/`
   on 127.0.0.1 at a free port (port 0), answers 404 for anything else, and exports `startServer()`
   returning `{ url, close }`. Correct content types for html, js, css, svg.
2. `scripts/smoke.mjs`: launch Chromium headless with `--use-angle=d3d11 --enable-gpu
   --ignore-gpu-blocklist`; print the WebGL renderer string. One ASCII line per check (`ok  ` or `FAIL`),
   then `smoke: PASS` or `smoke: FAIL`, exit 0 or 1. Always close the browser and the server.
3. Desktop context, 1920 x 1080:
   - the page loads with no page error and no console error; every request stays under `/murmuration/`;
   - a canvas exists and `__murmuration.frames` rises by at least 30 in 2 s;
   - `probe()`: `horizonLuma > topLuma`, `darkCells > 0`, and not every cell the same;
   - `birds` is 4000 at the start (report it if the quality step lowered it; fail only below 600);
   - moving the mouse over the canvas makes `autopilot` false; after 5 s without input it is true;
   - setting the Birds slider to 1000 makes `birds` 1000; Pause stops `steps` while `frames` still rises,
     and Play resumes; Reset flock leaves the page error-free and frames advancing;
   - frame time over 3 s is printed; fail only above 50 ms a frame.
4. Phone context, 390 x 844, `hasTouch`, `isMobile`, device scale factor 3: loads with no error;
   `document.documentElement.scrollWidth <= innerWidth`; frames advance; a touch drag on the canvas makes
   `autopilot` false; the HUD toggle opens and closes the panel.
5. A context with WebGL disabled (`--disable-gpu` is not enough; stub `getContext` to return null with an
   init script): the plain message is shown and there is no page error.

## Done when
- `npm run build && npm run smoke` prints `smoke: PASS` on this machine, with a hardware renderer named.
- Breaking the build on purpose (for example an absolute asset URL in a copy of `dist/`) makes it fail:
  note in Progress which break was tried.
- No server or browser process is left running.

## Progress
- 2026-12-11: `scripts/serve.mjs` and `scripts/smoke.mjs` written against the hook contract and T02's
  `index.html`, before the app could be built. Both pass `node --check`.
- 2026-12-11: tried first against a stand-in page (outside the repository) that kept the hook contract:
  every check passed, so the selectors, the touch drag and the no-WebGL comparison were known to work
  before the app existed.
- 2026-12-11: first run on the real build: desktop passed, phone and no-WebGL failed with a 404 on the
  script. Cause: `dist/` was rebuilt by another builder during the run, and the server's file list was
  from before. Fixed in `serve.mjs` (it now serves a copy); not a defect of the app.
- 2026-12-11: `npm run build && npm run smoke` prints `smoke: PASS` three runs in a row, about 19 s each.
  Renderer: ANGLE, NVIDIA GeForce RTX 4070 SUPER, Direct3D11. Frame time 6.1 ms with 4000 birds (the
  headless browser is not held to 60 frames a second). Phone starts at 1500 birds.
- 2026-12-11: break tried: a copy of `dist/` with the script's `src="./assets/..."` changed to
  `src="/assets/..."`, run with `--dir`. Result `smoke: FAIL`, exit 1, naming the request outside the
  folder in each context and in the server's own list.
- 2026-12-11: `eslint scripts` clean. No browser or server process and no temporary copy left behind.

## Decision log
- `startServer({ dir, port })` also returns `port` and `outside` (the request paths that were not under
  `/murmuration/`); the smoke test fails on any. File names are matched by exact case, as the host does.
- `node scripts/smoke.mjs --dir <folder>` tests another build folder, so a broken copy can be tried
  without touching `dist/`.
- The renderer string is read from a canvas the test makes itself (the hook does not carry it), and a
  software renderer fails the run, as in the earlier builds here.
- Frame time is measured first, at the starting bird count, not after the slider has cut it to 1000.
- Controls are found by what a visitor sees, not by id: the range input labelled Birds, the buttons named
  Pause and Reset, the button carrying `aria-expanded`. Play is the same element as Pause, clicked again.
- The slider is set by value with `input` and `change` events, not dragged: a drag depends on the layout.
- The touch drag is sent through the DevTools protocol (`Input.dispatchTouchEvent`); Playwright has taps
  only. `autopilot` is read while the finger is down, since lifting it may hand back to the autopilot.
- The no-WebGL message is found as a visible line of text that the working page does not show, so its
  wording and markup can change without breaking the test.
- Margins: 30 frames in 2 s (desktop), 10 (phone), 50 ms a frame, 10 s for the autopilot to return (the
  page waits 4 s), and the whole run is stopped and failed after 150 s.
- The server copies the build to a folder under the system's temporary folder and serves the copy, deleting
  it on close (observed: a rebuild during a run otherwise gives a page whose script is gone).
- `probe()` returns `cells` as a count (112), not a list, so "not every cell the same" is checked as
  "fewer dark cells than cells"; a list would be checked for more than one value. Both are handled.
- The picture is asked for up to 6 s until the horizon is brighter and a dark cell is seen: observed dark
  cells were 1, 2, 6 and 8 of 112 in four runs, which is a thin margin for a single reading.
- When a section stops on an exception, its line also carries what the page had reported (console errors,
  failed requests), so the cause can be read from the output.
- Added a check that the touch drag did not scroll the page (the `touch-action: none` gotcha).
