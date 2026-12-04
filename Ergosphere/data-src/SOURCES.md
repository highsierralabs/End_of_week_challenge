# Sources of the data in `src/data/`

Every number in `src/data/` names a key from the bibliography below. The second half of this
file is the ledger: for each object, each value, its uncertainty, the source, where in the
source it stands, and the day it was read. A reviewer can check a number against its paper
without running anything.

`src/data/sources.ts` parses the "Bibliography" section of this file at load time, so the
format of that section is fixed:

- an entry starts with a line `### key`;
- each following line `- field: value` sets one field;
- the fields are `kind` (`paper`, `catalogue` or `web`), `authors`, `year`, `title`, `where`,
  `doi`, `arxiv`, `url`, `read` (what was read, and when) and `terms`;
- the section ends at the next `## ` heading.

A volume or page that was not seen on the paper, on arXiv or in a DOI is left out and said so,
not filled in from memory.

## Bibliography

### gravity2022
- kind: paper
- authors: GRAVITY Collaboration (Abuter, R., et al.)
- year: 2022
- title: Mass distribution in the Galactic Center based on interferometric astrometry of multiple stellar orbits
- where: Astronomy and Astrophysics (Letter to the Editor); volume and page not confirmed
- doi: 10.1051/0004-6361/202142465
- arxiv: 2112.07478
- read: 2026-12-04, arXiv v1 full text: abstract, section 6, table B.1
- terms: values quoted with citation

### eht2022-sgra-i
- kind: paper
- authors: Event Horizon Telescope Collaboration
- year: 2022
- title: First Sagittarius A* Event Horizon Telescope Results. I. The Shadow of the Supermassive Black Hole in the Center of the Milky Way
- where: The Astrophysical Journal Letters 930, L12
- doi: 10.3847/2041-8213/ac6674
- arxiv: 2311.08680
- read: 2026-12-04, arXiv abstract and the introduction of the full text
- terms: values quoted with citation

### eht2019-m87-vi
- kind: paper
- authors: Event Horizon Telescope Collaboration
- year: 2019
- title: First M87 Event Horizon Telescope Results. VI. The Shadow and Mass of the Central Black Hole
- where: The Astrophysical Journal Letters 875, L6
- doi: 10.3847/2041-8213/ab1141
- arxiv: 1906.11243
- read: 2026-12-04, arXiv v1 full text: abstract, sections 8, 9.2, 9.5 and 10, tables 7 and 9
- terms: Creative Commons Attribution 3.0 (stated on the paper's first page); values quoted with citation

### miller-jones2021
- kind: paper
- authors: Miller-Jones, J. C. A., Bahramian, A., Orosz, J. A., Mandel, I., et al.
- year: 2021
- title: Cygnus X-1 contains a 21-solar mass black hole: implications for massive star winds
- where: Science; volume and page not confirmed
- doi: 10.1126/science.abb3363
- arxiv: 2102.09091
- read: 2026-12-04, arXiv v1 full text: main text, table 1, supplementary sections 1.6, 1.9 and 1.10
- terms: values quoted with citation

### zhao2021
- kind: paper
- authors: Zhao, X., Gou, L., Dong, Y., Zheng, X., et al.
- year: 2021
- title: Re-estimating the Spin Parameter of the Black Hole in Cygnus X-1
- where: The Astrophysical Journal; volume and page not confirmed
- doi: 10.3847/1538-4357/abbcd6
- arxiv: 2102.09093
- read: 2026-12-04, arXiv abstract only
- terms: values quoted with citation

### khargharia2010
- kind: paper
- authors: Khargharia, J., Froning, C. S., Robinson, E. L.
- year: 2010
- title: Near-Infrared Spectroscopy of Low Mass X-ray Binaries: Accretion Disk Contamination and Compact Object Mass Determination in V404 Cyg and Cen X-4
- where: The Astrophysical Journal 716, 1105
- doi: 10.1088/0004-637X/716/2/1105
- arxiv: 1004.5358
- read: 2026-12-04, arXiv v1 full text: abstract, sections 1, 4.1.1 and 5
- terms: values quoted with citation

### miller-jones2009
- kind: paper
- authors: Miller-Jones, J. C. A., Jonker, P. G., Dhawan, V., Brisken, W., Rupen, M. P., Nelemans, G., Gallo, E.
- year: 2009
- title: The first accurate parallax distance to a black hole
- where: The Astrophysical Journal 706, L230
- doi: 10.1088/0004-637X/706/2/L230
- arxiv: 0910.5253
- read: 2026-12-04, arXiv v1 full text: abstract and section 2
- terms: values quoted with citation

### reid2014
- kind: paper
- authors: Reid, M. J., McClintock, J. E., Steiner, J. F., Steeghs, D., Remillard, R. A., Dhawan, V., Narayan, R.
- year: 2014
- title: A Parallax Distance to the Microquasar GRS 1915+105 and a Revised Estimate of its Black Hole Mass
- where: The Astrophysical Journal 796, 2
- doi: 10.1088/0004-637X/796/1/2
- arxiv: 1409.2453
- read: 2026-12-04, arXiv v1 full text: abstract, sections 1, 2.2, 3.1, 3.2 and 3.3
- terms: values quoted with citation

### el-badry2023a
- kind: paper
- authors: El-Badry, K., Rix, H.-W., Quataert, E., Howard, A. W., et al.
- year: 2023
- title: A Sun-like star orbiting a black hole
- where: Monthly Notices of the Royal Astronomical Society; volume and page not confirmed
- doi: 10.1093/mnras/stac3140
- arxiv: 2209.06833
- read: 2026-12-04, arXiv full text (HTML rendering): abstract, section 2, table 1
- terms: values quoted with citation

### el-badry2023b
- kind: paper
- authors: El-Badry, K., Rix, H.-W., Cendes, Y., Rodriguez, A. C., et al.
- year: 2023
- title: A red giant orbiting a black hole
- where: Monthly Notices of the Royal Astronomical Society; volume and page not confirmed
- doi: 10.1093/mnras/stad799
- arxiv: 2302.07880
- read: 2026-12-04, arXiv full text (HTML rendering): abstract, section 2, table 2
- terms: values quoted with citation

### gaia2024-bh3
- kind: paper
- authors: Gaia Collaboration (Panuzzo, P., Mazeh, T., Arenou, F., et al.)
- year: 2024
- title: Discovery of a dormant 33 solar-mass black hole in pre-release Gaia astrometry
- where: Astronomy and Astrophysics; volume and page not confirmed
- doi: 10.1051/0004-6361/202449763
- arxiv: 2404.10486
- read: 2026-12-04, arXiv full text (HTML rendering): abstract, tables 2 and 3, section 3
- terms: values quoted with citation

### shemmer2004
- kind: paper
- authors: Shemmer, O., Netzer, H., Maiolino, R., Oliva, E., Croom, S., Corbett, E., di Fabrizio, L.
- year: 2004
- title: Near Infrared Spectroscopy of High Redshift Active Galactic Nuclei. I. A Metallicity-Accretion Rate Relationship
- where: The Astrophysical Journal 614, 547
- doi: 10.1086/423607
- arxiv: astro-ph/0406559
- read: 2026-12-04, arXiv full text (HTML rendering): tables 1 and 2, the mass formula, the cosmology
- terms: values quoted with citation

### abbott2016-gw150914
- kind: paper
- authors: LIGO Scientific Collaboration and Virgo Collaboration (Abbott, B. P., et al.)
- year: 2016
- title: Observation of Gravitational Waves from a Binary Black Hole Merger
- where: Physical Review Letters 116, 061102
- doi: 10.1103/PhysRevLett.116.061102
- arxiv: 1602.03837
- read: 2026-12-04, arXiv abstract and the text of the PDF: table I and the paragraphs around it
- terms: values quoted with citation

### gwtc1
- kind: catalogue
- authors: LIGO Scientific Collaboration and Virgo Collaboration (Abbott, B. P., et al.)
- year: 2019
- title: GWTC-1: A Gravitational-Wave Transient Catalog of Compact Binary Mergers Observed by LIGO and Virgo during the First and Second Observing Runs
- where: Physical Review X 9, 031040
- doi: 10.1103/PhysRevX.9.031040
- arxiv: 1811.12907
- read: 2026-12-04, the text of the arXiv PDF: table III, the GW150914 row; masses, final mass, distance and redshift checked against the Gravitational Wave Open Science Center record
- terms: values quoted with citation

### abbott2020-gw190521
- kind: paper
- authors: LIGO Scientific Collaboration and Virgo Collaboration (Abbott, R., et al.)
- year: 2020
- title: GW190521: A Binary Black Hole Merger with a Total Mass of 150 solar masses
- where: Physical Review Letters 125, 101102
- doi: 10.1103/PhysRevLett.125.101102
- arxiv: 2009.01075
- read: 2026-12-04, arXiv abstract and the text of the PDF: table I
- terms: values quoted with citation

### gwosc
- kind: catalogue
- authors: LIGO Scientific Collaboration, Virgo Collaboration and KAGRA Collaboration
- year: 2026
- title: Gravitational Wave Open Science Center event portal, all-events list
- where: Gravitational Wave Open Science Center; the record gives the data release DOIs 10.7935/82H3-HH23 (GWTC-1) and 10.7935/qf3a-3z67 (GWTC-2.1)
- url: https://gwosc.org/eventapi/json/allevents/
- read: 2026-12-04, the records GW150914-v3, GW150914-v4, GW190521-v2 and GW190521_030229-v4 (extract in data-src/blackholes/gwosc-extract.md)
- terms: not read on the day; a handful of parameter values are quoted with citation

### gillessen2017
- kind: paper
- authors: Gillessen, S., Plewa, P. M., Eisenhauer, F., Sari, R., et al.
- year: 2017
- title: An Update on Monitoring Stellar Orbits in the Galactic Center
- where: The Astrophysical Journal 837, 30
- doi: 10.3847/1538-4357/aa5c41
- arxiv: 1611.09144
- read: 2026-12-04, arXiv full text (HTML rendering): table 3 (rows S1, S8, S12, S14) and the combined mass and distance
- terms: values quoted with citation

### jpl-approx-pos
- kind: web
- authors: Standish, E. M., Williams, J. G.
- year: 1992
- title: Approximate Positions of the Planets (Keplerian elements and rates, table 1, valid 1800 AD to 2050 AD)
- where: Jet Propulsion Laboratory, Solar System Dynamics
- url: https://ssd.jpl.nasa.gov/planets/approx_pos.html
- read: 2026-12-04, the whole page; table 1 saved in data-src/solarsystem/jpl-approx-pos-table1.txt
- terms: the page says the content is from an article by Standish and Williams, "published here with permission from the author"; no licence is stated on the page. architecture.md calls it a US government work in the public domain: that was not confirmed on the page. Only the numbers of table 1 are kept.

### jpl-approx-pos-2018
- kind: web
- authors: Standish, E. M.
- year: 2018
- title: Keplerian Elements for Approximate Positions of the Major Planets, table 1 as served until Pluto was removed (file p_elem_t1.txt, last modified 2018-07-17)
- where: Jet Propulsion Laboratory, Solar System Dynamics, as kept by the Internet Archive (snapshot of 2020-12-31)
- url: https://web.archive.org/web/20201231151151/https://ssd.jpl.nasa.gov/txt/p_elem_t1.txt
- read: 2026-12-04, the whole file; used for Pluto only, the other eight rows are identical to the live page
- terms: as jpl-approx-pos

### jpl-astro-par
- kind: web
- authors: Jet Propulsion Laboratory, Solar System Dynamics (values from Park, R. S., et al. 2021, The JPL Planetary and Lunar Ephemerides DE440 and DE441, Astronomical Journal 161:105)
- year: 2021
- title: Astrodynamic Parameters: planetary masses (GM) from the planetary ephemeris DE440
- where: Jet Propulsion Laboratory, Solar System Dynamics
- url: https://ssd.jpl.nasa.gov/astro_par.html
- read: 2026-12-04, the "Planetary Masses" table; the paper itself was not read
- terms: no licence stated on the page; values quoted with citation

### jpl-phys-par
- kind: web
- authors: Jet Propulsion Laboratory, Solar System Dynamics (mean radii from Archinal, B. A., et al. 2018, Report of the IAU Working Group on Cartographic Coordinates and Rotational Elements: 2015, Celest. Mech. Dyn. Astr. 130:22; sidereal periods from the Explanatory Supplement to the Astronomical Almanac, 1992)
- year: 2024
- title: Planetary Physical Parameters
- where: Jet Propulsion Laboratory, Solar System Dynamics
- url: https://ssd.jpl.nasa.gov/planets/phys_par.html
- read: 2026-12-04, the planet and dwarf planet tables with their reference letters; the working group report itself was not read
- terms: no licence stated on the page; values quoted with citation

### iau2015-b3
- kind: paper
- authors: Prsa, A., Harmanec, P., Torres, G., Mamajek, E., et al.
- year: 2016
- title: Nominal values for selected solar and planetary quantities: IAU 2015 Resolution B3
- where: The Astronomical Journal 152, 41
- doi: 10.3847/0004-6256/152/2/41
- arxiv: 1605.09788
- read: 2026-12-04, arXiv full text (HTML rendering): the table of nominal values, also in arXiv:1510.07674 (the resolution)
- terms: values quoted with citation

### mamajek2022
- kind: catalogue
- authors: Pecaut, M. J., Mamajek, E. E. (the table is kept up to date by E. Mamajek)
- year: 2013
- title: A Modern Mean Dwarf Stellar Color and Effective Temperature Sequence, version 2022.04.16; much of it is table 5 of Pecaut and Mamajek 2013, Intrinsic Colors, Temperatures, and Bolometric Corrections of Pre-Main Sequence Stars
- where: The Astrophysical Journal Supplement Series 208, 9, and the author's online table
- doi: 10.1088/0067-0049/208/1/9
- arxiv: 1307.2657
- url: https://www.pas.rochester.edu/~emamajek/EEM_dwarf_UBVIJHK_colors_Teff.txt
- read: 2026-12-04, the online table, rows O5V, B5V, A0V, F5V, G2V, K5V, M5V, L5V and its header. The paper's table 5 was not read: the header says it lacks radii and masses, so those are the online table's.
- terms: the table's header asks that Pecaut and Mamajek 2013 be cited; no licence stated. Eight rows of three numbers are quoted; the file is not redistributed.

### ramirez2011
- kind: paper
- authors: Ramirez, I., Allende Prieto, C.
- year: 2011
- title: Fundamental Parameters and Chemical Composition of Arcturus
- where: The Astrophysical Journal 743, 135
- doi: 10.1088/0004-637X/743/2/135
- arxiv: 1109.4425
- read: 2026-12-04, arXiv abstract
- terms: values quoted with citation

### joyce2020
- kind: paper
- authors: Joyce, M., Leung, S.-C., Molnar, L., Ireland, M. J., Kobayashi, C., Nomoto, K.
- year: 2020
- title: Standing on the shoulders of giants: New mass and distance estimates for Betelgeuse through combined evolutionary, asteroseismic, and hydrodynamical simulations with MESA
- where: The Astrophysical Journal 902 (number 1); page not confirmed
- doi: 10.3847/1538-4357/abb8db
- arxiv: 2006.09837
- read: 2026-12-04, arXiv abstract and, in the full text (HTML rendering), the passages on effective temperature
- terms: values quoted with citation

### bond2017
- kind: paper
- authors: Bond, H. E., Schaefer, G. H., Gilliland, R. L., Holberg, J. B., et al.
- year: 2017
- title: The Sirius System and its Astrophysical Puzzles: Hubble Space Telescope and Ground-Based Astrometry
- where: The Astrophysical Journal; volume and page not confirmed
- doi: 10.3847/1538-4357/aa6af8
- arxiv: 1703.10625
- read: 2026-12-04, arXiv abstract and, in the full text (HTML rendering), the paragraph on the spectrum of Sirius B
- terms: values quoted with citation

## Ledger

All values were read on 2026-12-04. "+a/-b" is the upper and lower uncertainty as printed. The
credible level is the source's: 68 percent unless the row says otherwise.

### Sagittarius A*

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 4.297e6 solar masses | +/-0.012e6 statistical; about 0.04e6 systematic | gravity2022 | section 6 and table B.1 |
| Distance | 8277 pc | +/-9 statistical; about 30 systematic | gravity2022 | section 6 and table B.1 |
| Ring diameter | 51.8 microarcseconds | +/-2.3 | eht2022-sgra-i | abstract |
| Spin | not measured | | eht2022-sgra-i | abstract: models with no spin, and with a disk turning against the spin, are disfavoured |
| Inclination | not measured | | eht2022-sgra-i | abstract: views above 50 degrees are disfavoured |

### M87*

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 6.5e9 solar masses | +/-0.2e9 statistical, +/-0.7e9 systematic | eht2019-m87-vi | abstract, section 9.2, table 7 |
| Distance | 16.8 Mpc | +0.8/-0.7 | eht2019-m87-vi | section 8.1, table 9 |
| Angular gravitational radius | 3.8 microarcseconds | +/-0.4 | eht2019-m87-vi | table 7 |
| Inclination | about 17 degrees | none given | eht2019-m87-vi | section 9.5: the jet's angle, "assuming that the large-scale jet points along the spin axis" |
| Spin | not measured in this paper | | eht2019-m87-vi | paper V of the series, which discusses spin, was not read |

### Cygnus X-1

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 21.2 solar masses | +/-2.2 | miller-jones2021 | abstract, table 1 (interval 18.9 to 23.4) |
| Distance | 2.22 kpc | +0.18/-0.17 | miller-jones2021 | abstract, supplement 1.6 |
| Orbital inclination | 27.51 degrees | +0.77/-0.57 (26.94 to 28.28) | miller-jones2021 | table 1 |
| Spin | above 0.9985 | 3 sigma lower limit | miller-jones2021 | main text and supplement 1.10; zhao2021 abstract. Assumes the spin is aligned with the orbit |
| Companion mass | 40.6 solar masses | +7.7/-7.1 | miller-jones2021 | table 1 and supplement 1.9 |
| Companion radius | 22.3 solar radii | +/-1.8 | miller-jones2021 | supplement 1.9 |
| Companion temperature | 31138 K | +702/-740 (30,398 to 31,840) | miller-jones2021 | table 1; supplement 1.9 rounds it to 31.1 +/- 0.7 thousand K |
| Orbit, semi-major axis | 0.244 au | +0.012/-0.013 (0.231 to 0.256) | miller-jones2021 | table 1 |
| Orbit, eccentricity | 0.0189 | +0.0028/-0.0026 (0.0163 to 0.0217) | miller-jones2021 | table 1 |
| Orbit, period | 5.6 days | as rounded in the text | miller-jones2021 | main text; the ephemeris paper it cites was not read |

### V404 Cygni

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 9.0 solar masses | +0.2/-0.6 | khargharia2010 | abstract, section 4.1.1 |
| Orbital inclination | 67 degrees | +3/-1 | khargharia2010 | section 4.1.1 |
| Mass ratio | 0.060 | +0.004/-0.005 | khargharia2010 | section 4.1.1, quoting Casares and Charles 1994 |
| Distance | 2.39 kpc | +/-0.14 | miller-jones2009 | abstract, section 2 (parallax 0.418 +/- 0.024 mas) |
| Companion mass | 0.54 solar masses | not given | khargharia2010 | computed here: mass ratio times the hole's mass |
| Spin | not recorded | | | no spin paper was read |
| Orbital period | not recorded | | | not stated in the pages read |

### GRS 1915+105

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 12.4 solar masses | +2.0/-1.8 | reid2014 | abstract, section 3.2 |
| Distance | 8.6 kpc | +2.0/-1.6 | reid2014 | abstract, section 2.2 |
| Inclination of the jet | 60 degrees | +/-5 | reid2014 | abstract, section 3.1 |
| Spin | 0.98 | +/-0.01 statistical; above 0.92 at 3 sigma with systematics | reid2014 | section 3.3, called preliminary there |
| Orbital period | 33.8 days | none given | reid2014 | footnote 2 of section 2.2 |

### Gaia BH1

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 9.62 solar masses | +/-0.18 | el-badry2023a | abstract, table 1 (astrometry and radial velocities) |
| Distance | 477 pc | +/-4 | el-badry2023a | section 2 (the abstract rounds to 480) |
| Inclination | 126.6 degrees | +/-0.4 | el-badry2023a | table 1 |
| Companion mass | 0.93 solar masses | +/-0.05 | el-badry2023a | table 1 |
| Companion radius | 0.99 solar radii | +/-0.05 | el-badry2023a | table 1 |
| Companion temperature | 5850 K | +/-50 | el-badry2023a | table 1 |
| Orbit, period | 185.59 days | +/-0.05 | el-badry2023a | table 1 |
| Orbit, semi-major axis | 1.40 au | +/-0.01 | el-badry2023a | table 1 |
| Orbit, eccentricity | 0.451 | +/-0.005 | el-badry2023a | table 1 |
| Spin | not measured | | | the paper gives none |

### Gaia BH2

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 8.94 solar masses | +/-0.34 | el-badry2023b | table 2 (the abstract rounds to 8.9 +/- 0.3) |
| Distance | 1.16 kpc | +/-0.02 | el-badry2023b | section 2 |
| Inclination | 34.87 degrees | +/-0.34 | el-badry2023b | table 2 |
| Companion mass | 1.07 solar masses | +/-0.19 | el-badry2023b | table 2 |
| Companion radius | 7.77 solar radii | +/-0.25 | el-badry2023b | table 2 |
| Companion temperature | 4604 K | +/-87 | el-badry2023b | table 2 |
| Orbit, period | 1276.7 days | +/-0.6 | el-badry2023b | table 2 |
| Orbit, semi-major axis | 4.96 au | +/-0.08 | el-badry2023b | table 2 |
| Orbit, eccentricity | 0.5176 | +/-0.0009 | el-badry2023b | table 2 |
| Spin | not measured | | | the paper gives none |

### Gaia BH3

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 32.70 solar masses | +/-0.82 | gaia2024-bh3 | abstract, section 3 |
| Distance | 590 pc | none given; the parallax is 1.6933 +/- 0.0164 mas | gaia2024-bh3 | abstract; table 2, combined solution |
| Inclination | 110.580 degrees | +/-0.095 | gaia2024-bh3 | table 2, combined solution |
| Companion mass | 0.76 solar masses | +/-0.05 | gaia2024-bh3 | table 3 |
| Companion radius | 4.936 solar radii | +/-0.016 | gaia2024-bh3 | table 3 |
| Companion temperature | 5212 K | +/-80 | gaia2024-bh3 | table 3 |
| Orbit, period | 4253.1 days | +/-98.5 | gaia2024-bh3 | table 2, combined solution |
| Orbit, eccentricity | 0.7291 | +/-0.0048 | gaia2024-bh3 | table 2, combined solution |
| Orbit, semi-major axis | not recorded | | | the table gives the star's orbit about the centre of mass (16.17 +/- 0.27 au), not the separation |
| Spin | not measured | | | the paper gives none |

### TON 618

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 6.6e10 solar masses (log 10.82) | none given | shemmer2004 | table 2; a single-epoch mass from the width of the H-beta line and the continuum luminosity |
| H-beta width | 10527 km/s best fit, 14905 km/s direct | none given | shemmer2004 | table 2; the direct width would double the mass, to about 1.3e11 (computed here) |
| Accretion rate over the Eddington rate | 0.14 | none given | shemmer2004 | table 2 |
| Redshift | 2.219 | none given | shemmer2004 | table 1 (systemic 2.226) |
| Distance | 5.48 Gpc comoving (17.6 Gpc luminosity distance) | none | shemmer2004 | computed here from the redshift 2.219 with the paper's cosmology (H0 70 km/s/Mpc, matter 0.3, dark energy 0.7) |
| Spin | not measured | | | the paper gives none |

### GW150914

Uncertainties are 90 percent credible intervals.

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Primary mass | 35.6 solar masses | +4.7/-3.1 | gwtc1 | table III; the same in the gwosc record v3 |
| Secondary mass | 30.6 solar masses | +3.0/-4.4 | gwtc1 | table III; gwosc v3 |
| Effective spin | -0.01 | +0.12/-0.13 | gwtc1 | table III; gwosc v3 |
| Remnant mass | 63.1 solar masses | +3.4/-3.0 | gwtc1 | table III; gwosc v3 |
| Remnant spin | 0.69 | +0.05/-0.04 | gwtc1 | table III |
| Radiated energy | 3.1 solar masses | +0.4/-0.4 | gwtc1 | table III |
| Peak luminosity | 3.6e56 erg/s | +0.4e56/-0.4e56 | gwtc1 | table III |
| Luminosity distance | 440 Mpc | +150/-170 | gwtc1 | table III; gwosc v3 |
| Redshift | 0.09 | +0.03/-0.03 | gwtc1 | table III; gwosc v3 |
| Peak strain | 1.0e-21 | none given | abbott2016-gw150914 | abstract |
| Primary spin | below 0.7 | 90 percent | abbott2016-gw150914 | text after table I; the secondary's is "only weakly constrained" |
| Discovery paper, for comparison | 36 +5/-4 and 29 +4/-4 into 62 +4/-4, spin 0.67 +0.05/-0.07, 3.0 +0.5/-0.5 radiated, 410 +160/-180 Mpc | | abbott2016-gw150914 | abstract and table I |
| Later catalogue, for comparison | 34.6 +4.4/-2.6 and 30.0 +2.9/-4.6 into 61.5 +3.4/-2.9, 470 +140/-160 Mpc | | gwosc | record v4 (GWTC-2.1) |

### GW190521

Uncertainties are 90 percent credible intervals. Model NRSur7dq4.

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Primary mass | 85 solar masses | +21/-14 | abbott2020-gw190521 | abstract, table I |
| Secondary mass | 66 solar masses | +17/-18 | abbott2020-gw190521 | abstract, table I |
| Primary spin | 0.69 | +0.27/-0.62 | abbott2020-gw190521 | table I |
| Secondary spin | 0.73 | +0.24/-0.64 | abbott2020-gw190521 | table I |
| Effective spin | 0.08 | +0.27/-0.36 | abbott2020-gw190521 | table I |
| Effective precession spin | 0.68 | +0.25/-0.37 | abbott2020-gw190521 | table I |
| Total mass | 150 solar masses | +29/-17 | abbott2020-gw190521 | table I |
| Remnant mass | 142 solar masses | +28/-16 | abbott2020-gw190521 | abstract, table I |
| Remnant spin | 0.72 | +0.09/-0.12 | abbott2020-gw190521 | table I |
| Luminosity distance | 5.3 Gpc | +2.4/-2.6 | abbott2020-gw190521 | abstract, table I |
| Redshift | 0.82 | +0.28/-0.34 | abbott2020-gw190521 | abstract, table I |
| Radiated energy | not recorded | | | not in the pages read |
| Later catalogue, for comparison | 98.4 +33.6/-21.7 and 57.2 +27.1/-30.1 into 147.4 +40.0/-16.0, 3310 +2790/-1800 Mpc | | gwosc | record GW190521_030229-v4 (GWTC-2.1) |

### Stars around Sagittarius A*

Semi-major axis in arcseconds, angles in degrees, time of closest approach as a decimal year.
For S2, S29, S38 and S55 the elements are those of the orbit that touches the true path near
the far point (2010.35 for S2, 1977 for S29, 2000 for S38, 2012 for S55).

| Star | a | e | i | Node | Argument | Closest approach | Period, years | Source | Where |
|---|---|---|---|---|---|---|---|---|---|
| S2 | 0.12495 +/-0.00004 | 0.88441 +/-0.00006 | 134.70 +/-0.03 | 228.19 +/-0.03 | 66.25 +/-0.03 | 2018.3789 +/-0.0001 | 16.00 +/-0.02 (gillessen2017, table 3) | gravity2022 | table B.1 |
| S29 | 0.3975 +/-0.0016 | 0.9693 +/-0.0001 | 144.37 +/-0.07 | 7.00 +/-0.33 | 205.79 +/-0.33 | 2021.4104 +/-0.0002 | not tabulated | gravity2022 | table B.1 |
| S38 | 0.14254 +/-0.00004 | 0.8145 +/-0.0002 | 166.65 +/-0.40 | 109.45 +/-1.00 | 27.17 +/-1.02 | 2022.7044 +/-0.0080 | not tabulated | gravity2022 | table B.1 |
| S55 | 0.10440 +/-0.00005 | 0.7267 +/-0.0002 | 158.52 +/-0.22 | 314.94 +/-1.14 | 322.78 +/-1.13 | 2021.6940 +/-0.0083 | not tabulated | gravity2022 | table B.1 |
| S1 | 0.595 +/-0.024 | 0.556 +/-0.018 | 119.14 +/-0.21 | 342.04 +/-0.32 | 122.3 +/-1.4 | 2001.80 +/-0.15 | 166.0 +/-5.8 | gillessen2017 | table 3 |
| S8 | 0.4047 +/-0.0014 | 0.8031 +/-0.0075 | 74.37 +/-0.30 | 315.43 +/-0.19 | 346.70 +/-0.41 | 1983.64 +/-0.24 | 92.9 +/-0.41 | gillessen2017 | table 3 |
| S12 | 0.2987 +/-0.0018 | 0.8883 +/-0.0017 | 33.56 +/-0.49 | 230.1 +/-1.8 | 317.9 +/-1.5 | 1995.59 +/-0.04 | 58.9 +/-0.22 | gillessen2017 | table 3 |
| S14 | 0.2863 +/-0.0036 | 0.9761 +/-0.0037 | 100.59 +/-0.87 | 226.38 +/-0.64 | 334.59 +/-0.87 | 2000.12 +/-0.06 | 55.3 +/-0.48 | gillessen2017 | table 3 |

The Gillessen orbits were determined "in the potential as obtained from the combined S2 data
set" (table 3's caption); the paper's fit to S2 gives 4.35 +/-0.13 million solar masses at
8.33 +/-0.12 kpc, and its 17-star fit 4.28 million at 8.32 kpc. Neither is the GRAVITY value
used for Sagittarius A* above, so a period computed with that value is off by a percent or two.

### Solar system

Elements and rates: `data-src/solarsystem/jpl-approx-pos-table1.txt` (jpl-approx-pos), with
Pluto from `data-src/solarsystem/jpl-p-elem-t1-2018-pluto.txt` (jpl-approx-pos-2018). The row
called Earth is the centre of mass of the Earth and the Moon.

| Body | GM, km3/s2 | Source | Mean radius, km | Sidereal period, years | Source |
|---|---|---|---|---|---|
| Sun | 1.3271244e11 | iau2015-b3 (nominal, exact) | | | |
| Mercury | 22031.868551 | jpl-astro-par | 2439.4 +/-0.1 | 0.2408467 | jpl-phys-par |
| Venus | 324858.592 | jpl-astro-par | 6051.8 +/-1.0 | 0.61519726 | jpl-phys-par |
| Earth with the Moon | 403503.235625, the sum made here of Earth 398600.435507 and Moon 4902.800118 | jpl-astro-par; the Earth alone, for a thrown planet: 398600.4, iau2015-b3 (nominal, exact) | 6371.0084 +/-0.0001 | 1.0000174 | jpl-phys-par |
| Mars | 42828.375816 (with its moons) | jpl-astro-par | 3389.50 +/-0.2 | 1.8808476 | jpl-phys-par |
| Jupiter | 126712764.1 (with its moons) | jpl-astro-par; the planet alone, for a thrown planet: 126686530, iau2015-b3 (nominal, exact) | 69911 +/-6 | 11.862615 | jpl-phys-par |
| Saturn | 37940584.8418 (with its moons) | jpl-astro-par | 58232 +/-6 | 29.447498 | jpl-phys-par |
| Uranus | 5794556.4 (with its moons) | jpl-astro-par | 25362 +/-7 | 84.016846 | jpl-phys-par |
| Neptune | 6836527.10058 (with its moons) | jpl-astro-par | 24622 +/-19 | 164.79132 | jpl-phys-par |
| Pluto | 975.5 (with its moons) | jpl-astro-par | 1188.3 +/-1.6 | 247.92065 | jpl-phys-par |

Display colours of the planets are chosen by hand and have no source.

### Star types

| Type | Mass, solar | Radius, solar | Temperature, K | Source | Where |
|---|---|---|---|---|---|
| O5 V | 43 | 11.45 | 41400 | mamajek2022 | row O5V |
| B5 V | 4.7 | 3.36 | 15700 | mamajek2022 | row B5V |
| A0 V | 2.18 | 2.193 | 9700 | mamajek2022 | row A0V |
| F5 V | 1.33 | 1.473 | 6550 | mamajek2022 | row F5V |
| G2 V | 1.00 | 1.012 | 5770 | mamajek2022 | row G2V |
| K5 V | 0.70 | 0.701 | 4440 | mamajek2022 | row K5V |
| M5 V | 0.162 | 0.196 | 3060 | mamajek2022 | row M5V |
| Brown dwarf (L5) | 0.05, assumed: the table gives none | 0.0909 | 1710 | mamajek2022 | row L5V |
| Red giant (Arcturus) | 1.08 +/-0.06 | 25.4 +/-0.2 | 4286 +/-30 | ramirez2011 | abstract |
| Red supergiant (Betelgeuse) | 16.5 to 19 (entered as the middle, 17.75 +/-1.25) | 764 +116/-62 | 3600 +/-25, adopted there from Levesque and Massey | joyce2020 | abstract; section on temperature |
| White dwarf (Sirius B) | 1.018 +/-0.011 | 0.008098 +/-0.000046 | 25369 +/-46 | bond2017 | abstract; paragraph on the spectrum (internal errors only) |

The polytropic index of each type (1.5 or 3) is a modelling choice of this build, not a
measurement.
