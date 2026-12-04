# T38 · Exercise a desk over a long series of shifts

Status: complete

Owns: scripts/qa/sustained-play.mjs; route only confirmed product defects to their owning modules.

Depends on: T17, T19, T31, T32, T34

## Goal

Most tests close after one or two nights. A visitor repeatedly playing, opening reviews and switching desks should not accumulate live recorders, duplicate controls or a growing shelf.

## Approach

Drive multiple complete production nights in one persistent browser context with selected replay, clocks, margin edits, modal reviews and archived returns. Sample browser DOM and JavaScript heap after GC at consistent checkpoints in Chromium. Track document listeners, active audio lifecycle where observable, bounded shelf contents and interactions after many shifts. Repeat a shorter cycle with blocked persistent storage. Identify concrete retaining causes before changing the app.

## Acceptance

Finish at least 100 signed events on the nested prefix. Check fixed controls and shelf size, preserved recent states and a still-functional recorder. Report actual samples including warm-up and that a forced-GC Chromium run is not a universal memory guarantee. Reproduce any failure and verify a scoped fix.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Chromium signed 120 slips with persistent storage and 80 with blocked storage in one extended run. A targeted eviction now retires the old journal after outstanding writes. The shelf and retained note set stayed at twelve. The sampled control tree settled at 305 CDP nodes and 44 JavaScript listeners. This is a forced-GC observation for the tested fixture.
