---
id: T02
title: The scene (rendering, input, HUD, loop)
status: todo
owns:
  - index.html
  - src/render/
  - src/ui/
  - src/app/
  - public/
depends: [T01]
---
## Goal
The page a visitor sees: the dusk sky, the flock drawn from T01's state, the falcon under the pointer or
on autopilot, the HUD, and the adaptive quality step. Architecture 6 and 7 are the specification.

## Approach
Depends on T01 only for `src/sim/types.ts` and the signatures in `src/sim/index.ts`; start on the sky and
the HUD while T01 finishes the rules.
1. `index.html`: a canvas, the HUD markup, a `<noscript>` and no-WebGL2 message, title and description
   meta, an inline SVG data-URI favicon (so no request leaves the folder), `./src/app/main.ts` as a module.
2. `src/render/gl.ts`: WebGL2 context (`antialias: false`, `alpha: false`), compile and link helpers that
   throw with the shader log, resize to the client size times the pixel ratio in use.
3. `src/render/sky.ts`: the full-screen triangle and its fragment shader (gradient, sun and glow, cloud
   bands, hill ridge, reeds, grain, vignette). Uniforms: resolution, time, horizon height.
4. `src/render/camera.ts`: the view-projection matrix, the field of view by aspect ratio, and
   `pointerToWorld(x, y, planeZ)`. `src/render/birds.ts`: the instanced quad, one interleaved
   `Float32Array` of 8 floats per instance sized for 8001 instances and uploaded with `bufferSubData`, the
   silhouette shader, the falcon as the flagged last instance.
5. `src/app/input.ts`: pointer events on the canvas, last-move time, target or `null` after 4 s idle.
   `src/app/quality.ts`: the frame-time average and the step-down ladder. `src/app/main.ts`: the loop of
   architecture 4, the wiring, `window.__murmuration` with `probe()`.
6. `src/ui/hud.ts` and `style.css`: the panel, sliders with their values shown, Pause/Play, Reset flock,
   the hint, the collapsed form under 640 px wide, `prefers-reduced-motion`.
7. Look at it: headless Playwright screenshots into `shots/` at 1920 x 1080 and 390 x 844, and adjust the
   colours, the bird size and the sim's visible behaviour until it reads as a painting of a murmuration.
   Rule weights that need changing are T01's: report the values wanted, do not edit `src/sim`.

## Done when
- `npm run check` and `npm run build` pass; `dist/index.html` has only relative URLs.
- In headless GPU Chromium on the built site: no console or page error; `__murmuration.frames` advances;
  `probe()` reports a horizon brighter than the top and some dark cells; 4000 birds hold 60 frames a
  second on this machine (the measured frame time goes in Progress).
- Moving the pointer makes `autopilot` false; 4 s without input makes it true.
- Each slider changes its parameter; Birds changes the live count; Pause stops `steps` while `frames`
  still rises (the sky keeps drawing); Reset flock re-seeds the flock.
- At 390 x 844 with touch: nothing overflows sideways, the HUD opens and closes, a drag steers the falcon.
- Screenshots of both sizes are in `shots/` and named in the final message.

## Progress
- (none yet)

## Decision log
- (none yet)
