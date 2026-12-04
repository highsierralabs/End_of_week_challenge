# T77 · Restore the selected durable night when its full cursor copy will not fit

Status: complete

Owns: targeted active-save integration and tests after T73, scripts/qa/selected-night.mjs

Depends on: T48, T66, T71, T73

## Goal

If the full signed shelf record succeeds but replication of that record into the active key exceeds quota, the current status can say Saved while a plain launch resumes the preceding night. The signed record itself remains recoverable via the logbook.

## Approach

Measure the distinction between durable evidence and a durable selection, including a generic launch. When an archived record exists, use a small backward-readable active identity if the full active copy cannot fit. Reconcile that identity with the authoritative shelf at startup before any incoming-link decision. If even the small pointer fails, distinguish the saved record and reopen path without promising successful selection.

## Acceptance

Test actual quota and injected active-key refusal, cross-edition same-seed selection, generic launch, linked unfinished-desk confirmation, no conflicting archive overwrite, compatibility with old saved objects, Android-specific limits where observed, and the existing quota/sustained play suite.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

141 source tests and the built station smoke passed. A fresh browser filled actual local storage, selected a different edition with the same seed, restored the compact pointer on generic launch, and protected an unfinished desk on a linked launch. Complete active-key refusal displayed the shelf reopen instruction. The separate quota/recovery suite also passed.
