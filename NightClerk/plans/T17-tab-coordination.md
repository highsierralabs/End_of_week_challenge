# T17 · Concurrent duty desks

Status: planned

Owns: src/coordination/**, tests/coordination.test.js

Depends on: T00, T09

## Goal

Preserve signed calls when the same night is open in two tabs.

## Approach

Use per-night cross-tab serialization when available and a saved-prefix check on every write. Merge unsigned reading history without editing a sealed slip. Bring a stale desk up to date before accepting a call for the wrong slip; keep other editions independent. Expose compatibility with blocked or read-only storage.

## Acceptance

Two simultaneous tabs attempting conflicting calls for the same event retain exactly one signature; an older tab cannot overwrite it by reading evidence or switching away. Different editions and the no-storage fallback still work.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.
