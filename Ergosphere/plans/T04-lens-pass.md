---
id: T04
title: Lens pass, the relativistic ray march
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/render/lens/
  - tests/render/lens/
  - dev/lens.html
  - dev/lens.ts
depends: [T00, T01, T02, T03]
updated: 2026-12-04
---

# T04 Lens pass, the relativistic ray march

## Goal

The picture of architecture §5.2: for every pixel, a photon traced backwards through the Kerr
metric to the horizon, the disk, a nearby body or the sky. This is the layer the build is judged
by. First version: one hole, exact. The shader is written for `MAX_HOLES` from the start
(architecture §5.4); the several-hole picture is checked and tuned in revision 2.

## Approach

- **Layer.** `src/render/lens/layer.ts` exports a `RenderLayerDef` with `stage: 'lens'`. It
  draws one full-screen triangle into the lens target (colour, and first-hit distance in a
  second attachment).
- **Ray set-up.** Two camera models, blended by distance so there is no visible switch:
  - *Local*: pixel direction through the camera's tetrad to a photon momentum (T02), start at
    the camera. Used within about 1,000 M.
  - *Telescope*: for a distant camera, Float32 cannot hold both the distance and the impact
    parameter. The CPU computes in Float64 the direction to the hole, the distance and the
    impact-plane scale; the shader builds each ray's entry point on a sphere around the hole
    from the pixel's offset on the impact plane. Parallel rays with the perspective correction.
  - A hole smaller than half a pixel is skipped; its light bending of the sky is not visible.
- **Shortcut.** If the ray's flat-space closest approach to every hole exceeds the far limit
  (about 30 M, tier dependent), bend it by `weakDeflection` and sample the sky. No march.
- **March.** Fourth-order Runge-Kutta on T02's `geodesicRhs`, step `h = k * (distance to the
  nearest horizon)` clamped below and above, at most `budget.maxSteps`. Each step tests:
  - *Horizon*: inside `r+ (1 + eps)` of a hole (for a camera outside): black, stop. For a
    camera inside, continue to the step cap or the ring; a ray still inside at the cap is black.
  - *Disk*: sign change of height above the hole's equatorial plane, between the inner and
    outer radius. Find the crossing point by a secant step. Colour from T03 at `g T`; the disk
    is opaque, so stop. (The far side over the top and the under-side image are separate
    crossings found by other rays; nothing special is needed.)
  - *Spheres*: up to `MAX_SPHERES` nearby bodies as spheres; segment-sphere intersection per
    step. Stars emit a limb-darkened blackbody at their temperature; planets are lit by the
    brightest star along a straight line (an approximation: the light that lights them is not
    bent).
  - *Escape*: beyond the far sphere and moving outward: finish with the weak deflection for the
    rest of the way and sample the sky cube (T05) with the direction transformed back to the
    sky's frame. Scale brightness by `g^4` for the camera's own motion and potential (the sky
    is at rest far away), and shift each star's colour consistently with a per-texel
    temperature when T05 provides one.
- **Photon ring.** Rays that wind near the photon orbit need the most steps; the step rule must
  keep them stable. Under-resolved rings alias: jitter the sample position per frame and let
  T06 accumulate when the camera rests.
- **Uniforms.** From `FrameContext`: the camera (render units), the holes (mass, spin axis,
  position in render units, disk spec, table offsets), the spheres, the sky cube, the blackbody
  table, the budget. Everything is relative to `RenderFrame.origin`; no absolute coordinate.
- **Cost controls**, in the order the adaptive controller (T06) may use them: lens scale, step
  cap, far limit.
- **Inside the horizon**: no special case in the shader beyond the termination rule; check the
  view against T02's reference for a slice observer at `r = 1.5 M`, spin 0.
- **Dev page** `dev/lens.html`: one hole, sliders for spin, inclination, distance, disk rate;
  toggles for the debug views (step count heat map, `g` map, first-hit distance, which branch
  each pixel took).
- **Notes**: the shadow, the ring, why the picture is what a camera would record, single rays.

## Interfaces

`layer.ts` (the layer); `measure.ts`: `measureShadow(pixels, width, height)` returning the
shadow's width and height in pixels, used by tests and by T17; a `debugView` setting.

## Checks

- Node: `measureShadow` on synthetic images; uniform packing; the telescope and local set-ups
  give the same entry point where they overlap (in Float64, mirroring the shader's arithmetic).
- On the GPU through `dev/lens.html` and then T17: shadow diameter of a spin-0 hole seen from
  1,000 M is `2 sqrt(27) M` to 1 percent; at spin 0.998 seen edge-on the shadow is displaced
  and flattened on the prograde side by the amounts T02's reference gives; the disk's
  approaching side is brighter by the factor the reference gives at three radii; a 64 by 64
  grid of pixels agrees with `traceRay` in outcome for at least 99 percent, and in sky
  direction to 1e-3 rad where both escape.
- No NaN anywhere on screen for a camera at 1.01 `r+`, on the spin axis, in the equatorial
  plane, and inside the horizon (a NaN-detecting debug view stays clear).
- Frame time on the development GPU at the desktop tier, 1440p: the lens pass within 10 ms for
  a hole filling a third of the screen. Print the measurement in the report.
- `npm run check:task -- T04` passes.

## Progress

- [ ] Layer skeleton, uniforms, both camera models
- [ ] March with horizon and escape; sky sampling
- [ ] Disk crossing and colour
- [ ] Spheres
- [ ] Weak-field shortcut and sub-pixel skip
- [ ] Debug views and dev page
- [ ] Accuracy against the reference; no-NaN sweeps
- [ ] Performance measured
- [ ] Notes

## Revisions

- **Rev 2 (build-out, with T25):** the several-hole picture: tune step rule and termination
  for two to four holes, the hand-over to one remnant term during merger, and the label shown
  with it. Check against T02's superposed reference.
- **Rev 3 (build-out):** lensed gas volume inside the march (see `BACKLOG.md`).

## Decision log

- 2026-12-04. RK4 with a distance-scaled step rather than an adaptive embedded pair: a fixed
  cost per step and no per-pixel rejection loop suit a fragment shader; accuracy is checked
  against the Float64 reference instead.
- 2026-12-04. The disk is opaque and infinitely thin in the first version, so the march stops
  at the first crossing; no volume integration is needed for the picture to be correct.
