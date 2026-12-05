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
- read: 2026-12-04, the online table, rows O5V, B5V, A0V, F5V, G2V, K5V, M5V, L5V and its header; 2026-12-05, rows M4V to M8V (for the stars of the tidal disruption events; M5V agreed with the earlier reading). The paper's table 5 was not read: the header says it lacks radii and masses, so those are the online table's.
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

### cantrell2010
- kind: paper
- authors: Cantrell, A. G., Bailyn, C. D., Orosz, J. A., McClintock, J. E., et al.
- year: 2010
- title: The Inclination of the Soft X-ray Transient A0620-00 and the Mass of its Black Hole
- where: The Astrophysical Journal; volume and page not confirmed
- arxiv: 1001.0261
- read: 2026-12-05, arXiv v1 full text: abstract, sections 1, 4.1, 4.2, 5 and 7, table 4
- terms: values quoted with citation

### gou2010
- kind: paper
- authors: Gou, L., McClintock, J. E., Steiner, J. F., Narayan, R., et al.
- year: 2010
- title: The Spin of the Black Hole in the Soft X-ray Transient A0620-00
- where: The Astrophysical Journal Letters; volume and page not confirmed
- doi: 10.1088/2041-8205/718/2/L122
- arxiv: 1002.2211
- read: 2026-12-05, arXiv v2 full text: abstract, section 3, table 1 and its notes, figure 3
- terms: values quoted with citation

### orosz2014
- kind: paper
- authors: Orosz, J. A., Steiner, J. F., McClintock, J. E., Buxton, M. M., et al.
- year: 2014
- title: The Mass of the Black Hole in LMC X-3
- where: The Astrophysical Journal; volume and page not confirmed
- doi: 10.1088/0004-637X/794/2/154
- arxiv: 1402.0085
- read: 2026-12-05, arXiv v2 full text: abstract, sections 4.1, 5.2 and 5.3, tables 2 and 10
- terms: values quoted with citation

### steiner2014
- kind: paper
- authors: Steiner, J. F., McClintock, J. E., Orosz, J. A., Remillard, R. A., et al.
- year: 2014
- title: The Low-Spin Black Hole in LMC X-3
- where: The Astrophysical Journal Letters; volume and page not confirmed
- arxiv: 1402.0148
- read: 2026-12-05, arXiv v1 full text: abstract, sections 1 to 3, table 1
- terms: values quoted with citation

### orosz2007
- kind: paper
- authors: Orosz, J. A., McClintock, J. E., Narayan, R., Bailyn, C. D., et al.
- year: 2007
- title: A 15.65 solar mass black hole in an eclipsing binary in the nearby spiral galaxy Messier 33
- where: Nature; volume and page not seen on the paper
- doi: 10.1038/nature06218
- arxiv: 0710.3165
- read: 2026-12-05, arXiv full text: abstract, text and table 2
- terms: values quoted with citation

### liu2008
- kind: paper
- authors: Liu, J., McClintock, J. E., Narayan, R., Davis, S. W., et al.
- year: 2008
- title: Precise Measurement of the Spin Parameter of the Stellar-Mass Black Hole M33 X-7
- where: The Astrophysical Journal 679, L37
- doi: 10.1086/588840
- arxiv: 0803.1834
- read: 2026-12-05, arXiv v3 full text: abstract and the erratum appended on page 7
- terms: Creative Commons Attribution 3.0 (arXiv page); values quoted with citation

### ramachandran2022
- kind: paper
- authors: Ramachandran, V., Oskinova, L. M., Hamann, W.-R., Sander, A. A. C., et al.
- year: 2022
- title: Phase-resolved spectroscopic analysis of the eclipsing black hole X-ray binary M33 X-7: System properties, accretion, and evolution
- where: Astronomy and Astrophysics 667, A77
- doi: 10.1051/0004-6361/202243683
- arxiv: 2208.07773
- read: 2026-12-05, arXiv full text: sections 1, 4 and 7, the conclusions, tables 1 and 4
- terms: Creative Commons Attribution 4.0 (arXiv page); values quoted with citation

### reid2019
- kind: paper
- authors: Reid, M. J., Pesce, D. W., Riess, A. G.
- year: 2019
- title: An Improved Distance to NGC 4258 and its Implications for the Hubble Constant
- where: The Astrophysical Journal Letters; volume and page not confirmed
- doi: 10.3847/2041-8213/ab552d
- arxiv: 1908.05625
- read: 2026-12-05, arXiv v2 full text: abstract, section 2, tables 1 and 2, figure 1
- terms: values quoted with citation

### bender2005
- kind: paper
- authors: Bender, R., Kormendy, J., Bower, G., Green, R., et al.
- year: 2005
- title: HST STIS spectroscopy of the triple nucleus of M31: two nested disks in Keplerian rotation around a Supermassive Black Hole
- where: The Astrophysical Journal 631, 280 (as printed in the preprint's header)
- doi: 10.1086/432434
- arxiv: astro-ph/0509839
- read: 2026-12-05, arXiv full text: abstract, sections 1.2 and 7, table 2
- terms: values quoted with citation

### walsh2016
- kind: paper
- authors: Walsh, J. L., van den Bosch, R. C. E., Gebhardt, K., Yildirim, A., et al.
- year: 2016
- title: A 5x10^9 Solar Mass Black Hole in NGC 1277 from Adaptive Optics Spectroscopy
- where: The Astrophysical Journal; volume and page not seen on the paper
- doi: 10.3847/0004-637X/817/1/2
- arxiv: 1511.04455
- read: 2026-12-05, arXiv full text: abstract, sections 1 and 8
- terms: values quoted with citation

### mehrgan2019
- kind: paper
- authors: Mehrgan, K., Thomas, J., Saglia, R., Mazzalay, X., et al.
- year: 2019
- title: A 40-billion solar mass black hole in the extreme core of Holm 15A, the central galaxy of Abell 85
- where: The Astrophysical Journal 887, 195
- doi: 10.3847/1538-4357/ab5856
- arxiv: 1907.10608
- read: 2026-12-05, arXiv v2 full text: abstract, sections 1 and 4.2, table 1
- terms: values quoted with citation

### dey2018
- kind: paper
- authors: Dey, L., Valtonen, M. J., Gopakumar, A., Zola, S., et al.
- year: 2018
- title: Authenticating the Presence of a Relativistic Massive Black Hole Binary in OJ 287 Using its General Relativity Centenary Flare: Improved Orbital Parameters
- where: The Astrophysical Journal; volume and page not confirmed
- doi: 10.3847/1538-4357/aadd95
- arxiv: 1808.09309
- read: 2026-12-05, arXiv full text: section 1, table 2, the conclusions
- terms: values quoted with citation

### komossa2023
- kind: paper
- authors: Komossa, S., Kraus, A., Grupe, D., Gonzalez, A. G., et al.
- year: 2023
- title: MOMO VI: Multifrequency radio variability of the blazar OJ 287 from 2015-2022 (the rest of the long title, on the absent precursor flare, is left out here)
- where: The Astrophysical Journal (in press when posted); volume and page not confirmed
- doi: 10.3847/1538-4357/acaf71
- arxiv: 2302.11486
- read: 2026-12-05, arXiv abstract page only, for the statement that a precursor flare predicted by one binary model was absent
- terms: cited, no values taken

### haberle2024
- kind: paper
- authors: Haberle, M., Neumayer, N., Seth, A., Bellini, A., et al.
- year: 2024
- title: Fast-moving stars around an intermediate-mass black hole in omega Centauri
- where: Nature 631, 285
- doi: 10.1038/s41586-024-07511-z
- arxiv: 2405.06015
- read: 2026-12-05, arXiv v3 full text: abstract, main text pages 3 and 4, methods
- terms: values quoted with citation

### henault-brunet2026
- kind: paper
- authors: Henault-Brunet, V., Hayduk, M., Thompson, W.
- year: 2026
- title: The mass and position of the intermediate-mass black hole in omega Centauri from orbit modeling of fast-moving stars
- where: submitted to The Astrophysical Journal; not yet peer reviewed when read
- arxiv: 2612.05975
- read: 2026-12-05, arXiv full text: abstract and section 3.1
- terms: Creative Commons Attribution 4.0 (arXiv page); quoted in a note only

### abbott2020-gw190814
- kind: paper
- authors: LIGO Scientific Collaboration and Virgo Collaboration (Abbott, R., et al.)
- year: 2020
- title: GW190814: Gravitational Waves from the Coalescence of a 23 Solar Mass Black Hole with a 2.6 Solar Mass Compact Object
- where: The Astrophysical Journal Letters; volume and page not confirmed
- doi: 10.3847/2041-8213/ab960f
- arxiv: 2006.12611
- read: 2026-12-05, arXiv full text: abstract, sections 1 and 6, the conclusions, table 1 (combined column)
- terms: values quoted with citation

### abbott2017-gw170104
- kind: paper
- authors: LIGO Scientific Collaboration and Virgo Collaboration (Abbott, B. P., et al.)
- year: 2017
- title: GW170104: Observation of a 50-Solar-Mass Binary Black Hole Coalescence at Redshift 0.2
- where: Physical Review Letters 118, 221101
- doi: 10.1103/PhysRevLett.118.221101
- arxiv: 1706.01812
- read: 2026-12-05, arXiv full text: abstract, section IV, table I, supplement table II
- terms: Creative Commons Attribution 4.0 (arXiv page); values quoted with citation

### mockler2019
- kind: paper
- authors: Mockler, B., Guillochon, J., Ramirez-Ruiz, E.
- year: 2019
- title: Weighing Black Holes using Tidal Disruption Events
- where: The Astrophysical Journal; volume and page not confirmed
- doi: 10.3847/1538-4357/ab010f
- arxiv: 1801.08221
- read: 2026-12-05, arXiv full text: section 4, tables 1 (with its note a), 2 and 3
- terms: values quoted with citation

### holoien2016
- kind: paper
- authors: Holoien, T. W.-S., Kochanek, C. S., Prieto, J. L., Stanek, K. Z., et al.
- year: 2016
- title: Six Months of Multi-Wavelength Follow-up of the Tidal Disruption Candidate ASASSN-14li and Implied TDE Rates from ASAS-SN
- where: Monthly Notices of the Royal Astronomical Society 455, 2918
- doi: 10.1093/mnras/stv2486
- arxiv: 1507.01598
- read: 2026-12-05, arXiv full text: abstract, sections 1 and 2.1
- terms: values quoted with citation

### wevers2017
- kind: paper
- authors: Wevers, T., van Velzen, S., Jonker, P. G., Stone, N. C., et al.
- year: 2017
- title: Black hole masses of tidal disruption event host galaxies
- where: Monthly Notices of the Royal Astronomical Society; volume and page not confirmed
- arxiv: 1706.08965
- read: 2026-12-05, arXiv full text: tables 2 and 3
- terms: values quoted with citation

### gomez2020
- kind: paper
- authors: Gomez, S., Nicholl, M., Short, P., Margutti, R., et al.
- year: 2020
- title: The Tidal Disruption Event AT 2018hyz II: Light Curve Modeling of a Partially Disrupted Star
- where: Monthly Notices of the Royal Astronomical Society; volume and page not seen on the paper
- doi: 10.1093/mnras/staa2099
- arxiv: 2003.05469
- read: 2026-12-05, arXiv full text: abstract, sections 3.2 and 4, table 2
- terms: values quoted with citation

### short2020
- kind: paper
- authors: Short, P., Nicholl, M., Lawrence, A., Gomez, S., et al.
- year: 2020
- title: The Tidal Disruption Event AT 2018hyz I: Double-peaked emission lines and a flat Balmer decrement
- where: Monthly Notices of the Royal Astronomical Society; volume and page not confirmed
- doi: 10.1093/mnras/staa2065
- arxiv: 2003.05470
- read: 2026-12-05, arXiv full text: section 3.1
- terms: values quoted with citation

### abbott2020-gw190412
- kind: paper
- authors: LIGO Scientific Collaboration and Virgo Collaboration (Abbott, R., et al.)
- year: 2020
- title: GW190412: Observation of a binary-black-hole coalescence with asymmetric masses
- where: Physical Review D 102, 043015
- doi: 10.1103/PhysRevD.102.043015
- arxiv: 2004.08342
- read: 2026-12-05, arXiv v3 full text: abstract, sections I to III C, tables I and II
- terms: Creative Commons Attribution 4.0 (stated on the paper's first page); values quoted with citation

### abbott2021-nsbh
- kind: paper
- authors: LIGO Scientific Collaboration, Virgo Collaboration and KAGRA Collaboration (Abbott, R., et al.)
- year: 2021
- title: Observation of gravitational waves from two neutron star-black hole coalescences
- where: The Astrophysical Journal Letters; volume and page not confirmed
- arxiv: 2106.15163
- read: 2026-12-05, arXiv v1 full text: abstract, sections 1 to 4.3, table 2, section 7
- terms: values quoted with citation

### gwtc3
- kind: catalogue
- authors: LIGO Scientific Collaboration, Virgo Collaboration and KAGRA Collaboration (Abbott, R., et al.)
- year: 2023
- title: GWTC-3: Compact Binary Coalescences Observed by LIGO and Virgo during the Second Part of the Third Observing Run
- where: Physical Review X; volume and page not confirmed
- arxiv: 2111.03606
- read: 2026-12-05, arXiv v3 full text: section V and V A 2, table IV (rows GW200105_162426 and GW200115_042309), appendix E 2
- terms: values quoted with citation

### agol2021
- kind: paper
- authors: Agol, E., Dorn, C., Grimm, S. L., Turbet, M., et al.
- year: 2021
- title: Refining the transit timing and photometric analysis of TRAPPIST-1: Masses, radii, densities, dynamics, and ephemerides
- where: The Planetary Science Journal (submitted there, as the arXiv version states); volume and page not confirmed
- arxiv: 2010.01074
- read: 2026-12-05, arXiv v2 full text: abstract, sections 1 to 6, tables 2, 3, 5, 6 and 7
- terms: values quoted with citation

### collins2017
- kind: paper
- authors: Collins, K. A., Kielkopf, J. F., Stassun, K. G.
- year: 2017
- title: Transit Timing Variation Measurements of WASP-12b and Qatar-1b: No Evidence for Additional Planets
- where: The Astronomical Journal 153, 78 (as cited by Yee et al. 2020)
- doi: 10.3847/1538-3881/153/2/78
- arxiv: 1512.00464
- read: 2026-12-05, arXiv v2 full text: sections 2, 4.1 and 4.2, tables 3 and 4
- terms: values quoted with citation

### yee2020
- kind: paper
- authors: Yee, S. W., Winn, J. N., Knutson, H. A., Patra, K. C., et al.
- year: 2020
- title: The Orbit of WASP-12b is Decaying
- where: The Astrophysical Journal Letters; volume and page not confirmed
- arxiv: 1911.09131
- read: 2026-12-05, arXiv v1 full text: abstract, sections 1, 5.2 and 6, table 6
- terms: values quoted with citation

### doyle2011
- kind: paper
- authors: Doyle, L. R., Carter, J. A., Fabrycky, D. C., Slawson, R. W., et al.
- year: 2011
- title: Kepler-16: A Transiting Circumbinary Planet
- where: Science; volume and page not confirmed
- arxiv: 1109.3432
- read: 2026-12-05, arXiv v1: the main text, and table 1, which is an image on page 13 of the PDF and was read from a rendering of that page
- terms: values quoted with citation

### jpl-horizons-moons
- kind: web
- authors: Jet Propulsion Laboratory, Solar System Dynamics (Horizons system; satellite ephemerides JUP365 and SAT441, planetary ephemeris DE441)
- year: 2026
- title: Horizons system: state vectors of the Moon, Io, Europa, Ganymede, Callisto, Titan, Rhea, Iapetus and Dione relative to their planets at Julian date 2461379.0, and the physical data in each reply's header
- where: Jet Propulsion Laboratory, Solar System Dynamics; the replies are saved in data-src/solarsystem/horizons-moons.txt
- url: https://ssd.jpl.nasa.gov/horizons/
- read: 2026-12-05, the replies of the Horizons API (https://ssd.jpl.nasa.gov/api/horizons.api), one per moon
- terms: a US government work; no licence stated in the replies; values quoted with citation

## Ledger

Values were read on 2026-12-04, except those added in Revs 3 and 4 of plan T09 (holes, mergers,
moons and other planetary systems), read on 2026-12-05. "+a/-b" is the upper and lower uncertainty as printed. The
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

### A0620-00 (added in T09 Rev 3)

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 6.61 solar masses | +/-0.25 | cantrell2010 | sections 4.2 and 7 (the abstract rounds to 6.6) |
| Orbital inclination | 50.98 degrees | +/-0.87, statistical and the one systematic the authors count | cantrell2010 | sections 4.2 and 7 (the abstract rounds to 51.0 +/- 0.9) |
| Distance | 1.06 kpc | +/-0.12 | cantrell2010 | abstract, section 5 (for a K5 companion) |
| Spin | 0.12 | +/-0.19 (1 sigma); between -0.59 and 0.49 at 3 sigma | gou2010 | abstract, section 3; assumes the mass, inclination and distance above |
| Companion mass | 0.40 solar masses | +/-0.045 | cantrell2010 | sections 4.2 and 7 |
| Companion type | a K3 to K7 dwarf, K5 preferred | | cantrell2010 | sections 1 and 5 |
| Companion temperature | 4600 K | assumed | cantrell2010 | section 4.1: held fixed at the value of Gelino et al. 2001 |
| Orbit, period | 0.3230160 days | held fixed in the fit | cantrell2010 | section 4.1, from Johannsen et al. 2009 (not read) |
| Companion radius | not recorded | | | not printed in the pages read; so the scene does not show the star |

### LMC X-3 (added in T09 Rev 3)

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 6.98 solar masses | +/-0.56 | orosz2014 | abstract, table 10 (the adopted model with X-ray heating) |
| Orbital inclination | 69.24 degrees | +/-0.72 | orosz2014 | abstract; table 10 prints +/-0.727 |
| Companion mass | 3.63 solar masses | +/-0.57 | orosz2014 | abstract, table 10 |
| Companion radius | 4.25 solar radii | +/-0.24 | orosz2014 | table 10 |
| Companion temperature | 15500 K | none adopted | orosz2014 | section 5.3: the radius is "fully consistent" with the distance when the temperature is 15,500 K; spectra in table 2 give 15,000 to 18,085 K. Entered as assumed |
| Orbit, semi-major axis | 13.13 solar radii | +/-0.45 | orosz2014 | table 10 |
| Orbit, period | 1.7048089 days | 0.0000011 | orosz2014 | section 4.1, held fixed at Song et al. 2010's value (not read) |
| Orbit, eccentricity | not recorded | | | not seen in the pages read; the scene takes the orbit as circular and says so |
| Distance | 48.1 kpc | +/-2.2 | steiner2014 | section 2, quoting Orosz et al. 2009 (not read); orosz2014 section 5.3 adopts the distance modulus 18.41 +/- 0.10, the same distance |
| Spin | 0.21 | +/-0.12 (68 percent); +0.18/-0.22 (90 percent) | steiner2014 | abstract, table 1; continuum fitting, with the earlier preliminary mass 6.95 +/- 0.33 and inclination 69.6 +/- 0.6 that section 1 quotes from orosz2014 |

### M33 X-7 (added in T09 Rev 3)

The latest dynamical analysis (ramachandran2022) is used; the discovery values are kept for comparison.

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 11.4 solar masses | +3.3/-1.7 | ramachandran2022 | table 4; no credible level stated |
| Inclination | 65 degrees | none given | ramachandran2022 | section 4: 65.5 matches the half-angle of the eclipse best; reduced to 65 |
| Companion mass | 38 solar masses | +22/-10 | ramachandran2022 | table 4, spectroscopic mass |
| Companion radius | 20.5 solar radii | +/-2 | ramachandran2022 | table 4 |
| Companion temperature | 31000 K | +/-2000 | ramachandran2022 | table 4 (31 +/- 2 kK); type O9 II |
| Orbit, separation | 35.3 solar radii | none given | ramachandran2022 | section 4, recalculated with the new masses |
| Orbit, period | 3.45301 days | | ramachandran2022 | table 1, taken from orosz2007 (3.453014 days, from the X-ray eclipses) |
| Orbit, eccentricity | 0.0185 | +/-0.0077 | ramachandran2022 | table 1, taken from orosz2007 |
| Distance | 840 kpc | +/-40 | ramachandran2022 | table 1 (orosz2007 gives 840 +/- 20 from a distance modulus of 24.62 +/- 0.05) |
| Spin | about 0.6 | none given | ramachandran2022 | section 7 and conclusions: liu2008's continuum fit rescaled to the new mass, not a new fit |
| Spin at the discovery mass | 0.84 | +/-0.05 (1 sigma) | liu2008 | erratum on page 7 of the v3 PDF: the published 0.77 +/- 0.05 was "in error" and the correct value is 0.84 +/- 0.05; it assumed 15.65 solar masses, 74.6 degrees and 840 kpc |
| Discovery values, for comparison | 15.65 +/- 1.45 solar masses; companion 70.0 +/- 6.9 solar masses, 19.6 +/- 0.9 solar radii, 34,000 to 36,000 K; inclination 74.6 +/- 1.0; separation 42.4 +/- 1.5 solar radii | 1 sigma | orosz2007 | abstract, table 2 |

### NGC 4258 (added in T09 Rev 3)

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 3.98e7 solar masses | +/-0.04e7 | reid2019 | table 2 (figure 1: 3.9780 +0.0406/-0.0394 e7); Humphreys et al. 2013 had 4.00 +/- 0.09 e7 (the same table) |
| Distance | 7.576 Mpc | +/-0.082 statistical, +/-0.076 systematic; 0.112 combined | reid2019 | abstract, table 1 |
| Inclination of the maser disk | 87.05 degrees | +/-0.09 | reid2019 | table 2, measured at a radius of 6.1 milliarcseconds (the disk is warped) |
| Spin | not measured | | | none in the pages read |

### M31* (added in T09 Rev 3)

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 1.4e8 solar masses | +0.9e8/-0.3e8 (1 sigma: 1.1 to 2.3 e8) | bender2005 | abstract and section 7 |
| Distance | 0.76 Mpc | none given | bender2005 | section 1.2: the uniform distance scale of Kormendy 2004 that the paper quotes; its own scale, 0.05 arcsec = 0.19 pc, implies about 0.78 Mpc (computed here). Entered as assumed |
| Inclination of the disk of stars | 55 degrees | +/-2 | bender2005 | table 2, best-fitting thin-disk model |
| Spin | not measured | | | none in the pages read |

### NGC 1277 (added in T09 Rev 3)

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 4.9e9 solar masses | +/-1.6e9 (1 sigma, systematics included) | walsh2016 | abstract, section 8 (fit alone: +/-0.2e9) |
| Distance | 71 Mpc | assumed | walsh2016 | section 1, with H0 70.5, matter 0.27, dark energy 0.73 |
| Earlier mass | 1.7e10 solar masses | | walsh2016 | page 2, quoting van den Bosch et al. 2012 (not read) |
| Spin | not measured | | | |

### Holmberg 15A (added in T09 Rev 3)

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | 4.0e10 solar masses | +/-0.80e10, the spread between the four quadrants fitted | mehrgan2019 | abstract, section 4.2, table 1 |
| Distance | 252.8 Mpc luminosity distance (227.2 Mpc angular-diameter distance) | none | mehrgan2019 | section 1, from z = 0.055 with Planck's H0 67.4 and matter 0.315 |
| Redshift | 0.055 | none given | mehrgan2019 | section 1 |
| Later estimate | not recorded | | | arXiv:2501.01493 (2025) reports 22 billion solar masses in its title; it was not read |
| Spin | not measured | | | |

### OJ 287 (added in T09 Rev 3)

Uncertainties are the 1 sigma scatter of the 285 converged solutions of one binary model (table 2), not the uncertainty of the model itself. A precursor flare one binary model predicted for 2021 was not seen (komossa2023); the model's authors dispute that this tells against them (not read here beyond titles).

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass of the larger hole | 1.8348e10 solar masses | +/-7.92e6 | dey2018 | table 2 |
| Spin of the larger hole | 0.381 | +/-0.004 | dey2018 | table 2, conclusions |
| Mass of the smaller hole | 1.5013e8 solar masses | +/-0.25e6 | dey2018 | table 2 |
| Orbital period | 12.062 years as observed (redshifted) | +/-0.007 | dey2018 | table 2; the period at the source, 9.236 years, is computed here as 12.062 / 1.306 |
| Eccentricity | 0.657 | +/-0.001 | dey2018 | table 2 |
| Turn of the orbit per period | 38.62 degrees | +/-0.01 | dey2018 | table 2 |
| Redshift | 0.306 | none given | dey2018 | section 1 |
| Distance | 1.6 Gpc luminosity distance | none given | dey2018 | section 1 |

### The black hole in omega Centauri (added in T09 Rev 3)

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Mass | at least 8200 solar masses | lower limit, no level stated | haberle2024 | abstract: "a firm lower limit"; about 4,100 if the two most constraining stars are not members |
| Mass, with accelerations | at least 21,100 solar masses | 99 percent | haberle2024 | main text page 3 |
| Mass, against N-body models | 39,000 and 47,000 most consistent; above 50,000 ruled out | | haberle2024 | main text page 4 |
| Distance | 5.43 kpc | +/-0.05 | haberle2024 | methods, from Baumgardt and Vasiliev 2021 (not read) |
| Later estimate | 4.5e4 solar masses, +1.2e4/-0.7e4 (68 percent); above 3.2e4 at 99 percent | | henault-brunet2026 | abstract; submitted, not yet peer reviewed |
| Spin | not measured | | | |

### ASASSN-14li (added in T09 Rev 3)

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Hole mass | 9e6 solar masses | +2e6/-3e6 (1 sigma); systematic +/-0.2 in log10 | mockler2019 | tables 2 and 3 (light-curve fit) |
| Hole mass from the host galaxy | log10 6.23 | +0.39/-0.40 | wevers2017 | tables 2 and 3, from the stars' velocity dispersion 78 +/- 2 km/s |
| Star mass | 0.2 solar masses | +/-0.1; systematic +/-0.66 in log10 | mockler2019 | tables 2 and 3 |
| Penetration factor beta | 0.90 | +0.15/-0.04; systematic +/-0.35 | mockler2019 | tables 2 and 3 |
| Adiabatic index of the star | 5/3 | | mockler2019 | table 2; polytropic index 1.5 |
| Star radius and temperature | 0.217 solar radii, 3110 K | assumed | mamajek2022 | row M4.5V (0.184 solar masses), the row nearest 0.2; the fit's own mass-radius relation is not printed |
| Redshift | 0.0206 | none given | holoien2016 | section 1 |
| Distance | 90.3 Mpc luminosity distance | none given | holoien2016 | section 1 (H0 73, matter 0.27, dark energy 0.73) |
| Spin | not measured | | | |

### AT2018hyz (added in T09 Rev 3)

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Hole mass | 5.25e6 solar masses (log10 6.72) | +/-0.04 in log10 (1 sigma, statistical); systematic +/-0.20 | gomez2020 | table 2, all data; the abstract rounds to 5.2e6. The value and the +0.51e6/-0.46e6 are computed here from the logarithm |
| Star mass | 0.100 solar masses | +0.002/-0.001; systematic +/-0.66 in log10 | gomez2020 | table 2, abstract |
| Scaled impact parameter b | 0.39 | +/-0.03 | gomez2020 | table 2, section 4 (b = 1 full disruption, b = 0 none) |
| Penetration factor beta | 0.61 | +0.01/-0.03; systematic +/-0.35 | gomez2020 | table 2, section 4: a partial disruption |
| Star radius and temperature | 0.137 solar radii, 2810 K | assumed | mamajek2022 | row M6V (0.102 solar masses); the fit's own mass-radius relation is not printed |
| Redshift | 0.04573 | none given | gomez2020 | section 3.2 |
| Distance | 205 Mpc luminosity distance | none given | gomez2020 | section 3.2 (H0 69.3, matter 0.286) |
| Hole mass from the host galaxy | log10 5.25 +/- 0.39 or 6.09 +/- 0.30, by two relations | | short2020 | section 3.1 |
| Spin | not measured | | | |

### GW190814 (added in T09 Rev 3)

Uncertainties are 90 percent credible intervals, table 1, combined column.

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Primary mass | 23.2 solar masses | +1.1/-1.0 | abbott2020-gw190814 | table 1 |
| Secondary mass | 2.59 solar masses | +0.08/-0.09 | abbott2020-gw190814 | table 1; "either the lightest black hole or the heaviest neutron star" (abstract) |
| Primary spin | at most 0.07 | 90 percent upper bound | abbott2020-gw190814 | table 1, abstract |
| Effective spin | -0.002 | +0.060/-0.061 | abbott2020-gw190814 | table 1 |
| Remnant mass | 25.6 solar masses | +1.1/-0.9 | abbott2020-gw190814 | table 1 |
| Remnant spin | 0.28 | +0.02/-0.02 | abbott2020-gw190814 | table 1 |
| Luminosity distance | 241 Mpc | +41/-45 | abbott2020-gw190814 | table 1 |
| Redshift | 0.053 | +0.009/-0.010 | abbott2020-gw190814 | table 1 |
| Radiated energy | not recorded | | | not in table 1 |

### GW170104 (added in T09 Rev 3)

Uncertainties are 90 percent credible intervals. GWTC-1 says its values supersede the discovery paper's.

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Primary mass | 30.8 solar masses | +7.3/-5.6 | gwtc1 | table III |
| Secondary mass | 20.0 solar masses | +4.9/-4.6 | gwtc1 | table III |
| Effective spin | -0.04 | +0.17/-0.21 | gwtc1 | table III |
| Remnant mass | 48.9 solar masses | +5.1/-4.0 | gwtc1 | table III |
| Remnant spin | 0.66 | +0.08/-0.11 | gwtc1 | table III |
| Radiated energy | 2.2 solar masses | +/-0.5 | gwtc1 | table III |
| Peak luminosity | 3.3e56 erg/s | +0.6e56/-1.0e56 | gwtc1 | table III |
| Luminosity distance | 990 Mpc | +440/-430 | gwtc1 | table III |
| Redshift | 0.20 | +/-0.08 | gwtc1 | table III |
| Component spins | at most 0.84 and 0.88 | 90 percent upper bounds | abbott2017-gw170104 | supplement table II; spins both aligned with the orbit are disfavoured (abstract) |
| Peak strain | not recorded | | | no number in the pages read |
| GW170817's remnant | not entered | | gwtc1 | section V E: "We do not assume the type of final remnant"; not established as a black hole |

### GW190412 (added in T09 Rev 4)

Uncertainties are 90 percent credible intervals, table II, "Combined" column (EOBNR PHM and
Phenom PHM with equal weight; the text quotes these values).

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Primary mass | 30.1 solar masses | +4.6/-5.3 | abbott2020-gw190412 | table II |
| Secondary mass | 8.3 solar masses | +1.6/-0.9 | abbott2020-gw190412 | table II |
| Mass ratio | 0.28 | +0.12/-0.07 | abbott2020-gw190412 | table II; q above 0.5 excluded at 99 percent (section III C). Not entered: follows from the masses |
| Primary spin | 0.44 | +0.16/-0.22 | abbott2020-gw190412 | table II; "between 0.22 and 0.60 (90% probability)" (abstract) |
| Effective spin | 0.25 | +0.08/-0.11 | abbott2020-gw190412 | table II |
| Remnant mass | 37.3 solar masses | +3.8/-4.0 | abbott2020-gw190412 | table II, from fits to numerical relativity |
| Remnant spin | 0.67 | +0.06/-0.05 | abbott2020-gw190412 | table II |
| Luminosity distance | 740 Mpc | +130/-160 | abbott2020-gw190412 | table II |
| Redshift | 0.15 | +/-0.03 | abbott2020-gw190412 | table II |
| Network signal-to-noise ratio | 19.1 | +0.1/-0.3 | abbott2020-gw190412 | table II; not entered |
| Higher multipoles | "strong evidence for gravitational radiation beyond the leading quadrupolar order" | | abbott2020-gw190412 | abstract; the (3,3) multipole at 3/2 of the dominant frequency (section III A: f_lm about m f_orb) |
| Radiated energy, peak strain | not recorded | | | not in table II |

### GW200105 and GW200115 (added in T09 Rev 4)

Uncertainties are 90 percent credible intervals. Masses, effective spin, distance, redshift,
final mass and final spin from GWTC-3 table IV ("All quoted results are calculated using BBH
waveform models"); the primary spins from the discovery paper's table 2, Combined PHM, high-spin
prior (the values its text quotes).

| Quantity | GW200105 | GW200115 | Source | Where |
|---|---|---|---|---|
| Primary mass | 9.1 +1.7/-1.7 | 5.9 +2.0/-2.5 | gwtc3 | table IV |
| Secondary mass | 1.91 +0.33/-0.24 | 1.44 +0.85/-0.28 | gwtc3 | table IV |
| Effective spin | 0.00 +0.13/-0.18 | -0.15 +0.23/-0.42 | gwtc3 | table IV |
| Luminosity distance | 0.27 +0.12/-0.11 Gpc | 0.29 +0.15/-0.10 Gpc | gwtc3 | table IV |
| Redshift | 0.06 +/-0.02 | 0.06 +0.03/-0.02 | gwtc3 | table IV |
| Final mass | 10.8 +1.5/-1.4 | 7.2 +1.8/-1.7 | gwtc3 | table IV; BBH fits (appendix E 2) |
| Final spin | 0.43 +0.05/-0.02 | 0.42 +0.09/-0.04 | gwtc3 | table IV; BBH fits |
| Network signal-to-noise ratio | 13.7 +0.2/-0.4 | 11.3 +0.3/-0.5 | gwtc3 | table IV; not entered |
| Primary spin magnitude | 0.08 +0.22/-0.08 | 0.33 +0.48/-0.29 | abbott2021-nsbh | table 2, high-spin prior |
| Secondary below the largest neutron-star mass | 89 to 96 percent | 87 to 98 percent | abbott2021-nsbh | abstract, section 7; in the kind note, not as a value |
| Primary spin against the orbit | | negative projection at 88 percent | abbott2021-nsbh | abstract, section 6.2 |
| Primary below 5 solar masses | | 29 percent | gwtc3 | section V A 2 (30 percent in abbott2021-nsbh, high-spin prior) |
| Confidence | effectively one detector; GWTC-3 lists it with p_astro below 0.5 | three detectors, false alarm rate below 1 in 100,000 years | gwtc3, abbott2021-nsbh | section V; section 7 |
| Tides, light | none measured, none seen | none measured, none seen | abbott2021-nsbh | section 7 |

The discovery paper's own table 2 (high-spin prior) gives slightly different masses (8.9 and
1.9; 5.7 and 1.5) from an earlier analysis; GWTC-3's are used because its table IV also carries
the final mass and spin, so one record comes from one analysis.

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

### Moons (added in T09 Rev 4)

States: `data-src/solarsystem/horizons-moons.txt` (jpl-horizons-moons), relative to each
planet's centre at Julian date 2461379.0 (TDB), ecliptic of J2000.

| Moon | G M, km3/s2 | Mean radius, km | Source | Where |
|---|---|---|---|---|
| Moon | 4902.800118 (DE440) | 1737.53 +/-0.03 | jpl-astro-par (G M); jpl-horizons-moons (radius) | Horizons printed 4902.800066 (DE441); DE440's is used so Earth plus Moon is the Earth row's G M |
| Io | 5959.9155 +/-0.004 | 1821.49 (no uncertainty printed) | jpl-horizons-moons | reply header |
| Europa | 3202.7121 +/-0.0054 | 1560.8 +/-0.3 | jpl-horizons-moons | reply header |
| Ganymede | 9887.8328 +/-0.0074 | 2631.2 +/-1.7 | jpl-horizons-moons | reply header |
| Callisto | 7179.2834 +/-0.0097 | 2410.3 +/-1.5 | jpl-horizons-moons | reply header |
| Titan | 8978.14 +/-0.06 | 2575.5 +/-2.0 | jpl-horizons-moons | reply header |
| Rhea | 153.94 +/-0.16 | 764.5 +/-2 | jpl-horizons-moons | reply header |
| Iapetus | 120.52 +/-0.03 | 734.5 +/-4.0 ("radius") | jpl-horizons-moons | reply header |
| Dione | 73.116 +/-0.02 | 562.5 +/-5 | jpl-horizons-moons | reply header |
| Earth alone | 398600.435507 (DE440) | | jpl-astro-par | the Earth row less the Moon, computed in src/data/moons.ts; equals the page's Earth value |
| Jupiter alone | the system's 126712764.1 less the four moons: 126686534.3562 | | jpl-astro-par, jpl-horizons-moons | computed; Horizons printed 126686531.900 +/-1.2732 for the planet (JUP365), 2.5 away |
| Saturn alone | the system's 37940584.8418 less the four moons: 37931258.2058 | | jpl-astro-par, jpl-horizons-moons | computed; Horizons printed 37931206.234 +/-98 (SAT441), 52 away |

### TRAPPIST-1 (added in T09 Rev 4)

Agol et al. 2021 (agol2021), one-sigma uncertainties. Star: table 7 (mass from Mann et al. 2019,
as the paper adopts). Planets: mass, radius and semi-major axis from table 6; period, transit time
(printed as BJD_TDB - 2,450,000), e cos w and e sin w from table 2, the osculating Jacobi
elements at BJD_TDB 2,457,257.93115525; inclination from table 5.

| Body | Mass | Radius | a, au | Period, d | Transit time | e cos w | e sin w | I, deg |
|---|---|---|---|---|---|---|---|---|
| Star | 0.0898 +/-0.0023 solar | 0.1192 +/-0.0013 solar | | | | | | |
| b | 1.374 +/-0.069 Earth | 1.116 +0.014/-0.012 | 0.01154 +/-0.00010 | 1.510826 +/-0.000006 | 7257.55044 +/-0.00015 | -0.00215 +/-0.00332 | 0.00217 +/-0.00244 | 89.728 +/-0.165 |
| c | 1.308 +/-0.056 | 1.097 +0.014/-0.012 | 0.01580 +/-0.00013 | 2.421937 +/-0.000018 | 7258.58728 +/-0.00027 | 0.00055 +/-0.00232 | 0.00001 +/-0.00171 | 89.778 +/-0.118 |
| d | 0.388 +/-0.012 | 0.788 +0.011/-0.010 | 0.02227 +/-0.00019 | 4.049219 +/-0.000026 | 7257.06768 +/-0.00067 | -0.00496 +/-0.00186 | 0.00267 +/-0.00112 | 89.896 +/-0.077 |
| e | 0.692 +/-0.022 | 0.920 +0.013/-0.012 | 0.02925 +/-0.00025 | 6.101013 +/-0.000035 | 7257.82771 +/-0.00041 | 0.00433 +/-0.00149 | -0.00461 +/-0.00087 | 89.793 +/-0.048 |
| f | 1.039 +/-0.031 | 1.045 +0.013/-0.012 | 0.03849 +/-0.00033 | 9.207540 +/-0.000032 | 7257.07426 +/-0.00085 | -0.00840 +/-0.00130 | -0.00051 +/-0.00087 | 89.740 +/-0.019 |
| g | 1.321 +/-0.038 | 1.129 +0.015/-0.013 | 0.04683 +/-0.00040 | 12.352446 +/-0.000054 | 7257.71462 +/-0.00103 | 0.00380 +/-0.00112 | 0.00128 +/-0.00070 | 89.742 +/-0.012 |
| h | 0.326 +/-0.020 | 0.755 +/-0.014 | 0.06189 +/-0.00053 | 18.772866 +/-0.000214 | 7249.60676 +/-0.00272 | -0.00365 +/-0.00077 | -0.00002 +/-0.00044 | 89.805 +/-0.013 |

Star temperature 2566 +/-26 K (table 7). The masses of table 6 are the mass ratios of table 2
times the star's mass. Not read: the star's distance (the paper's pages read give none).

### WASP-12 (added in T09 Rev 4)

Collins et al. 2017 (collins2017), table 3, median and 68 percent interval; the decay from Yee et
al. 2020 (yee2020).

| Quantity | Value | Uncertainty | Source | Where |
|---|---|---|---|---|
| Star mass | 1.434 solar masses | +0.11/-0.090 | collins2017 | table 3 (stellar models break the mass-radius degeneracy) |
| Star radius | 1.657 solar radii | +0.046/-0.044 | collins2017 | table 3 |
| Star temperature | 6360 K | +130/-140 | collins2017 | table 3 |
| Planet mass | 1.470 Jupiter masses | +0.076/-0.069 | collins2017 | table 3 |
| Planet radius | 1.900 Jupiter radii | +0.057/-0.055 | collins2017 | table 3 |
| Semi-major axis | 0.02340 au | +0.00056/-0.00050 | collins2017 | table 3; a/R* = 3.039 +0.034/-0.033 |
| Period | 1.0914203 d | +/-1.4432653e-7 | collins2017 | table 3, linear ephemeris |
| Transit time T0 | BJD_TDB 2456176.668258 | +/-7.7650773e-5 | collins2017 | table 3 |
| Inclination | 83.37 degrees | +0.72/-0.64 | collins2017 | table 3 |
| Eccentricity | 0 | fixed in the fit | collins2017 | table 3 |
| Period change | -10.04e-10 days per orbit | +/-0.69e-10 | yee2020 | table 6, orbital decay model; 29 +/-2 ms a year (abstract) |
| Decay time P/(dP/dt) | 3.25 million years | +0.24/-0.21 | yee2020 | section 6 |
| Tidal quality factor of the star | 1.75e5 | +0.13e5/-0.11e5 | yee2020 | section 6.1; not entered |

### Kepler-16 (added in T09 Rev 4)

Doyle et al. 2011 (doyle2011), table 1: the 15.85, 50 and 84.15 percent levels of the posteriors.
Osculating Jacobi elements at BJD 2,455,212.12316. Table 1 is an image in the arXiv PDF; it was
read from a rendering of page 13.

| Quantity | Value | Uncertainty | Where |
|---|---|---|---|
| Star A mass | 0.6897 solar masses | +0.0035/-0.0034 | table 1 |
| Star A radius | 0.6489 solar radii | +/-0.0013 | table 1 |
| Star A temperature | 4450 K | +/-150 | table 1 (from the supplement's spectroscopy) |
| Star B mass | 0.20255 solar masses | +0.00066/-0.00065 | table 1 |
| Star B radius | 0.22623 solar radii | +0.00059/-0.00053 | table 1 |
| Star B temperature | not in the paper; 3110 K assumed | | mamajek2022, row M4.5V (0.184 solar masses), read 2026-12-05 for T09 Rev 3 |
| Planet mass | 0.333 Jupiter masses | +/-0.016 | table 1 |
| Planet radius | 0.7538 Jupiter radii | +0.0026/-0.0023 | table 1 |
| Stars' period | 41.079220 d | +0.000078/-0.000077 | table 1 |
| Stars' semi-major axis | 0.22431 au | +0.00035/-0.00034 | table 1 |
| Stars' eccentricity | 0.15944 | +0.00061/-0.00062 | table 1 |
| Stars' argument of periapse | 263.464 degrees | +0.026/-0.027 | table 1 |
| Stars' mean longitude | 92.3520 degrees | +/-0.0011 | table 1 |
| Stars' inclination | 90.3401 degrees | +0.0016/-0.0019 | table 1 |
| Stars' node | 0 by definition | | table 1 |
| Planet's period | 228.776 d | +0.020/-0.037 | table 1 |
| Planet's semi-major axis | 0.7048 au | +/-0.0011 | table 1 |
| Planet's eccentricity | 0.0069 | +0.0010/-0.0015 | table 1 |
| Planet's argument of periapse | 318 degrees | +10/-22 | table 1 |
| Planet's mean longitude | 106.51 degrees | +0.32/-0.16 | table 1 |
| Planet's inclination | 90.0322 degrees | +0.0022/-0.0023 | table 1 |
| Planet's node | 0.003 degrees | +/-0.013 | table 1 |
| Distance | not measured; "probably about 200 light years" | | table 1 caption; not entered |
