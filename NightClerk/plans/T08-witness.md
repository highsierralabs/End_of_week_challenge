# T08 · Juniper witness tickets

Status: complete

Owns: src/witness/**, tests/witness.test.js

Depends on: T01, T04

## Goal

Let visitors read the outpost's actual evidence and trace its provenance, including when nothing was recorded.

## Approach

Author structured witness tickets for every incident. Present observation, medium, input path and time comparisons in a consistent visual format. Generate a small inspectable original strip only to the resolution warranted by the ticket. Include an equivalent text view and distinguish missing, copied, covered and independent captures. The case owner exposes the authored incident key for this module.

## Acceptance

Check all 18 cases against the record. Check time bounds, missing and replay behavior, and that the review cannot reveal a suggested call.

## Progress

Issued tickets for all 18 incidents with carrier, input, clock coverage and the retained observation. Timed originals and console replays include a two-lane mark register and a keyboard-accessible table. Paper gaps, minute bins, undated records and later checks each have their own representation.

Three tests passed across real generated slips, including 160 nights of timing comparisons. A Chromium source fixture rendered all 18 tickets in 280 px and 205 px cards, opened the mark tables by keyboard and found no horizontal overflow or script errors. Scoped TypeScript and ESLint passed.

## Decisions

The original reel transcribes the shared synthetic arrivals to 20 ms paper divisions. The relay keeps the hut sample times. Its ticket identifies the empty local spool. A level schematic carries no calibrated amplitude. A missing record or a later test supplies no event-time pulse positions. The witness model only reads the public observations and internal incident key.
