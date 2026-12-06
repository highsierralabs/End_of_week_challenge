---
id: T04
title: The 3D scene
status: todo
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

## Decision log
