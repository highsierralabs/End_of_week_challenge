# 15a · The measured constellation maps

Status — implemented and verified

Owns — src/register-map/, tests/register-map/, references/register/ and this plan. Plan 15 retains the emblems, entry UI, marginal world index and integration.

Depends on — 01, 15 design.

## Goal

Draw a truthful, legible constellation map for the register without projecting a mythical figure onto measured coordinates.

## Approach

Use a stereographic circular field with east left and north up. Precompute or cache modern region outlines from Astronomy Engine’s B1875 membership classifier and preserve J2000 directions for stars and planets. Provide a plate per illustrated region and a regional fallback. Include genuine catalogue points, asterism lines, the ecliptic and an identifiable target marker when in the field. Let a star be selected and described by name and magnitude. Source modern-boundary conventions. Provide bounded previous/next region change search with numerical precision stated honestly.

## Acceptance

Check forward/inverse projection, RA wrap, known bright star memberships, two dated planet memberships against JPL or an independent primary record, visible target handling, star selection, region boundary resolution and date bounds. Supply an interface to the register controller that can display or hide a particular selected target.

## Progress

All 88 plates use measured boundaries, including the two parts of Serpens. Each field has a graduated rim, graticule, centred angular scale, ecliptic, catalogue stars and responsive name labels. Pointer and touch selection return the original catalogue record to the register. The parent supplies the named-star keyboard selector and the crossing worker.

On 11 December 2026, all 28 independent JPL Horizons memberships agreed for the seven observable planets at four UTC dates. Forward and inverse projection, wrap, bright stars, polar regions, numerical boundary resolution and crossing direction passed the five map tests. A second generation of the 89 closed paths reproduced the saved table byte for byte. The project typecheck and all 63 tests present at verification passed.

Private production proofs passed in Chromium, Firefox and WebKit for point selection, labelled-star selection, mobile tapping, a hidden or visible target, the disconnected Serpens and a polar field. Desktop Taurus and 320-pixel Orion captures were inspected. Browser and server processes closed after each run. Reproduction and source conventions are in [the register references](../references/register/README.md).

## Decision log

The lead handles the illustrated register, its model selector and the links back to the actual sky.

Constructing edges from the classifier's original B1875 intervals keeps membership and the etched line consistent. Great-circle orientation and scale are local to the centre of each stereographic field. Crossings use a directed search at a body-specific cadence, followed by a one-minute model bracket. A briefer visit between samples may be missed.
