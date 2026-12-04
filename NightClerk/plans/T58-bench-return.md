# T58 · Return from a practice fixture to the signed slip

Status: verified in the production build

Owns: src/desk/practice.js, narrow changes to main and commissioning navigation, tests/practice-link.test.js and scripts/qa/practice-return.mjs

Depends on: T50, T52, T57

## Goal

A clerk reviewing an unfamiliar measurement can reach the bench only by closing the review, opening the manual and finding a fixture. Preserve the actual signed slip across a visit to the relevant known-input experiment.

## Approach

Offer a single contextual link only on dawn reviews with an appropriate existing bench instrument. Map an explicit paper family to a demonstrably relevant experiment; avoid suggesting a generic exercise for unrelated incidents. The URL carries the public edition, seed, slip index and experiment, never the clerk’s call or note. Use validated fragment parameters with relative links so the offline worker can recognize the page. Return to the original sealed slip if the local desk actually has completed it. A link opened on a fresh browser must reveal only normally available information, and the downloadable bench remains self-contained.

## Acceptance

Verify planned mappings and invalid fragments, deep entry/forward/back, a new browser, unrelated active desk and offline return. Confirm the exact signed note, call and read counts survive. Verify both old and new bench fixtures, mobile keyboard focus, and no new outbound requests.

## Progress

Four papers now link a completed slip to its known-input bench experiment. The Range card opens Gain stage, the Coverage register opens Source path, the Wheel ruler opens Paper transport, and Raw memory tickets opens Frame drawer. Each experiment opens at its nominal test condition. The desk validates the completed local night, one-based slip number and actual issued paper before opening the signed review. Returning focus goes to its heading and closing the review restores focus to its docket button.

`npm run check` passed 126 unit tests. The production browser exercise signed five slips on relief night C2-000000E with different calls, notes and read counts. It followed all four matching links, exercised a fifth unmapped slip, navigated Back and Forward across pages and between same-page fragments, and verified the original signed fields. A fresh browser received only the ordinary first event. An unrelated unfinished night retained its choice to stay or switch, including closing the incoming dialog with Escape. The round trip also passed after disconnecting the installed station and with both storage surfaces denied. The Chromium run used a 320 px touch viewport; the same interactions passed in WebKit and in Firefox at 320 px. Physical handsets were outside the exercise.

The separate bench regression switched all 18 conditions on five instruments in the downloaded HTML. It made zero requests beyond that local document. The contextual test also checked that the downloadable page omitted the originating night, note and back link. The normal desk/bench loop made no requests outside the station prefix.

## Decisions

Only the night code, slot and fixture travel in a validated fragment. Timestamps, notes, calls and conditions stay off the route. The time-transfer worksheet adjusts clock offsets; the time-base fixture changes recorder speed. This worksheet has no contextual exercise.

Following a same-tab link on a completely storage-blocked browser originally discarded its only signed copy. When the completed shelf record is unavailable, the link explicitly opens the local fixture in another tab. The return control recognizes the original tab’s public desk URL, focuses it and closes the fixture. If the original tab has been closed or left that slip, the ordinary validated desk link remains available. Keeping an in-memory-only record still depends on keeping its original tab alive.
