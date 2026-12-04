# T13 · The signed margin

Status: complete

Owns: src/margins/**, tests/margins.test.js

Depends on: T00, T04, T09

## Goal

Let the clerk keep the observation that persuaded them, then compare it with the day crew at dawn.

## Approach

Offer an optional short pencil note and one or more attached readings. Save drafts locally, freeze them at signature, show signed notes in review and handover, and include them in the offline report. Never place personal annotations in the shared link.

## Acceptance

Test safe rendering of arbitrary text, reload, archived shifts, old saves, sealed notes, and seed-only links.

## Progress

Added the optional pencil note, live reading citations, defensive save validation and a signed read-only summary. The editor only writes the current unsigned slip. Signing and cleanup each prevent stale controls from writing. The component appends newly eligible citations without moving the clerk's typing focus.

Four unit tests check the UTF-16 bound, older saves, structural validation, duplicate and unopened citations, HTML escaping of note and reading values, seed-only links, durable reload, shelf switching and re-reading a signed note. The browser probe mounted the built module beneath the duty desk at 1280, 360 and 320 pixels, updated reading eligibility while typing, cited a result by keyboard and touch, restored the draft from storage, rejected a stale edit after signature and inspected the read-only result. The note's markup remained literal text, with no injected SVG element. Axe reported no WCAG A/AA findings in the editor at these widths and no horizontal overflow appeared.

## Decisions

Use the browser's native disclosure, textarea and checkboxes. Keep empty legacy shifts free of annotations until the first edit. The validator accepts the optional array and can cross-check citations against the five per-slip opened lists. Exported and archived summaries escape each interpolated string. Shared URLs continue to carry only a night code.

Integrated production check: a phone-width visitor typed an angle-bracket note, opened and attached the clock ledger, reloaded, signed, and completed the shift. The note and citation survived, the review was read-only, the offline HTML escaped the note, and the shared link carried only a night code.
