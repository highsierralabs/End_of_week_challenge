# The coordinates in the atlas

## Two views of one instant

The orrery uses the geometric direction from the centre of the Sun to the centre of each planet at the chosen time. Longitude increases eastward on the fixed mean ecliptic of J2000.0. The planet's distance is in astronomical units before the drawing spaces its tracks. The foldout uses the direction from the centre of Earth, corrected for light travel time and annual aberration, on J2000 equatorial axes. Right ascension is stored in degrees. Dividing by 15 gives hours. The ecliptic readout applies a fixed J2000 rotation to that same vector. Phase is the illuminated fraction as seen from Earth. Earth itself has no geocentric direction on this chart.

The clock takes civil dates and times in UTC. Planet vectors come from Don Cross’s Astronomy Engine 2.1.19. The atlas takes these computations with it when used offline. A terrestrial observing site, atmospheric refraction and an altitude limit would be needed to predict visibility from someone’s garden. [Astronomy Engine](https://github.com/cosinekitty/astronomy)

## Checks against JPL Horizons

The committed fixture in `tests/sky/horizons.json` contains independent Horizons results at 00:00 UTC on thirteen dates from 2 January 1800 to 31 December 2050. It includes an inferior conjunction of Venus and five dates surrounding the 2022–23 backward motion of Mars. The first date is one day after the instrument’s minimum because Horizons’ Neptune centre solution begins late on 1 January 1800. Tests separately exercise both permitted endpoints.

Regenerate the fixture with Python 3 and network access by running `python references/sky/build-horizons.py` from this build. It queries each target serially. For the heliocentric reference it asks for geometric vectors relative to body 10 on the J2000 ecliptic. For the sky reference it requests light-time and stellar-aberration-corrected vectors relative to body 399 in ICRF. Observer-table quantity 10 supplies percent illumination. Target numbers are individual planet centres, such as 499 for Mars. J2000 equatorial coordinates and ICRF agree much more closely than these plotting tolerances. The fixture records the retrieved samples, so normal checks run offline. [Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html) · [Horizons manual](https://ssd.jpl.nasa.gov/horizons/manual.html)

For each direction the test measures the angle between the atlas unit vector and the Horizons vector, using their cross and dot products. The following numbers are maxima among the thirteen samples, rounded to the shown precision. They describe the sampled dates. Angular residuals are in arcseconds. The last column is the absolute difference in the illuminated percentage of the disc, in percentage points.

| Planet | Solar angle | Solar range difference | Earth angle | Earth range difference | Illumination |
|---|---:|---:|---:|---:|---:|
| Mercury | 17.81″ | 0.00552% | 5.49″ | 0.00571% | 0.02764 |
| Venus | 7.56″ | 0.00136% | 14.18″ | 0.01206% | 0.01330 |
| Earth | 2.40″ | 0.00140% | — | — | — |
| Mars | 5.02″ | 0.00128% | 5.52″ | 0.01109% | 0.00369 |
| Jupiter | 6.68″ | 0.00350% | 7.49″ | 0.01094% | 0.00044 |
| Saturn | 19.23″ | 0.00438% | 21.55″ | 0.01116% | 0.00016 |
| Uranus | 16.51″ | 0.00219% | 16.78″ | 0.01144% | 0.00006 |
| Neptune | 18.95″ | 0.00301% | 18.89″ | 0.01178% | 0.00003 |

The test budget is one arcminute heliocentric, one and a half arcminutes geocentric, 0.1 percent in distance and 0.1 percentage point in illumination. A separate reversal test checks the sign of daily apparent motion in September 2022, December 2022 and March 2023. In each case both Earth and Mars advance around the Sun.

## The fixed stars

The chart carries 3,783 entries from David Nash’s HYG Database 4.1 (Astronexus), assembled from Hipparcos, the Yale Bright Star Catalogue and the Gliese catalogue. Both the source database and the derived `src/sky/stars-data.json` are available under Creative Commons Attribution-ShareAlike 4.0 International. [HYG 4.1 and field definitions](https://github.com/astronexus/HYG-Database/blob/c7f7f883fe678cc7680169a50ccd7dcc49b060ce/hyg/README.md) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

The atlas keeps stars down to magnitude 6 between declinations −48° and +48°. Beyond that band it keeps stars down to magnitude 4 and named stars down to magnitude 6. It drops the Sun, extracts the proper names where present, retains the catalogue magnitude, constellation and Hipparcos number, and rounds J2000 right ascension and declination to four decimal degrees. The 347 nonempty name fields include secondary components of visual doubles. Proper motion is held fixed at epoch 2000.0. The drawings join 120 pairs of catalogued stars with original illustrative strokes. Each constellation’s name describes a region of the sky. The strokes help identify a pattern within it.

To reproduce the table run `python references/sky/build-stars.py`. The script downloads the archived file at its pinned Git revision and filters it with Python’s standard library. Positions, tables and documentation were accessed on 11 December 2026.
