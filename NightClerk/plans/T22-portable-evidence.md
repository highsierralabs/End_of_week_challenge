# T22 · Take the original observations home

Status: complete

Owns: src/logbook/report.js (T09 transfer), src/logbook/packet.js, tests/packet.test.js and scripts/qa/packet.mjs

Depends on: T09, T11, T12, T13

## Goal

A returning clerk can audit a signed handover on a disconnected device from the same observations available at the desk.

## Approach

Include full witness provenance, ordinary and comparison exhibit tables, trace, signed notes and read status. Place case details after clear navigable event headings. Keep hypothetical alternatives separately labeled if included. Print the visible source text without scripts or external dependencies.

## Acceptance

Test ordinary and comparison files with networking disabled. Confirm all five events and numeric evidence survive export, private text stays escaped, and print media exposes all evidence at A4 and Letter.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Exported both editions and opened the actual downloads offline at 320 pixels with JavaScript disabled. Both kept all twenty receipts. Chromium rendered each to A4 and Letter. Unit checks compare every generated comparison table cell and verify note escaping.
