# 15 · Constellation register and marginal index

Status — planned

Owns — src/register/, public/figures/, tools/prepare-figures.mjs, tools/register-proof.mjs, tests/register/ and this plan. Subplan 15a owns references/register/ and the measured map implementation. Lead adds calls and links to the main spread.

Depends on — 01, 02, 04, 09.

## Goal

Give the visitor a direct answer to “Where is that world among the stars?” Find the IAU constellation of the actual sight, distinguish its boundary from the equal zodiac sectors on the dial and let the reader inspect the real stars within it.

## Approach

Add a readable marginal world index and an engraved constellation identification to the observer’s leaf. A register entry opens on the actual geocentric sight. Pair an original emblem with an equatorial field showing catalogue stars, the planet, the ecliptic and the constellation boundary. The historic emblem is a book illustration, not data. Trace the boundary from the modern region classifier at a declared screen resolution, retain the actual star coordinates, support the 0-hour seam and skip Earth as a target. Provide a star finder, access to comparisons and jumps to neighbouring passages with bounded work. Include a fallback plate for any constellation without its own figure.

## Acceptance

Check reference star memberships and at least two dated sightings, RA wrap, drawing orientation, boundary resolution, star selection and correct handoff. Inspect screen captures at multiple widths. Keep offscreen calculations lazy and return to the same main clock and selected world.

## Progress

Planned from the first edition's unused paper margins and the distinction between the signs and the measured sky.

## Decision log

Separate a traditional constellation figure from the coordinate chart so the reader can recognise the emblem without mistaking its invented outline for measurement.
