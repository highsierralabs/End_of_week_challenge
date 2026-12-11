# 22 · The travelling atlas

Status — implemented and verified

Owns — src/offline/, tools/offline-*.mjs, tests/offline/, references/offline/ and this plan. The lead installs the Vite plugin and calls the Printing Room binder.

## Goal

Let the reader put a complete, checked edition on this browser before leaving the network, then reopen the same atlas address at a telescope. Make the edition size, progress, removal and recovery from interrupted updates legible.

## Approach

Inventory the finished production output, including lazy chunks, catalogue data, fonts and illustrations. Give the edition a content-derived identity and verify each file against a byte length and SHA-256 digest. Register the challenge-scoped worker only after an explicit save. Stage every file in a private edition cache, then publish the completed cache in one metadata operation. Pin open pages to the edition they loaded. Handle unavailable storage, loss of saved data, cancellation, duplicate requests and worker restarts. Keep unrelated paths, registrations and caches outside the instrument’s control. Provide an alternative for browsers without service workers.

## Acceptance

Verify two distinct production snapshots at a real nested path, network-off cold navigation, substantial lazy instruments, art and fonts, recovery from a failed or cancelled replacement, successful update, old page coherence, scope isolation and removal. Exercise disabled storage or worker support. Use private outputs, a unique test port and cleanup in every browser proof.

## Progress

The Printing Room offers a complete browser save with exact byte progress, an edition receipt, refresh, cancellation, removal and a separately downloadable ZIP. The archive includes its own opening guide and Python standard-library loopback launcher. The root installed the plugin and binder.

On 11 December 2026 private integrated Chromium, Firefox and WebKit proofs closed the browser, reopened its persistent profile offline and verified every catalogue byte against its digest. The final snapshots contained 96 files including one proof-only marker. The globe, register boundary search, retrograde returns comparison, relief view, almanac and paper kit worked after the restart.

All three engines demonstrated first-save cancellation without a leftover registration, failed and cancelled replacement preserving the old set, successful replacement with two coherent open editions, missing-file detection and repair, abandoned stage cleanup, scope isolation and explicit removal. Chromium also exercised real quota denial. Each run verified and extracted the ZIP with Python, requested the atlas from its shipped loopback launcher and stopped the launcher. Desktop and 360-pixel Printing Room captures were inspected. The project check passed all 83 tests present at verification. All started browsers, local servers, launchers and test runners exited. [Methods and use](../references/offline/README.md)

## Decision log

The local edition should have the same URL and behaviour as the hosted instrument. A standalone static archive is appropriate only with a local HTTP launch path that the archive can explain and exercise.
