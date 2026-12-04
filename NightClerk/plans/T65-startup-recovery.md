# T65 · Recover a desk whose entry module could not load

Status: complete

Owns: src/index.html, src/commission/index.html, small targeted startup styles, pack/bench-copy regression and scripts/qa/startup-recovery.mjs

Depends on: T46, T59

## Goal

When a first request for the application or its shared dependency fails, the static desk currently presents an empty shell. A visitor needs a way to retry the same night without losing a local signature or pencil note.

## Approach

Reproduce a failed cold start for the desk and bench on their nested public paths. Expose a short accessible startup failure and a plain reload control without loading an additional module on the successful path. Supply a useful static message when JavaScript is disabled. Preserve query, fragment, stored work and standalone exports.

## Acceptance

Check entry and transitive dependency failure, reconnection and retry, successful cold start, disabled scripts, a saved partial shift, all three browser engines and the self-contained downloadable bench.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The original Chromium desk had an empty app after either an HTTP 503 entry response or a failed shared dependency. A normal reload in WebKit could reuse a failed shared module. The packed shell now offers a keyboard retry and refreshes the entry plus its preloads before retrying the same URL. A signed slip and its next private draft returned after both failures in Chromium, Firefox and WebKit. The bench retained its fragment-selected fixture, the no-script pages identified the requirement, and the saved file exercised all 18 settings.
