# 02 · Chart

Status — complete

Owns — src/chart/, tests/chart/

Depends on — 00 and the 01 interface

## Goal

Trace an Earth observer’s view against fixed stars on a hinged page.

## Approach

Draw a finely engraved navy sky field with legible stars, motion and calendar marks. Cache sampled paths and adapt to space.

## Acceptance

Check orientation, wrap, date changes, labels, small screens and a retrograde loop.

## Progress

The foldout uses a J2000 equatorial graticule, real catalogue stars and the atlas's constellation joins. A solid and stippled trace meet at the brass sight. The diamonds mark extrema of apparent geocentric ecliptic longitude. Visitors can pick a date on the trace or use the two station buttons. Selecting Earth offers a sight of Mars.

Seven chart tests passed. They cover wrap and orientation, a fixed star field as time advances, bounds, the two stations enclosing the December 2022 Mars opposition, a direct passage across zero longitude, picking a dated segment and fitting all seven sights on both narrow and wide plates. A separate Vite production build of the chart mounted under a URL prefix in Chromium 156.0.8078.4 passed at 260, 380 and 750 pixels. The check exercised both station buttons, Earth and all seven planetary sights. The 260- and 380-pixel renders received visual inspection. The integrated atlas has a separate smoke test.

## Release verification

In Firefox, an automated star pick occasionally read a just-replaced SVG marker at screen coordinate (0, 0) and clicked the backdrop. The proof now stores the star’s paper coordinates only after checking that the live marker appears inside its chart, then projects them through the current SVG after clearing the selection. Twenty repeated Firefox picks selected the intended star. The full chart proof passed in all three engines.

## Decision log

Daily ephemeris samples describe the trail. The current marker comes directly from the ephemeris at the shared clock's instant. A centred finite difference and a bracket narrowed below five minutes locate each modelled station. Each planet has a fixed span of 64 to 224 days, framed on a fortnightly time block, so the map stays still while the reader steps time. The projection preserves local east–west angular scale at its central declination. Fixed stars use their catalogue epoch. Date markers show UTC.
