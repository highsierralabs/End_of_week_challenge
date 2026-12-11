# 13 · The instrument in relief

Status — complete

Owns — src/relief/, tests/relief/, tools/relief-proof.mjs, references/relief/ and this plan. The lead handles the dependency change, entry button and modal integration.

Depends on — 00, 01, 04, 06.

## Goal

Pick up a physical model of the paper volvelle. Circle the instrument close enough to see paper edges and brass bushings, then lift its eight stacked discs apart and turn the date to discover which paper carries each world.

## Approach

Use a separately loaded three.js WebGL2 scene. Build real layered geometry for the bound atlas, bevelled cover, leaves, hinges, annular paper mechanisms, planet arms, medallions and central brass pin. The original illustrations and engraved rings can be used as surface art. Angle and height come from the mechanism. Light the scene like a museum object. Keep the approach different from applying a camera transform to a picture. Include a graceful unavailable-WebGL alternative and dispose resources on close.

## Acceptance

Verify the three-dimensional layer ordering and positions against the atlas data. Allow a free orbit, closer views, layer separation, keyboard controls and a bounded return pose on a phone. Test the actual production renderer, take and inspect images of both bound and lifted states, exercise context loss or fallback and measure resource cleanup over repeated visits.

## Progress

Built the two bound covers, layered paper signatures, decorated blotter, walnut tabletop, working brass hinges and engraved paper carriers as scene geometry. Eight independent wheels turn to the shared date; opening the stack exposes its cut windows, sleeves, arm mounts and split fastener. The hinged chart carries catalogue stars, its computed geocentric trail, a moving sight pin and the same UTC date as the main instrument. [Construction and coordinate notes](../references/relief/CONSTRUCTION.md)

The visitor can orbit and pinch, inspect a world by name or by clicking its physical carrier, choose five camera positions, open the hinge and lift the stack. The close-up follows the selected medallion and its label during playback. Arrow keys orbit, plus and minus magnify and Home returns to the composed view. A phone opens on the wheel. A sectional diagram remains interactive when WebGL2 is unavailable.

Three mechanism tests exercise the physical stacking order, the actual rotation applied to each dated world and the bounded camera fit. The full project typecheck and test suite passed. Dedicated production checks exercised the real renderer on Chromium, Firefox and WebKit at 1366 × 768, 390 × 760 and 320 × 760. The proof covers mouse picking, keyboard camera motion, touch controls, date entry, play/pause, hinge, separation and shared state on return. Chromium also exercised two-finger zoom. Bound, separated, close-up, sky and phone captures were inspected.

The browser proof observed zero relief contexts and zero stage-chunk requests before entry. No further draw calls occurred during its settled 240 ms idle window. Four desktop contexts reached the lost state across repeated close/reopen, forced loss and retry. Closing while the stage import was held prevented a late context allocation. All three engines could also use the sectional plate with context creation disabled. This measures browser-visible context release; driver-level memory reclamation and real mobile hardware remain outside these checks.

Run `node tools/relief-proof.mjs chromium --pictures` after a production build. Set the engine argument to `firefox` or `webkit` for the same core checks. Captures go to the ignored .cache directory.

## Decision log

The ordinary page and its astronomy remain available without loading three.js. Render on demand, cap pixel density, and reuse the shadow map when only the camera moves. The stage and its GPU resources belong to one mounted dialog. The walnut surface is original generated art; the Sun, planets and engraved vignettes reuse the atlas plates.
