# T40 · Lay an issued paper over the recorder

Status: verified locally

Owns: src/alignment/**, tests/alignment.test.js, scripts/qa/alignment.mjs. Narrow integration in T02 recorder and T04 evidence mounting coordinated with T39.

Depends on: T08, T11, T12, T19, T26, T39

## Goal

Today the hut traces and the outpost or register marks are drawn in separate boxes. Let a clerk lay a genuinely comparable issued paper against the same recorder time axis to inspect agreement and its precision.

## Approach

Offer the action on the source paper only when the necessary observation and time transfer are actually available. Support the ordinary local timed reel and relay where documented and published quantitative time tracks with explicit shared coordinates. Show the provenance, units and measurement granularity: a coarse local position gets its own uncertainty band, a replay is identified as a copy. Exclude undated paper, minute integrals, unsupported time transforms and missing records. Retain both hut waveforms and a text equivalent. The overlay follows the same zoom window and pin, can be cleared and disappears on a different slip. No new locked action, score or evidence inference.

## Acceptance

Verify pixel/time alignment over zoom and pan and independent rounding versus exact copied marks using actual sampled fixtures; check negative/offscreen marks, missing returns and old versus new editions. The normal 320px and keyboard flows must identify the paper source, overlay and clear it, see no future answers and keep reading history frozen during review. Test coexistence with replay, threshold and multi-recorder cleanup.

## Progress

Implementation pass: offer original reel divisions and copied relay positions from the issued witness ticket. Read quantitative positions only from the opened transfer worksheet, transferred outpost edges, exposure register or same-clock punch ticket. Omit unsupported papers. Check actual samples, uncertainty bounds and clipped geometry in unit tests, then operate the source button, recorder, pin, zoom, replay, threshold and sealed review in a 320px production browser.

The production browser check at `node scripts/qa/alignment.mjs` passed across all four editions. It measured the rendered positions of original-reel bands and relay stamps against the sampled fixture, including a 4× window and keyboard pan. It exercised paper replacement and clearing, threshold and replay controls, frozen read counts on a sealed review, a missing original, required exposure intervals and negative punch times. The full local check passed 106 tests at this boundary. The production desktop and touch smoke shifts also passed.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The source button is issued with the actual visible ticket. The original reel supplies 20 ms divisions with ±10 ms bands, while a replay supplies copied hut stamps. The quantitative worksheet supplies corrected stamps and its own transfer error. The field shelf supplies two reported edges. The coverage register separates recorded apertures from the required intervals. A carrier explicitly marked as hut replay and a punch ticket naming its route can also be placed on the axis. Untransferred stamps, relative durations, absent carriers, undated paper, minute totals and unsupported receipt forms have no overlay action. Selection and inspection are local to each recorder mount.
