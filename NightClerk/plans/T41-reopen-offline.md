# T41 · Reopen the saved station after quitting the browser

Status: complete

Owns: scripts/qa/offline-restart.mjs and T23 changes only for a verified defect

Depends on: T23, T25, T30, T32

## Goal

So far the disconnected desk was verified in a running browser context. A saved station should reopen on another day, after that browser has actually closed.

## Approach

Use isolated persistent profiles and a nested localhost server that can genuinely stop serving every station asset. Save a signed shift and opt in, close the entire isolated browser, reopen the same profile with the server unavailable, sign the remaining events, and review a cached source plate. Verify its private file is downloadable and the archived signature survives. Try the installed Chromium, Firefox and WebKit engines. Record engine limitations explicitly rather than silently succeeding via an HTTP cache.

## Acceptance

Require a fully uncached navigation URL and no successful server responses during the second visit. Check storage in the first and second actual launches. Confirm no browser data outside temporary test profiles is touched. Record results and limits, including emulation versus actual devices.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Three isolated browser processes closed and reopened their persistent profiles. On a new URL with the station unavailable, all three restored the sealed shift, signed through dawn and loaded the source plate. Chromium attempted one rejected network request, Firefox zero and WebKit two; none received a successful server response.
