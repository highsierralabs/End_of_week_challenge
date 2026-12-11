# 15a · The measured constellation maps

Status — planned

Owns — src/register-map/, tests/register-map/, references/register/ and this plan. Plan 15 retains the emblems, entry UI, marginal world index and integration.

Depends on — 01, 15 design.

## Goal

Draw a truthful, legible constellation map for the register without projecting a mythical figure onto measured coordinates.

## Approach

Use a stereographic circular field with east left and north up. Precompute or cache modern region outlines from Astronomy Engine’s B1875 membership classifier and preserve J2000 directions for stars and planets. Provide a plate per illustrated region and a regional fallback. Include genuine catalogue points, asterism lines, the ecliptic and an identifiable target marker when in the field. Let a star be selected and described by name and magnitude. Source modern-boundary conventions. Provide bounded previous/next region change search with numerical precision stated honestly.

## Acceptance

Check forward/inverse projection, RA wrap, known bright star memberships, two dated planet memberships against JPL or an independent primary record, visible target handling, star selection, region boundary resolution and date bounds. Supply an interface to the register controller that can display or hide a particular selected target.

## Progress

Subdivided before implementation.

## Decision log

The lead handles the illustrated register, its model selector and the links back to the actual sky.
