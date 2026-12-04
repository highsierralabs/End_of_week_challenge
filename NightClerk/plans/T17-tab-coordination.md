# T17 · Concurrent duty desks

Status: complete

Owns: src/coordination/**, tests/coordination.test.js

Depends on: T00, T09

## Goal

Preserve signed calls when the same night is open in two tabs.

## Approach

Use per-night cross-tab serialization when available and a saved-prefix check on every write. Merge unsigned reading history without editing a sealed slip. Bring a stale desk up to date before accepting a call for the wrong slip; keep other editions independent. Expose compatibility with blocked or read-only storage.

## Acceptance

Two simultaneous tabs attempting conflicting calls for the same event retain exactly one signature; an older tab cannot overwrite it by reading evidence or switching away. Different editions and the no-storage fallback still work.

## Progress

Added a coordinator with per-night Web Locks, synchronous locked storage hooks and fixed-index submissions. A matching draft can merge unsigned reading history. Concurrent changes to different parts of a margin can also merge. A conflicting history or a late call adopts the stored sealed prefix. No stale edit updates an earlier slot.

Seven unit tests passed for conflicting signatures, late evidence and notes, simultaneous draft changes, explicit removal, immutable submissions, edition isolation, disabled or blocked IndexedDB opens and unavailable or read-only storage. A late successful database connection following a blocked open is closed without executing a second write. The project check passed with 59 tests at this checkpoint.

A Chromium probe used three real same-origin tabs loading the built modules from the nested route. A third tab held a native Web Lock until two competing signatures for the same original slip appeared in the browser's pending-lock list. Across ten fresh nights all twenty attempted signatures produced exactly ten accepted calls. The losing desk adopted the winner's call and could not alter its sealed evidence or note. The probe also verified both editions at one seed and private-tab fallback.

A second Chromium probe removed navigator.locks from two tabs while leaving their persistent storage operational. Twelve races between these tabs and four mixed races against a Web-Locks-capable tab all retained one durable call and both desks' unsigned evidence. All sixteen histories survived reload. The guard database contained zero records and could be deleted immediately after the runs, demonstrating that no live connection remained.

## Decisions

Serialize drafts as well as signatures so an evidence write cannot race the seal. Clone each submitted intent before awaiting the lock. Compose citation additions and removals against that desk's last local margin, keeping a concurrent note edit and vice versa. A deliberate text edit on two desks is ordered by their writes. Records from different editions have distinct lock and shelf keys.

An empty IndexedDB store provides a second guard. Its readwrite transaction wraps the synchronous critical section and the connection closes afterward. A desk with both facilities takes the native lock first and the database guard second, so it can interoperate with an IndexedDB-only desk. No private shift fields or lease records are written to this database. If neither guard is available, or the shared state cannot be written, keep the active night in private tab memory. The API returns the durability of each result so the desk can label this behavior accurately.

The integrated two-tab browser check covered both lock paths and verified exactly one conflicting signature, merged check history, reload, an entire private-memory shift and revisiting its handover. An immediate reload after citing a reading initially lost the uncommitted citation. A tab-local recovery journal now preserves the pending edit while the asynchronous durable transaction acquires its guard. The normal-entry margin probe passed after that fix.
