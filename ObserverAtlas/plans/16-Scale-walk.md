# 16 · A scale walk

Status — implemented and verified in isolated production builds

Owns — src/scalewalk/, tests/scalewalk/, references/scalewalk/, tools/scalewalk-proof.mjs and this plan. Lead provides an entry from the cabinet and a surrounding native dialog.

Depends on — 01, 03.

## Goal

Discover the empty space hidden by the beautiful compressed rings. Set the size of a model Earth or the length of a model solar system and measure the eight worlds, the Sun and their distances on the same linear scale.

## Approach

Build a tactile paper surveyor’s strip with a winding brass reel, a ruler and a field notebook. Distinguish physical size from locator marks used for navigation. Let the reader fit Neptune to a table, room or outdoor route, or set Earth to a specified bead diameter. Derive sizes from documented mean radii and use real calculated heliocentric distances for the atlas date. Laying radii along a line is an explicit convention. Give a walkable itinerary with eight signed marks and printable or downloadable field measurements. Include a useful fit/zoom overview and a close caliper capable of reading the difference between the miniature planets. Keep units explicit and transition units without dropping significant digits.

## Acceptance

Check equal length scales, endpoint and real-body behaviour, enclosures of all worlds, order and round trips between controls. Compare at least one dated result using the independent Horizons fixture. Verify all previews or exports retain scale and units, accessible motor alternatives, narrow screens and production performance. No physical walk or measurement should be claimed without one.

## Progress

Cabinet instrument III opens a winding surveyor’s tape with table, room, field and Earth-bead calibrations, a full-route view, inner section and true-disc caliper. A visitor can compare discs at fixed magnification and carry away a dated, nine-station field sheet with a step estimate and a physical bead gauge.

The three model tests passed. They exercise the calendar bounds, exact conversion in both directions, true sizes, full-route enclosures, printed and screen gauges, and 104 independent JPL radial samples. In the 1 mm Earth model the largest sampled flag difference was 0.01061 m. The 8 December 2022 route reaches Neptune at 351.2 m.

Chromium, Firefox and WebKit passed the real cabinet entry and return, changed atlas date, physical scaling and caliper comparison, winding by drag and keyboard, touch selection, 360 px layout and sheet export on separate isolated production copies. Chromium printed one digital page on both A4 and Letter. At 127 dpi each 50 mm rule occupied 50.2 mm of ink and each 1 mm gauge occupied 1 mm. Desktop, phone, field sheet and caliper captures were inspected. The isolated fixture took 169–282 ms for 60 complete date updates across the measured runs. The shared check passed 72 tests at the time of verification.

## Decision log

Keep the three cabinet subjects balanced. A reading taken from a locator or from a gap between two folded radii must never be labelled a physical separation between two planets.

The web ruler reads absolute distance from the Sun in the overview. Its caliper reads offsets from the chosen station to keep very small distances legible. Field exports use system serif fonts and a 50 mm registration rule. The visitor’s printer and an actual laid-out route remain unverified. [Measure conventions](../references/scalewalk/MEASURES.md)
