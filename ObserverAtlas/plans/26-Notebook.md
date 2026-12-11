# 26 · The Observer’s Notebook

Status — implemented and verified

Owns — src/notebook/, tests/notebook/, references/notebook/, tools/notebook-proof.mjs and this plan. The lead owns the Printing Room opener and enclosing native dialog.

Depends on — atlas clock, the ephemeris and the shared angular geometry.

## Goal

Give the visitor a private place to file a deliberate observation, return to the same moment, and measure the displacement between two observations of one world.

## Approach

Build a ruled notebook with an empty first visit, a draft taken from the current clock and optional Printing Room form, and a selected filed record. Keep observing notes editable. Store records transactionally in this browser, retain an in-memory working book during a storage failure, and permit verified JSON import and export. Merge exact duplicates without replacing distinct records, including identifier collisions. Record deletion offers undo. A separate print reading includes filing data, units, coordinate frame, observer text and any selected two-date comparison.

Use geocentric ecliptic longitude for signed east–west change and the great-circle angle between J2000 equatorial directions for endpoint separation. Sort comparison endpoints chronologically. Identify Earth as the observer. The main atlas changes only when the visitor opens a saved moment.

## Acceptance

Check UTC date fences, field validation, JSON merge and repeated import, concurrent browser writes, reload persistence, deletion and undo, unavailable storage, escaped free text, empty first visit, two-date wrap and separation, Earth, exact world/time handoff, keyboard and narrow controls, network-free operation and a real rendered print record. Serve only private production snapshots on unique ports and close all processes.

## Progress

The integrated Printing Room notebook starts empty. It copies optional form writing into a draft, files only by choice, and preserves exact UTC instants and planet selections. IndexedDB transactions, conflict-preserving edits and merge-safe JSON imports keep concurrent observations. Session-only mode supports export when browser storage is unavailable. A signed longitude reading, great-circle separation, fixed HYG comparison star and calibrated endpoint chart accompany same-world comparisons. The readable record contains the coordinate lists and both observers’ writing.

On 11 December 2026, four notebook tests checked UTC endpoints, wrapping, polar directions, validation, reimport, concurrent edit conflicts, deletion recovery and inert print markup. The full project check passed all 94 then-present tests. Independent integrated Chromium, Firefox and WebKit proofs exercised actual file exports/imports, divergent edits in separate windows, removal and undo, storage denial, the fresh offline notebook, Earth and return to the main clock at 06:42:59.123 UTC. Desktop and 320-pixel screens and a rasterized, one-page A4 comparison were inspected. Chromium’s 1366-pixel contrast check passed for the current-observation label. Test browsers and servers exited after each run. [Usage and checks](../references/notebook/README.md)

## Decision log

Filing a record is explicit. A typed draft and a browsed date never create another entry by themselves.
