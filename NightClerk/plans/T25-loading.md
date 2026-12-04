# T25 · Reduce the time to a working desk

Status: complete

Owns: scripts/pack/**, package.json, package-lock.json and commissioning/performance QA as needed. Parent integrates with T23 build and T06 media.

Depends on: T19, T20, T21, T23

## Goal

A measured phone visit currently fetches 52 files before the desk settles. Reduce cold request count and transfer while preserving the source-level separation and offline features.

## Approach

Bundle browser JS and style sheets at build time with a pinned development dependency if needed. Keep relative subfolder URLs, artwork, calibration, readable original source, and generated offline cache fingerprinting intact. Measure against the T21 baseline under the same lab conditions. Avoid adding a runtime vendor library.

## Acceptance

All checks/build/smoke, comparison and media/offline copy agree. Cold measurement materially reduces transfer and request count; report at least three runs. Verify the standalone commissioning download still switches settings on file://.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

On the same frozen inputs the cold request count fell from 54 to 4 and body bytes from 339,602 to 262,617. Under the T21 lab configuration the median working-desk frame fell from 2,248 to 1,506 ms. The independent packed commit candidate also completed full shifts and the offline station/commissioning downloads.
