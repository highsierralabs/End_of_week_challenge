# Sources for Across the Sun

Retrieved 11 December 2026.

## Apparent sky

The serial regeneration script `python references/transit/build-contacts.py` requests the Sun and the relevant planet from the JPL Horizons observer API. It uses the centre of Earth (500@399), UTC, airless apparent RA and declination, angular diameter and observer range (quantities 2, 13 and 20). All targets remained closer to Earth than the Sun during the selected spans. Horizons reported DE441 for the planetary and solar positions. Directions use the true equator and equinox of date. The data shipped to the browser contain no observing-site coordinates or personal information. [Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html) · [Horizons manual](https://ssd.jpl.nasa.gov/horizons/manual.html)

Angular separation is preserved radially in a Sun-centred azimuthal equidistant projection. Project onto the local celestial east and north basis at the centre of the Sun, multiply by angular separation divided by the transverse component, then express the signed components in arcseconds. East is drawn left and north up. The radii come from halving each body’s Horizons angular diameter. The narrow field is scaled to the current solar radius. The wide field has a fixed angular scale. The contact glass tracks the angular silhouette of the planet and the solar limb at a common angular scale. The wide field’s locator is distinct from the planet’s true-sized disc.

Projected offsets and radii are interpolated linearly between samples. The regeneration script also obtains independent, omitted intermediate instants from the same Horizons run. Its largest withheld midpoint discrepancy in centre offset was 0.00049″ for the 2012 field (54 checks), 0.00069″ for the 2019 field (45 checks), and 0.01183″ for the 2025 field (96 checks). Those values test interpolation of the supplied ephemeris, rather than its relation to physical observations. Recomputing against a later Horizons release can change the last digits.

## Contact predictions

From the Sun-centred curve, the solver finds when the centre separation equals the sum or the difference of the angular radii. The minimum centre separation is the nearest point on the sampled piecewise-linear track. The US Naval Observatory’s published almanac tables supply a separate reduction for checking these predictions. They use provisional Universal Time and state the assumed ΔT. The comparison treats the stated UT values as UTC numerically. Different radius conventions, reduction models and time scales can shift predicted contacts.

| Encounter | Largest absolute time difference across four limb contacts and closest approach | Computed closest centre separation | Published |
| --- | ---: | ---: | ---: |
| Venus, 5–6 June 2012 | 8.48 s | 554.370″ | 554.4″ |
| Mercury, 11 November 2019 | 4.48 s | 75.935″ | 75.9″ |

The regression bounds for these ten comparisons are 20 seconds for times, one arcsecond for closest separation, and 0.15° for the ingress position angle. They cover the two stored passages. The third plate spans 21–25 March 2025 and checks that Venus remains outside the projected Sun throughout the approach.

The almanac rows are the **geocentric phases**. Observers at different points on Earth see different timings. The public plate concerns celestial geometry and uses no local visibility or observing-site model. [USNO Venus 2012 phase table, page 1](https://aa.usno.navy.mil/downloads/transits/VenusTransit2012.pdf) · [USNO Mercury 2019 phase table, page 1](https://aa.usno.navy.mil/downloads/transits/Mercury2019_info.pdf)

## Orbital sheet

The top and edge views use Astronomy Engine heliocentric positions rotated about the J2000 ecliptic pole until the current Earth longitude is horizontal. The line of sight is geometric. The track samples one approximate orbital period beginning at the start of the selected encounter. Brass markers interpolate the sign changes in ecliptic height. Body symbols are enlarged and the edge-on sheet enlarges height twelvefold. [Astronomy Engine](https://github.com/cosinekitty/astronomy)
