# The measured constellation register

## What the gold line follows

The IAU recognises 88 regions of the celestial sphere. Eugène Delporte placed their boundaries on the equatorial grid of 1875. Nancy Roman subsequently published a method for identifying the region containing a given position. On the atlas, the thin joins between stars are pattern guides and the gold outline encloses the region. [IAU definitions and charts](https://www.iau.org/IAU/Astronomy-FAQs/Constellations.aspx) · [Roman, *Identification of a Constellation from a Position* (1987)](https://doi.org/10.1086/132034) · [Roman’s catalogue VI/42](https://cdsarc.cds.unistra.fr/viz-bin/ReadMe/VI/42?format=html)

The atlas identifies directions with Don Cross’s MIT-licensed Astronomy Engine 2.1.19. The generator reads the installed package’s 357 ordered B1875 boundary records. It partitions the sphere along every listed meridian and parallel, joins adjacent cells carrying the same membership, and walks the exposed perimeter with right ascension wrapped at 24 hours. The two disconnected parts of Serpens remain separate. The generated file carries 89 closed paths and an area-weighted centre direction for each plate. Display names follow the IAU list. The derived outline table retains the upstream MIT notice. [Astronomy Engine 2.1.19 source](https://github.com/cosinekitty/astronomy/blob/v2.1.19/source/js/astronomy.ts) · [Bundled MIT notice](../../../THIRD-PARTY-NOTICES.md#astronomy-engine)

At drawing time, each outline is sampled in steps of at most one B1875 coordinate degree and transformed with the inverse of the classifier’s J2000-to-B1875 rotation. The polar stereographic construction is rotated to the direction at the centre of each plate. Celestial north is up at the centre, and increasing right ascension runs left. The border legend gives the great-circle diameter through the centre. The length of the short angular scale is exact for a symmetric pair of directions about the centre. The dashed vermilion curve is the mean ecliptic of J2000, drawn with an obliquity of 23.4392911 degrees.

The same HYG 4.1 subset of 3,783 fixed stars serves the chart and the register. David Nash and Astronexus publish the catalogue under CC BY-SA 4.0. The existing original asterism joins, apparent magnitudes, catalogue filtering, proper-motion convention and attribution apply here. Identification by tap uses screen distance and returns the selected catalogue record. The register also offers name selection. [Atlas star provenance](../sky/README.md#the-fixed-stars) · [HYG Database](https://github.com/astronexus/HYG-Database) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Independent dated checks

`horizons.json` records observer-table quantity 29 from the Earth centre (`500@399`) for Mercury, Venus, Mars, Jupiter, Saturn, Uranus and Neptune. The four samples per body are midnight UTC on 1 January 2000, 6 June 2012, 8 December 2022 and 23 March 2025. All 28 classifications agree with the atlas. Mars in Taurus at the atlas opening and Venus in Pegasus at its March 2025 conjunction are two examples. Retrieved on 11 December 2026 through the JPL Horizons API. [Horizons manual, observer quantities](https://ssd.jpl.nasa.gov/horizons/manual.html#obsquan) · [Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html)

The previous and next boundary controls sample the geocentric sight every six hours for Mercury and Venus, twelve hours for Mars, one day for Jupiter and Saturn, and two days for Uranus and Neptune. They refine the first changed sample to a model interval of at most one minute. Search stops at either atlas date fence or after 5,120 sample steps. The returned instant lies on the newly requested side. A shorter excursion can fall between samples. The model bracket expresses numerical resolution. Horizons comparisons at the four dates establish region membership at those dates.

## Reproduction

Run from the ObserverAtlas folder.

```powershell
node references/register/make-boundaries.mjs
python references/register/fetch-horizons.py
node --test tests/register-map/register-map.test.ts
node tests/register-map/browser.mjs chromium
node tests/register-map/browser.mjs firefox
node tests/register-map/browser.mjs webkit
```

The geometric test compares all 88 plate masks to the classifier at 25,432 lattice points, checks the midpoints of projected boundary chords longer than 0.6 master pixels with an offset of 0.2 master pixels on either side, and checks the inversion, poles and zero-hour seam. A master plate has a sky radius of 210 SVG units within a 560-unit-wide sheet. Each browser proof builds an independent production fixture, serves it on its own assigned port and closes its server and browser on exit.
