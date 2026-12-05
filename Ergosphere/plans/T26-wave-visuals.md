---
id: T26
title: Wave visuals, the rippling grid and the wavefront slice
status: done
milestone: build-out
owner: T26 builder (Claude Code subagent)
owns:
  - src/render/gw/
  - tests/render/gw/
  - dev/gw.html
  - dev/gw.ts
depends: [T00, T01, T06, T25]
updated: 2026-12-05
---

# T26 Wave visuals, the rippling grid and the wavefront slice

## Goal

Two of the operator's four wave displays: a 3D grid around the source that ripples outward with
the real quadrupole pattern, amplitude exaggerated and labelled; and a coloured plane through
the orbit showing the outgoing spiral.

## Approach

Both read the wave history (architecture §5.6) from a float texture: one row, `count` texels
by two (six components of the quadrupole's second derivative), time along the row, updated
each frame from `extras.gw`. The field at a point `x` and time `t` is

`h_ij(x, t) = (2 / r) [ P_ik P_jl - (1/2) P_ij P_kl ] Qdd_kl(t - r)`, with `r = |x - x_source|`,
`n = (x - x_source)/r`, `P = 1 - n n`,

evaluated in the shader with a linear interpolation in the history at the retarded time. This
is the far-field formula; inside about a wavelength of the source it is not the true field,
and both displays fade out there with a note.

- **Grid** (`grid.ts`, stage `scene`): a lattice of points joined by lines, either a cubic
  lattice in a ball or (default, clearer) a stack of three orthogonal planes plus a spherical
  shell. Each vertex is displaced as free test masses are by a passing wave:
  `dx_i = (1/2) h_ij x_j'`, with `x'` the vertex position relative to its lattice cell's
  centre (so each cell shows the stretch and squeeze locally, rather than the whole grid
  swelling from the origin), multiplied by the **exaggeration**: a factor chosen so the peak
  displacement on screen is a set fraction of a cell, re-chosen slowly, and always printed on
  screen as a number ("strain shown 3.1e19 times larger"). A manual setting overrides it.
  Lines are thin, dim, additive, tested against the lens distance; brightness follows the
  local strain so the eye finds the wave.
  Grid extent follows the wavelength: several wavelengths across, re-scaled with hysteresis as
  the orbit shrinks, with the scale bar shown.
- **Slice** (`slice.ts`, stage `scene`): a translucent plane through the pair's orbital plane
  (or any plane the visitor tilts), coloured by a scalar of the field: by default `h+` as seen
  by observers looking along the plane's normal, multiplied by `r` so the pattern does not
  fade with distance, on a diverging colour map that is legible without colour vision. Shows
  the two-armed spiral tightening as the frequency climbs. Option: the wave's power per solid
  angle on a sphere instead (the "peanut" pattern).
- `src/render/gw/layer.ts` exports both as `layers`.
- **Source position**: the scene's barycentre from the snapshot; the history's time stamps
  come with it. For sources that are not a pair (a star whipping round a hole) both displays
  work unchanged.
- **Controls** (in `ViewSettings`, surfaced by T27's panel): grid on or off and its style,
  slice on or off and its plane and scalar, exaggeration auto or manual.
- **Notes**: what is being displaced (free particles, not "space as a rubber sheet"), why the
  pattern has two arms, how small the real strain is.

## Checks

- Node (a TypeScript mirror of the shader's field function): for a circular binary the field
  on the axis is circularly polarised and in the plane linearly polarised with half the
  amplitude; it is transverse (`h_ij n_j = 0`) and trace-free to 1e-12; it is a function of
  `t - r` only; the pattern rotates at the orbital rate and has two arms.
- On the GPU (`dev/gw.html` with a synthetic history): the shader's field equals the mirror at
  a grid of points (through T01's self-test harness).
- The printed exaggeration equals the factor actually applied; with exaggeration 1 the grid
  does not visibly move for GW150914 (it should not).
- Both displays together cost under 1.5 ms at the desktop tier (print it).
- Reduced motion: the displays remain (they are the content) but the automatic re-scaling
  steps instead of gliding.
- `npm run check:task -- T26` passes.

## Interfaces (as built, 2026-12-04)

- **Layers** (`src/render/gw/layer.ts`): `gw.slice` (scene, order 60), `gw.grid` (scene, 61),
  `gw.label` (overlay, 90). All read `ViewSettings.waves`; nothing to plug in.
- **`waveDisplay`** (`src/render/gw/shared.ts`): what is drawn this frame, for the wave panel
  (T27): `active`, `grid`, `slice`, `exaggeration` (the printed and applied factor), `manual`,
  `spacing`, `wavelength`, `outerRadius` (sim units).
- **Field** (`field.ts`): `packHistory`, `gwSample`, `gwTT`, `gwField`, `gwPolarisations`,
  `gwFlux`, `strainFactor`; GLSL chunk `gwfield` (`GW_FIELD_CHUNK`, registered by
  `registerWaveChunks`). **Self-test** `runGwSelfTest(gfx)` (`selftest.ts`, tolerance 2e-4)
  for the hook's `selfTest` if T14 wants it. `synthetic.ts`: a circular binary's history.
- **Notes**: `waves-grid`, `waves-slice` (feature `waves`).
- **Dev page** `dev/gw.html`: `window.gwDev` with `selfTest()`, `setView(patch)`,
  `setCamera(distance, elevation, azimuth)`, `timings(w, h, frames)`, `display()`.

## Progress

- [x] History texture and the field function (GLSL and mirror)
- [x] Grid geometry, per-cell displacement, exaggeration and its label
- [x] Slice with colour map and plane control (orbit plane for h+; a plane through the axis, facing the camera, for the energy)
- [x] Extent and scale handling
- [x] Notes
- [x] Smoke checks handed to T17 (below)

### Measured 2026-12-04 (development machine, GPU Chromium through ANGLE on Direct3D 11)

- `npm run check:task -- T26`: PASS (typecheck 0 errors, lint clean, 1 shader file 0 findings,
  2 test files, 25 tests).
- Node checks: transverse and trace-free to 1e-12; agrees with `strainAt` at the retarded time
  in both polarisations to 1e-6 (Float32 history); on the axis |(h+, hx)| constant to 1e-6, in
  the plane hx/h+ below 1e-6 and h+ half the axis amplitude; face-on amplitude
  4 mu (M omega)^(2/3) / r to 5 digits; a function of t - r to 1e-9; the in-plane pattern turned
  by the orbit's angle after ten samples to 6e-3 (linear interpolation) with four sign changes
  round a circle; sphere integral of TT:TT = (8 pi / 5) q:q to 4 digits (Blanchet eqs. 5, 109).
- GPU self-test (`dev/gw.html`, 326 points): worst difference 1.5e-5 (plus polarisation), pass.
- Exaggeration 1 for a GW150914-like pair at 6 M: a square changes by 2.5e-3 of its side
  (about a quarter of a pixel on a 100-pixel square): it does not visibly move.
- GPU cost of the two displays (dev page, desktop tier, grid plus slice, 240 frames):
  1920x1080 0.37 and 0.90 ms; 2560x1440 1.12 and 0.64 ms; rings plus energy slice 0.67 ms. Almost
  all of it is the slice's per-pixel field. In the app (1440x900, GW150914): slice 0.02 to 1.03
  ms and grid 0.004 to 0.04 ms depending on how much of the screen the slice covers.
- Real app (production build, `serve.mjs`, GW150914, waves switched on through the saved
  session because no panel had the switches yet): grid and slice seen from 4,000 to 30,000 sim
  lengths through the inspiral, the merger (wavelength 2,900 km, factor 51) and after it; holes
  unobscured; no layer disabled, no page error, 0 bad texels in a capture.
  Screenshots `shots/t26-app-*.png`, `shots/t26-dev-*.png` (not tracked).

### Smoke checks for T17

- With `view.waves.grid` and `slice` on in `gw150914`, `stats().layers` has `gw.grid`,
  `gw.slice`, `gw.label` enabled and none disabled after 60 s; a capture has 0 bad texels.
- `dev/gw.html`: `gwDev.selfTest()` passes; `gwDev.display().exaggeration` equals the number in
  the label.

## Rev 2 (2026-12-05)

- **A well-defined exaggeration from the first frame.** The scales start again when the history
  does (a new epoch, fewer samples, or time gone back), so nothing glides from the last scene's
  factor and spacing (GW150914 after TON 618 printed "1.0 x 10^13 times larger, squares 480 au").
  Until the first light reaches the radius where the displays are whole, the strongest wave of
  the history stands in for the peak. With no factor yet nothing is drawn or printed (it printed
  "drawn 0 times larger").
- **Probes do not tip the plane.** `orbitNormal` takes the bodies' kinds and leaves probes out,
  as the worker's `activeMass` does: a ship of unit mass turned the normal by 88 degrees.

## Rev 3 (2026-12-05): visitor QA, the grid as one lattice

- **A lattice, not a field of squares.** `planeLattice` replaces `planeSquares`: in each of the
  three planes, points at half-integer cells joined by lines, each line `SEGMENT_FILL` (0.86) of
  a spacing and displaced about its own middle (a pair of free particles, one detector arm). No
  line runs through the source or along a line where two planes cross. The label says "Grid
  lines N km apart".
- **No bundle.** Each vertex carries its plane's normal; a plane seen within about 20 degrees of
  edge on fades out (`GRID_EDGE_ON_FADE`), which removes the vertical bundle through the centre.
  Lines within 0.6 to 2.5 spacings of the camera fade (`GRID_NEAR_FADE`), and the near plane
  sits a hundredth of a spacing in front of the camera, so no line is thrown across the screen.
- **Extent** `GRID_HALF_CELLS` 6 (was 10): one and a half wavelengths, a disc in each plane.
- **Texture size fault fixed** (`packedTexels`): after a long history the packing buffer was
  longer than a shorter one needs and the kit threw "need 8192 numbers, got 32768", switching
  off `gw.grid`, `gw.slice` and `gw.label`.
- Checks: `npm run check:task -- T26` PASS (2 files, 27 tests; the lattice and the texel count
  tested). Verified in the production build (`npm run build -- --outDir shots/qa3/dist`, served on port 5314 with `ERGOSPHERE_DIST=shots/qa3/dist node scripts/serve.mjs 5314`; the script ignores a folder argument), Chromium at 1440 by 900 (`shots/qa3/gridout.mjs`, `grid.mjs`): GW150914 seen
  from 35,000 sim lengths at 25 degrees and from 1 degree (orbit plane edge on, faded) and at the
  merger; GW190521 opened after it with the grid and slice on: no layer disabled, no page error.
  The size fault itself was not reproduced in the browser (that run's first history was short);
  the unit test packs 4,000 then 300 samples.
- Not changed: from the scenario's own close camera (about 1,300 km from the pair) the whole
  view lies inside half a wavelength (7,500 km), where the far-field formula fails and the grid
  is faded; the lattice is seen by zooming out.

## Rev 4 (2026-12-05): a calm grid with three or more massive bodies

**Reported.** In `merger-three-holes` many straight lines crossed the screen, gone with the grid
off.

**Measured cause** (production build, served on port 5342, GPU Chromium, 1440 by 900). The
scenario's camera is 4,091 sim lengths from the primary. The wavelength was right, the loudest pair's
(6,500 sim lengths before the first merger, the grid 9,700 in radius; 83,000 after it, the remnant and
the third hole, radius 125,000), but that puts the camera inside the visible part of the lattice:
lines a few spacings away are long on screen, lines passing beside and behind the camera are thrown
across the picture by the near plane's clip, and planes seen grazing line their short lines up into
skewed streaks. GW150914's own close view (4,406 from the primary, radius 11,800) showed the same.
The grid's centre was the barycentre of all three (one inner separation off the pair) and its plane
the sum of every orbit.

**Change.**

- [x] `shared.ts`: `radiatingPair` (the pair with the largest mu^2 r^4 omega^6, the wave system's
  rating), `pairCentre`, `pairNormal`. The grid and the slice are centred on that pair's centre of
  mass and lie in its orbit; with two massive bodies nothing changes; with none, as before.
- [x] `gw.glsl.ts`, grid vertex shader: each line is faded by its length on screen from both of its
  ends (`GRID_SPAN_FADE`, a fourteenth to an eighth of the picture's height; a line with an end near
  or behind the camera's plane counts as endless), by how nearly end on it is seen
  (`GRID_END_ON_FADE`, sine 0.15 to 0.35), and the whole grid by the camera's distance from the
  source in grid radii (`GRID_INSIDE_FADE`, 1.0 to 1.4).
- [x] Notes (`waves-grid`) say what fades and that the grid centres on the loudest pair.
- [x] Tests (`scale.test.ts`): the three-hole shape picks the inner pair, centres on it and keeps its
  plane where the sum of all orbits is tipped; probes and single bodies give no pair; a head-on fall
  keeps the last normal; the fades' constants and the shader's use of both ends.

**Seen** (`shots/tint/`, not tracked; before = `shots/tint/before`). Three holes at 2, 6, 10 and 25
s: before, dozens of long lines; after, none (the camera is inside the grid). Zoomed out 4 and 8
times before the merger: before, overlapping skewed cells; after, a calm lattice about the pair
(faint at 4 times, whole at 8). After the merger, zoomed out 50 times: a calm lattice about the wide
pair. GW150914 from its own camera: before, long lines over the picture; after, none; zoomed out 10
times at 25 degrees: the same lattice as before. No layer disabled, no page error. Dev page
`gwDev.selfTest()`: 326 cases, worst 1.5e-5, pass.

- `npm run check:task -- T26`: PASS (2 files, 30 tests).

## Rev 5 (2026-12-05): the slice in front of a shadow, and a compact legend (visitor QA 3)

- The slice fades out over `u_rFull` in front of whatever the lens pass hit (`gwFrontFade`, reading
  `targets.lensDistance` as the trails of T16 Rev 7 do), so where its plane passes in front of a
  hole's shadow (a sphere since T04 Rev 9) it fades instead of ending on the line where the plane
  meets the sphere's near surface. In this build the cut was not reproduced (GW150914 paused at 0.80
  and 0.82 s, the drag of the QA script): the difference of slice on and off was zero over both round
  shadows before and after; the fade is a guard, not a measured fix.
- The legend is compact below 560 by 700 CSS pixels (`compactLabel`, text.ts): one short line per
  display at 10.5 px ("Grid: strain 370 times larger, lines 3,700 km apart.", "Slice: orange
  stretched, blue squeezed."). Seen on a phone held sideways (915 by 412).


## Rev 6 (2026-12-05): the legend on a short picture, the slice's depth in a tiled photo (release polish)

- Visitor QA: on a phone held sideways the compact legend still covered part of the view. Below
  `LABEL_COMPACT_BELOW.height` CSS pixels of picture height (`cornerLabel`) the legend is now one
  line in the top-left corner under the scene's name (`LABEL_CORNER_LEFT_PX`, `LABEL_CORNER_TOP_PX`):
  the factor, then what the slice's colours mean (or, with no slice, the grid's spacing); the wave
  panel prints the spacing and wavelength in full. While the app's hint is up it covers the start
  of that line; nothing covers the middle of the picture.
- Final review: the slice's fade in front of a shadow read the lens distance at a texel scaled by
  the whole photo's size, wrong in a tiled photo. It reads the fragment's own texel now, and the
  slice no longer takes `u_viewport`.
- Checked in the built app at 915 by 412, 640 by 360 and 412 by 915 (shots
  `shots/polish2/after*-gw-*`); a 3840 by 2400 capture drew cleanly, though the fade itself was
  too faint at that moment to compare by eye. `npm run check:task -- T26`: PASS (2 files, 32 tests).

## Decision log

- 2026-12-04. Displace each cell about its own centre: displacing about the source would show
  the far cells moving most, which is the opposite of the truth.
- 2026-12-04. Squares (and rings) are drawn each about its own centre, 0.8 of the spacing wide,
  not as one connected lattice: a shared corner cannot be displaced about two centres. Each
  square is a ring of free particles in the proper frame of an observer at its centre.
- 2026-12-04. No spherical shell in the default style: from outside it would lie over the holes.
- 2026-12-04. Fade from 0.25 to 0.5 wavelengths, not "about a wavelength": the far-field
  formula is good beyond about wavelength / 2 pi (0.16), and the arms are clearest inside one
  wavelength. The label says "faded within half a wavelength".
- 2026-12-04. Exaggeration: rounded to two significant figures before use, so the printed
  number is the applied one. Aimed at a quarter stretch at half a wavelength, glides with a
  1.2 s time constant, steps (factor 2 hysteresis) with reduced motion, and is never chosen for
  a wave below a twentieth of the history's strongest (after a merger it would otherwise climb
  without end chasing the ringdown's tail: seen at 39,000 before the floor, 190 after). Spacing is a
  quarter wavelength, re-chosen when the wavelength moves by 1.5.
- 2026-12-04. When nothing orbits any more the last wavelength is kept and the displays go on
  showing the waves already sent (seen: after the merger the label said "nothing radiating").
- 2026-12-04. The contract has no slice tilt, so "any plane the visitor tilts" is not built: the
  h+ slice lies in the plane normal to the massive bodies' total orbital angular momentum, and
  the energy slice ("power") goes through that axis, turned to face the camera, so the
  strongest-along-the-axis pattern shows. Colour scales are relative to the history's
  strongest wave, said in the note.
- 2026-12-04. Lines are not lensed (straight perspective, like T16's overlays); said in the note.
- 2026-12-04. The label is text drawn to a canvas and uploaded as a texture in the overlay
  stage, top centre 104 CSS pixels down: the factor must be printed on screen whether or not a
  panel is open. `waveDisplay` carries the same number for T27.
- 2026-12-04. Layer ids `gw.grid` and `gw.slice` at the orchestrator's request (the tour and the
  missions ask for them with `has()`).
- 2026-12-05 (Rev 2). Probes are left out by kind, the worker's rule, rather than by a mass threshold: a probe's mass is cosmetic whatever its size.
- 2026-12-05 (Rev 3). Lines displaced about their own middles, drawn a little short of the lattice points: a shared corner cannot be displaced about two centres, and lines that met exactly would overlap and jag at the joints.
- 2026-12-05 (Rev 3). Fade an edge-on plane rather than drop a plane: the three planes still read as 3D from any oblique view.
- 2026-12-05 (Rev 4). The rating that picks the pair is written here a second time: the wave system's `measure` (src/sim/systems/gw/engine.ts, plan T25) is inside a closure and not exported. Reported; if T25 exports it, use that.
- 2026-12-05 (Rev 4). Fade the grid when the camera is inside it rather than move or shrink the grid: its extent follows the wavelength (Rev 3), and no per-line fade tried (length on screen, end on, nearer than the source) removed the grazing streaks without also thinning the lattice seen from outside.
- 2026-12-05 (Rev 4). Length on screen from both ends of a line, not the angle it subtends: lines at the picture's edges are drawn longer than their angle, and the two ends give both vertices of a line one fade.
- 2026-12-05 (Rev 5). The slice fades in front of the lens surface like the trails; the legend's compact form is chosen by CSS size of the picture.
- 2026-12-05 (Rev 6). The short-picture legend goes in a corner as one line rather than being hidden: the factor must stay on screen while the grid is exaggerated.
