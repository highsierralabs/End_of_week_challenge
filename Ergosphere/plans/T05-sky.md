---
id: T05
title: The sky, a real star catalogue
status: done
milestone: first-version
owner: Claude Code (T05 builder)
owns:
  - src/render/sky/
  - tests/render/sky/
  - scripts/build-stars.mjs
  - data-src/stars/
  - public/data/stars.bin
  - public/data/stars-faint.bin.gz
  - dev/sky.html
  - dev/sky.ts
depends: [T00, T01, T03]
updated: 2026-12-05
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
  **Outcome (2026-12-04): the Yale catalogue's terms do not allow it, so the fallback is used.
  ESA's terms for the fallback are CC BY-NC 3.0 IGO: the star file is a non-commercial
  carve-out from the repository's MIT licence. See the Decision log and `SOURCE.md`.**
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

As built (everything below is exported by `src/render/sky/index.ts`):

- `loadSky(gfx, budget, options?)`: fetches `./data/stars.bin` (relative to the page; a page in
  a subfolder passes `{ url }`), draws the cube at `budget.skyCube`, resolves to a `Sky`.
  `createSky(gfx, catalog, size, options?)` is the same without the fetch; `fetchStars(url?)`
  is the fetch alone. `options.fluxV0` overrides the calibration.
- `Sky` satisfies the contract's `SkyResource`: `cube`, `toSim`; plus `stars`, `size`, `hdr`,
  `sigma`, `fluxV0`, `totalFlux`, `credit`, `redraw()`, `dispose()`.
  **`cube` is a getter and its handle changes after a restored context**: hand the pipeline the
  `Sky` object itself as `FrameContext.sky`, do not copy its fields into a new object.
- **For the lens pass (T04):** `uniform highp samplerCube u_sky;` then
  `texture(u_sky, skyFromSim * dir)` with `skyFromSim = mat3Transpose(sky.toSim)` (given to the
  kit row-major, as every `Mat3`). The cube holds linear sRGB radiance, trilinear, mipmapped,
  seamless. `texture()` picks the level from screen derivatives; across the shadow's edge the
  derivative is huge and the lookup lands in the smallest levels (a faint average of the sky),
  which is the right answer for a pixel that covers a large part of the sky. Use `textureLod`
  or `textureGrad` if the march gives a better footprint.
- **For exposure (T06):** `SKY_FLUX_V0 = 1.8e-5` is the flux (radiance times steradians) of a
  magnitude 0 star. On a 2048 cube that star peaks at radiance about 5, Sirius about 20, and a
  magnitude 6.5 star about 0.013; on a 512 cube all sixteen times lower, with the same flux.
- Pure parts, importable in Node: `parseStars`, `encodeStars`, `findStar` (catalog.ts, which has
  no imports so the build script can load it); `bvToKelvin`, `magnitudeToFlux`, `starColour`;
  `CUBE_FACES`, `dirToCube`, `cubeToDir`, `raDecToDir`, `dirToRaDec`, `texelSolidAngle`;
  `SKY_TO_SIM`, `EQUATORIAL_TO_ECLIPTIC`, `OBLIQUITY_J2000`; `starRadiance`, `skySigma`,
  `depositedFlux`, `buildStarAttributes`; `STAR_NAMES` (37 named stars by Hipparcos number).
- Shaders (`sky.glsl.ts`): `SKY_STAR_VERT`, `SKY_STAR_FRAG`, the chunk `skystar`;
  `SKY_VIEW_FRAG` (the cube through a plain camera, with an optional coordinate grid) and
  `SKY_FACE_FRAG` (one face to a flat target). `SkyProbe` reads faces back and adds up flux:
  T17 can run the same measurements as `dev/sky.html`.
- `notes.ts`: three notes under the feature `sky`.

## Checks

- Node: the parser round-trips a synthetic file; the built file has between 8,700 and 9,110
  stars (the plan said 9,000 to 9,110 for the Yale catalogue; the Hipparcos Catalogue cut at
  V 6.5 has 8,874); Sirius, Canopus and Vega are present at their catalogue positions to an
  arcsecond and magnitudes to 0.01; the B-V to temperature fit gives about 5,800 K at 0.65 and
  about 10,000 K at 0.0; the direction-to-cube-face mapping and its inverse agree.
- On the GPU (`dev/sky.html`): Orion's belt and the Southern Cross look right against a
  planetarium picture; the summed flux in the cube equals the catalogue's summed flux to 1
  percent; no single texel dominates when the cube is minified.
- `public/data/stars.bin` is under 150 kB.
- `npm run check:task -- T05` passes.

## Progress

- [x] Source fetched, terms read and recorded
- [x] Build script and binary
- [x] Loader and parser
- [x] Cube map rendering and colour
- [x] Frame rotation
- [x] Dev page checked
- [x] Notes
- [x] Labels: the table of names (`STAR_NAMES`); drawing them belongs to the overlay stage

Measured on 2026-12-04:

- Star file: 8,874 stars, 115,848 bytes, 92,980 bytes through `gzip -9`. The build prints:
  118,218 rows, 1 without a magnitude, 109,343 fainter than 6.5, 4 placed from the coarse
  position fields, 4 without B-V. A second run gave the same bytes.
- Tests (32 in 2 files): round trip of a synthetic file within 0.040 arcseconds; Sirius, Canopus
  and Vega 0.034, 0.010 and 0.017 arcseconds from their catalogue rows moved to J2000,
  magnitudes exact; `bvToKelvin` 5,778 K at 0.65 and 10,125 K at 0; direction to cube and back
  within 3.4e-16.
- Against the Yale catalogue's J2000 positions (a local comparison; that table is not shipped):
  of its 518 stars of V 4 or brighter, 513 have a star of the file within 5 arcseconds. The
  other five are Yale's two entries for Alpha Centauri (6 arcseconds off), its second entry
  for Mizar (15 arcseconds from the one Hipparcos star there) and two variables it lists at
  magnitude 4 and 2 that Hipparcos has fainter than 6.5 (R Horologii, T Coronae Borealis).
  Median magnitude difference 0.010.
- Flux a unit star leaves in the cube, Float64 reference: 0.9999 to 1.0002 inside a face and on
  an edge, 1.0072 exactly on a corner of the cube (the worst place), mean over 400 random
  places 0.999995.
- GPU, headless Chromium on ANGLE over Direct3D 11 on a discrete desktop GPU, cube 2048: drawn
  in about 65 ms including mipmaps; cube flux / catalogue flux 0.99964 to 0.99965 per channel;
  no bad texel in 25,165,824; star centres within 0.004 texels of prediction; shader against
  its Float64 twin within 0.092 percent over 528 texels; mip levels 1, 2, 3 and 5 hold the
  same flux within 0.003 percent; a lookup by direction finds each of six stars (one a face)
  within 0.067 pixels; minified four times, Sirius's flux is 0.976 to 1.012 of the true value
  over 16 sub-pixel camera offsets with mipmaps, against 0.035 to 4.03 without. All seven
  checks passed again after a simulated context loss. Also passed: cube 1024 and 512 on the
  same GPU; cube 512 on SwiftShader, with a context loss (flux ratio 0.99999 to 1.00000);
  cube 1024 in headless Firefox. No page error, no console warning, no request outside the
  dev server.
- By eye, in screenshots of `dev/sky.html` (north up, east left): Orion with orange Betelgeuse
  upper left, blue-white Rigel lower right, the belt running from Mintaka in the west down to
  Alnitak in the east, on the celestial equator; the Southern Cross with orange Gacrux at the
  top, Acrux at the bottom and the two Pointers to the east; the Plough with its handle to the
  east and Merak and Dubhe pointing at Polaris. Compared with the builder's knowledge of these
  figures and with the names overlay (stars found by Hipparcos number and projected
  independently of the shader), not with a planetarium picture laid alongside.

Not done, not measured:

- `npm run build` and the smoke test were not run with the sky in: nothing imports it yet (T04
  and T14 do). That `public/data/stars.bin` reaches `dist/data/stars.bin` is Vite's documented
  behaviour for `public/`, not something seen here.
- The 8-bit fallback (`hdr: false`, where a GPU cannot draw into half floats) is written and has
  never run: every renderer tried has float targets.
- Memory: a 2048 RGBA16F cube with its mipmaps is about 268 MB of GPU memory by arithmetic
  (6 faces, 8 bytes a texel, a third more for the levels); 67 MB at 1024, 17 MB at 512. Not
  measured. If that is too much for the desktop tier the budget's `skyCube` is the knob (T00).
- No phone was tried.

## Revisions

- **Rev 3 (2026-12-05): the stars as points.** See the section after Rev 2.

### Rev 2 (2026-12-05): visitor QA, a hole with no disk was nearly invisible

Asked for by the orchestrator. A black hole without a disk (Build your own, Gaia BH1, the
merger remnants) was a black shadow on a nearly black, sparse sky.

- [x] Fainter stars: `scripts/build-stars.mjs` 1.1 also writes `public/data/stars-faint.bin.gz`,
  the Hipparcos stars of 6.5 < V <= 7.5 (16,849; same catalogue, same licence, its own credit
  text), in a new compact layout (`STAR_FORMAT_COMPACT`, version 2 in `catalog.ts`: sorted by
  right ascension, byte planes, 0.31 arcsecond steps, magnitudes and colours to 0.01),
  gzipped by the script (114,088 bytes; 219,537 unpacked). `stars.bin` is unchanged, same
  bytes and SHA-256.
- [x] `loadSky` fetches it after the sky is made and `Sky.addStars` draws it into the same cube
  (the handle does not change; `sky.faint`, `sky.totalFlux` follow). The page unpacks it with
  `DecompressionStream` when the bytes start 1f 8b, so a host that sends it with its own
  Content-Encoding works too. Without it (old browser, failed fetch) the sky is as before.
- [x] Tests: the compact format round-trips (worst 0.22 arcseconds), keeps catalogue numbers
  that are far apart, refuses nothing it should take; the shipped faint file is gzipped,
  holds 16,000 to 17,500 stars of 6.5 < V <= 7.5, carries the credit, and shares no star
  with `stars.bin`.
- [x] `SOURCE.md` and the `sky-stars` note say what ships now.

Measured on 2026-12-05 (production build in `shots/qa1/dist`, GPU Chromium at 1440x900, the
picture only; the exposure change of T06 Rev 5 and the aimed cameras of T10 Rev 4 together):
Gaia BH1 mean 0.38 to 1.62 of 255, local maxima above 40 of 255 from 1,269 to 4,740; GW150914's
remnant 0.37 to 1.64, 1,170 to 4,704. The first visit fetches the same bytes as before until
the page is ready (579,350 gzipped in all before, measured; the 500 kB budget was already
exceeded by the scripts), and then the faint file, 114,010 gzipped.

Not done: a diffuse Milky Way. No public-domain map whose terms could be read was looked for
in this revision; nothing invented was added. V <= 8.0 (32,537 stars, 209,928 bytes) was built
and not shipped: about twice the bytes for a picture that differed little at the desktop size.

### Rev 3 (2026-12-05): visitor QA, the stars as points

**Why.** On the phone tier stars were smudges about eleven pixels across. The cube is the floor:
its 512 texels a side are 3.9e-3 rad at a face's centre, six pixels of a 618x1373 phone canvas,
and a star is a Gaussian of 0.75 texels in it (T06 Rev 6 has the measurements).

- [x] `points.ts`: `buildStarPoints(stars)` lists every star in each bin of a 128 by 128 grid per
  cube face that lies within `STAR_POINT_REACH` = 0.006 rad of it, brightest first, capped at
  `STAR_POINT_BIN_MAX` = 24 per bin; two RGBA32F lookup textures, rows of 1024 texels.
  `starPointBin`, `starPoints(table, x, y, z, sigma)` (the radiance of the stars as Gaussians
  of any width up to a quarter of the reach, normalised on the sphere as `starRadiance` is),
  `starPointSigmaOk`, the types `SkyPointTextures`, `SkyWithPoints`, `StarPointTable`.
- [x] Chunk `SKY_POINTS_CHUNK` (`skypoints`, in `sky.glsl.ts`, needs `skystar`): `starPointBin`,
  `starPoints`, the GLSL twins. The pipeline compiles it into its compose pass and compares it
  with the TypeScript on the GPU in its self-test.
- [x] `Sky.points` (a getter: the handles change after a restored context) and `Sky.pointTable`;
  `addStars` rebuilds the table with the fainter stars.
- [x] Tests (`tests/render/sky/points.test.ts`): with the files that ship, 25,723 stars give
  100,991 entries, fullest bin 16, none dropped, 4.8 MB of textures; at 960 directions near
  stars, many by face edges, the table gives what a sum over the whole catalogue gives (worst
  1.4e-16 relative); the brightest star integrated on its tangent plane holds 1.00000 of its
  flux at widths 2e-4, 6e-4 and 1.5e-3 rad; the bins follow `dirToCube` in 2,000 directions.
- [x] Note `sky-lensed-stars`: stars are drawn as points, the stored picture is used only next
  to the shadow.

The cube is unchanged and still used: by the lens pass for its own picture (fallback regions,
debug views, dev pages) and by the pipeline where a pixel's footprint is wider than the table
reaches.

### Rev 4 (2026-12-05): the fainter stars after the first picture, as documented (polish unit)

- [x] `loadSky` fetched `stars-faint.bin.gz` (114 kB) as soon as the bright stars were in,
  though its comment said after the first picture. It now waits for the new option
  `faintAfter` (a promise; the app's "first picture shown"), or by default for two animation
  frames after it resolves (`afterTwoFrames`, exported; at once where there are none, as in
  Node). The app shell was not affected: it passes `faintUrl: null` and fetches them itself after
  the first picture (T14 Rev 5); it could pass `faintAfter` instead.
- [x] `tests/render/sky/defer.test.ts`: the default wait is two frames, not one, and none without
  animation frames.
- [x] `npm run check:task -- T05`: PASS.
### Rev 5 (2026-12-05): the fainter stars' table in slices (backlog D4)

**Found** (CPU profile of the production build, D4): `addStars` held the main thread about 0.3 s
just after the first picture (`buildStarPoints` over both catalogues), a 230 to 316 ms frame gap.
**Change.** `startStarPoints(stars)` builds the same table a slice at a time (`step(deadline)`,
`result()`); `buildStarPoints` runs it to the end. The bins are found with a stamp per bin instead
of a set, the (bin, star) pairs sorted with a counting sort, each bin ordered brightest first with
ties by order as before. `addStars` steps it in slices of at most 4 ms between frames and joins the
stars when it is done; a later call drops an earlier one's build. Test: the table built with a
deadline always past (many slices) is byte for byte the one built in one go
(`tests/render/sky/points.test.ts`). After: no gap over 100 ms after the first picture (T04 Rev 8).

## Decision log

- 2026-12-05 (Rev 3). Each star listed in every bin its reach touches (found by walking four
  circles of 24 points round it), so a lookup reads one bin and no neighbour, also across a
  cube face's edge. The bins use the cube's own face rule, so they are as well defined as the
  cube's texels.
- 2026-12-05 (Rev 3). Reach 0.006 rad: four standard deviations of a star drawn at 0.6 footprints
  fit inside it up to a footprint of 2.5e-3 rad, four times a phone pixel and 2.7 times a desktop
  pixel at 1440x900; wider than that the cube's mip levels are the right answer anyway.
- 2026-12-05 (Rev 3). Bins of 128 a face side (1.6 MB index) rather than finer: the fullest bin of
  the catalogue holds 16 entries and the shader's loop reads at most 24.

- 2026-12-05 (Rev 2). The fainter stars are a second file fetched after the first picture,
  not a longer `stars.bin`: in the old layout V <= 7.5 would have been 262 kB gzipped on the
  first load (measured), against 92 kB now. The compact layout is about 6.8 bytes a star after
  gzip against 10.4.
- 2026-12-05 (Rev 2). The faint file is gzipped by the build script, not left to the host: a
  static host is not known to compress an octet-stream (assumed for GitHub Pages, not
  checked), and the page unpacks it itself.
- 2026-12-05 (Rev 2). Faint limit 7.5, not 8.0: Hipparcos is complete to about V 7.9 + 1.1
  sin|b| (ESA 1997, volume 1, quoted from memory), so 8.0 would be the natural cut, but it
  doubles the bytes; the build script takes `--faint-limit` to change it.
- 2026-12-04. A catalogue rendered into a cube in the page, not a photograph of the sky: it is
  small, it is sourced star by star, and it is HDR, so a lensed star brightens correctly.
- 2026-12-04. **The Yale Bright Star Catalogue is not shipped.** NASA HEASARC's page for it says
  it is provided "solely for the purposes of scientific research", that HEASARC does not own
  the copyright, and that Yale University Observatory or the authors may still hold it; the CDS
  record states no licence. That is not permission to redistribute. The words are in
  `data-src/stars/SOURCE.md`.
- 2026-12-04. **The plan's fallback, the Hipparcos Catalogue (ESA 1997), is used, and it is not
  MIT-compatible either: ESA distributes it under CC BY-NC 3.0 IGO with the credit line
  "Credit: ESA".** It may be shared and adapted with credit, non-commercially. So
  `public/data/stars.bin` is a carve-out from the repository's MIT licence. The orchestrator
  was told before the file was written and decided to go ahead on the precedent of other
  builds in this repository that ship reference data under their sources' terms; the operator's
  own acceptance was still to be asked at closeout. The credit and licence are in the file's
  header, in the note `sky-stars`, and are to go in the third-party notices (the
  orchestrator's file; wording in `SOURCE.md`). No other catalogue looked at states a more
  permissive licence (list in `SOURCE.md`).
- 2026-12-04. The raw catalogue (53 MB) is not kept in the repository; `SOURCE.md` holds its
  address, date, size and SHA-256, and the build script checks the checksum. It was fetched
  from the VizieR mirror at the Center for Astrophysics because CDS's own file server answered
  404 for every file that day. The checksum has therefore not been compared with a copy from
  CDS or ESA.
- 2026-12-04. Positions are moved from the catalogue's epoch J1991.25 to J2000.0 with each
  star's proper motion (Sirius moves 11.7 arcseconds), so the file is what the plan and the
  contract call it: J2000. Parallax and radial velocity are ignored.
- 2026-12-04. Four bright close pairs have no astrometric solution in Hipparcos (among them Xi
  Ursae Majoris, V 3.79). They are kept, placed from the catalogue's identification fields and
  not moved, rather than leaving holes in constellations.
- 2026-12-04. File format: columns, not records, with 24-bit angles (0.08 arcseconds), Int16
  millimagnitudes for V and B-V, a 24-bit Hipparcos number: 13 bytes a star. The credit text
  is part of the header, so the terms cannot be separated from the data. `catalog.ts` has no
  imports so that the build script loads it directly (Node strips the types): one encoder.
- 2026-12-04. A star is a Gaussian in angle on the sphere, of standard deviation 0.75 texels of
  a face centre (full width at half maximum 1.8 texels), cut off at 4 standard deviations and
  normalised exactly. Defined in angle, not in texels, so that a star looks the same on every
  part of every face and needs no special case at edges; the cost is that near the corners of
  the cube, where texels are smaller, a star covers up to about 18 texels across.
- 2026-12-04. Stars are instanced quads, not GL points: a point is clipped by its centre, so a
  star just across a face's edge would leave nothing on this face. Each face draws all stars;
  the vertex shader throws out those that cannot reach it.
- 2026-12-04. The cube is a raw GL texture owned by the sky, because the kit has no cube
  targets. The sky rebuilds it in `onRestore`; `Sky.cube` is a getter. A cube target in the
  kit would remove about forty lines here (a suggestion to T01, not a defect).
- 2026-12-04. "No single texel dominates when the cube is minified" is read as: with pixels
  several texels wide, the flux seen from a star does not depend on where the star falls
  between pixels. A star is smaller than a texel of the coarse levels, so it does sit in one
  texel there; what protects the picture is that the levels conserve flux and are sampled
  trilinearly. The dev page measures exactly that.
- 2026-12-04. `SKY_FLUX_V0 = 1.8e-5` was chosen from arithmetic, not from a picture with a
  disk: it makes magnitude 6.5 just visible where radiance 1 is white on the 2048 cube. T06 or
  T14 should revisit it once a disk and the tone curve are on screen together.
- 2026-12-04. Stars without a B-V are drawn as B-V 0.65 (near white). B-V is clamped to -0.4
  to 4 before the Ballesteros fit, whose second denominator reaches zero at -0.67.
- 2026-12-04. Obliquity 84381.406 arcseconds (IAU 2006; read from the IAU Division A list of
  current best estimates). The catalogue's frame, ICRS, is taken as the J2000 equatorial frame;
  they differ by a few hundredths of an arcsecond.
- 2026-12-04. `depends` now lists T03: the colour comes from its blackbody table, imported
  through `src/physics/disk/index.ts`.
- 2026-12-04. Observed, cause inferred: on Direct3D 11 the cube holds 0.035 percent less flux
  than the catalogue, on SwiftShader 0.001 percent less. That is the size of a half-float
  rounding that always rounds down. Harmless at the 1 percent the plan asks for.
- 2026-12-05 (Rev 4). `loadSky` fetches the fainter stars after `faintAfter` (default: two animation frames after it resolves), as its comment always said, not as soon as the bright ones are in. The app shell already fetches them itself after the first picture (`faintUrl: null`, T14 Rev 5); the default now matches for every other caller (dev pages, scripts).
