# T47 · Find a signed note in the local logbook

Status: complete

Owns: src/logbook/view.js, src/logbook/shelf.css, src/filing/**, tests/filing.test.js, scripts/qa/filing.mjs and one shelf mount argument

Depends on: T09, T17, T31, T32, T38

## Goal

The shelf lists up to twelve nights only by code and completion. A returning clerk who remembers a note or incident currently has to switch desks and open each docket in turn.

## Approach

Put a search drawer under the existing local shelf only when there is signed work. Look up the clerk's own signed titles, codes, calls, opened instrument names and notes without leaving the active night. Build results on first use, bound them to the shelf and never expose a future slip, a draft or a ruling through search. Read-only results should distinguish cited and simply opened checks.

## Acceptance

Test mixed editions sharing a seed, immutable signatures, missing and Unicode notes, unopened papers, completed and incomplete nights, malicious-looking literal note text, phone keyboard and cold collapsed cost. Confirm a blocked-storage desk remains searchable in its own live tab and nothing private enters a link.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Signed records are projected on first expansion. The lookup passed a same-seed mixed-edition fixture, Unicode search and preservation of unopened and unsigned fields. A real 320 px clerk signed a note and citation, then searched the shelf in both persistent and blocked-storage contexts without changing the current desk or address.
