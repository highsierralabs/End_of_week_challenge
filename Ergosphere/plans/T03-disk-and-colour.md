---
id: T03
title: Accretion disk and blackbody colour
status: done
milestone: first-version
owner: Claude Code (T03 builder)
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

As built (everything is re-exported by `index.ts`; lengths in the shader are in units of the
hole's mass, temperatures in kelvin):

- `flux.ts`: `pageThorneFlux(r, M, chi, mdot)` (sim units), `pageThorneShape`, `pageThorneRoots`,
  `fluxPeak(chi)`, `efficiency(chi)`, `eddingtonLuminosity(M)` and `eddingtonLuminosityWatts(M)`,
  `eddingtonAccretionRate(M, chi)`, `diskAccretionRate(spec, hole)`, `diskLuminosity(spec, hole)`,
  `radiatedOutside(r, chi)`, `diskTemperature(r, spec, hole)`, `peakTemperature(spec, hole)`,
  `displayTemperature(T, spec, hole)`, `diskSpin(hole)`.
- `redshift.ts`: `diskRedshift(r, a, b)` with `b = L_z / E` of the photon, `diskOmega`, `diskUt`,
  `diskFourVelocity(pos, a)` as `(u^t, u^x, u^y, u^z)` in the hole's Kerr-Schild frame.
- `params.ts`: `diskShaderParams(spec, hole)` and `diskParamsInto(out, offset, p)`
  (`DISK_PARAM_FLOATS` = 16 per disk), `pageThorneFluxNorm`, `diskTemperatureShown`,
  `diskModulationAmount(spec)`.
- `modulation.ts`: `diskModulation`, `diskModulationPhase(time, period)` (computed on the CPU).
- `blackbody.ts`: `BLACKBODY_TABLE` (`{ size: 512, data: Float32Array, exact }`, one RGBA32F row,
  nearest filtering), `blackbodyLookup`, `blackbodyRadiance`, `blackbodyXYZ`,
  `blackbodyChromaticity`, `planckRadiance`, `xyzToLinearSrgb`.
- `selftest.ts`: `diskSelfTest()` gives the inputs, the Float64 reference, the table to upload
  and `compare(result)`; its header shows the five lines T17 needs.
- `notes.ts`: six notes under the feature `disk`.

What the lens pass does at a disk crossing at Kerr-Schild radius `r` (units of M), point `p`:

```glsl
float flux = pageThorneFluxNorm(r, a, roots, coef) * diskModulation(p.xy, diskOmega(r, a), phase, amount);
float g = diskRedshift(r, a, lz / energy) * cameraFactor;          // one hole
float kelvin = g * diskTemperatureShown(flux, shownPeakKelvin);
vec3 colour = blackbodyRadiance(u_blackbodyTable, kelvin, logExposure);
```

## Checks (tests under `tests/physics/disk/`; all pass, see Progress)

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

- [x] Flux, efficiency, Eddington scaling, temperature
- [x] Redshift factor
- [x] Blackbody table and gamut handling
- [x] Display mapping and the optional modulation
- [x] GLSL chunks and self-test shader
- [x] Notes

Measured on 2026-12-04 (printed by the tests):

- Efficiency 0.0572 (spin 0), 0.4226 (spin 1), 0.3210 (spin 0.998); 0.318 and 0.324 at 0.9978
  and 0.9982, as Thorne 1974 Table 1.
- Flux peak at 9.5509 M for spin 0 with `F_max = 1.3678e-5 Mdot/M^2` (Thorne: 1.37e-5), and at
  1.5632 M for spin 0.9982 with `4.9834e-3` (Thorne: 0.00498).
- Closed form against the integral of Page and Thorne eq. 12: worst relative difference 5.5e-10.
  Luminosity integral against the binding energy over 200 spins: worst 3.9e-9.
- Peak temperature 7.02e6 K for 10 solar masses at the Eddington rate without spin, 1.97e7 K at
  spin 0.998, 2.79e5 K for 4e6 solar masses.
- Chromaticity: 2856 K gives (0.44623, 0.40866) against the CIE's (0.44758, 0.40745); 5772 K and
  6504 K are within 0.0003 of the Kim et al. locus; worst difference from that locus between
  1,700 K and 25,000 K is 0.0036, at the cold end. Gamut edge at 1,910 K.
- Table: 512 entries, 8,192 bytes, built in about 11 ms; interpolation error at most 3.4e-3 in
  a colour component (at 552 K) and 2.7e-3 in log luminance.
- GLSL self-test, 256 cases through the kit's `runSelfTest` in headless Chromium: passed on
  ANGLE over Direct3D 11 (a discrete desktop GPU) with the worst output at 0.10 of its
  allowance, and on SwiftShader at 0.12; no NaN. The scratch page is `shots/t03-selftest.*`
  (not tracked); T17 owns the permanent run.

## Decision log

- 2026-12-04. Colour from a blackbody at `g T`, not from intensity scaled by `g^4` and a fixed
  hue: it is exact and it needs one table.
- 2026-12-04. Default to a display temperature mapping, with true colour one switch away,
  because true colour is uniformly blue-white and hides the physics the visitor came to see.
- 2026-12-04. No CIE table is shipped; the colour-matching functions are the analytic fit of
  Wyman, Sloan and Shirley (2013, JCGT 2(2), eq. 4 and Table 1). The CIE's download page shows a
  copyright notice and no licence, and its metadata link returned 404 on this day, so the
  table's terms for a public MIT repository are unclear (AGENTS.md rule 10). The fit is a
  formula from a paper. Cost: the measured chromaticity differences above. If the operator
  settles the terms, swapping the three functions in `cmf.ts` for the table is a local change.
- 2026-12-04. Source of the flux: the ADS scan of Page and Thorne (1974) itself. The scan
  renders eq. 15n badly (the factor 3/2M and the 3/2 a* ln term), so the closed form is pinned
  by a test to the integral of eq. 12 and to the two values of `F_max` in Thorne (1974).
- 2026-12-04. The weights of eq. 15n are coded as `(3/4) x_i (1 - x_i^2)^2 / ((x_i - x_j)(x_i - x_k))`,
  equal to the printed form because `x_i` is a root, and free of the 0/0 the printed form has at
  spin 0. The flux functions clamp spin to `1 - 1e-8`, where the closed form degenerates.
- 2026-12-04. Orbit quantities (innermost stable orbit, E, Omega, u^t) come from T02's
  `iscoRadius` and `circularOrbit` through `orbit.ts`; no copy in TypeScript. `efficiency`
  uses `E^2 = 1 - 2M/(3 r_ms)` (Bardeen, Press, Teukolsky 1972 eq. 2.20 as an equality) because
  the general E is 0/0 at spin exactly 1; a test ties the two together.
- 2026-12-04. In GLSL, `diskOmega` and `diskUt` are written out in the `disk` chunk, as this
  plan says, although AGENTS.md says Kerr functions live only in T02's `kerr` chunk, which did
  not exist yet. Their TypeScript twins call T02, so the self-test pins the GLSL to T02's
  reference. If T02's chunk gains the same two functions, call those and delete ours.
- 2026-12-04. The shader never sees SI. The CPU sends the roots, the weights, one over the
  flux at the disk's hottest ring and the temperature that ring is shown at; the shader
  computes flux relative to the peak and its fourth root. A disk cut off inside its natural
  peak is normalised to its outer edge.
- 2026-12-04. `mdot = 1` means a disk reaching out for ever radiates the Eddington luminosity.
  `diskLuminosity` reports what the disk between its edges radiates (a third of that for a
  spin-0 disk cut at 20 M), from Thorne (1974) eq. A2' re-derived from Page and Thorne eq. 32b
  and 33 and checked against the integral.
- 2026-12-04. The table stores linear sRGB of luminance 1 and the natural log of luminance,
  512 entries even in log temperature from 500 K to 1e8 K; the chunk interpolates by hand with
  `texelFetch` (no reliance on linear filtering of 32F). Outside the range the colour is held
  and the log luminance continues along the last slope. On a half-float texture the log
  luminance would be good to about 3 percent in brightness: upload it as RGBA32F.
- 2026-12-04. `diskRedshift` returns 0 for a photon the gas could not have emitted and never
  more than 16: a dark pixel is safer under bloom than a huge one.
- 2026-12-04. The pattern uses an integer hash so that GLSL and TypeScript agree bit for bit;
  two layers half a period apart cross-fade so it never winds up; the phase is computed on the
  CPU in Float64 because simulation time does not fit a Float32. It multiplies the flux (so
  the colour stays a blackbody's), is at most 8 percent, and is 0 when `displayKelvin` is null.
- 2026-12-04. Function names for temperatures follow this plan (`peakTemperature`,
  `displayTemperature`), not the AGENTS.md pattern `...Kelvin`: kelvin is the only temperature
  unit in the build and `DiskSpec.displayKelvin` already fixes it. Watts are named
  (`eddingtonLuminosityWatts`).
- 2026-12-04. `BLACKBODY_TABLE` is built when the module is first imported (about 11 ms), so
  that it is a plain constant as the Interfaces section promised.
