# T30 · Recover from interrupted offline updates

Status: complete

Owns: scripts/qa/offline-update.mjs, plus existing T23 worker only for reproduced defects

Depends on: T23, T25

## Goal

An operator who saved the station should keep a coherent shift when a later release is downloading or its deploy is interrupted.

## Approach

Serve the real built station from a fixture with three generations: original, a deliberately incomplete revision and a consistent successor. Use genuine ServiceWorker install/waiting/activation and a version marker visible after navigation. Check that the old open desk and another site's cache survive; only a fully verified new version replaces the old one. Keep generated variants private to the test process.

## Acceptance

Run in Chromium without contact with public servers. Reproducibly observe failed install, unchanged original while open, successful waiting update, activation after last old tab closes, offline revisit and preservation of the signed shift.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Chromium rejected a genuinely inconsistent update using a resource-integrity failure and kept the first signed call through an offline reload. The consistent successor stayed waiting while old tabs were open, then activated, removed only obsolete station files and reopened the signed shift disconnected.
