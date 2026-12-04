---
id: T09
title: Data, known black holes, the solar system, star types
status: planned
milestone: first-version
owner: unassigned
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

- [ ] Types and the sources file format
- [ ] Known black holes, each read from its paper
- [ ] Solar system elements and physical data
- [ ] S stars
- [ ] Star and planet kinds
- [ ] Notes

## Decision log

- 2026-12-04. Values live in TypeScript beside their source key, and the bibliography lives in
  one readable file in `data-src/`, so a reviewer can check a number without running anything.
