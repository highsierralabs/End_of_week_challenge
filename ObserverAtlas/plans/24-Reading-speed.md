# 24 · Opening the atlas

Status — implemented and verified

Owns — src/edition/, tools/loading-proof.mjs, tests/edition/, references/edition/ and this plan. The lead adjusts the import graph and the common dialog lifecycle in the main spread.

## Goal
Keep the first spread light as its cabinet grows. Visitors who only turn the orrery should not have to load unrelated ephemeris snapshots, print geometry or optional studio code.

## Approach
Measure the cold first spread from a private production build. Load the cabinet, printing room and other optional modules on first opening. Preserve in-progress work where a returning visitor expects it and clean up animations, listeners, in-flight work and WebGL contexts. Coordinate dates, dialog focus and error/retry states even if the reader closes an instrument during its first load.

## Acceptance
Measure first-load JS and CSS uncompressed and with a reproducible gzip calculation. Test first open and revisit after an interrupted load, nested navigation, guide routes and slow/blocked imports. Re-run the cross-browser proofs and verify art, fonts, code and data stay local.

## Progress
The private opening measurement reduced the script response from 416,293 to 288,040 bytes and initial artwork from 749,552 to 285,988 bytes. Cabinet, press, transit, eyepiece, kit, comparative sights and illustrated contents open on demand. Browser checks covered closing during a delayed fetch, returning after it settled, a failed module with the main clock still usable, and switching to the original images at higher magnification. See references/edition/LOADING.md for method and scope.

## Decision log
Defer leaf-specific code. Keep the clock, the map of the sky, accessible headings and the first controls immediately usable.
