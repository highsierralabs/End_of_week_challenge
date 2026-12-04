# T37 · Make the printed handover useful at a glance

Status: complete

Owns: src/logbook/report.js, scripts/qa/print.mjs, tests/packet.test.js revision; printed diagnostic files remain ignored.

Depends on: T22, T29, T34

## Goal

A downloaded evidence packet opens with a list of events, but a reader cannot see the five decisions together. Turn its first page into a readable shift handover and inspect actual print pagination.

## Approach

Give the front sheet a compact table of time, incident and two signed/day rulings with event links, plus a short summary and the optional second-reader receipt. Avoid duplicate navigation. Keep complete source papers and raw file attachments in the detailed pages. Inspect actual browser-generated A4 and Letter prints at standard margins for clipped tables, empty pages and misplaced headings.

## Acceptance

Render real duty, extended and comparison downloads; verify extractable text of all five signatures, source-read labels, unusual symbols and last-event evidence, inspect rendered page images and check the cover stays on one sheet. Verify 320 px reading layout, print media and script-free offline use.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The first sheet contains all ten call/crew cells and a comparison receipt. Eight scripts-disabled Chromium prints (four editions at A4 and Letter) kept all five detailed sheets and a final signed note; inspected PDF text had no empty pages. Poppler rendering identified a split row label and an ink-heavy chart. The revised two-column receipt width and light print trace were inspected in the final render.
