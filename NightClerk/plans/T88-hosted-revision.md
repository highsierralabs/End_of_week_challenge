# T88 · Recover an open desk or reader when its hosted module has retired

Status: complete

Owns: src/main.js limited to optional-tool recovery, src/desk/revision.js, src/reader.html, scripts/qa/hosted-revision.mjs and plan

Depends on: T46, T65, T82, T85

## Goal

An open online desk can continue signing while a newer station is published. Its old optional module may be removed before the first request. A cached blank-reader page can likewise point at a retired filename. Ordinary retries of the same address cannot find that file.

## Approach

Reproduce the missing hashed module with a functioning origin serving a successor at the same mount. On an optional desk retry compare the currently published same-origin page with the caller’s tool identity. If they differ, keep the live desk intact and support exporting a private shift for reopening with the new edition. For a blank reader retry, validate the current published document and its current modules before reloading the same address. Keep ordinary transient-error retry unchanged.

## Acceptance

Use real served HTTP generations, including a private note/unsigned state with browser storage blocked. Keep signing on the previous desk, export its current state, explicitly reopen and recover. Verify blank worksheet title, five unfilled call groups and address after a stale first response. Check ordinary retry and installed-worker behavior across supported engines.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The original implementation reproduced both failures against a responsive host serving a replacement module: repeated desk-tool requests kept asking for the retired hash, and the old worksheet shell still said the station was unreachable. In Chromium, Firefox and WebKit the corrected desk recognized the replacement after an explicit retry. With browser storage writes refused, a clerk exported one signed call and an unsigned pencil note, opened a separate updated desk, restored both, and kept signing on the original desk. A cached worksheet shell recovered the same-address five-event worksheet with no prefilled calls. The standard optional-request race/worker-upgrade and public-reader suites also passed.
