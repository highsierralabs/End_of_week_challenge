---
id: T03
title: Accretion disk and blackbody colour
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/physics/disk/
  - tests/physics/disk/
depends: [T00]
updated: 2026-12-04
---

# T03 Accretion disk and blackbody colour

## Goal

What the disk emits and what colour a hot surface is (architecture §5.2, §5.3): the
Page-Thorne flux, the temperature profile, the redshift factor, and one table from temperature
to linear colour. TypeScript reference plus the GLSL chunks `disk` and `blackbody`.

## Approach

- **Flux.** `pageThorneFlux(r, M, chi, mdot)`: the closed form of Page and Thorne (1974,
  equation 15n; the three roots `x1, x2, x3` of `x^3 - 3x + 2 chi = 0`). Take the expression
  from the paper. Zero at and inside the innermost stable orbit.
- **Accretion rate.** The scene stores `mdot` in Eddington units:
  `L_Edd = 4 pi G M m_p c / sigma_T`, `Mdot_Edd = L_Edd / (eta c^2)`, with `eta = 1 - E_isco`
  for the spin. Export `efficiency(chi)`, `eddingtonLuminosity(M)`, `diskLuminosity(spec, hole)`.
- **Temperature.** `T(r) = (F / sigma_SB)^(1/4)` in kelvin; `peakTemperature(spec, hole)`.
- **Redshift.** For one hole, with the gas on circular geodesics, `1/g_disk = u^t (E - Omega
  L_z)` per unit photon energy at infinity, using T02's `Omega` and `u^t`; the lens pass divides
  by the camera's `-p . u`. For several holes fall back to the general `p . u` with the gas
  velocity of the disk's own hole.
- **Blackbody table.** Integrate Planck's law against the CIE 1931 2-degree colour-matching
  functions (the published 5 nm table; it is a standard and freely reproducible, record its
  source in `data-src/` through T09 or keep it inside this folder with its citation) from 500 K
  to 1e8 K on a log grid. Store `XYZ / T^4`-normalised chromaticity and absolute luminance
  separately so the shader can interpolate without losing range. Convert XYZ to linear sRGB;
  out-of-gamut colours (below about 1,900 K) are desaturated towards the white point along a
  line of constant luminance, and the notes say so.
- **Display temperature mapping** (architecture §5.3): `displayTemperature(T, spec, hole)`
  scales so that the disk's peak maps to `spec.displayKelvin`; `null` means true colour.
- **Texture of the disk.** A thin steady disk is featureless, and a featureless disk hides its
  own rotation. Provide an optional, clearly labelled procedural modulation (a few percent of
  brightness, advected at `Omega(r)`, sheared, seamless) so motion is visible; off in "true"
  mode. It is decoration and the notes say so.
- **GLSL chunks**: `disk` (flux, temperature, `Omega`, `u^t`, the redshift factor, the
  modulation) and `blackbody` (table lookup from a small float texture; T03 exports the
  `Float32Array` and its size, the lens pass uploads it).
- **Notes**: why one side is brighter, why the far side appears over the top, why the inner
  edge is where it is, the colour mapping.

## Interfaces

`src/physics/disk/index.ts`: the functions above and `BLACKBODY_TABLE`. `disk.glsl.ts`:
`DISK_CHUNK`, `BLACKBODY_CHUNK`, `DISK_SELF_TEST`.

## Checks (tests under `tests/physics/disk/`)

- Efficiency: 0.0572 at spin 0, 0.4226 at spin 1, about 0.32 at 0.998.
- Flux at spin 0 peaks near `r = 9.55 M`; flux is zero at the innermost stable orbit and falls
  as `r^-3` far out.
- `integral of 2 * 2 pi r F dr` (with the relativistic area and energy-at-infinity factors of
  Page and Thorne) equals `eta Mdot c^2` to 1e-3.
- Peak temperature of a 10 solar mass hole at one Eddington is of order 1e7 K and scales as
  `M^(-1/4)`.
- The blackbody table reproduces the published chromaticity of 2856 K (CIE illuminant A), 5772 K
  and 6504 K to 0.002 in `x, y`, and the Stefan-Boltzmann total when integrated without the
  colour functions.
- A redshifted Planck curve equals the Planck curve at `g T` (the invariance the renderer
  relies on), numerically.
- Redshift: at spin 0, a face-on distant observer sees `g = sqrt(1 - 3M/r)` from radius `r`.
- GLSL passes the gate; self-test run by T17.

## Progress

- [ ] Flux, efficiency, Eddington scaling, temperature
- [ ] Redshift factor
- [ ] Blackbody table and gamut handling
- [ ] Display mapping and the optional modulation
- [ ] GLSL chunks and self-test shader
- [ ] Notes

## Decision log

- 2026-12-04. Colour from a blackbody at `g T`, not from intensity scaled by `g^4` and a fixed
  hue: it is exact and it needs one table.
- 2026-12-04. Default to a display temperature mapping, with true colour one switch away,
  because true colour is uniformly blue-white and hides the physics the visitor came to see.
