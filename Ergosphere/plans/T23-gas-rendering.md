---
id: T23
title: Gas rendering and the disruption panel
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/render/gas/
  - src/ui/tde/
  - tests/render/gas/
  - tests/ui/tde/
depends: [T00, T01, T02, T03, T06, T12, T21, T22]
updated: 2026-12-04
---

# T23 Gas rendering and the disruption panel

## Goal

Make the fluid visible and legible: the star as glowing gas that stretches into a stream and
winds into a disk, and a panel that shows what the debris is doing against what theory says.

## Approach

- **Layer** (`src/render/gas/layer.ts`, stage `scene`): draws straight from the fluid's
  particle textures (T22's `textures`), one instanced camera-facing splat per particle, no
  readback.
  - Splat radius from the smoothing length; Gaussian falloff; additive blending into the HDR
    scene target, so overlapping gas adds up to a column brightness.
  - Colour: temperature from specific internal energy (`T = (gamma - 1) u mu m_p / k`, with a
    stated mean molecular weight) through T03's blackbody table at `g T`, where `g` is the
    special-relativistic Doppler factor from the particle's velocity relative to the camera
    and the gravitational factor `sqrt(1 - 2M/r)` of the dominant hole (labelled approximate
    for spin). As with the disk, a display mapping keeps the range visible: debris spans from
    thousands to millions of kelvin, and true colour would make it all one white. Same switch
    as the disk.
  - Brightness per particle proportional to mass times an emissivity that rises with
    temperature and density (thermal emission of optically thin gas as the first model;
    labelled).
  - **Lensing**: within the lens map's range of a hole, displace each splat to its first image
    with T02's `lensmap` chunk (Beloborodov 2002); beyond it, straight. Depth-test against the
    lens distance target so gas behind the shadow is hidden. No second images; the notes say so.
  - A dense intact star must read as a star, not a fuzzy ball: while a pool is still compact,
    cross-fade from T16's sphere to the splats over the first moments after it is resolved.
- **Panel** (`src/ui/tde/panel.tsx`), shown while any pool is alive or was recently:
  - Mass budget as a stacked bar: still in the core, bound and returning, unbound, accreted.
  - Fallback rate against time on log axes (Canvas 2D): the measured rate from the particles'
    orbital energies (T21's `fallbackFromParticles`, fed by a low-rate readback of energies
    that T22 exposes) and the `t^(-5/3)` line; the predicted return time of the most bound
    debris and the Eddington rate marked.
  - Penetration factor, tidal radius, fate (disrupted, partial, swallowed whole) in words.
  - "Follow the stream" and "follow the core" camera buttons.
- **Scenarios** (`src/render/gas/scenarios.ts`): a Sun-like star and a 1e6 solar mass hole at
  `beta = 1`; a deep plunge at `beta = 3` around a spinning hole; a partial disruption; a red
  giant losing its envelope; a white dwarf and an intermediate-mass hole; three stars arriving
  one after another; a star against a 1e9 solar mass hole (swallowed whole, with the reason).
- **Notes**: reading the stream, why the debris heats where it strikes itself, what the colours
  mean, what is missing (no radiation pressure, no magnetic fields, splats not a lensed volume).

## Checks

- Node: temperature from internal energy against a hand value; the Doppler factor's limits;
  panel reducers (mass budget sums to the star's mass; rate curve from synthetic energies).
- On the GPU: summed radiance of a resting star's splats matches T16's sphere for the same
  star within 20 percent, so the cross-fade does not flash; splats behind the shadow are
  hidden; no flicker when the anchor or the frame of reference changes.
- 16,384 splats cost under 2 ms at the desktop tier on the development GPU (print it).
- In the browser: the `beta = 1` scenario shows a stream, a return and a ring of gas within
  two minutes at the scenario's warp; the panel's bars add up at every moment.
- `npm run check:task -- T23` passes.

## Progress

- [ ] Splat layer from particle textures
- [ ] Temperature, Doppler, display mapping
- [ ] Lens displacement and depth test
- [ ] Star-to-gas cross-fade
- [ ] Panel: mass budget, fallback plot, fate
- [ ] Scenarios and notes
- [ ] Smoke checks handed to T17

## Revisions

- **Rev 2 (build-out):** gas as a lensed volume in the ray march, with T04 rev 3. See
  `BACKLOG.md`.

## Decision log

- 2026-12-04. Splats with a first-image displacement before a lensed volume: it shows the
  stream wrapping the hole on day one of the fluid, and the volume can replace it later
  without changing the fluid.
