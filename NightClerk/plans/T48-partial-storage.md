# T48 · Keep the signed desk consistent when storage fills mid-shift

Status: complete

Owns: scripts/qa/storage-capacity.mjs, tests/storage-capacity.test.js if needed, narrowly scoped shelf, journal or coordinator changes

Depends on: T17, T32, T38, T47

## Goal

Refusing all writes from page load has been tested. A quota crossing between signing, preserving the active identity and keeping the archive can produce a different outcome and deserves a direct exercise.

## Approach

Start with writable storage and existing sealed nights. Make the active pointer or shelf write refuse in turn, keep reads available, and allow writes again. Repeat with stale tabs, immediate reload and another browser visit. Use controlled fixtures and closed temporary local profiles. Preserve signatures and notes in whichever locations the application actually claims are durable. Address only reproducible failures with a bounded fix and truthful UI status.

## Acceptance

Report exactly which failure stages were exercised, which fields survived, and any unavoidable limit of tab-only storage. Verify that deliberate fallback avoids overwriting a newer signed document when persistence becomes available again. Exercise the browser's actual quota behavior if viable.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The browser reproduced lost progress after partial storage refusal before the fix. Separate active-pointer, shelf and session-journal failures now preserve a compatible recoverable prefix and respect a sibling’s newer signature or draft under the write guard. Real Chromium quota exhaustion occurred at 5,241,943 filler characters on the disposable origin. Freeing the fixture restored persistence. If both archive and journal reject a write, its private signature can only last for the tab. A refused active-key update can leave a bare URL pointing to the previous desk; the new signed archive remains available by night code.
At full capacity twelve previously saved nights remained on disk throughout an unsuccessful thirteenth posting. The oldest retired only after the replacement actually saved. The 200-signature sustained-play run passed again.
