---
id: T26
title: Wave visuals, the rippling grid and the wavefront slice
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/render/gw/
  - tests/render/gw/
  - dev/gw.html
  - dev/gw.ts
depends: [T00, T01, T06, T25]
updated: 2026-12-04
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

## Progress

- [ ] History texture and the field function (GLSL and mirror)
- [ ] Grid geometry, per-cell displacement, exaggeration and its label
- [ ] Slice with colour map and plane control
- [ ] Extent and scale handling
- [ ] Notes
- [ ] Smoke checks handed to T17

## Decision log

- 2026-12-04. Displace each cell about its own centre: displacing about the source would show
  the far cells moving most, which is the opposite of the truth.
