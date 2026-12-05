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
updated: 2026-12-05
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

### Rev 3, 2026-12-05 (backlog C1: more known holes)

- [x] Thirteen holes added to `KNOWN_HOLES` (24 now), each value read from its paper and entered
  in the ledger of `data-src/SOURCES.md` with where it stands: A0620-00, LMC X-3, M33 X-7 (latest
  dynamical analysis, Ramachandran et al. 2022), the hole in Omega Centauri (kind
  `intermediate`, a lower limit), NGC 4258, M31*, NGC 1277, Holmberg 15A, OJ 287 (with its second
  hole), the tidal disruption events ASASSN-14li and AT2018hyz, and the mergers GW190814 and
  GW170104. 22 new bibliography entries.
- [x] Types: `HOLE_METHODS` (adds `star-motions`, `maser`, `flare-timing`, `light-curve`),
  `Companion.kind` (`'blackhole'` for OJ 287) and `Companion.periodIsObserved`,
  `DisruptionRecord` and `KnownHole.disruption` (star mass, beta, scaled impact parameter, an
  assumed radius and temperature, polytrope).
- [x] Notes: four new method notes (`data-star-motions`, `data-maser`, `data-flare-timing`,
  `data-light-curve`; orders 7 to 10, the solar-system and star-type notes moved to 11 and 12);
  the spin, companion and waveform notes name the new holes.
- [x] Checks: `npm run check:task -- T09` PASS, 51 tests in 3 files (new: the new ids and
  ranges, spot values, OJ 287's second hole, the disruption records, a note for every method).
  Kepler's law closes on the new companions: LMC X-3 0.9924, M33 X-7 1.0010 of the published
  period.

### Rev 4, 2026-12-05 (backlog C5 and the rest of C1: other planetary systems, moons, mergers)

- [x] `exoplanets.ts` (new): `PLANETARY_SYSTEMS`, `planetarySystem(id)`. TRAPPIST-1 and its seven
  planets (Agol et al. 2021, tables 2, 5, 6, 7), WASP-12 and its hot Jupiter (Collins et al. 2017,
  table 3; the orbital decay from Yee et al. 2020, table 6), Kepler-16 A, B and b (Doyle et al.
  2011, table 1, read from a rendering of the PDF page: it is an image).
- [x] `moons.ts` (new): `MOONS` (the Moon, Io, Europa, Ganymede, Callisto, Titan, Rhea, Iapetus,
  Dione), `MOON_EPOCH_JD`, `moonState`, `moonsOf`, `planetAloneGm`, `splitSystem`. States, G M and
  radii from the JPL Horizons API at JD 2461379.0, the replies saved in
  `data-src/solarsystem/horizons-moons.txt`; the Moon's G M is DE440's (`jpl-astro-par`).
- [x] `blackholes.ts`: GW190412 (Abbott et al. 2020, table II, combined), GW200105 and GW200115
  (GWTC-3 table IV, with the primaries' spins from the discovery paper, Abbott et al. 2021). 27
  holes. GW170817 left out (see the decision log).
- [x] Types: `PLANET_UNITS` ('mearth', 'rearth', 'mjup', 'rjup', 'bjd'), `ALL_DATA_UNITS`,
  `PlanetMeasured`, `SystemStar`, `SystemPlanet`, `StarPairOrbit`, `PlanetarySystem`, `Moon`;
  `MergerComponent.kind` ('blackhole' | 'neutron-star') and `kindNote`; `inSimUnits` takes a
  `PlanetMeasured` too. `DATA_TABLES` adds `MOONS` and `PLANETARY_SYSTEMS`.
- [x] Notes: `data-moons` (order 13) and `data-exoplanets` (order 14).
- [x] Sources: eight new entries (abbott2020-gw190412, abbott2021-nsbh, gwtc3, agol2021,
  collins2017, yee2020, doyle2011, jpl-horizons-moons) and ledger sections for each object.
- [x] Checks: `npm run check:task -- T09` PASS, 61 tests in 4 files (new: `tests/data/planetary.test.ts`).
  Kepler's third law closes on every published semi-major axis: TRAPPIST-1 b to h 0.9998 to 1.0004,
  Kepler-16's stars 0.22431 au and planet 0.7048 au exactly to the digits printed, WASP-12 b 0.02340
  au. WASP-12 b's P^2/|dP/dN| = 3.25 million years, the paper's decay time. Moon periods from the
  Horizons states: Io 1.771 days (the reply says about 1.77), Europa 3.554, Ganymede 7.155 (the
  1:2:4 lockstep). Jupiter's G M less its four moons is 2.5 km^3/s^2 from Horizons' JUP365 value
  (1-sigma 1.27); Saturn's 52 from SAT441's (1-sigma 98).

## Decision log

- 2026-12-05 (Rev 4). Planet units live in `PLANET_UNITS`, apart from `DATA_UNITS`: the catalog's
  `UNIT_WORDS` (T18, `src/ui/catalog/measured.ts`) is a `Record<DataUnit, string>`, so a unit added
  to `DATA_UNITS` breaks T18's typecheck until T18 adds its words. The known holes keep to
  `DATA_UNITS` (the test says so).
- 2026-12-05 (Rev 4). GW200105 and GW200115 use GWTC-3 for every value but the primaries' spins,
  so the masses and the remnant come from one analysis; GWTC-3 computes the remnant with fits for
  two black holes and the values are `model-dependent` with that note. The discovery paper's own
  masses (8.9 and 1.9; 5.7 and 1.5) are in the ledger.
- 2026-12-05 (Rev 4). The secondaries of GW200105 and GW200115 are `kind: 'neutron-star'` with a
  note giving the paper's probability (89 to 96 and 87 to 98 percent below the largest neutron-star
  mass) and that no matter effect or light was seen. GW170817 is still not entered: its remnant is
  not known to be a black hole, and the build has no neutron-star body to show its pair.
- 2026-12-05 (Rev 4). The moons' planets are split, not added: `planetAloneGm` is the row's system
  G M less the moons' (computed, so planet plus moons always weigh the row), and `splitSystem`
  keeps the system's centre of mass. For the Earth that gives DE440's Earth exactly, because the
  Moon's G M is DE440's (Horizons printed DE441's 4902.800066; the ledger has both).
- 2026-12-05 (Rev 4). Moons are known at one date only (the scenes' start, JD 2461379.0): no moon
  ephemeris in the build. Horizons replies were fetched with its API and saved verbatim (rows only).
- 2026-12-05 (Rev 4). Kepler-16 B's temperature is not in Doyle et al.; 3110 K is Mamajek's M4.5V
  row (0.184 solar masses), already read for T09 Rev 3, marked `assumed`. TRAPPIST-1's star mass is
  `model-dependent` (Mann et al. 2019's relation, as Agol et al. adopt); WASP-12's mass and radius
  too (stellar models in Collins et al.'s fit).
- 2026-12-05 (Rev 4). Polytropes of the new stars follow this plan's rule: 1.5 for TRAPPIST-1 and
  Kepler-16 B (light M dwarfs, as the M5V type), 3 for WASP-12 and Kepler-16 A.
- 2026-12-05 (Rev 4). Not read, so not entered: the systems' distances (Doyle et al. say only
  "probably about 200 light years"), journal volumes and pages of agol2021, yee2020, doyle2011,
  gwtc3 and abbott2021-nsbh (left out and said so), GW190412's radiated energy and peak strain.

- 2026-12-05 (Rev 3). The papers were read through alphaXiv's full-text tool; Cantrell et al.
  2010 and Steiner et al. 2014 by the builder directly, the others by three read-only research
  agents briefed to quote each value with where it stands. Two arXiv ids remembered from memory
  pointed at unrelated papers, so every id was checked against the title on the page.
- 2026-12-05 (Rev 3). M33 X-7 uses Ramachandran et al. 2022 (11.4 solar masses, companion 38),
  the latest dynamical analysis, with its rough spin of about 0.6 (Liu et al. 2008's fit, 0.84
  after its erratum, rescaled to the new mass); a mass and a spin from different masses would
  not belong in one scene. The discovery values are in the ledger for comparison.
- 2026-12-05 (Rev 3). Omega Centauri's hole is entered at its abstract's "firm lower limit",
  8,200 solar masses, status `lower-limit`; the 21,100 (99 percent), the 39,000 to 47,000 the
  N-body comparison favours and a 2026 preprint's 45,000 are in the note.
- 2026-12-05 (Rev 3). Spins whose lower end goes below zero (A0620-00 0.12 +/- 0.19, LMC X-3
  0.21 +/- 0.12) are kept as printed: a negative spin is a retrograde one. The sanity test now
  allows the range down to -1.
- 2026-12-05 (Rev 3). LMC X-3's spin is the 68 percent interval (+/-0.12) of Steiner et al.
  2014, table 1, to match the catalogue's default level; the 90 percent one is in the note.
- 2026-12-05 (Rev 3). LMC X-3's companion temperature is entered as `assumed` at 15,500 K: the
  paper adopts none, and that is the value with which it finds the radius consistent. No
  eccentricity was read; the scene takes the orbit as circular and says so.
- 2026-12-05 (Rev 3). A0620-00's companion has no radius in the pages read, so it stays a
  record (mass, period, an assumed 4,600 K) and is not placed in the scene.
- 2026-12-05 (Rev 3). M31*'s distance, 0.76 Mpc, is the uniform scale Bender et al. 2005 quote
  from Kormendy 2004, marked `assumed`; the paper prints no distance of its own (its
  angle-to-length conversion implies about 0.78).
- 2026-12-05 (Rev 3). OJ 287 is one model's pair (Dey et al. 2018). The tiny uncertainties are
  the spread of that model's solutions, and every value says so; the dispute (Komossa et al.
  2023) is in the spin note. The period is the observed 12.062 years with `periodIsObserved`;
  the scene divides by 1 + z.
- 2026-12-05 (Rev 3). The tidal disruption events are `supermassive` holes with a `disruption`
  record, method `light-curve`, masses from the MOSFiT fits (Mockler et al. 2019, Gomez et al.
  2020). AT2018hyz's mass is printed as log 6.72 +/- 0.04 and converted here (5.25e6, +0.51e6,
  -0.46e6). The fits print no stellar radius, so radius and temperature are the main-sequence
  row of Mamajek's table nearest the fitted mass (M4.5V for 0.2, M6V for 0.1), marked
  `assumed`; those rows were read through a web fetch on the day.
- 2026-12-05 (Rev 3). GW170104 uses GWTC-1 table III, which says it supersedes the discovery
  paper (as GW150914 does). GW170817's remnant is not entered: GWTC-1 "does not assume the type
  of final remnant".
- 2026-12-05 (Rev 3). GW190814's secondary (2.59) is kept in the merger record although it may
  be a neutron star; the sanity test allows a secondary above 2 for it, and the value's note
  says the paper cannot tell.
- 2026-12-05 (Rev 3). Blurbs and `aka` hold only what the papers read say; claims the research
  did not confirm (Holmberg 15A as "one of the heaviest", the number of fast stars in Omega
  Centauri, names such as M106) were taken out rather than kept from memory.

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
