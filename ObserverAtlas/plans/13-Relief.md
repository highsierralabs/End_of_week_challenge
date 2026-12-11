# 13 · The instrument in relief

Status — planned

Owns — src/relief/, tests/relief/, tools/relief-proof.mjs, references/relief/ and this plan. The lead handles the dependency change, entry button and modal integration.

Depends on — 00, 01, 04, 06.

## Goal

Pick up a physical model of the paper volvelle. Circle the instrument close enough to see paper edges and brass bushings, then lift its eight stacked discs apart and turn the date to discover which paper carries each world.

## Approach

Use a separately loaded three.js WebGL2 scene. Build real layered geometry for the bound atlas, bevelled cover, leaves, hinges, annular paper mechanisms, planet arms, medallions and central brass pin. The original illustrations and engraved rings can be used as surface art. Angle and height come from the mechanism. Light the scene like a museum object. Keep the approach different from applying a camera transform to a picture. Include a graceful unavailable-WebGL alternative and dispose resources on close.

## Acceptance

Verify the three-dimensional layer ordering and positions against the atlas data. Allow a free orbit, closer views, layer separation, keyboard controls and a bounded return pose on a phone. Test the actual production renderer, take and inspect images of both bound and lifted states, exercise context loss or fallback and measure resource cleanup over repeated visits.

## Progress

Planned after the working paper atlas passed its first gate.

## Decision log

The ordinary page and its astronomy remain available without loading three.js.
