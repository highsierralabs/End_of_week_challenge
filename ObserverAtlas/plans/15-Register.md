# 15 · Constellation register and marginal index

Status — complete

Owns — src/register/, public/figures/, tools/prepare-figures.mjs, tools/register-proof.mjs, tests/register/ and this plan. Subplan 15a owns references/register/ and the measured map implementation. Lead adds calls and links to the main spread.

Depends on — 01, 02, 04, 09.

## Goal

Give the visitor a direct answer to “Where is that world among the stars?” Find the IAU constellation of the actual sight, distinguish its boundary from the equal zodiac sectors on the dial and let the reader inspect the real stars within it.

## Approach

Add a readable marginal world index and an engraved constellation identification to the observer’s leaf. A register entry opens on the actual geocentric sight. Pair an original emblem with an equatorial field showing catalogue stars, the planet, the ecliptic and the constellation boundary. The historic emblem is a book illustration, not data. Trace the boundary from the modern region classifier at a declared screen resolution, retain the actual star coordinates, support the 0-hour seam and skip Earth as a target. Provide a star finder, access to comparisons and jumps to neighbouring passages with bounded work. Include a fallback plate for any constellation without its own figure.

## Acceptance

Check reference star memberships and at least two dated sightings, RA wrap, drawing orientation, boundary resolution, star selection and correct handoff. Inspect screen captures at multiple widths. Keep offscreen calculations lazy and return to the same main clock and selected world.

## Progress

The atlas provides 16 illustrated emblems and selectable measured plates for all 88 regions. On all three browser engines the register opened at the actual sight, selected a named star and a supplementary region, located the next Mars boundary in a worker and returned that time to the main date dial. Earth correctly has no geocentric crossing. Desktop and 360-pixel captures checked. See the map plan for position and boundary comparisons.

## Decision log

Separate a traditional constellation figure from the coordinate chart so the reader can recognise the emblem without mistaking its invented outline for measurement.
