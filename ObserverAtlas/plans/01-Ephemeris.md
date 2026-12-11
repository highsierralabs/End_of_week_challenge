# 01 · Ephemeris

Status — planned

Owns — src/sky/, tests/sky/, references/sky/

Depends on — 00

## Goal

Return checked Sun-centred and Earth-centred positions and useful dated events.

## Approach

Wrap Astronomy Engine. Source fixed-star coordinates and independent reference positions with reproducible provenance.

## Acceptance

Check frame, angular wraps, time bounds, observed residuals and a known reversal.

## Progress

Design recorded before implementation.

## Decision log

Use the shared instrument contracts. Keep the build self-contained.
