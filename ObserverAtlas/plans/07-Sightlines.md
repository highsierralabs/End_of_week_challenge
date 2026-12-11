# 07 · Sightlines

Status — complete

Owns — src/sightline/, tests/sightline/, references/sightline/ and plans/07-Sightlines.md. Lead integrates mountSightline in src/main.ts.

Depends on — 01, 02, 04

## Goal

Let the reader prove why Mars appears to turn back while both planets keep moving forward.

## Approach

Compare two real Sun-centred positions at a common scale. Draw a hinged alidade between the worlds and transfer the two bearings parallel to a single compass pivot. A brass pin can hold Earth at its first position for the second sight. Use 30 October and 8 December 2022 as the opening experiment. Let visitors vary date, pair and target within supported bounds and explain a changed motion with a measurement. Keep geometric and apparent directions distinct.

## Acceptance

Check reference values for real and fixed-Earth sights against independent Horizons data, wrap, near conjunctions, equal scale, date bounds, keyboard and touch. Confirm the experiment is understandable in a private production browser. Retain full UTC times when applying to the main table.

## Progress

Built a private, date-linked sighting plate with two pinned dates, seven targets, a true-scale orthographic plan and a brass bearing compass. Replay moves the second observation through the interval. Pinning Earth holds the October observing position while Mars moves on. The transfer control slides the two rulings parallel onto one pivot. Reduced-motion mode supplies the endpoint explanation immediately. An explicit command transfers the chosen planet and the full UTC instant back to the main atlas.

Four model tests passed. Chromium, Firefox and WebKit each exercised a private production snapshot, including the keyboard slider, replay, pinning, common-scale enlargement, both calendar bounds, a 360-pixel touch layout, reduced motion and transfer of a time including fractional seconds. See references/sightline/MEASUREMENT.md for the independent vector computation and the repeatable checks.

## Decision log

Use the first-edition instrument, checked positions and established paper vocabulary.

The JPL vectors give a 9.427316° westward shift between 30 October and 8 December 2022, or 29.809256° eastward with Earth pinned. Compare the parallel directions on a common pivot to avoid the parallax that a finite Sun-centred zodiac ring would introduce. Report the smaller endpoint difference for arbitrary intervals. Orbital context comes from sampled positions, and periods choose only the interval to draw.
