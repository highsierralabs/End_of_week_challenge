# 28 · A reading glass

Status — complete

Owns — src/loupe/, tests/loupe/, references/loupe/, tools/loupe-proof.mjs and this plan. The lead calls the binding after mounting the wheel and sends shared-state updates after drawing it.

Depends on — 01, 04, 06 and the current engraved wheel.

## Goal

Make the small print on the actual working orrery readable while the visitor keeps the wider tabletop in sight. Place a glass over the Sun, a world, or any day and degree graduation by pointer, touch or keyboard.

## Approach

Use a live vector instance of the wheel in a circular brass-rimmed glass. Map each screen position back onto the paper using a measured four-point perspective transform. Keep the locator on the same painted part as the glass when the table tilts, resizes or changes scale. Follow the selected medallion on demand, quantify magnification against the local scale of the paper, and explain what the engraved marks mean. Open and dismiss the glass in place.

## Acceptance

Verify the invertible transform at independent measured screen points across flat, tilted and enlarged poses. Exercise Sun, planet, calendar, free placement, keyboard moves, zoom, date playback and narrow-screen touch. Confirm the closed glass restores normal rim dragging and planet selection. Inspect desktop and 320 px captures, and stop every proof process.

## Progress

The integrated tabletop carries a dismissible brass glass with 2× to 8× power, a projected source outline, matching crosshairs and a reading strip. It follows moving worlds and captions, enlarges the actual engraving on the date and longitude rings, and reads the transferred Earth sight when the true-scale tracing is in place. Readers can move by touch, mouse or keyboard and step between adjacent printed marks.

Five measurement tests passed in the 100-test project check. They cover the projective transform, local scale, docking, calendar seam and leap day, world and Sun readings, and the true-scale witness and inset. Private production proofs passed in Chromium, Firefox and WebKit at 1366, 390 and 320 CSS pixels wide. Independent probes verified registration within 0.9 screen pixels, the source centre within 0.12 paper units and power within 1.6% at the sampled flat, tilted and enlarged positions. The tests also exercised the original calendar rim and world selection after dismissal, focus return, playback following, full-detail artwork and idle frame suppression.

The integrated tracing proof followed Mars at its true-scale position, followed Neptune’s label, resolved the adjacent Earth and Sun, and read the 75.87° Mars witness on 8 December 2022 before and after moving the alidade. The Chromium narrow-screen proof used a true touch-event drag and then a single tap to open and close the tracing sheet. Desktop, tilted-table and phone images were inspected.

## Decision log

The glass reads the existing editable vector engraving and switches to original portrait art on opening. Its front-on optical field uses the geometric mean of the local linear stretch factors on a foreshortened page. Distances between ordinary paper tracks are illustrative. Planet readings come from the ephemeris and each printed calendar mark follows its own year. The separate true-scale sheet exposes its actual marker positions and geometric Earth bearing. [Measurement notes](../references/loupe/MEASUREMENT.md)
