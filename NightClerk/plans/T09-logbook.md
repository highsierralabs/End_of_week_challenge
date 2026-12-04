# T09 · Keep and exchange nights

Status: complete

Owns: src/logbook/**, tests/logbook.test.js

Depends on: T00, T04

## Goal

Keep completed handovers and let people try the same night as someone else without revealing their decisions.

## Approach

Store a bounded archive of sealed nights locally, allow revisiting a past handover, sharing a seed-only URL and exporting the completed report. A link must respect an existing unfinished night; provide a visible switch/resume flow and handle failed writes. Integrate through the desk owner.

## Acceptance

Verify multiple nights, replay identity, seeded links across fresh and existing storage, archive limits, blocked storage, and a readable offline export.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The local shelf restores interrupted nights and retains twelve handovers or shifts. Seed-only links prompt before switching away from an active signed shift. Standalone handovers download as offline HTML with the two recorded traces and evidence history. Checked on a fresh browser and on a browser with an existing shift.

## Revision 2 · Shared tabs and edition-aware storage

Status: complete. T17 exercised stale signatures and parallel edits. T32 and T35 covered edition-aware imports, switching and immediate reloads. T38 bounded session-only recovery after eviction. See T48 for the separate partial-write audit.
