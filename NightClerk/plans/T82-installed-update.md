# T82 · Check an installed station for a newer copy before disconnecting

Status: complete

Owns: src/offline/prepare.js, src/offline/update.js, scripts/qa/offline-update.mjs and README offline instructions

Depends on: T23, T30, T56, T79

## Goal

A clerk who has kept the station offline can verify its current files. T79 demonstrated that upgrading a real installation works once the browser checks for a newer version. Give the clerk a way to request that check before disconnecting and explain any waiting update.

## Approach

Offer a Check for station update control only on an existing installation. Ask its registration to update. Distinguish a complete waiting worker, the current version, a disconnected request or a failed new catalogue. Preserve open desks and signatures while the next worker waits.

## Acceptance

Through the real UI verify ordinary visits never register, current copy, unreachable origin, a new broken catalogue, successful waiting update, another open desk, activation after closing all old desks and an offline new desk with the original signed note. Keep current cache repair and installed-migration checks passing.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Chromium, Firefox and WebKit requested the update through the actual logbook. Each identified a current installation, reported an unreachable source, preserved the verified copy when a successor failed its catalogue, displayed a ready update across two open desks and activated it only after both closed. Each reopened offline with the original signed note. The per-file repair suite and the first-installed-build migration also passed in all three engines. Direct installation and cache repair keep distinct accessible status names from the update check.
