---
id: T05
title: Card image and lead clip
status: done
owns: [docs/]
depends: [T02]
---
## Goal
The pictures the README and the repository index need: `docs/screenshots/card.jpg` (16:9, about 1200 px wide,
under 300 KB) and `docs/screenshots/flock.gif` (16:9, the falcon splitting the flock, a few seconds, under
about 4 MB), plus one phone screenshot for the README.

## Approach
Capture from the production build served under `/murmuration/` in headless Chromium on the GPU, with a
capture script kept outside the repository. Frames through ffmpeg with `palettegen`/`paletteuse`
(`dither=none`).

## Done when
The three files exist within the size limits and show the scene clearly.

## Progress
- 06:56 plan written by the orchestrator.
- 07:01 builder: `docs/screenshots/card.jpg` (1200x675, 185 KB), `flock.gif` (640x360, 80 frames at 15 fps, 5.3 s, 3.8 MB) and `phone.png` (390x844, 422 KB) captured from the production build under `/murmuration/` in headless Chromium on the GPU; each one looked at. Done.

## Decision log
- The GIF frames are copied from the WebGL canvas inside the page, once per 1/15 s of real time, after each drawn frame (the page ran at 60 frames a second while recording). Page screenshots at 1280x720 took about 270 ms each, so a clip made from them would have played about four times too fast.
- Because the frames come from the canvas, the GIF has no HUD. The card hides the HUD and the hint with CSS injected by the capture script only; the phone screenshot keeps both.
- GIF: 640x360, 64 colours, `palettegen` (fresh, `stats_mode=full`) then `paletteuse=dither=none:diff_mode=rectangle`. With 256 colours the same clip was 7.5 MB; 64 colours and 5.3 s bring it under 4 MB at the cost of visible bands in the sky.
- The clip shows the autopilot falcon stooping into the flock and the flock bursting open; it ends as the flock starts to draw together, not after it has closed.
- Card: a 2x screenshot at 1200x675 scaled down with lanczos to JPEG (`-q:v 3`). Phone: deviceScaleFactor 1, since the 2x picture was 1.5 MB.
- ffmpeg ran with `-map_metadata -1 -bitexact`, so the files carry no path or host name.
