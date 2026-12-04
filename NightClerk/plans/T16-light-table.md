# T16 · Dawn light table

Status: complete

Owns: src/light-table/**, tests/light-table.test.js

Depends on: T01, T08, T10

## Goal

Let a visitor use the same waveform to see exactly which changed evidence can change a call.

## Approach

After a duty shift, offer a small optional light-table exercise on a reviewed slip. Use sibling cases in its trace family. Compare two incident records as separate hypothetical station histories with the same local strip. Show the two evidence sources and prompt a new judgement, then reveal the rationale. Keep the completed shift frozen and provide a plain text alternative to the comparison.

## Acceptance

All six families offer meaningful alternatives. Changed evidence, test results and rulings are coherent, no cross-contamination of original counts or notes, usable under keyboard and on a phone and absent before dawn.

## Progress

Implemented two alternate histories for every duty incident. The folded light table pairs the signed evidence with a hypothetical set. Visitors can inspect any of the four source papers on each side, choose a disposition and check it. Feedback names the old and new deciding returns, explains the applicable standing order and links back to the changed record. Each set remembers its answer only while the review remains mounted.

Three unit checks cover all 36 directed sibling comparisons, the exact waveform and receipt, sample-derived return delays, isolation from the signed checks and the absence of alternates for non-duty slips. The integrated project check passed. A freshly built browser fixture passed a 1280 px keyboard visit and a 320 px touch visit, including both outcomes, focus movement, evidence inspection and preservation of the signed record and local storage. Each viewport exercised 144 expanded original/alternate instrument comparisons without horizontal overflow or premature findings. Scoped axe-core WCAG A/AA checks found zero violations in the sampled answered panels.

## Decisions

The two candidate histories use the same channels and original shift slot. The shared instrumentReturns helper regenerates their bench receipts and delay settings exactly as on duty. The outpost and rack papers use the existing evidence renderers. Call feedback and the decisive reading are constructed only after the visitor submits a judgement; no alternate writes to a shift or archive.
