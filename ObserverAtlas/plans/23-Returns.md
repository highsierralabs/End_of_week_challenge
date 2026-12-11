# 23 · A catalogue of retrogradations

Status — implemented and verified on the real nested chart route

Owns — src/returns/, tests/returns/, references/returns/, tools/returns-proof.mjs and this plan. The lead supplies the enlarged chart entry and native dialog.

## Experiment

Place two dated planetary passages on facing leaves. Compare their duration, westward longitude span, latitude and changing line of sight. Start with Mars in 2022–23 and 2024–25. Allow either specimen to change planet or advance one whole passage. Give both leaves exactly the same angular scale. Use the first station as each leaf’s zero meridian and retain actual ecliptic latitude. Let a visitor transfer the first station, midpoint or last station to the atlas.

## Integration and checks

Export mountReturns from src/returns/index.ts under the MountLeaf contract. Keep station searches within the shared UTC bounds, distinguish a complete westward passage from an incomplete edge fragment and explain the Earth viewpoint. Sample checked apparent longitudes independently through JPL Horizons. Verify the applied frame, seam handling, derivatives and event order, precision and angular scales. Exercise the full production route on a private port, inspect narrow and wide imagery, and close every acquired process.

## Decisions and results

Use actual geocentric ecliptic J2000 directions in degrees, with a labelled longitude translation for each passage. An arrow indicates westward motion. Field the surrounding direct arcs to show both changes in direction.

The opening Mars passages measured 74.3 and 79.1 days, with longitude sweeps of 17.49° and 19.16°. Both tracings share a linear angular frame. They can be compared on facing pages or overlaid, with a shared time-fraction bead moved by slider, keyboard, click or drag. The midpoint reading links apparent angular rate to distance and the westward component of motion. Seven observable worlds, UTC reference dates, whole-passage navigation and the first/middle/last transfers use the real atlas state. Earth opens an observing-point explanation. A worker keeps the search outside the main rendering thread.

All four model tests passed, including eight independently interpolated station times from 350 JPL samples across four passages. The largest station difference was 3.41 minutes, the largest westward sweep difference 0.000295°. All seven worlds produced complete bounded passages at both ends of the supported calendar. [Methods and residuals](../references/returns/README.md)

Three separate integrated production snapshots passed under a nested prefix in Chromium, Firefox and WebKit. Desktop leaves, overlay, transfer drag and 360 px phone captures were inspected. The proof exercises actual chart date/body handoff, opening each dialog from the keyboard, focus after closing, Earth, both date fences and a repeated visit. This caught a WebKit native date-number conversion issue and opener focus behaviour. Validated ISO text and the shared shell’s explicit focus restoration passed on all engines. The shared check ran 83 tests successfully during this unit.
