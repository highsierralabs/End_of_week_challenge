# T14 · Duty roster

Status: complete

Owns: src/roster/**, tests/roster.test.js

Depends on: T09, T12

## Goal

Help returning visitors choose a fresh night, an identical shared daily case set or an advanced comparison posting.

## Approach

Support named editions with independent deterministic identities, legacy seven-character night codes, and a daily UTC roster. Every night has five events, unrestricted checks and a dawn handover. Preserve existing archived and active duty nights. Surface choices in the logbook and at dawn.

## Acceptance

Test UTC boundaries, separate edition identities and shelf slots, links into both editions and resume with each existing save format.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The duty roster offers a new random duty shift, the UTC daily duty night and a seeded comparison posting. A 320-pixel Chromium run opened all twenty comparison returns, signed all five calls, returned from a daily night to the archived handover, then shipped the same edition through the portable download and spoiler-free link.
