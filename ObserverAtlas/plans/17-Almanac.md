# 17 · The planetary almanac

Status — implemented and verified

Owns — src/almanac/, tests/almanac/, references/almanac/, tools/almanac-proof.mjs and this plan. The lead owns the surrounding dialog and entry points.

Depends on — 01 ephemeris and the shared atlas clock.

## Goal

Set the eight worlds side by side for one UTC instant and let a reader inspect how the published JPL checks compare with the same numerical model.

## Approach

Set the dated ephemeris as a ruled table of solar longitude and radius, Earth-centred right ascension, declination, distance, illumination and longitudinal drift. Keep Earth's place in the solar columns and identify it as the observer in the sky columns. Give every world a keyboard-operable entry that takes that planet and instant to the orrery. Use labelled equivalents at phone widths.

Give the separate Reckoning sheet its own date and planet controls. For each of the thirteen sampled dates, compare the current model's vectors and illuminated disc with the saved JPL results. Display corresponding readings and residuals in physical or angular units. Carry the checked fixture into runtime with a reproducible transform and a test comparing it to the independently retrieved project source. Explain the clocks, frames, sampling and the meaning of a vector difference.

## Acceptance

Check coordinate formatting, RA wrap, one-sided drift at date limits, signed range and disc differences, all 104 Sun and 91 Earth comparisons, no sight of Earth from Earth, keyboard navigation, exact UTC handoff, legibility at 320 px, and tabular screen-reader access. Run private production proofs on Chromium, Firefox and WebKit and close every process.

## Progress

The daily sheet presents all eight worlds at the shared UTC instant. A native column selector gives the same seven quantities to narrow screens. Visitors can turn the date, compare any column across all worlds, and select a planet to carry its exact instant to the orrery.

The separate Reckoning sheet carries 13 unchanged Horizons samples for every planet. A two-series arcsecond plot, signed range and phase differences, and endpoint offsets in kilometres let a visitor inspect the model against its reference. The source panel explains the frames, signs, units, historical UT1 convention and sample limits.

On 11 December 2026 all five almanac tests passed. Every one of the 104 solar and 91 Earth vector offsets agreed with direct Cartesian subtraction to within 0.00001 km. Repacking the runtime archive reproduced its bytes. The full project typecheck and all 72 tests present at verification passed. Private integrated Chromium, Firefox and WebKit production proofs passed the actual orrery handoffs for Saturn on 20 April 1850 and Venus on 29 February 2024. Desktop and 320-pixel captures were inspected. A redraw during WebKit resize was deferred to the next animation frame and all three proofs passed again. Every proof closed its browser and server. [Reference data and commands](../references/almanac/README.md)

## Decision log

The reference-date control belongs to the Reckoning sheet. Browsing a historical check changes the main orrery only when the reader chooses to take a reading there.
