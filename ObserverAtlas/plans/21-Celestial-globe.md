# 21 · The celestial globe

Status — complete

Owns — src/globe/, tests/globe/, references/globe/, tools/globe-proof.mjs and this plan. The lead connects the nested register entry and dialog.

Depends on — 01, 02, 09 and 15a.

## Goal

Turn a celestial globe in its graduated brass mounting. Follow a dated planetary sight across real catalogue stars and a measured constellation boundary, then move to the Earth's side of the sheet to see why celestial east changes sides.

## Approach

Project J2000 directions onto a rotatable orthographic hemisphere. Clip linework at the limb, hide back-facing stars, preserve north at the centre and mirror the horizontal basis for the inward-looking sky. Draw the meridian bearing, polished paper gores, engraved graticule and small constellation ornaments as a composed astronomical instrument. The coordinate geometry owns all measured marks. Reuse the register's sampled region outlines and the chart's dated observations. Native controls, keyboard rotation and touch dragging lead to the same view.

## Acceptance

Test the two handedness conventions, centre and pole stability, limb intersections, inverse picks and measured region geometry. Exercise date/planet sharing, all viewing controls, distant region selection, occulted sights, star inspection and both orientations on an isolated production copy. Inspect desktop and phone captures. Cancel listeners, frames and observations on close.

## Progress

Completed the hand-coloured globe, divided brass meridian and cradle, dark-blue inside plate, optical section, 88-region selector, catalogue-star inspection, dated passage controls, zoom, pinch and keyboard turning. Painted emblems and a dashed far-side grid can be switched independently. The paper, brass and star marks are drawn at display resolution. [Coordinate, data and artwork notes](../references/globe/PROJECTION.md)

Five geometry tests pass for the two handedness conventions, inverse positions, hemisphere clipping, near-polar views, real Mars membership at the opening, J2000 ecliptic orientation, angular wrap and drag semantics. The production proof measures the horizontal reversal of the same painted Mars mark and its disappearance on the far side. It picks Sirius and the unnamed magnitude 3.02 star HIP 33977 at their predicted screen positions. It also covers the pole convention, two-part Serpens, shared date/planet changes, return focus, UTC limits, layer switches, named-star and planet centring, keyboard controls and touch at 320 and 390 CSS pixels. Chromium exercises actual two-contact input.

Run `node tools/globe-proof.mjs chromium --pictures` after the production build. The same core proof runs with `firefox` and `webkit`. Bound and inside faces and both phone sizes were inspected in private production copies. The renderer slept through a settled 240 ms idle window and stayed idle after removal. One headless Chromium desktop session recorded a 253 ms first paint after clicking the register entry and 32 drag draws with 2.5 ms median JavaScript drawing time. These observations exclude GPU presentation and physical handset performance.

## Decision log

The observer's sky uses the same tangent direction and visible hemisphere as the mapmaker's globe. Changing side keeps the point of aim and date. This makes the reversal directly comparable.
