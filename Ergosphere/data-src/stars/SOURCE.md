# Source of the star data (`public/data/stars.bin`)

Plan T05. Read this before changing the star file, its build script or where its credit is shown.

## What ships

`public/data/stars.bin`: 8,874 stars, 115,848 bytes, SHA-256
`42907809edd498efbf64d253554c347257176fadfd88695197d840a83526263d`, built on 2026-12-04 by
`node scripts/build-stars.mjs` from the file below. Per star: right ascension and declination
(ICRS, epoch J2000.0), Johnson V magnitude, Johnson B-V colour, Hipparcos number. The format is
described at the top of `src/render/sky/catalog.ts`.

`public/data/stars-faint.bin.gz` (added 2026-12-05, plan T05 Rev 2): the 16,849 stars of the same
catalogue with 6.5 < V <= 7.5, gzipped by the build script, 114,088 bytes (219,537 unpacked),
SHA-256 `ab57f4dd9e95796bae2cbfea574051830dbd8e536f69a13de48b5edeb9a8c87c`, in the compact
layout (format version 2, described at the top of `src/render/sky/catalog.ts`: sorted by right
ascension, positions to 0.31 arcseconds, V and B-V to 0.01). The page fetches it after the first
picture. Its credit text is the one below with "only stars of Johnson V magnitude fainter than
6.5, down to 7.5" in place of the cut.

**Neither file is under the repository's MIT licence.** It is adapted from the Hipparcos
Catalogue and stays under that catalogue's licence, CC BY-NC 3.0 IGO: it may be shared and
adapted with credit, not for commercial purposes. The credit travels in three places, and all
three must stay:

1. inside the file's header (the `credit` text, printed below);
2. in the physics note `sky-stars` (`src/render/sky/notes.ts`), which the notes panel shows;
3. in the repository's third-party notices (the orchestrator's file).

The credit text written into the file:

> Credit: ESA. Star positions, magnitudes and colours are from the Hipparcos Catalogue (ESA
> 1997, ESA SP-1200; CDS catalogue I/239), licensed under CC BY-NC 3.0 IGO,
> https://creativecommons.org/licenses/by-nc/3.0/igo/ . Changed for Ergosphere: only stars of
> Johnson V magnitude 6.5 or brighter; positions moved from epoch J1991.25 to J2000.0 with the
> catalogue proper motions; values rounded. This file is not covered by the MIT licence of the
> repository it is in.

## The catalogue used

| | |
|---|---|
| Catalogue | The Hipparcos and Tycho Catalogues, ESA 1997, ESA SP-1200. Catalogue I/239 at the Strasbourg astronomical Data Center (CDS). File `hip_main.dat`, the Hipparcos main catalogue, 118,218 rows |
| Fetched from | `https://vizier.cfa.harvard.edu/ftp/cats/I/239/hip_main.dat` (the VizieR mirror at the Center for Astrophysics, Harvard and Smithsonian) |
| Fetched on | 2026-12-04 |
| Size | 53,316,318 bytes |
| SHA-256 | `58ceabb104d647160d9437ce6e513a02a036bb4ad9f8879a5a22fd52943616e0` |
| Its description | `https://vizier.cfa.harvard.edu/ftp/cats/I/239/ReadMe`, 69,036 bytes, SHA-256 `7a7d54903d16460a76c240f07c41b019d57becfd27b5dfa2908e828f52f90c27` |
| Kept in the repository | No. 53 MB is too large, and only the checksum is needed to tell whether a later download is the same file. `node scripts/build-stars.mjs --fetch` downloads it into `shots/stars-src/` (not tracked) and refuses to build from a file with another checksum unless told to |

CDS's own file server (`cdsarc.cds.unistra.fr/ftp/...`) answered "404, this page is currently
unavailable" for every catalogue file on 2026-12-04, which is why a mirror was used. The
checksum above was therefore not compared with a copy from CDS itself or from ESA. Doing that
once CDS is back would settle it.

### Its terms, in the archives' own words

ESA, on `https://www.cosmos.esa.int/web/hipparcos/catalogues` (read 2026-12-04), under "License
and credit":

> The Hipparcos and Tycho Catalogues are distributed under the CC BY-NC 3.0 IGO licence and the
> Terms and Conditions for the use of these data require users to acknowledge ESA using
> "Credit: ESA".

The licence link on that page is `https://creativecommons.org/licenses/by-nc/3.0/igo/deed.en`.
The catalogue's `ReadMe` at the mirror ends with the line `License: CC-BY-NC-3.0 IGO`.

What that asks of this project, and how it is met:

| The licence asks | Here |
|---|---|
| Credit, as the licensor asks: "Credit: ESA" | In the file header, in the notes panel and in the third-party notices |
| Name the licence and link to it | The same three places |
| Say that the material was changed | "Changed for Ergosphere: ..." in the file header; the notes say it in a visitor's words |
| Non-commercial use only | As far as the builder knows the site is free, with no advertising and nothing for sale; keeping it so is the operator's part. Anyone who reuses this repository commercially must leave this file out or replace it |

### What was done to it

`scripts/build-stars.mjs` (byte ranges from the `ReadMe`'s "Byte-by-byte Description of file:
hip_main.dat"):

- Kept the rows with a Johnson V magnitude (field H5) of 6.5 or less: 8,874 of 118,218. One
  row has no magnitude.
- Position: fields H8 and H9 (degrees, ICRS, epoch J1991.25) moved along a great circle by the
  proper motion in H12 and H13 over 8.75 Julian years, to epoch J2000.0. Parallax and radial
  velocity are left out.
- Four kept stars have no astrometric solution, so no H8, H9, H12 or H13: HIP 31067, 55203
  (Xi Ursae Majoris, V 3.79), 78727 and 115125, all close pairs. They are placed from the
  identification fields H3 and H4 (to 0.1 arcseconds, epoch J1991.25) and not moved. They are
  a few arcseconds from their J2000 places; a texel of the largest sky cube is 200.
- Colour: field H37, Johnson B-V. Four kept stars have none and are stored as "unknown".
- Rounded: angles to 24 bits (0.08 and 0.04 arcseconds), magnitudes and colours to 0.001.
- Sorted brightest first, then by Hipparcos number.

Checked on 2026-12-04, with numbers in `plans/T05-sky.md`: Sirius, Canopus and Vega against
their catalogue rows (tests); every star brighter than magnitude 4 against the J2000 positions of
the Yale catalogue (a local comparison, not shipped).

## The catalogue that was planned and is not used

The plan and `architecture.md` named the Yale Bright Star Catalogue, 5th revised edition
(Hoffleit and Warren 1991; catalogue V/50 at CDS; table BSC5P at NASA's HEASARC), on the
assumption that it is free of copyright restrictions. Its terms were read on 2026-12-04 and do
not support that:

- NASA HEASARC, `https://heasarc.gsfc.nasa.gov/W3Browse/star-catalog/bsc5p.html`, "A Note on
  Licensing":

  > The HEASARC provides this catalog as a resource to the astronomical community solely for
  > the purposes of scientific research. The HEASARC does not own the copyright and, therefore,
  > does not control the licensing for commercial usage, nor can we clarify its terms of use
  > beyond its usage in scientific research or provide legal advice on intellectual property
  > rights.
  >
  > The last printed version of the Yale Bright Star Catalog was the 4th edition, and it is
  > copyright by Yale University Observatory. While the last version (the preliminary 5th
  > edition), the one that the HEASARC has in its database, was never made available in a
  > printed form. It is possible that Yale University Observatory and/or the authors listed in
  > the References section still retain the copyright and intellectual property rights on this
  > 5th edition.

- CDS: the record of V/50 (read through the VizieR mirror that the CDS address redirected to,
  because CDS's own pages were unavailable) carries no licence at all.

So there is no stated permission to redistribute it, and it is not shipped. Nothing derived
from it is in the repository. The table was downloaded once to compare positions and to confirm
which Hipparcos number is which named star; that copy stayed in the untracked scratch folder.

Other catalogues looked at on the same day, by the licence their VizieR record states:
Tycho-2 (I/259) is also CC BY-NC 3.0 IGO; Hipparcos, the New Reduction (I/311), SKY2000 (V/109
and V/145), the SAO catalogue (I/131A), FK5 (I/149A) and XHIP (V/137D) state none. The HYG
database is share-alike, which `AGENTS.md` rules out.

## Rebuilding

```sh
node scripts/build-stars.mjs --fetch     # download hip_main.dat (53 MB) into shots/stars-src/, check it, build
node scripts/build-stars.mjs             # build again from the copy already there (both files)
node scripts/build-stars.mjs --faint-limit 8 --out-faint shots/faint.bin.gz   # try another faint cut without touching public/
npx vitest run tests/render/sky          # the built file is what the tests read
```

The same input gives the same bytes. If the output's SHA-256 changes, update it at the top of
this file.
