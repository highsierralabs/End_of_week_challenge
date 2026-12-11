# 10 · Transit

Status — complete

Owns — src/transit/, tests/transit/, references/transit/ and plans/10-Transit.md. Lead handles cabinet entry points.

Depends on — 01, 03

## Goal

Let the visitor use the orbital-plane study to explain an observed transit and a conjunction that misses.

## Approach

Unfold the geocentric Sun and replay Venus in June 2012, Mercury in November 2019 and a near miss. Use actual projected positions and angular radii. Supply a local clock and event contacts, orient equatorial axes and link a top/edge-view to the observed positions. Clearly distinguish illustrative node diagram from true apparent geometry.

## Acceptance

Check contact ordering, mid-transit distance from solar centre and times against published geocentric contact tables with a graded, stated tolerance. Verify the grazing edges and missed case, touch, keyboard and no solar observing instructions.

## Progress

Implemented the three historical sky plates with two field widths, a planet-centred contact glass, optional centre-to-centre measurement and position angle, a local UTC clock, variable playback, timestamp jumps and track picking. The foldout shows an orbit from above or edge-on. Its button emits the bubbling event `atlas-orbital-planes` with the selected planet for the cabinet.

The fully integrated cabinet entry and plate passed in Chromium, Firefox and WebKit. The independent generator obtained airless apparent coordinates and angular diameters from JPL Horizons. It checked each omitted midpoint against the shipped interpolation. The largest omitted midpoint position errors were 0.00049″, 0.00069″ and 0.01183″ in encounter order. The two transit tracks reproduce the five USNO geocentric milestones within 8.48 s for Venus and 4.48 s for Mercury. Tests verify the limb classifications one second on either side of every contact, ingress position angle, position of closest approach, the four-day miss and inversion of the dated track. All five transit unit tests pass. Sources, regeneration and comparison limits are in references/transit/SOURCES.md.

Private production fixtures at a nested path passed in Chromium, WebKit and Firefox. They exercised clock stepping, keyboard, contact jumps, playback pause, measurement, both fields, touch track picking, reference data and the orbital foldout. Desktop, narrow, missed and contact captures were inspected. Run `node tests/transit/browser.mjs --engine=chromium` from ObserverAtlas, substituting the other browser names as needed. With the atlas entry installed, `--integrated` takes the same checks through the cabinet.

## Decision log

Use Horizons apparent equatorial coordinates of date for the sky and Astronomy Engine J2000 geometric heliocentric positions for the orbital explanation. A faint bronze reticle locates small discs without enlarging the silhouette. Show the plate's own solved contacts beside the published almanac, including the observed discrepancies. Retain each encounter’s clock when the reader moves between plates. Keep all runtime data local.
