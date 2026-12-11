# 06 · Tabletop

Status — complete

Owns — src/tabletop/, tests/tabletop/, tools/tabletop-proof.mjs and named integration edits in src/main.ts, src/spread/, tools/smoke.mjs

Depends on — 04

## Goal

Make the table operable and legible at arm’s length across screen sizes. The clock and date should stay beside the instrument. The paper discs and hinges should look and move like physical parts.

## Approach

Correct pointer angles by projecting the rim back into its own plane at arbitrary allowed tilt. Give the collars moving engraved details, add real brass joints and a time/vernier indicator. Add reversible and reduced-motion-safe folds. Keep the plate and transport together on a phone, with appropriately large controls and zooming/panning. Keep exact data current between days; share the illuminated-fraction convention with the cabinet.

## Acceptance

Hold both pages and transport in a laptop view. Inspect tablet, portrait phone and keyboard, including 320 px. Test all quadrants, by pointer, at a tilt and zoom. Drag each direction, select visibly and check the actual fitted wheel bounds. Measure interaction time and screenshot the new poses.

## Progress

The clock sits below the wheel on phones and fits the tested laptop viewport. Calendar graduations and planetary collars turn, the leaf folds on its hinge, and the tilt-aware rim inverts a measured four-point homography. An independent focus check found a missing phone guide name, which is now supplied. Corrected the cabinet’s per-study reset and kept illuminated fractions consistent at the two endpoints. Eight measured quarter turns passed in a flat and tilted pose. Layout checks passed across six widths and tapping Play kept the wheel visible on the phone viewport. An index-only copy verifies each deliverable independently of other unfinished plans.

## Decision log

Use the first-edition instrument, checked positions and established paper vocabulary.
