# T23 · Keep a shift for a disconnected visit

Status: complete

Owns: src/offline/**, scripts/offline/**, scripts/qa/offline.mjs; T00 build and T04/T09 logbook integration

Depends on: T09, T22

## Goal

Let a clerk prepare the station on Wi-Fi and come back after a connection drops, including a fresh comparison night and manual.

## Approach

Offer an explicit action in the logbook. Generate a deterministic content-versioned cache from actual build files. Keep all paths inside this station, reserve no storage until the visitor asks, publish readiness only after a complete installation, and retain the running version across an update.

## Acceptance

Simulate offline reload and deep-linked night and calibration on the mounted production subpath. Confirm blocked storage or a failed cache install leaves the live desk usable, scope excludes the gallery, and repeated builds have stable revisions.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Two builds generated the same worker. Chromium kept the scoped station, left a neighboring cache intact, finished a linked comparison shift disconnected, reloaded dawn, and opened calibration. Declined registration kept the ordinary desk usable.
