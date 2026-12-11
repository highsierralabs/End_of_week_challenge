# Two dates at the compass

The paper plan is an orthographic view from the north ecliptic pole on fixed J2000 axes. Both axes use one linear scale in astronomical units. Each planet’s horizontal coordinates are its heliocentric radius multiplied by the cosine of its ecliptic latitude and then by the cosine or sine of longitude. Subtract Earth’s horizontal coordinates from the target’s. The polar angle of the difference gives the geometric ecliptic bearing.

The alidade transfers each direction parallel to itself onto one compass. Pinning Earth keeps the observer at the first position for both measurements. Mars follows the same ephemeris in both trials. The result is the smaller signed angle between the two bearings, independent of the length of the arrows. For dates separated by whole revolutions this endpoint measurement does not count the intervening turns. The main star sheet applies light travel time and annual aberration when plotting an apparent position.

## The 39-day observation

Both dates are at 00:00 UTC. The reference uses the independently downloaded JPL Horizons heliocentric ecliptic vectors in [the fixture](../../tests/sky/horizons.json). Applying two-dimensional vector subtraction to the JPL coordinates gives these angles. The program uses Astronomy Engine’s positions and was checked against the JPL values in the model test.

| Measurement | JPL geometric value | Atlas readout |
|---|---:|---:|
| Earth to Mars on 30 October 2022 | 85.296483° | 85.30° |
| Earth to Mars on 8 December 2022 | 75.869167° | 75.87° |
| Earth on 30 October to Mars on 8 December | 115.105739° | 115.11° |
| Shift with both worlds moving | 9.427316° west | 9.43° west |
| Shift with Earth at its October pin | 29.809256° east | 29.81° east |

The direction curves on the plan use real sampled positions. Faint lines provide orbital context over approximately one revolution. The more prominent arc and arrows follow the selected dates. For intervals longer than 180 days the plan only inks the first and last twelve days’ arcs, and the moving planet and rule still use the calculated position at the chosen instant. The compass uses the vectors throughout. Planet portraits are enlarged enough to grasp.

## Repeating the checks

From the atlas folder, run `node --test tests/sightline/model.test.ts` to check the two reference answers, angular wrap, scale, date bounds, UTC time retention, conjunction and long intervals. Run `node tests/sightline/browser.mjs --engine=chromium`, `--engine=firefox` or `--engine=webkit` for a private production snapshot. Each browser check serves its own static build on a fresh loopback port under a nested path. It exercises the keyboard slider, pinned and actual bearings, replay and pause, every date bound, the atlas handoff at a fractional second, and phone-width touch controls. The optional `--pictures` switch retains screenshots in the ignored cache.

Data and methods were checked on 11 December 2026. [Coordinate sources and fixture request recipe](../sky/README.md) · [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) · [Astronomy Engine](https://github.com/cosinekitty/astronomy)
