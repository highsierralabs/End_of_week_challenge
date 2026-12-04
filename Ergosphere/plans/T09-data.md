---
id: T09
title: Data, known black holes, the solar system, star types
status: done
milestone: first-version
owner: T09 builder (Claude Code subagent)
owns:
  - src/data/
  - tests/data/
  - data-src/SOURCES.md
  - data-src/blackholes/
  - data-src/solarsystem/
depends: [T00]
updated: 2026-12-04
---

# T09 Data, known black holes, the solar system, star types

## Goal

The real objects of architecture §5.9 as typed data in which **every value carries its
source**. This is the part of the build a knowledgeable visitor will check first.

## Approach

- **The rule.** No value is written from memory or from this plan. For each object open the
  cited paper (arXiv or the journal; a collaboration's data release for the wave events), take
  the value and its uncertainty from the text or table, and record in `data-src/SOURCES.md`:
  object, quantity, value, uncertainty, the reference (authors, year, journal, DOI or arXiv
  id), where in the paper, and the date read. If a paper cannot be reached, mark the value
  `unverified` in the data and say so in the report; an unverified value is shown to the visitor
  as such.
- **Types.** `Measured { value: number; plus?: number; minus?: number; unit: string; source:
  string /* key into SOURCES */; note?: string; status: 'measured' | 'model-dependent' |
  'lower-limit' | 'assumed' | 'unverified' }`.
- **Known black holes** (`blackholes.ts`): `KnownHole { id; name; aka; kind: 'stellar' |
  'intermediate' | 'supermassive' | 'merger'; mass: Measured; spin: Measured | null; distance:
  Measured; inclination?: Measured; companion?: {...}; accretion?: Measured /* Eddington ratio
  or luminosity */; blurb: string }`. First-version list, with the papers to start from (check
  for newer ones and prefer the latest dynamical measurement):
  - Sagittarius A*: GRAVITY Collaboration (2022) for mass and distance; Event Horizon Telescope
    Collaboration (2022) for the image; spin not measured, say so.
  - M87*: Event Horizon Telescope Collaboration (2019), papers I and VI.
  - Cygnus X-1: Miller-Jones et al. (2021).
  - V404 Cygni: Khargharia et al. (2010) for mass; Miller-Jones et al. (2009) for distance.
  - GRS 1915+105: Reid et al. (2014).
  - Gaia BH1: El-Badry et al. (2023). Gaia BH2: El-Badry et al. (2023b). Gaia BH3: Gaia
    Collaboration, Panuzzo et al. (2024).
  - TON 618: Shemmer et al. (2004); note the range of estimates and that it is a single-epoch
    line-width mass.
  - GW150914: Abbott et al. (2016) and the GWTC catalogue's updated values: both masses, the
    remnant's mass and spin, distance, peak strain, radiated energy.
  - GW190521: Abbott et al. (2020).
  - Each merger entry carries the two component holes and the published remnant, which T24's
    fits are later compared with.
- **Solar system** (`solarsystem.ts`): Keplerian elements and rates at J2000 for the eight
  planets and Pluto from JPL's "Approximate Positions of the Planets" (Standish and Williams),
  table 1; mass parameters from the IAU 2015 nominal values where defined and the JPL
  planetary ephemeris constants otherwise; mean radii from the IAU working group report;
  display colours chosen by hand and marked as such. Save the JPL page's table in
  `data-src/solarsystem/` with its address and date. `planetState(id, julianDate)` returns
  position and velocity in the ecliptic J2000 frame using T07's element conversion once it
  exists (until then, a local Kepler solver with the same signature).
- **S stars** around Sagittarius A*: S2's orbit from GRAVITY Collaboration (2020 or later);
  two or three more from Gillessen et al. (2017).
- **Star types** (`stars.ts`): about a dozen kinds to throw: M, K, G, F, A, B, O dwarfs (mass,
  radius, effective temperature from Pecaut and Mamajek 2013, table 5), a red giant, a
  supergiant, a white dwarf, a brown dwarf; polytropic index 1.5 for fully convective and
  degenerate stars, 3 for the others, noted as a modelling choice.
- **Planet kinds** to throw: Earth-like, Neptune-like, Jupiter-like, from the solar system
  table.
- **Notes**: how each kind of measurement is made (stellar orbits, the shadow, a companion's
  motion, a waveform), and why spin is so often unknown.

## Interfaces

`src/data/index.ts`: `KNOWN_HOLES`, `PLANETS`, `S_STARS`, `STAR_TYPES`, `PLANET_TYPES`,
`SOURCES` (the parsed bibliography), `planetState`.

## Checks (tests under `tests/data/`)

- Every `Measured` names a source that exists in `SOURCES`; every source has authors, year and
  a DOI or arXiv id; no value is NaN; units are from a closed list.
- Sanity ranges, not values (the values are the papers' business): stellar holes between 3 and
  100 solar masses, spins between 0 and 1, distances positive.
- `planetState` at J2000 gives Earth at 1.000 +/- 0.02 au and a speed of 29.8 +/- 0.6 km/s;
  the periods implied by the elements match the planets' sidereal periods to 0.1 percent.
- The count of `unverified` values is printed; the first version may ship with some, the
  release may not.

## Progress

- [x] Types and the sources file format (`src/data/types.ts`, `sources.ts`, `data-src/SOURCES.md`)
- [x] Known black holes, each read from its paper (`blackholes.ts`: 11 entries)
- [x] Solar system elements and physical data (`solarsystem.ts`, `data-src/solarsystem/`)
- [x] S stars (`sstars.ts`: 8 stars)
- [x] Star and planet kinds (`stars.ts`: 11 kinds; `PLANET_TYPES`: 3)
- [x] Notes (`notes.ts`: 9 notes, feature `data`)
- [x] Checks: `npm run check:task -- T09` PASS on 2026-12-04, 48 tests in 3 files; 198 measured
  values, 0 unverified

## Revisions

### Rev 2, 2026-12-04 (routed from T07's report)

- The element rows place system barycentres, so each planet's `gm` is now its system's: the
  Earth's is DE440's Earth plus Moon (398600.435507 + 4902.800118 = 403503.235625 km^3/s^2)
  and Jupiter's the DE440 system value 126712764.1, both confirmed on JPL's astrodynamic
  parameters page (`jpl-astro-par`). Mars, Saturn, Uranus, Neptune and Pluto already carried
  system values; Mercury and Venus have no moons. T07 measured the old mismatch at 4e-5 au in
  27 years.
- The planet alone moved to a new optional field, `Planet.gmBody` (IAU 2015 nominal values for
  the Earth and Jupiter). `PLANET_TYPES` uses `gmBody ?? gm`, so a thrown Earth has no Moon in
  it. Neptune-like keeps the system value: the page gives no planet-alone value.
- `solveKepler` is gone. `planetState` calls `eccentricAnomaly` from `src/physics/orbits/kepler`
  (T07): AGENTS.md lets the pure layers import each other, and the lint rule for `src/data`
  allows it. The eccentricity is clamped to the ellipse range before the call.
- Checks: `npm run check:task -- T09` PASS, 47 tests in 3 files (the two solver tests went
  with the solver; one test of the system masses was added). Offsets from DE441 unchanged.

## Decision log

- 2026-12-04. Values live in TypeScript beside their source key, and the bibliography lives in
  one readable file in `data-src/`, so a reviewer can check a number without running anything.
- 2026-12-04. Values are stored in the units their papers print (`DATA_UNITS`, a closed list)
  and converted by `inSimUnits` when a scene is built, so a number can be held against its
  source. This is the one place the "sim units everywhere" rule is bent, on purpose.
- 2026-12-04. `SOURCES` is parsed at load from `data-src/SOURCES.md` through Vite's `?raw`
  import: one copy of the bibliography. The ledger of values sits in the same file, as the
  Approach asks, and so travels in the bundle too (about 30 kB of text). Move the ledger out if
  that matters.
- 2026-12-04. The check "every source has a DOI or arXiv id" holds for papers. JPL's pages,
  the Horizons system and the gravitational-wave event portal have neither: sources of kind
  `web` or `catalogue` must have a URL instead.
- 2026-12-04. No value from memory also means: a journal volume or page not seen on the paper,
  arXiv or in the DOI is left out and said so; other names (`aka`) are only those the sources
  use; a quantity not found in the pages read is absent or null with a note, not `unverified`.
  So the count of unverified values is 0 and the list of what was left out is in the ledger.
- 2026-12-04. JPL has removed Pluto from "Approximate Positions of the Planets" (the page says
  so; the file p_elem_t1.txt is gone). Pluto's row is from the 2018 file as the Internet
  Archive kept it; its other eight rows are identical to the live page.
- 2026-12-04. The table's "Earth" is the Earth-Moon barycentre; the entry says so.
- 2026-12-04. Mass parameters: IAU 2015 nominal values for the Earth and Jupiter (from the
  units contract, checked against Prsa et al. 2016), DE440 values from JPL's astrodynamic
  parameters page for the rest. The DE440 values for Mars and outward include the moons.
  Mean radii and sidereal periods are from JPL's physical parameters page, which credits
  Archinal et al. 2018 and the Explanatory Supplement; those two were not read themselves.
- 2026-12-04. `planetState(id, julianDate)` returns `{ pos, vel }` in sim units, relative to
  the Sun, ecliptic of J2000. The velocity is the central difference of the formula's own
  position (0.01 day either side), not a fixed ellipse's: the table's perihelia drift, which
  is 0.15 percent of Neptune's rate. A local Kepler solver until T07's conversion exists.
- 2026-12-04. Measured against DE441 (JPL Horizons, saved in `data-src/solarsystem/`): the
  formulae meet JPL's stated errors about the Sun from Mercury to Saturn, but for Uranus,
  Neptune and Pluto only about the solar system's barycentre (15 arcseconds, against up to 71
  about the Sun). The tests assert both. A scene that needs better should use an ephemeris.
- 2026-12-04. Star masses and radii are from E. Mamajek's online table (version 2022.04.16),
  not from table 5 of Pecaut and Mamajek 2013, which the table's header says has neither. The
  brown dwarf's mass (0.05) is assumed: the table has none for L dwarfs. The giant, supergiant
  and white dwarf are Arcturus, Betelgeuse and Sirius B.
- 2026-12-04. Polytropic index 3 for the red giant and supergiant follows this plan ("3 for
  the others"); T21 may want 1.5 for their convective envelopes.
- 2026-12-04. GW150914 uses GWTC-1's table III (it carries the remnant spin, radiated energy
  and peak luminosity); GW190521 uses the discovery paper's table I. The GWTC-2.1 re-analyses
  are quoted in notes. GW190521's radiated energy was not in the pages read and is absent.
- 2026-12-04. S stars: S2, S29, S38 and S55 from GRAVITY Collaboration 2022 (newer than the
  2020 paper the Approach names), S1, S8, S12 and S14 from Gillessen et al. 2017. The two
  papers fitted different potentials; periods differ by a percent or two under one mass.
- 2026-12-04. M87*: only paper VI of the 2019 series was read (mass, distance, the 17 degree
  jet angle); paper I was not. V404 Cygni: no spin paper and no orbital period was read.
  TON 618: the distance is computed here from the redshift and the paper's cosmology.
- 2026-12-04. `KnownHole` gained `spinNote`, `redshift`, `merger` and `method` beyond the
  Approach's sketch; `Companion.mass` is optional (GRS 1915+105's was not read).
