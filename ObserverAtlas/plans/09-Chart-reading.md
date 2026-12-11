# 09 · Chart-reading

Status — complete

Owns — src/chart/, tests/chart/, tools/chart-proof.mjs and plans/09-Chart-reading.md

Depends on — 02

## Goal

Make the sky legible as a measurement and make backward motion understandable without a manual.

## Approach

Show the selected planet’s current direct, retrograde or stationary motion and a concise explanation belonging to that dated view. Stabilise the plotting field through a passage, distinguish station in ecliptic longitude from RA/Dec, mark spans and scale, clear stale announcements and refine hierarchy for a narrow chart. Provide useful interaction such as a pinned comparison sight or temporal loupe if it genuinely clarifies the path.

## Acceptance

Check time runs continuously against fixed stars across the default episode, frame changes when needed, station definitions, keyboard discoverability and screen readers, performance, projection and target picking at dates and view boundaries.

## Progress

The current UTC date and the direct, retrograde or near-station reading accompany each field. The enlarged plate has a fixed-field date ruler with arrow keys, Home and End, a sixteen-second passage replay with pause and resume, and a reference-star measurement from the instantaneous planetary sight. Both star picking and the native star list draw the same great-circle measure. The date and station notice clear or change as the clock moves.

Five additional model tests check fixed fields, motion in apparent ecliptic longitude, the half-day station band, the spherical ruler and a station just beyond a date boundary. The project typecheck and unit tests passed. A separate production copy under the Pages prefix passed the chart proof in Chromium 156, Firefox 157 and WebKit 27.2. The proof exercised selection by star or list, date scrubbing by keyboard, station jumps, a new field beyond a passage, date bounds, stopping on dialog close and a 320-pixel touch layout. Chromium also ran the full passage to its end. The laptop and phone views received visual inspection.

Use `node tools/chart-proof.mjs chromium --replay` after a production build for the complete timed passage. Replace chromium with firefox or webkit to exercise those browsers. The browser helper serves a private production copy and removes it afterwards.

## Decision log

The chart holds its boundaries while the date remains on the printed interval. Crossing an end selects a new interval. Angles between the planetary sight and a star use spherical trigonometry on J2000 equatorial directions. The rate and station use geocentric ecliptic longitude. “Near station” covers twelve hours on either side of the estimated reversal so a reader using calendar days can reach it. The enlarged chart places the scale and reading alongside the sky on a wide screen, and below the same field on a phone.
