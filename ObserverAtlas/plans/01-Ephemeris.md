# 01 · Ephemeris

Status — complete

Owns — src/sky/, tests/sky/, references/sky/

Depends on — 00

## Goal

Return checked Sun-centred and Earth-centred positions and useful dated events.

## Approach

Wrap Astronomy Engine. Source fixed-star coordinates and independent reference positions with reproducible provenance.

## Acceptance

Check frame, angular wraps, time bounds, observed residuals and a known reversal.

## Progress

The eight heliocentric orbits and seven geocentric tracks use Astronomy Engine. HYG 4.1 supplies 3,783 fixed stars, with 120 original pattern joins. The reference scripts regenerate the HYG subset and the 13-date JPL fixture. The sky tests pass on the installed Node version. Each planet test prints its measured maximum residuals. The full numerical table and the coordinate conventions are in references/sky/README.md.

## Decision log

Use the shared instrument contracts. Keep the build self-contained.

Use fixed J2000 axes in both leaves so the stars and the paths share a frame at every date. Use the true Earth-to-planet vector before display compression. Keep double-star entries and their catalogue magnitudes. The first historical reference date is 2 January 1800 because the Horizons solution for Neptune’s centre starts late on 1 January. Test the boundary date itself for finite model output.
