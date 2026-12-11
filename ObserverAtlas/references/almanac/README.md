# The planetary almanac

## Daily positions

The live sheet evaluates all eight planets at the shared atlas clock. Solar longitude and radius come from geometric planet-centre positions relative to the Sun on the J2000 ecliptic. For the seven sky targets, apparent right ascension and declination use geocentric axes fixed at J2000, with light-time and annual aberration applied by Astronomy Engine 2.1.19. The Earth line gives its solar position and identifies it as the observer. Right ascension runs from 0 to 24 hours. The illuminated fraction of the disc is displayed as a percentage. Distance and radius are in astronomical units. [Atlas ephemeris conventions](../sky/README.md) · [Astronomy Engine](https://github.com/cosinekitty/astronomy)

The signed drift uses the existing foldout chart’s longitude-rate routine. It takes the short wrapped difference of the apparent ecliptic longitudes three hours before and after the clock and divides by the actual elapsed time in days. The interval shortens at either atlas date limit. A negative rate indicates retrograde motion. Selecting a different civil date preserves the clock time wherever the new instant fits in the supported interval.

## The independent reckoning

The thirteen reference dates and every planetary vector are the same numerical records used by the ephemeris tests. The runtime file is produced from the independently retrieved fixture and ships inside the browser bundle. Selecting a world recalculates the model for those thirteen civil midnights. The chart spaces the samples evenly by index and distinguishes the Sun and Earth readings by marker shape. The reference-date selector provides keyboard access to every mark. [Ephemeris fixture and source comparisons](../sky/README.md#checks-against-jpl-horizons)

The Horizons targets are individual planet centres. The heliocentric records use geometric vectors from centre 10 on the ecliptic of J2000, in AU. The geocentric records use light-time and stellar-aberration-corrected vectors from centre 399 on the ICRF axes. Observer-table quantity 10 supplies apparent illumination. Both queries request UT. For historical dates before 1962 the Horizons UT clock represents UT1. Its UTC convention applies to the later dates, with anticipated leap seconds limited by current knowledge. The original project fixture was retrieved on 11 December 2026. [Horizons manual](https://ssd.jpl.nasa.gov/horizons/manual.html) · [Horizons API parameters](https://ssd-api.jpl.nasa.gov/doc/horizons.html)

Angular separation is the great-circle angle between the two directions. A signed distance difference subtracts the JPL range from the atlas range. Full vector offset is the Euclidean distance between endpoints in their common coordinate frame. For ranges *r*, *s* and angular separation *θ* in radians, its squared length is (*r* − *s*)² + 4*r s* sin²(*θ*/2). The sheet converts AU to kilometres using 1 AU = 149,597,870.7 km. Differences between two illuminated-disc percentages are expressed in percentage points. Intermediate calculations retain unrounded values. [JPL astrodynamic parameters](https://ssd.jpl.nasa.gov/astro_par.html)

On these 13 dates the largest separation among the 104 Sun-centred directions was 19.23 arcseconds. Among the 91 Earth-centred directions it was 21.55 arcseconds. The largest absolute disc difference was 0.02764 percentage points. These maxima describe the recorded comparison dates. A test checks every reported vector offset independently by subtracting the Cartesian coordinates component by component.

## Reproduction

From the ObserverAtlas directory, the existing `python references/sky/build-horizons.py` can retrieve the source fixture. The following commands pack it for offline use, compare both files and exercise the two sheets in private builds.

```powershell
node references/almanac/pack-samples.mjs
node --test tests/almanac/model.test.ts
node tools/almanac-proof.mjs --integrated --engine=chromium
node tools/almanac-proof.mjs --integrated --engine=firefox
node tools/almanac-proof.mjs --integrated --engine=webkit
```

The browser proof checks the world and date actually adopted by the main orrery, including a historical reference and a leap-day ephemeris chosen by keyboard. Each run has its own production directory and local port.
