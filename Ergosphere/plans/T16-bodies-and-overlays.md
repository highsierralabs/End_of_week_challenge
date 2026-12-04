---
id: T16
title: Bodies, trails and science overlays
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/render/bodies/
  - src/render/overlays/
  - tests/render/bodies/
  - tests/render/overlays/
  - dev/bodies.html
  - dev/bodies.ts
depends: [T00, T01, T02, T03]
updated: 2026-12-04
---

# T16 Bodies, trails and science overlays

## Goal

Everything drawn that is not the ray march: stars and planets as rasterized bodies, their
trails, and the diagram overlays the operator asked to toggle (horizon, ergosphere, innermost
stable orbit, photon sphere), plus orbit paths, the tidal radius, labels' anchor points and a
reference grid.

## Approach

- **Bodies** (`src/render/bodies/layer.ts`, stage `scene`):
  - Sphere impostors (a camera-facing quad per body, the sphere shaded in the fragment shader)
    so a planet is round at any zoom and costs four vertices.
  - *Stars*: blackbody colour at their temperature (T03's table), limb darkening, radiance on
    the scene's HDR scale so bloom treats them as the light sources they are. When a star is
    smaller than a pixel it is drawn as a point with the same total flux, so a star never
    disappears when you zoom out.
  - *Planets*: lit by the nearest star; a simple banded or mottled procedural surface keyed by
    the planet's id so each is recognisable; unlit side dark. A minimum drawn size with a
    marker ring when sub-pixel.
  - *Probes*: a small marker with a velocity tick.
  - *Division of labour with the lens pass*: the pipeline gives the lens pass the (up to
    `MAX_SPHERES`) bodies nearest a hole within the lens zone; those are drawn there, exactly
    lensed, and skipped here. The rest are drawn here with the first-image displacement of
    T02's `lensmap` chunk when within its range, and tested against the lens distance.
- **Trails** (`src/render/bodies/trails.ts`): polylines from the worker's decimated history
  (`extras.trails`), camera-relative, fading with age, in each body's colour. Screen-space
  width; drawn in the scene stage but at low radiance so they do not bloom.
- **Overlays** (`src/render/overlays/layer.ts`, stage `overlay`), each switchable from
  `ViewSettings`, colours and dash patterns from the kit's overlay palette:
  - *Horizon*: the surface `r = r+` in Kerr-Schild coordinates (an oblate shape for a spinning
    hole), wireframe.
  - *Ergosphere*: its surface, translucent, touching the horizon at the poles.
  - *Photon orbit(s)* and *innermost stable orbit*: equatorial rings, prograde and retrograde.
  - *Tidal radius* of the selected star about each hole: a ring; red when it is inside the
    horizon.
  - *Orbit path*: the osculating conic of the selected body about its primary (from T07's
    elements), and a short forward prediction for anything not on a closed orbit.
  - *Spin axis* arrow and equatorial grid plane with a distance scale in the chosen unit.
  - *Selection ring and label anchors* (the shell draws the text).
  - Overlays sit at coordinate positions and are **not lensed**; a small "diagram" tag appears
    whenever any is on, linking to the note that explains the difference.
- All positions go through the frame's `RenderFrame` in Float64 before upload.
- **Notes**: what each overlay marks.

## Interfaces

`layer.ts` in each folder; `overlayGeometry.ts` pure builders (surfaces and rings as typed
arrays from a `HoleParams`), also used by tests.

## Checks

- Node: the horizon and ergosphere surfaces satisfy their defining equations at every vertex;
  rings sit at T02's radii; orbit-path conics pass through the body; trail decimation keeps
  the path within a pixel at the test zoom.
- On the GPU (`dev/bodies.html`): a star's summed radiance is the same resolved and
  sub-pixel (within 5 percent); a planet in front of the disk hides it and one behind the hole
  is hidden; bodies do not jitter at 40 au from the origin (camera-relative check: orbit the
  camera around Neptune at 1,000 km and watch the limb).
- With T04: a star passing behind the hole hands over between this layer and the lens pass
  without popping.
- `npm run check:task -- T16` passes.

## Progress

- [ ] Sphere impostors: stars, planets, probes
- [ ] Sub-pixel handling
- [ ] Hand-over rule with the lens pass
- [ ] Trails
- [ ] Overlay geometry builders and layer
- [ ] Notes

## Decision log

- 2026-12-04. Overlays are unlensed diagrams, labelled as such. Lensing a wireframe of the
  horizon would draw it where no one expects it and teach nothing.
