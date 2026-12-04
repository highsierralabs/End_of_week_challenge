# T60 · Keep dated night postings across the UTC rollover

Status: complete

Owns: src/roster/roster.js, its stylesheet, the daily action in main.js, tests/daily-register.test.js and scripts/qa/daily-register.mjs

Depends on: T14, T38

## Goal

Someone holding the daily roster open over midnight should receive the five events printed on it. A returning visitor on the far side of UTC midnight should be able to retrieve yesterday’s public shift.

## Approach

Freeze each displayed posting to its existing deterministic identity and add the previous six dates in a collapsed register beside it. Reuse the normal desk switch and saved-night semantics. Put only dates and public posting identities in the register.

## Acceptance

Open a roster before midnight and take its printed date after midnight. Check leap day, year turnover, offsets on both sides of the date line, keyboard operation, saved progress and fresh-browser identity. Preserve all prior night links and rulings.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Chromium, Firefox and WebKit held the February 29 roster open across March 1 UTC, signed its original slip, opened the March 1 posting and restored the leap-day signature through the keyboard-operated register. A separate browser using the opposite local date got the original first event with zero crew findings. The source test also crossed New Year.
