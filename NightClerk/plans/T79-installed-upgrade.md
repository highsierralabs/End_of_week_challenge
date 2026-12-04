# T79 · Carry a signed night through a real station upgrade

Status: complete

Owns: scripts/platform/installed-upgrade.mjs and plan

Depends on: T23, T41, T46, T56, T77

## Goal

Check a visitor with the earliest complete offline station already installed against the actual current packaged station.

## Approach

Build the first checked-in offline implementation from commit 46727b2 in a private directory. Serve its real bytes and the current build in succession at the same nested URL. Sign on the older edition, verify the waiting worker respects an open desk, then close it and verify the upgraded station after a process restart with the origin disconnected.

## Acceptance

Run Chromium, Firefox and WebKit. Use the same ordinary night, compare the clerk's signed call and private note, open a feature unique to the new revision offline and finish the shift. Report which transition ran and bound past-build compatibility to that revision.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

At the same nested mount, Chromium, Firefox and WebKit installed the unmodified earliest offline build (46727b2). Each engine kept the older page while a requested worker update waited, accepted a second signature, activated the new catalogue after the last controlled page closed, and launched in a new browser process with all HTTP requests refused. The generic URL resumed both calls. The current edition exported the original note, cited clock and opened paper. All three finished the shift offline. The test explicitly requests a worker update and does not measure automatic update scheduling. Use node scripts/platform/installed-upgrade.mjs <historical-dist> after building both revisions; the regular verifier needs only the present checkout.
