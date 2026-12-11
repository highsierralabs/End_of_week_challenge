---
id: T02
title: The scene (rendering, input, HUD, loop)
status: doing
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
- 2026-12-11: all owned files written: `index.html`, `src/render/{gl,camera,sky,birds}.ts`,
  `src/ui/{hud.ts,style.css}`, `src/app/{main,input,quality}.ts`. `public/` not needed, not created.
- Observed: `npx tsc --noEmit -p tsconfig.json` clean, `npx eslint .` clean, `npm run build` passes
  (JS 27 kB, CSS 3.4 kB); `dist/index.html` has no `src="/` or `href="/`. vitest was not run by this plan.
- Observed in headless Chromium on the GPU (ANGLE D3D11, RTX 4070 SUPER), built site by `vite preview`:
  no console or page error and no failed request at 1920 x 1080 and at 390 x 844 (touch, pixel ratio 2);
  frames and steps advance; `probe()` gave topLuma 0.20, horizonLuma 0.68, darkCells 9 of 112 (desktop,
  4000 birds) and 0.23, 0.77, 2 of 96 (phone, 1500 birds). Frame time with 4000 birds: median 16.7 ms,
  95th percentile 16.8 ms over 120 frames, so it is held by vsync at 60 a second.
- Observed: moving the pointer makes `autopilot` false; 4.3 s without input makes it true. The Birds
  slider changed the live count 4000 to 6000. Pause held `steps` at the same number while `frames` rose.
  No sideways overflow at 390 x 844; the HUD opened by a tap on Controls.
- Not checked yet (so status stays `doing`): the four rule sliders one by one, Reset flock, a finger drag
  steering the falcon, the no-WebGL2 message, `prefers-reduced-motion`. The smoke test (T03) covers most.
- Screenshots were kept outside the repository on the orchestrator's instruction, not in `shots/`.
- Look, two passes: birds made a dusky plum with alarmed birds near-black and a third larger, so the
  escape wave reads as a dark band; the falcon enlarged and shown banked with a warm rim and glow.

## Decision log
- The quad faces the screen and is not turned to the velocity. Instead the bird's forward, right and up
  axes are projected to the screen in the vertex shader and the fragment shader builds the body and two
  jointed wings from them. A bird seen side-on, head-on or from below then differs, and the flock
  shimmers as it turns. Cost: five segment distances per fragment.
- The falcon is drawn 6.5 times the size of a bird and banked toward the viewer (its right axis is
  blended 80 % toward the screen direction across its heading). Seen truly side-on it was a 20 px dash
  that could not be found.
- Birds are drawn with a half wingspan of 0.85 m, about four times a starling, with a floor in pixels, so
  each is a mark and not a dot at 260 m.
- The camera looks at (0, 56, 0), not (0, 45, 0): the horizon then sits at 31 % of the height and leaves
  more sky. Narrow screens widen the vertical field of view from 40 to at most 62 degrees.
- `boundsX` is 0.55 of the half width visible at z = 0 (about 93 m at 16:9, 40 m at 390 x 844). At 0.8
  the flock drifted half off a phone screen.
- Below the hills the picture is water that mirrors the sky, with the sun's path on it; the reed bed is
  three layers of blades with seed heads over it. The brief said hills and reeds; the water fills the
  ground between them.
- `style.css` is linked from `index.html` (a relative href that Vite bundles), not imported from
  TypeScript, so no CSS module typing is needed.
- `probe()` reads the whole frame once and samples it. `darkCells` counts only cells of open sky (rows
  starting above horizon + 0.10) holding at least 3 sampled pixels whose largest channel is under 0.24;
  the reeds and hills are left out so the number means birds. `cells` is the number of sky cells examined.
  `horizonLuma` is the row at horizon + 0.085, just above the hill ridge; `topLuma` the row at 97 %.
- The idle rule is only the 4 s timer; a mouse leaving the window does not switch to autopilot sooner.
- With `prefers-reduced-motion` the simulation is advanced 90 steps before the first frame, so the still
  frame shows a formed flock; those steps are not counted in `steps`. The sky's clock stops while paused
  only in that mode.
- Element ids for tests: `#scene`, `#hud`, `#hud-toggle`, `#hud-panel`, `#separation`, `#alignment`,
  `#cohesion`, `#fear`, `#birds` (each with `#<id>-value`), `#pause`, `#reset`, `#hint`, `#fallback`.
