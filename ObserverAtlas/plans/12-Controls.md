# 12 · Cross-engine controls

Status — complete

Owns — input and redraw handling in src/main.ts, tools/controls-proof.mjs and this plan.

Depends on — 04, 06, 09.

## Goal

Keep the calendar and the enlarged sky responsive in all three browser engines.

## Approach

Read an explicit civil date in UTC. Exercise the observed WebKit case where the value is a valid date string but valueAsNumber is NaN. Update the enlarged chart first and suspend work on the covered orrery while it is open. Honour state changes when returning from a station or another body.

## Acceptance

Fill the calendar away from and at each boundary in three engines. Play and seek on the enlarged chart, then verify the same date and world on the main plate. Measure a stationary background during replay.

## Progress

Reproduced a valid ISO date with NaN valueAsNumber in WebKit. Input and commit now parse the UTC civil date consistently. The covered wheel retains its exact transform through a chart seek and catches up on close. The integrated proof passed Chromium, Firefox and WebKit at both calendar boundaries and the opening date.

## Decision log

Preserve native date controls and use their standard ISO date text.
