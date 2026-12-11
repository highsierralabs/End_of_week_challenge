# The dated eyepiece

Retrieved 11 December 2026. The pinboard opens with two dated reference samples from Venus’s 2024–25 apparition. Its planet distances and illuminated fractions are calculated locally with Astronomy Engine. The dark outline tracks the spherical limb. The bright side faces right for comparison across all dates. The plates omit atmospheric effects, rings and the actual sky position angle of the terminator.

## Angular measure

For mean radius R in km and distance d in au, the full apparent angular diameter of the sphere is 2 asin(R / (d × 149597870.7)). Angles are converted from radians to arcseconds with 180 × 3600 / π. The length of the astronomical unit is exact. The two wires open symmetrically about the disc centre and their angular separation is read against a calibrated scale. Every pinned drawing has the same field width, 80 arcseconds. Changing the working eyepiece's magnification never changes that common scale. [IAU Resolution B2 (2012)](https://www.iau.org/static/resolutions/IAU2012_English.pdf) · [JPL mean radii](https://ssd.jpl.nasa.gov/planets/phys_par.html)

## Independent comparison

The fixture in tests/eyepiece/model.test.ts uses five JPL Horizons results for Venus. The target is 299 and the observer is the centre of Earth, 500@399. Observer quantities 10 and 13 give illumination percentage and angular diameter in arcseconds. On these dates the Horizons target radius is 6051.8 km. [Reproduce this query](https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND=%27299%27&CENTER=%27500%40399%27&MAKE_EPHEM=%27YES%27&OBJ_DATA=%27NO%27&EPHEM_TYPE=%27OBSERVER%27&TLIST=%272460584.5%202460676.5%202460707.5%202460735.5%202460751.5%27&QUANTITIES=%2710%2C13%2C20%27&CSV_FORMAT=%27YES%27) · [Horizons API documentation](https://ssd-api.jpl.nasa.gov/doc/horizons.html)

NASA's February 2025 guide describes Venus growing larger while thinning to a crescent as it approaches Earth. The paper strip lets visitors reproduce that comparison. Some chosen dates on the plate place a planet very close to the Sun. These are geocentric ephemeris studies. [NASA observing guide](https://science.nasa.gov/solar-system/skywatching/whats-up-february-2025-skywatching-tips-from-nasa/)
