---
id: T05
title: The sky, a real star catalogue
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/render/sky/
  - tests/render/sky/
  - scripts/build-stars.mjs
  - data-src/stars/
  - public/data/stars.bin
  - dev/sky.html
  - dev/sky.ts
depends: [T00, T01]
updated: 2026-12-04
---

# T05 The sky, a real star catalogue

## Goal

The background the lens bends (architecture §5.2): the real naked-eye sky as an HDR cube map,
built in the page from a compact catalogue file, in the right place and the right colours.

## Approach

- **Source and licence first.** The Yale Bright Star Catalogue, 5th revised edition (Hoffleit
  and Warren 1991; catalogue V/50 at CDS, also at NASA's HEASARC). Before anything ships:
  fetch it from an official archive, read the terms that come with it, and record in
  `data-src/stars/SOURCE.md` the address, the retrieval date, the file's SHA-256 and the terms
  in the archive's own words. The design assumes it is free of copyright restrictions; that is
  an assumption until this step is done. If the terms do not allow redistribution in an
  MIT-licensed public repository, use the Hipparcos main catalogue (ESA 1997) cut at magnitude
  6.5 under ESA's terms instead, and record the change here and in `THIRD-PARTY.md` (T00).
  Do not use a derived database with a share-alike licence.
- **Build script.** `scripts/build-stars.mjs` reads the raw catalogue in `data-src/stars/`
  (kept in the repository as provenance if the terms allow; otherwise fetched by the script
  and only the checksum kept) and writes `public/data/stars.bin`: a small header (magic,
  version, count, epoch) then per star J2000 right ascension and declination (two Uint16 are
  not enough for sub-pixel placement at 2048 per face: use Float32 or 24-bit fixed), visual
  magnitude (Int16, millimagnitudes), B-V (Int16, millimagnitudes), and the catalogue number.
  Stars without a magnitude or position (the catalogue has a few non-stellar entries) are
  dropped; print the counts. Deterministic output; the script is run by hand, not in the build.
- **Loader.** Fetch `./data/stars.bin` (relative URL), parse, validate the header.
- **Cube map.** Render the stars as points into the six faces of an RGBA16F cube
  (`budget.skyCube` texels per edge). Each star deposits flux, not a fixed brightness:
  `flux ~ 10^(-0.4 V)`, spread over a small Gaussian footprint (about 1.5 texels) so a star is
  not a single hot texel that flickers under the lens, and so its total is independent of where
  in a texel it falls. Colour from B-V through the temperature fit of Ballesteros (2012) and
  T03's blackbody table. Additive blending; mipmaps for minification.
- **Frame.** The cube is in the equatorial J2000 frame. Export the fixed rotation to the
  simulation's frame; the first version takes the simulation's axes as J2000 ecliptic (so the
  solar system's plane is the xy-plane) and the scenarios of known holes orient the spin as
  T09's data says, or arbitrarily with a note where it is not known.
- **Calibration.** One number links catalogue flux to scene radiance so the stars sit at a
  believable level beside a disk; the exposure control (T06) does the rest. The notes say the
  stars are brighter relative to the disk than a real exposure would show.
- **Labels (optional in the first version).** Names of the twenty brightest stars and a few
  constellations' stars for the overlay stage, off by default.
- **Notes**: what the sky is, how many stars, that a lensed star is drawn as a stretched texel
  (architecture §5.10), the source and its terms.

## Interfaces

`src/render/sky/index.ts`: `loadSky(gfx, budget): Promise<Sky>` with `cube` (the texture),
`toSim` (a `Mat3`), `stars` (the parsed arrays, for labels and tests). The lens pass samples
`cube`. `layer.ts` is not needed: the sky is drawn by the lens pass, not as its own layer.

## Checks

- Node: the parser round-trips a synthetic file; the built file has between 9,000 and 9,110
  stars; Sirius, Canopus and Vega are present at their catalogue positions to an arcsecond and
  magnitudes to 0.01; the B-V to temperature fit gives about 5,800 K at 0.65 and about 10,000 K
  at 0.0; the direction-to-cube-face mapping and its inverse agree.
- On the GPU (`dev/sky.html`): Orion's belt and the Southern Cross look right against a
  planetarium picture; the summed flux in the cube equals the catalogue's summed flux to 1
  percent; no single texel dominates when the cube is minified.
- `public/data/stars.bin` is under 150 kB.
- `npm run check:task -- T05` passes.

## Progress

- [ ] Source fetched, terms read and recorded
- [ ] Build script and binary
- [ ] Loader and parser
- [ ] Cube map rendering and colour
- [ ] Frame rotation
- [ ] Dev page checked
- [ ] Notes

## Decision log

- 2026-12-04. A catalogue rendered into a cube in the page, not a photograph of the sky: it is
  small, it is sourced star by star, and it is HDR, so a lensed star brightens correctly.
