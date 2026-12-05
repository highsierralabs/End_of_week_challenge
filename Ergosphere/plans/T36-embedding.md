---
id: T36
title: Shape of space, the embedding diagram below each hole
status: done
milestone: build-out
owner: T36 builder (Claude Code subagent)
owns:
  - src/physics/embed/
  - src/render/embed/
  - src/ui/embed/
  - tests/physics/embed/
  - tests/render/embed/
  - tests/ui/embed/
  - dev/embed.html
  - dev/embed.ts
depends: [T00, T01, T02, T06, T12, T16, T26]
updated: 2026-12-05
---

# T36 Shape of space, the embedding diagram below each hole

## Goal

An optional diagram layer, off by default, that draws the curvature of space at one instant as
the textbook picture does: the equatorial slice of each hole, at constant Boyer-Lindquist time,
embedded in flat 3-space as a surface of revolution, drawn as a fine luminous wireframe funnel
below the hole. Rings mark the horizon, the photon orbits and the innermost stable orbits on
the surface; every star, planet and probe gets a small marker sitting on the surface below it,
joined to it by a faint drop line, so a planet's marker rides the funnel as it orbits. It is
labelled on screen as a diagram of the curvature of space at one instant, not something a camera
would see, and a physics note says what an embedding diagram shows and what it leaves out (the
curvature of time, which drives almost all of an orbit far from the hole).

## Approach

- **Physics** (`src/physics/embed/embedding.ts`, pure, Float64). The equatorial plane of Kerr at
  constant Boyer-Lindquist t has the metric `ds^2 = (r^2/Delta) dr^2 + (r^2 + a^2 + 2 M a^2/r)
  dphi^2` (Sadegh, Kiani and Nouri-Zonoz 2023, arXiv:2308.03104, eq 29). With the circumferential
  radius `R^2 = r^2 + a^2 + 2 M a^2 / r` as the radial coordinate of the embedding,
  `r(R)` is their eq 30 and `dZ/dR` their eq 31; `dZ/dr = (dZ/dR)(dR/dr)`. Without spin this is
  Flamm's paraboloid `Z = sqrt(8 M (r - 2M))` (Flamm 1916; Misner, Thorne and Wheeler 1973,
  section 23.8; the paper's eq 11). The horizon sits at `R = 2M` for every spin. `Z` is integrated
  from the horizon in `u = sqrt(r - r+)`, where the integrand is finite, by 8-point
  Gauss-Legendre between table samples. The table is in units of M (it depends on the spin
  alone): 16 samples per doubling of `R` from `2M` to `2M * 2^44`; beyond it the Schwarzschild
  form continues it.
- **Where the embedding fails** (checked numerically in the tests, said in the note): the
  equatorial slice embeds everywhere outside the horizon for every spin up to the build's 0.998
  (`r^2/Delta >= (dR/dr)^2` holds there); it does not continue inside the horizon at constant
  Boyer-Lindquist t (Delta < 0: the slice is not spatial there, and t is singular on the
  horizon); the throat grows without bound as the spin approaches 1 (the integral diverges
  logarithmically); and the horizon's own surface cannot be embedded near its poles for spins
  above sqrt(3)/2 (Smarr 1973, as proved again by Frolov 2006, arXiv:gr-qc/0601104), which is one
  reason this build draws only the equatorial slice. The shape also depends on the choice of
  "one instant": another slicing (Kerr-Schild time, which the rest of the build draws in) gives
  another surface.
- **Depth and several holes.** `Z` grows without bound with distance (as `sqrt(8 M r)`), so the
  funnel is drawn below a rim: the depth at circumferential radius `R` is
  `W(R) = Z(R_rim) - Z(R)` (zero beyond the rim), with the rim at 1.5 times the camera's distance
  from the hole (at least 12 M), so the funnel fills the view at any zoom and only its height
  above or below the hole changes as one zooms. With several holes the depths of the (up to four)
  heaviest holes are added at each point: illustrative, said in the label and the note (the
  space of two holes is not two embeddings added). Each hole's mesh fades where another hole's
  depth is larger, so the meshes tile the plane. The plane is the single hole's equator, or with
  several holes (or a hole without spin) the plane normal to the massive bodies' orbital angular
  momentum (T26's `orbitNormal`).
- **Depth scale.** True depth by default; the panel offers 10, 100, 1,000 and 10,000 times deeper
  (the curvature at a planet's orbit is far too small to see otherwise), printed in the label.
- **Rendering** (`src/render/embed/layer.ts`, stage `scene`, order 50; label `embed.label`,
  stage `overlay`, order 91). A static mesh of log-spaced rings (four per doubling of `R`) and 48
  spokes, sampled four times per ring, ordered inner to outer so that only the prefix out to the
  rim is drawn. The vertex shader places each vertex from the table (an R32F texture, one row per
  hole), adds the other holes' depths, and fades lines whose spacing is below a few pixels, lines
  near the rim and lines near the camera. Positions are relative to the camera, subtracted in
  Float64 on the CPU (architecture section 4). Lines are additive, dim (radiance about 0.3, like
  T26's grid) and depth-tested against the pipeline's depth (the lens hit distance plus the
  bodies), so the hole's shadow is never covered. A second pass draws the parts hidden behind a
  lens-stage hit faintly where that hit is bright (the disk) and not where it is dark (the
  shadow), so the funnel under a disk is still seen. Special rings use T12's overlay colours
  (horizon, photon orbit, innermost stable orbit), with angle dashes. Markers are points
  computed on the CPU with the TypeScript twin of the shader's depth function.
- **Switch.** `ViewSettings` has no generic layer switch and `src/contracts/` is frozen, so the
  state lives in `src/render/embed/settings.ts` (a signal, not saved, off at every load), and a
  small panel `src/ui/embed/panel.tsx` (id `embed`, "Shape of space") holds the switch, the depth
  scale and a link to the note. A switch in the shell's view settings would be better; that is
  the orchestrator's call (T14, T15).
- **Lazy.** Programs and geometry are made on the first frame the layer is switched on, and
  nothing is drawn until they have linked, so the layer adds nothing to the startup compile.

## Interfaces

- `src/physics/embed/embedding.ts`: `circumferentialRadius(r, M, a)`, `radiusFromCircumferential(R,
  M, a)`, `embeddingSlopeR(r, M, a)` (dZ/dr), `embeddingSlopeCirc(r, M, a)` (dZ/dR, eq 31),
  `embeddingTable(chi)`, `zetaAt(table, x)` (Z/M at R/M = x), `flammZ(r, M)`.
- `src/render/embed/settings.ts`: `embedSettings` (signal of `{ on, exaggeration }`),
  `setEmbed(patch)`, `EMBED_EXAGGERATIONS`.
- `src/render/embed/layer.ts`: layers `embed` and `embed.label`.
- `src/render/embed/notes.ts`: note `embed-diagram` (feature `overlays`).
- `src/ui/embed/panel.tsx`: panel `embed` ("Shape of space", right dock, order 45).
- `src/render/embed/frame.ts`: `embedFrame`, `surfaceDepth`, `appliedExaggeration`, `ringsFor`,
  `planeNormal`, `tableFor`; `src/render/embed/mesh.ts`: `funnelMesh`, `ringMesh`, `bandsFor`.
- `src/render/embed/selftest.ts`: `runEmbedSelfTest(gfx)` (for the hook's `selfTest` if T14
  wants it); `dev/embed.html` runs it (`window.embedDev.selfTest()`).

## Checks

- Node: Flamm's paraboloid from the table to 1e-9 relative for a = 0; `r(R)` inverts `R(r)` to
  1e-12; the horizon at `R = 2M` for every spin; `dZ/dr` from eq 31 equals the direct form
  `sqrt(r^2/Delta - (dR/dr)^2)` where that does not cancel; the slice embeds outside the horizon
  for spins 0 to 0.998; the throat deepens with spin; the depth function of the shader's mirror
  matches the table and continues smoothly past its end; markers sit on the surface.
- In the real app (production build on port 5335): TON 618, Cygnus X-1 with its companion, the
  solar system with a hole, GW150914; screenshots looked at; the shadow not covered; no layer
  disabled, no page error; GPU cost printed, well under 1 ms.
- `npm run check:task -- T36` and `npm run plans:check` pass.

## Progress

- [x] Physics module and tests
- [x] Layer, shaders, markers, label
- [x] Panel and settings
- [x] Note
- [x] Verified in the real app

### Measured 2026-12-05 (development machine, headless Chromium on ANGLE Direct3D 11, other agents' jobs on the same GPU)

- `npm run check:task -- T36`: PASS (typecheck 0 errors, lint clean, 1 shader file 0 findings,
  2 test files, 18 tests). `npm run plans:check`: PASS.
- Node: Flamm's paraboloid from the table to below 1e-9 relative at every seventh sample; r(R)
  inverts R(r) to below 1e-12 for spins 0 to 0.998; eq 31 times dR/dr equals
  sqrt(r^2/Delta - (dR/dr)^2) to 1e-10; g_rr - (dR/dr)^2 stays positive (above 0.9 times 2M/r)
  from just outside the horizon to 1e6 M for spins 0 to 0.998; the depth at 6M rises with spin.
- GPU self-test (`dev/embed.html`, dev server on 5335, 32 cases, spins 0 and 0.998, R/M from 0.5
  to 1e15): worst relative difference 4.9e-6 (tolerance 2e-4), pass.
- Real app (`npm run build -- --outDir shots/embed/dist`, `node scripts/serve.mjs 5335
  shots/embed/dist`, 1440 by 900): TON 618 (default view, 8, 20 and 35 degrees), Cygnus X-1 (close,
  and from 6e7 sim lengths with the companion in view, true and 100 times), the Sun as a black hole
  (true, 1,000 and 10,000 times), GW150914 (three distances, waves on), a precessing orbit (a white
  dwarf's marker on the funnel). Shadows not covered; the funnel shows faintly through the disk; no
  layer disabled; no page error. Screenshots `shots/embed/*.png` (not tracked).
- GPU time of `embed`, median of 30 samples (max): TON 618 0.011 ms (0.20), Cygnus X-1 0.011
  (0.07), the Sun as a hole at 1,000 times 0.21 (0.44), GW150914 0.042 (0.29); `embed.label`
  0.12 ms median at most. Nothing is built or compiled until the switch is first turned on.

## Decision log

- 2026-12-05. Circumferential radius as the table's coordinate: the horizon is at 2M for every
  spin, and another hole's depth at a point is looked up by the point's distance without
  inverting R(r) in the shader.
- 2026-12-05. Rim at 1.5 times the camera's distance: Z has no finite value at infinity, so some
  rim must be chosen; tying it to the view keeps the funnel the same shape and on screen at any
  zoom.
- 2026-12-05. The exaggeration actually applied is limited so a throat lies at most 0.4 rim radii
  below its rim, rounded down to two figures and printed: at 1,000 times Cygnus X-1 seen from its
  companion's distance was a spike far below the view and nothing was seen.
- 2026-12-05. The diagram's radiance is divided by last frame's automatic exposure (T06's
  `postControls`): a bright companion star lowered the exposure until the lines vanished.
- 2026-12-05. A line in the horizon's colour joins each hole to its funnel's throat: with the rim
  tied to the view the throat hangs well below the hole, and the line says which funnel is whose.
- 2026-12-05. A second pass with the depth test reversed draws hidden parts at 0.35 where the lens
  picture there is bright (lens colour luminance 0.004 to 0.04) and not at all where it is dark:
  without it the funnel under TON 618's disk was invisible from above; with it the shadow stays clean.
- 2026-12-05. The frame's CPU work allocates small arrays each frame (holesOf, markers), only
  while the diagram is on; the vertex and marker buffers are preallocated.
- 2026-12-05. The label sits top centre 104 CSS px down like T26's, 100 px lower when the wave
  label is shown (seen overlapping at 70).
- 2026-12-05. A panel of its own, not an edit of the editor's overlay list (T15) or the shell
  (T14): those paths belong to other plans and the brief forbids them.
