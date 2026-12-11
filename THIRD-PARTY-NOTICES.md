# Third-party notices

The built site contains three.js (in Cascade, Wheelwork, Loom, Muon Hunt and Keylight), in Wheelwork also fflate and earcut, in Endpaper earcut, and in Afterglow, Ergosphere and Muon Hunt Preact, @preact/signals and @preact/signals-core. Their licence texts are reproduced below as the libraries ship them. The builds' own licence is in [LICENSE](LICENSE).

Drumhead ships no third-party code, fonts or images. Its reference eigenvalues and the geometry of its isospectral drums are taken, as published facts with citation, from T. A. Driscoll, "Eigenmodes of isospectral drums", SIAM Review 39 (1997) 1-17 (Table 3.1 and Figure 1.1), and its free square plate reference values from R. Porter, "Eigenfrequencies and eigenmodes for a thin rectangular elastic plate with free edges", technical report, University of Bristol (2017), Table 1.

Lightbox ships no third-party code, fonts or images; its four models are built by its own Blender script. It does ship reference data, which stays under its sources' terms and is not covered by this repository's MIT licence:

- **CIE 1931 colour matching functions and illuminant D65** (`Lightbox/data-src/cie1931_2deg.json`, `cie_d65.json`, and the tables derived from them in `Lightbox/src/data/optics.ts`): International Commission on Illumination (CIE), datasets doi:10.25039/CIE.DS.xvudnb9b and doi:10.25039/CIE.DS.hjfjmt59, licensed CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). The values are unchanged; they are truncated to 380-750 nm in the derived tables.
- **Atomic line data** (`Lightbox/data-src/emission_lines_aki.json` and the line list derived from it): wavelengths, transition probabilities, level energies and statistical weights from A. Kramida, Yu. Ralchenko, J. Reader and the NIST ASD Team, NIST Atomic Spectra Database (NIST Standard Reference Database 78), National Institute of Standards and Technology, https://physics.nist.gov/asd , retrieved 2026-11-27. NIST Standard Reference Data are copyrighted by the U.S. Secretary of Commerce; the values are reproduced here as cited facts.
- **Glass dispersion formulas and metal optical constants** (`Lightbox/data-src/glasses.json`, `metals.json`): M. N. Polyanskiy, refractiveindex.info database, CC0 1.0, carrying the Schott catalogue (N-BK7, SF10, N-SF11), Malitson 1965 (fused silica), Peter 1923 (diamond), Daimon and Masumura 2007 (water), Malitson and Dodge (sapphire), Johnson and Christy 1972 (gold, silver, copper) and McPeak et al. 2015 (aluminium).
- **Published chromaticities used in tests** (`Lightbox/data-src/planckian_reference.json`): from the colour-science project (BSD-3-Clause), citing CIE 015:2004.

`Lightbox/data-src/SOURCES.md` gives every URL, checksum and transformation.

Wheelwork ships three libraries (three.js, fflate, earcut; licences below) and reference data, which stays under its sources' terms and is not covered by this repository's MIT licence:

- **Planetary elements** (`Wheelwork/data-src/jpl/approx_pos.html` and the table copied from it into `Wheelwork/src/core/astro/planets.ts`): E. M. Standish, "Keplerian Elements for Approximate Positions of the Major Planets", Jet Propulsion Laboratory, Solar System Dynamics, https://ssd.jpl.nasa.gov/planets/approx_pos.html . Reproduced as published facts with citation.
- **Reference positions** (`Wheelwork/data-src/horizons/` and `Wheelwork/src/data/horizons.ts`): JPL Horizons on-line ephemeris system, https://ssd.jpl.nasa.gov/horizons/ , ephemeris DE441, retrieved 2026-11-27. Courtesy NASA/JPL-Caltech.
- **Eclipse catalogue** (`Wheelwork/data-src/eclipses/` and `Wheelwork/src/data/eclipse-catalogue.ts`): Eclipse Predictions by Fred Espenak, NASA's GSFC, from the Five Millennium Catalogs of Solar and Lunar Eclipses, https://eclipse.gsfc.nasa.gov , retrieved 2026-11-27.
- **Lunar series and precession polynomials** (`Wheelwork/data-src/erfa/moon98.c`, `p06e.c`, and the coefficients copied from them into `Wheelwork/src/core/astro/moon.ts`): ERFA, Essential Routines for Fundamental Astronomy, https://github.com/liberfa/erfa , Copyright (C) 2013-2023 NumFOCUS Foundation, derived with permission from the IAU SOFA library; BSD 3-clause, text below. The series is that of J. Meeus, *Astronomical Algorithms*, 2nd ed. (1998), chapter 47.
- **Coastlines** (`Wheelwork/data-src/naturalearth/ne_110m_land.geojson` and the land mask derived from it in `Wheelwork/src/data/land.ts`): Natural Earth 1:110m land, public domain, https://www.naturalearthdata.com .

`Wheelwork/data-src/SOURCES.md` gives every URL and transformation.

Loom ships one library (three.js; licence below) and no fonts or images; its wood, floor and plaster are drawn on
canvases at start-up. It ships drafts transcribed from two books in the public domain in the United States, and cites
published mathematical examples:

- **Historical drafts** (`Loom/data-src/drafts.json`, `drafts-notes.md`, and `Loom/src/core/historical-data.ts`
  generated from them): read from page scans of Mary Meigs Atwater, *The Shuttle-Craft Book of American Hand-Weaving*
  (Macmillan, 1928; https://archive.org/details/shuttlecraftbook028554mbp), and Edward F. Worst, *Foot-Power Loom
  Weaving* (Bruce, 1918; https://archive.org/details/loomweafootpower00worsrich). Both are public domain in the United
  States (published 1928 and 1918). The transcriptions, and Loom's reading of them, are this repository's work.
- **Fabrics that fall apart** (`Loom/src/validation/cases.ts`): three design matrices from J. A. Hoskins and R. S. D.
  Thomas, "The patterns of the isonemal two-colour two-way two-fold fabrics", *Bull. Austral. Math. Soc.* 44 (1991),
  Figure 1.1, reproduced as published facts with citation.
- **WIF** (`Loom/src/core/wif.ts`): Loom reads and writes the Weaving Information File format, version 1.1 (Maple Hill
  Software, 1997). The specification's terms allow implementing it; its text is not reproduced.

Endpaper ships one library (earcut; licence below) and no fonts, images or sound files: its bench, paper grain and
tools are drawn in shaders and on a canvas, and every sound is synthesized in the page. Its mathematics follows
published work, cited in `Endpaper/README.md` and reproduced only as formulas: the drop and the tracing of a point
back through the operations from S. Lu, A. Jaffer, X. Jin, H. Zhao and X. Mao, "Mathematical Marbling", *IEEE Computer
Graphics and Applications* 32(6), 2012; the exponential tine line and the shading of a sheet moved as it is laid from
Aubrey Jaffer's later papers and notes (https://people.csail.mit.edu/jaffer/Marbling/). The recipes in its pattern book
are this repository's own programs, written from published descriptions of how the papers are made.

Junction ships no third-party code, fonts, data or assets. Its fictional scenarios, art and animation are made for this challenge.

Afterglow ships three libraries (Preact, @preact/signals and @preact/signals-core, which @preact/signals uses; licences below) and no fonts, images, samples or sound files: every sound is synthesized by its own code, and its demo songs, presets and scenes were written for this challenge. No instrument or preset is named after a real product.

Disco Salvage generates its graphics, original score and sound effects in the browser. It ships no third-party code, fonts, data or assets. Playwright is a development dependency used for browser verification.

Low Water’s fictional village, writing, artwork, score and environmental sounds were created for this challenge. The site draws with Canvas 2D and synthesizes audio in the browser. Playwright, axe-core, ESLint and TypeScript are development tools and are excluded from the published browser assets.

Ergosphere ships two libraries (Preact and @preact/signals, with @preact/signals-core; licences below) and no fonts, images or sound files: its pictures are computed in shaders and its sounds synthesized in the page. It ships star data that is not covered by this repository's MIT licence:

- **Star catalogue** (`Ergosphere/public/data/stars.bin` and `Ergosphere/public/data/stars-faint.bin.gz`): adapted from the Hipparcos Catalogue (ESA 1997, ESA SP-1200; CDS I/239). **Credit: ESA.** Licensed CC BY-NC 3.0 IGO (https://creativecommons.org/licenses/by-nc/3.0/igo/). Changes: the 25,723 stars of V magnitude 7.5 or brighter only (8,874 to V 6.5 in the first file, 16,849 from V 6.5 to 7.5 in the second); positions moved from epoch J1991.25 to J2000.0; values rounded. `Ergosphere/data-src/stars/SOURCE.md` gives the address, checksum and terms. The Yale Bright Star Catalogue was not used, because its archives give no permission to redistribute it.

Its other data are published values reproduced as cited facts, each with its source in `Ergosphere/data-src/SOURCES.md`: black-hole masses, spins and distances from their papers, planetary elements from JPL's "Approximate Positions of the Planets" (E. M. Standish) and reference vectors and moons from JPL Horizons (courtesy NASA/JPL-Caltech), and exoplanet systems from their discovery papers.

Muon Hunt ships three libraries (three.js, Preact, @preact/signals with @preact/signals-core; licences below) and no fonts, images, samples or sound files: its pictures are drawn in shaders and on canvases and its sounds are synthesized. It ships two kinds of data, each as cited facts or published numbers:

- **Muon range table** (`MuonHunt/src/data/range-table.ts`): kinetic energy and range of a muon in standard rock, taken unchanged from the Particle Data Group's table of muon stopping power and range (Groom, Mokhov and Striganov, Atomic Data and Nuclear Data Tables 78 (2001) 183), https://pdg.lbl.gov/AtomicNuclearProperties/ . It is reproduced as published values with citation.
- **Station pressure and counter record** (`MuonHunt/src/data/weather.json`): daily aggregates from the RHACO citizen observatory, included at its operator's request: a subset (date, mean pressure, overflow rate with its error, coverage) of the aggregates already published with Cascade (`Cascade/src/data/rhaco_snapshot.json`, see `Cascade/docs/rhaco_snapshot.md`). The counter is a scintillator crystal, a 14 mm cube (2.744 cm^3) whose size the observatory's operator confirmed from the table name in its firmware (the earlier notes and the Cascade build assumed 1 cm^3), and its rate is not a muon count.

Its physics follows published parametrizations, reproduced only as formulas and constants with their sources named in `MuonHunt/README.md` and on the game's validation page: D. Reyna, "A Simple Parameterization of the Cosmic-Ray Muon Momentum Spectra at the Surface as a Function of Zenith Angle", hep-ph/0604145; T. Hebbeker and C. Timmermans, "A Compilation of High Energy Atmospheric Muon Data at Sea Level", Astropart. Phys. 18 (2002) 107. The sites are simplified invented models; where a level echoes a published discovery (the 2017 void and the 2023 North Face Corridor in Khufu's Pyramid) the level's text says so.

Murmuration ships no third-party code, fonts, images, data or sound: its sky, reeds, birds and falcon are drawn by its own shaders. Its flocking rules follow the published idea of boids (C. W. Reynolds, "Flocks, herds, and schools: a distributed behavioral model", SIGGRAPH 1987) and of a fixed number of nearest neighbours (M. Ballerini et al., PNAS 2008), as ideas, not code. Playwright, Vite, TypeScript, ESLint and vitest are development tools and are not in the published site.

## three.js 0.187.0

https://threejs.org

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## Terrain data

The terrain height map (`Cascade/public/dem/stead_60km.png`) is derived from Terrain Tiles (Mapzen / Linux Foundation) on the AWS Open Data Registry, https://registry.opendata.aws/terrain-tiles/ . It contains data from USGS 3DEP (3D Elevation Program, public domain) and other sources credited at https://github.com/tilezen/joerd/blob/master/docs/attribution.md .

## RHACO data

`Cascade/src/data/rhaco_snapshot.json` holds daily aggregates from the RHACO citizen cosmic-ray observatory, included at its operator's request. See `Cascade/docs/rhaco_snapshot.md`.

## fflate 0.8.3

https://github.com/101arrowz/fflate (in Wheelwork, to write the print kit's zip file)

```
MIT License

Copyright (c) 2026 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## earcut 3.2.4

https://github.com/mapbox/earcut (in Wheelwork and Endpaper, to triangulate the faces of their solids)

```
ISC License

Copyright (c) 2026, Mapbox

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

## ERFA

https://github.com/liberfa/erfa (the lunar series and precession polynomials in Wheelwork's reference astronomy)

```
Copyright (C) 2013-2023, NumFOCUS Foundation.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

1 Redistributions of source code must retain the above copyright
  notice, this list of conditions and the following disclaimer.

2 Redistributions in binary form must reproduce the above copyright
  notice, this list of conditions and the following disclaimer in
  the documentation and/or other materials provided with the
  distribution.

3 Neither the name of the Standards Of Fundamental Astronomy Board,
  the International Astronomical Union nor the names of its
  contributors may be used to endorse or promote products derived
  from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS
FOR A PARTICULAR PURPOSE ARE DISCLAIMED.  IN NO EVENT SHALL THE
COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT,
INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING,
BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN
ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.
```

## Preact 11.2.0

https://github.com/preactjs/preact (in Afterglow and Muon Hunt, their views)

```
The MIT License (MIT)

Copyright (c) 2015-present Jason Miller

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @preact/signals 2.11.4

https://github.com/preactjs/signals (in Afterglow and Muon Hunt, binding the views to the song and the game)

```
The MIT License (MIT)

Copyright (c) 2022-present Preact Team

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @preact/signals-core 1.14.5

https://github.com/preactjs/signals (in Afterglow and Muon Hunt, used by @preact/signals)

```
The MIT License (MIT)

Copyright (c) 2022-present Preact Team

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Night Clerk

The station's clock-practice drawing uses the timing of the ordinary WWV seconds mark published by the U.S. National Institute of Standards and Technology. The waveform is drawn locally from those timing values. Sources: [NIST WWV and WWVH digital time code and broadcast format](https://www.nist.gov/pml/time-and-frequency-division/time-distribution/radio-station-wwv/wwv-and-wwvh-digital-time-code), [NIST Special Publication 250-67, figure 2.6](https://doi.org/10.6028/NIST.SP.250-67), and [NIST copyright and reuse policy](https://www.nist.gov/copyrights-disclaimers). NIST-authored works of the U.S. government are generally in the public domain in the United States.

The fictional station papers, instrument sample arrays, diagrams and synthesized sounds are original to this challenge. The paired station panoramas were generated for Night Clerk. The deployed JavaScript bundles the project's own browser modules. esbuild, TypeScript, ESLint, Playwright and axe-core are development tools.


The manual reproduces **WWV broadcast format**, an illustration credited to NIST on its [image record](https://www.nist.gov/image/wwv-broadcast-format). The displayed 656 × 498 WebP preserves the decoded RGB pixels of the agency's [full-resolution JPEG](https://www.nist.gov/sites/default/files/images/2024/06/24/wwv_wheel_3_new.jpg). Retrieved 4 December 2026. The [NIST reuse statement](https://www.nist.gov/copyrights-disclaimers) permits copying and distribution of unmarked material and asks for credit. The example minute reader is original to Night Clerk.

The Explorer I and III field-manual exercise uses original prose and an original plot calculated from the published response equation. Historical sources are [Van Allen, Ludwig, Ray and McIlwain, *Observation of High Intensity Radiation by Satellites 1958 Alpha and Gamma*, 1958](https://space.physics.uiowa.edu/plasma-wave/ProfVanAllen/1958_VanAllen_ObservationOfHighIntensityRadiationBySatellites1958AlphaAndGamma_JPL_28_588-592.pdf) and [George H. Ludwig, *Radiation Observations with Satellite 1958 Alpha (Explorer I)*, 1961, p. iv](https://ntrs.nasa.gov/api/citations/19620000986/downloads/19620000986.pdf#page=4).
The historical witness exercise paraphrases two observing reports from 1859 and uses original controls. [R. C. Carrington, pp. 13–15](https://doi.org/10.1093/mnras/20.1.13) · [R. Hodgson, pp. 15–16](https://doi.org/10.1093/mnras/20.1.15a).

## Neon Depths

The viewer embeds the unmodified Latin 800 WOFF2 of [Orbitron](https://github.com/theleagueof/orbitron) from @fontsource/orbitron 5.3.0. The SIL Open Font License accompanies the font in the standalone HTML. The viewer implements the mathematical constructions described in the [source notes](NeonDepths/docs/math.md). All lighting, shaders, icons and synthesized music were created for this build.

```text
Copyright 2018 The Orbitron Project Authors (https://github.com/theleagueof/orbitron)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

## Keylight

Keylight ships three.js 0.187.0 and the unmodified Orbitron Latin 800 web fonts from @fontsource/orbitron 5.3.0. The three.js MIT license and the Orbitron copyright and SIL Open Font License appear above. The keyboard, skyline, lighting, icons and synthesized scores are original to this build.

## The Observer’s Atlas

The atlas ships Astronomy Engine 2.1.19. Its planetary positions were compared with samples from NASA/JPL Horizons. The inclination and mean-radius reference values in the cabinet come from JPL Solar System Dynamics. Retrieval and conventions are documented in the build’s references folder.

The fixed-star catalogue is adapted from [HYG 4.1 by David Nash / Astronexus](https://github.com/astronexus/HYG-Database). The atlas selects fields, filters stars and rounds the coordinates. The derived stars-data.json remains licensed under [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). The original constellation joins are identified separately. The generated illustrations are original to this edition.

Fontsource supplies Latin subsets of Cinzel (Copyright 2020 The Cinzel Project Authors), EB Garamond (Copyright 2017 The EB Garamond Project Authors) and IM FELL English (Google Inc.). All three use the SIL Open Font License 1.1, reproduced above. The atlas includes the individual font licences in its downloadable site.

### Astronomy Engine

~~~
MIT License

Copyright (c) 2019-2023 Don Cross <cosinekitty@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~

The Dated Eyepiece compares Venus against five geocentric JPL Horizons samples. Across the Sun ships interpolated apparent directions and angular diameters derived from JPL Horizons DE441 outputs for the Sun, Mercury and Venus. Contact comparisons use the US Naval Observatory geocentric transit tables. Reproducible queries, units and contact comparisons are in the build’s references/eyepiece and references/transit folders.

The optional Orrery in Relief uses three.js 0.187.0 under the MIT License, copyright 2010-2026 the three.js authors. Its full licence ships in ObserverAtlas/public/credits/three.txt. The walnut tabletop texture is original to this edition.

The illustrated register uses traditional figures alongside modern IAU regions derived from Astronomy Engine. The planetary direction table, retrograde catalogue and Saturn ring study identify their independent JPL Horizons samples in the build's references folders. Saturn pole and radii use the NAIF planetary constants and NASA Planetary Data System ring tables. The downloadable reference ZIP includes the filtered HYG catalogue under CC BY-SA 4.0 with the full licence. Its routine, sample units and source-file checksums travel with the data.
