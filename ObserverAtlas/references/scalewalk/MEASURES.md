# Field measurements

The field instrument draws one metre of model distance with the same scale factor as one metre of model diameter. On 8 December 2022 at 00:00 UTC, a 1 mm Earth gives a 109.2 mm nominal Sun, a Mars flag at 18.011 m and a Neptune flag at 351.2 m. The last gap measures 120.2 m.

## Sources and conventions

The eight planetary sizes are twice the JPL volume-equivalent mean radii, in kilometres, already used by the cabinet. The solar diameter is twice the IAU nominal solar radius of 695,700,000 metres. The nominal radius is an exact conversion constant. The unit of distance is the exact astronomical unit of 149,597,870,700 metres. [JPL planetary physical parameters](https://ssd.jpl.nasa.gov/planets/phys_par.html), [JPL astronomical parameters](https://ssd.jpl.nasa.gov/astro_par.html), [IAU 2015 Resolution B3](https://arxiv.org/abs/1510.07674)

The atlas supplies dated geometric Sun-centre distances in au. An independent comparison takes the Euclidean length of each of the 104 Sun-relative JPL Horizons vectors in the astronomy fixture. The maximum difference in flag position was 0.01061 m for the 1 mm Earth model across the 13 sample dates. This is a sample maximum. The instrument shares the atlas range from 1800 through 2050. [Fixture and query details](../sky/README.md)

For an Earth bead of diameter E metres, multiply every real length by E / 12,742,016.8. For a route of length L metres, multiply by L divided by the dated Neptune radius in metres. The Sun’s centre fixes zero. Each world’s flag shows its centre. The illustrated route unfolds the eight radii in ascending order along a straight line, so the difference between adjacent marks is a radial difference. Planet directions, ring extents, terrain and individual stride variation are outside the model.

## Ruler and field card

Fit-disc magnifies the entire ruler. Selecting another world preserves the same magnification for a direct size comparison. The caliper uses ticks measured from the chosen centre, and the upper index continues to read distance from the Sun. The planetary portraits and pennants identify stations independently of their measured disc width.

The SVG field sheet uses a 190 × 249 mm drawing box, a 50 mm registration rule and a true-size Earth bead gauge up to 30 mm. Larger beads carry an explicit size note. A smaller bead may fall below a printer’s resolution. The print action supplies 8 mm page margins and uses the same SVG with standard installed serif fonts. Steps are individually rounded gap estimates from the visitor’s chosen step length.

`node --test tests/scalewalk/model.test.ts` checks both calibration directions, endpoints, all eight radial positions, print geometry and screen caliper scale. `node tools/scalewalk-proof.mjs --integrated --pictures` builds an isolated production snapshot, opens it under a nested prefix, tests the cabinet entry, exercise controls, mobile, field SVG, two paper sizes and linked dates, and closes its private browser and server. With Chromium, Poppler’s pdfinfo and pdftoppm must be on PATH for the 127 dpi rendered print measurements. Firefox and WebKit use `--engine=firefox` and `--engine=webkit`.

Chromium raster measurements on A4 and Letter gave 50.2 mm of ink extent for the registration line and 1.0 mm for the test bead. Both editions fit one page. Physical paper handling, a real printer’s scale and an actual walk remain untested.
