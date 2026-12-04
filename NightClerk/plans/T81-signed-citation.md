# T81 · Read a signed citation at the desk

Status: complete

Owned paths: plans/T81-signed-citation.md, signed-review wiring in src/main.js, src/margins/** and scripts/qa/signed-citation.mjs.

Depends on: original issued evidence, signed margins, the review dialog, production browser checks.

## Plan and acceptance

Turn the cited reading title in live review into a keyboard- and touch-operable way to open its original paper within the same slip. Give the reader a bounded route back to the citation. Preserve the unopened desk, signed margin, opened-reading count, static handover text and browser history. Verify the live review before and after dawn, including a 320 px layout, multiple citations and repeated reopening.

## Progress

Read the station instructions, architecture and foundation contract before implementation.

## Decisions and verification

Each cited paper title becomes an Open button in the signed review, with its original one-line value below. The button opens that paper’s existing disclosure, focuses its summary and scrolls it into view. One Return to citation button moves to the last paper reached from the margin. It restores focus to the exact originating button. The interaction uses the dialog’s own controls and introduces no fragment, duplicate element IDs or second announcement.

The fresh production build passed scripts/qa/signed-citation.mjs using two independently cited comparison papers in C2-0000011. The check signed through the duty desk, followed both citations from the docket at 320 px, preserved a separate active draft, then reopened the same papers from dawn on a wider viewport. It compared each original value and observation, checked focus and return, checked the sealed reading count, and compared the shelf, journal, URL and history depth before and after navigation. The downloaded handover retained the static citation text.

The signed-citation assertions passed in Chromium, WebKit and Firefox with narrow touch viewports, plus a wider view for dawn. Chromium and WebKit used phone emulation. The existing margins and practice-return browser checks passed. The working source gate passed all 143 current unit tests. These are browser and DOM observations; no physical phone or screen reader was used.
