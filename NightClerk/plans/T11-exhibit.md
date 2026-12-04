# T11 · Clock and service records

Status: complete

Owns: src/exhibits/**, tests/exhibits.test.js

Depends on: T01, T04

## Goal

Give visitors evidence they can compare directly in the clock ledger, service book and health bench.

## Approach

The main desk mounts each exhibit into a supplied element with the public Slip and reading id. Each exhibit can run independently of the outpost witness ticket.

Represent instrument states as compact receipts or diagrams derived from explicitly authored data. Preserve the difference between a check at the present moment and an observation made during the event. Balance utility and visual density on a phone.

## Acceptance

Verify all source records, missing sections, captions, local-only operation and the responsive evidence flow.

## Progress

Added 54 structured cards for the 18 case keys. Each timing entry identifies the records being compared. Four entries include a qualitative before/after bracket and the copied feed has a branch diagram. Service receipts distinguish a work order, a verified movement and a missing attachment. Bench cards distinguish follow-up tests from the earlier drawer handoff. The handoff disclosure uses the exact note already present in the slip.

The project check passed with 32 tests at this checkpoint. T11 verifies the library against actual generated slips, reads the seed-dependent delay from the issued clock reading, retains coverage gaps, and suppresses cards for missing or unfamiliar data.

A Chromium probe of the built modules at the nested production route rendered all 54 cards at widths of 240, 320 and 700 CSS pixels with no horizontal overflow. It checked text alternatives, opened the earlier receipt by keyboard and by touch, and verified print visibility. Axe reported no WCAG A/AA violations in the exhibit set. A 360-pixel phone inspection showed the host's two-column grid could squeeze an open card to about 130 pixels. The release owner was asked to give the open reading the full grid width.

## Decisions

Use qualitative order and source labels unless the actual return supplies a numerical interval. The bench time on the delayed-pair card is relative and comes from the issued reading. The bracket diagrams show order only. Replayed displays share one incoming branch. No exhibit reads a ruling or dawn finding.

## Revision 2 · Archive labels

Update the earlier receipt's rendering and its parser with the case owner so readers can identify exactly what was tested and when. Identify helpful neutral subtitles for the evidence drawers without exposing case answers.

Complete. The health card names the incoming drawer and the event its acceptance preceded. Its disclosure contains the exact earlier receipt. The previous two receipt formats retain their original text with a separate scope note. Unfamiliar text stays in the current return. The original and legacy parsing checks cover all 18 incidents. The full check passed with 59 tests at this boundary.

A 320 px Chromium run through the first three real duty desk events verified sign-on, both handoff directions, and keyboard disclosure. In the frozen-frame case the earlier passing acceptance appeared once beside the separate current failure. Neutral drawer subtitles were supplied to the desk owner.
