# T53 · Read a complete shift through the browser accessibility tree

Status: verified locally

Owns: scripts/qa/nonvisual-visit.mjs, scoped names/descriptions/semantics fixes if needed; coordinate changed modules with lead

Depends on: T18, T44, T50, T52

## Goal

The desk has numeric alternatives and passes automated accessibility scans. Determine whether a reader who sees only the browser accessibility tree can identify the two channels, obtain clock and source information, cite evidence, sign, and understand the crew at dawn.

## Approach

Drive a real production visit using accessible names, roles, descriptions, keyboard and text exposed by the browser. Include one linked shift and one ordinary slip with sampled replay. Capture representative Chromium accessibility-tree evidence and Firefox/WebKit role behavior where supported. Check the resulting announcement/focus path when signatures, disclosures and modal reviews change. Exercise a constrained viewport without visual or CSS selectors for navigation. Fix concrete label, naming or landmark barriers. The protocol is an accessibility-tree simulation; never claim a real screen reader or human playtest.

## Acceptance

Show an actual choice supported by the visible-to-AT evidence, correct status and heading transitions, unambiguous paper controls on review when two recorders coexist, no continuous live announcement storm during playback, and an understandable offline handover. Keep initial spoke labels short, detailed values available on demand and keyboard focus recoverable.

## Progress

The initial Chromium visit used a 320 × 696 viewport, keyboard input, browser roles, exposed text and public evidence tables. No screenshots, case generator or rulings were consulted. The five decisions for J-000H72X were written to an ignored review file before the corresponding signatures. At dawn all five agreed with the crew.

| Event | Recorded call | Evidence read before signature |
| --- | --- | --- |
| 01 | Wake scientist | The independent reel held 124 and 356 ms. Subtracting the −44 ms offset gives 168 and 400 against hut marks of 164 and 396. The worst difference including clock error is 8 ms, within the 12 ms rule. |
| 02 | Dawn watchlist | The replay request still lacked a second signature. The original reel held no marks, the key contacts preceded the hut strip, and both live batches passed. |
| 03 | File event | Two downward key contacts on both hut heads matched the 280 and 572 ms downward notches. The field marks were late after correction. |
| 04 | Wake scientist | The selector remained on the local pickup. All four corrected stamps agreed within the allowance. The key was disconnected. |
| 05 | File event | The countersigned selector now carried hut replay. The three upward key contacts matched the three upward hut crests. |

`node scripts/qa/nonvisual-visit.mjs` replays the recorded choices. The keyboard route opened all four papers, cited the clock ledger and signed a pencil note. Focus moved to the next work heading after each signature. The polite status identified the signed event and announced dawn after the fifth. The downloaded handover opened with scripts and network disabled, exposed five signed decision comparisons in its named table, preserved the citation note and linked to the detailed event.

A separate ordinary shift used both sides of the keyboard tab order to run sampled replay, inspect text for North and South, and compare a sealed relay with the active local reel. In Chromium, Firefox and WebKit the only non-empty live-region text change during playback was “Capture complete.” Within the open review, Chromium's native accessibility tree contained one available Clear paper button. Clear returned keyboard focus to the reviewed cursor, Escape returned to the docket opener, and the live sheet stayed in place.

## Decisions

Before the change, Chromium's accessibility tree exposed the cursor's numeric sample index and an empty value-text property even when markup supplied time and both readings. The recorder keeps its short accessible name, and now supplies the measurement as an accessible description as well. On the first ArrowRight step of the sampled ordinary slip, the focused accessibility node was a slider named “Inspect recording time” with description “3.1 ms, North head 0.096, South head 0.117”.

The native accessibility-tree inspection used Chromium's DevTools protocol. Gecko and WebKit coverage exercised their role locators, keyboard focus and status mutations. These runs simulate nonvisual access. They provide no measurement of speech from an installed screen reader.

The isolated candidate passed all 118 unit tests, the desktop and touch production smoke shifts, the nonvisual visit and the three-engine trace-accessibility gate.
