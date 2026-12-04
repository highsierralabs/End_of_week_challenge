# T10 · Day crew correspondence

Status: complete

Owns: src/day-crew/**, tests/day-crew.test.js

Depends on: T01, T04

## Goal

Show what the visitor's chosen action did for the station, regardless of whether the call matches the standing orders.

## Approach

Write conditional day-crew correspondence grounded in the actual incident and disposition. Distinguish unnecessary wakes, missing corroboration, and actual faults or time-sensitive evidence. Integrate on the dawn review only.

## Acceptance

Cover all dispositions and incident variants. Verify the sealed desk cannot show the crew's responses. Test first night and random seeds.

## Progress

Implemented 54 individual replies across the 18 incident keys and the three signed dispositions. A routine file goes through morning filing. A watchlist slip becomes a daylight assignment. An overnight page reaches the duty scientist. A reply names the action and preserves the remaining limits of the incident evidence. Replies to a suspect recorder identify the affected drawer, stream or interval so a later tested drawer can still take duty.

The three module tests passed in the complete project check. Generated nights cover every authored incident. Each call has distinct case-specific wording, deterministic author and text, and a bounded fallback for unfamiliar incident keys. Dawn-only display and standalone handover checks remain with the integration owner.

## Decisions

The reply is derived from the immutable incident key and the actual signed disposition. It does not depend on read count, reveal an earlier ruling or change the generated shift. The duty scientist writes the overnight follow-up. The day operator and instrument technician pick up morning filings and watch slips.

Integration checked in Chromium. The selected first-event correspondence was absent before all five calls and appeared at dawn. Confirmed the same response is emitted by the standalone handover export module.
