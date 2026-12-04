---
id: T02
title: Kerr spacetime, in TypeScript and GLSL
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/physics/kerr/
  - tests/physics/kerr/
depends: [T00]
updated: 2026-12-04
---

# T02 Kerr spacetime, in TypeScript and GLSL

## Goal

The one implementation of the Kerr metric that the renderer, the dynamics, the fluid, the ship
and the overlays all use (architecture §5.1): a Float64 reference in TypeScript and a GLSL chunk
that is its line-for-line port.

## Approach

Work in the hole's own frame: mass `M`, spin `a = chi M` along +z, hole at the origin, in
Kerr-Schild Cartesian coordinates. A caller with a spin in another direction rotates in and out
with `basisFromAxis` (contracts).

- **Metric pieces.** `ksRadius(x, a)`; `H` and `l`; their analytic spatial gradients. Guard the
  ring (`r -> 0` on the equator) by flooring `r`.
- **Hamiltonian right-hand side.** `geodesicRhs(x, p, hole): { dx, dp }` for
  `Hm = (1/2)(eta^{mu nu} - 2 H l^mu l^nu) p_mu p_nu`, valid for null and timelike momenta.
  Analytic derivatives, not finite differences: the GLSL port runs in Float32, where a
  difference of nearby metric values has no digits left.
- **Coordinate-time acceleration.** `geodesicAccel(x, v, hole): Vec3`, the acceleration
  `d^2 x / dt^2` of a test body with coordinate velocity `v` (architecture §5.5, law 2), and
  `properTimeRate(x, v, hole) = dtau/dt`. Derive it from the same `H` and `l` (the Christoffel
  symbols of a Kerr-Schild metric have a compact form) and test it against the Hamiltonian form.
- **Constants of motion**, for tests and for the disk's redshift: energy `E = -p_t`, axial
  angular momentum `L_z`, Carter's constant.
- **Radii.** Horizon, ergosphere at a polar angle, equatorial photon orbits (prograde and
  retrograde), innermost stable circular orbit (both), marginally bound orbit; circular-orbit
  `Omega`, `u^t`, specific energy and angular momentum (Bardeen, Press, Teukolsky 1972).
- **Observers.** `sliceObserver(x, holes)`: the unit normal of the Kerr-Schild time slices and
  an orthonormal tetrad aligned with given camera axes; `tetradFor(x, u, axes)`: Gram-Schmidt in
  the metric for any four-velocity (the ship). `photonMomentum(tetrad, direction)`.
- **Superposition.** The same functions for a list of `HoleParams` (architecture §5.4): sum the
  `H l l` terms, each in its own frame. One hole must reduce to the exact case bit for bit.
- **Weak field.** `weakDeflection(b, M)`: `4M/b + (15 pi / 4) M^2 / b^2`, used by the lens pass
  for distant rays; state the error against the integrated value at 30 M in a test.
- **Light-bending map** (`lensmap`): Beloborodov (2002), `1 - cos(alpha) = (1 - cos(psi))(1 -
  2M/R)`, giving the apparent impact parameter of a point at radius `R` and angle `psi` from the
  line of sight. Used by rasterized layers to place first images.
- **GLSL chunks** `kerr` and `lensmap` in `src/physics/kerr/kerr.glsl.ts`: the same function
  names as the TypeScript, `highp`, uniform arrays of `MAX_HOLES`, loops with constant bounds.
  Which sign of `a` means which sense of rotation is fixed by a test, not by convention: the
  prograde photon orbit is the smaller one.
- **Reference integrator** `traceRay(camera, direction, holes, opts)` in Float64 (adaptive
  Runge-Kutta), returning the outcome (captured, escaped with direction, disk crossings). It is
  the oracle for T04 and for the shader self-test; it is not used at run time.
- **Notes** (`notes.ts`): what a horizon, the ergosphere, the photon orbit and the innermost
  stable orbit are, in a visitor's words, with sources.

## Interfaces

`src/physics/kerr/index.ts`: the functions above. `kerr.glsl.ts`: `KERR_CHUNK`, `LENSMAP_CHUNK`
and `KERR_SELF_TEST` (a fragment shader for T01's harness that evaluates `geodesicRhs` and the
radii for a table of inputs).

## Checks (tests under `tests/physics/kerr/`)

- Radii: spin 0 gives horizon 2, photon orbit 3, innermost stable orbit 6 (in M); spin 1 gives
  1 and 4 for the photon orbits and 1 and 9 for the stable ones; spin 0.998 against the values
  of Bardeen et al.
- A photon launched tangentially at the photon orbit stays on it for several turns (to a
  tolerance that shrinks with step size); slightly inside it is captured, slightly outside it
  escapes.
- The critical impact parameter for capture is `sqrt(27) M` at spin 0; for an equatorial view of
  a spin-1 hole the shadow's edges sit at the published `-7M` and `+2M`. Confirm these two from
  Bardeen (1973) before asserting them.
- Deflection at large `b` approaches `4M/b`.
- Along 1,000 random geodesics (null and timelike, spins 0 to 0.998) `Hm`, `E`, `L_z` and
  Carter's constant drift by less than 1e-9.
- `geodesicAccel` agrees with differentiating the Hamiltonian trajectory; a circular orbit at
  radius `r` has the Bardeen `Omega`; a body dropped from rest far away crosses the horizon in
  finite coordinate time and proper time `(4/3) M` from `r = 2M` to the centre at spin 0.
- Frame dragging: a body dropped from rest outside a spinning hole acquires the hole's sense of
  rotation.
- `properTimeRate` is `sqrt(1 - 2M/r)` at rest and `sqrt(1 - 3M/r)` on a circular orbit at spin 0.
- Tetrads are orthonormal in the metric to 1e-12, inside the horizon too.
- The Beloborodov map against `traceRay` for `R` from 3 M to 100 M: error within the paper's
  stated bound.
- N = 1 superposition equals the single-hole functions exactly.
- The GLSL chunk passes `scripts/check-glsl.mjs`; its self-test is run by T17 on the GPU.

## Progress

- [ ] Metric pieces and Hamiltonian right-hand side
- [ ] Coordinate-time acceleration and proper-time rate
- [ ] Radii, circular orbits, constants of motion
- [ ] Observers and tetrads
- [ ] Superposition
- [ ] Reference integrator
- [ ] Light-bending map
- [ ] GLSL chunks and self-test shader
- [ ] Notes

## Decision log

- 2026-12-04. Analytic derivatives of `H` and `l`, because the port runs in Float32.
- 2026-12-04. The free camera's observer is the normal of the Kerr-Schild time slices: it exists
  everywhere outside the singularity, and far from the hole it is the static observer.
