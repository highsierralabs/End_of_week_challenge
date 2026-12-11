---
id: T03
title: Smoke test of the built site
status: todo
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
- (none yet)

## Decision log
- (none yet)
