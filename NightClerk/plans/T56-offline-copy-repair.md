# T56 · Verify that an installed station still has its files

Status: complete

Owns: src/offline/prepare.js, scripts/offline/worker.js, scripts/qa/offline-repair.mjs and plan

Depends on: T23, T30, T41, T46

## Goal

An active service worker currently makes the logbook report a saved station even if part of that worker’s asset cache has disappeared. A returning clerk should be able to see and repair an incomplete copy before leaving connectivity.

## Approach

Reproduce loss of one and then all resources in the app’s own temporary browser cache. Have the installed worker compare its finite expected asset list with its current cache on a logbook visit. If any resources are absent, offer one repair that fetches only the missing resources with the existing integrity attributes. Failed repair must leave surviving assets and signatures available; never delete a neighbor cache or request a URL from a message. An unsupported or unresponsive older worker gets a bounded, truthful status.

## Acceptance

Exercise intact, missing subset and empty cache, failed repair offline, restoration online and subsequent fully disconnected fresh navigation. Observe byte requests and scoped cache contents in production and retain update/restart behavior on three engines. Distinguish presence checks from a full byte-by-byte audit.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

An unmodified browser worker reported a saved station after its source plate was removed. The logbook now checks the current worker’s exact expected URL set. In Chromium, Firefox and WebKit, both a real HTTP refusal and a wrong-integrity response left the surviving entries intact. The successful one-file repair fetched only the missing plate. After erasing the entire station cache, repair restored all expected files, preserved the neighboring test cache and the signed event, and reopened without HTTP. An older unresponsive worker receives a bounded ‘could not confirm’ status. The ordinary check verifies presence. Repair additionally verifies fetched bytes using the existing integrity attributes.
