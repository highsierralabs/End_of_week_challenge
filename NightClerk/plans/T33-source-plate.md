# T33 · Read the source behind the transmitter model

Status: complete

Owns: src/field-guide/archive/**, tests/archive.test.js, scripts/qa/archive.mjs; T07 manual integration and notices routed to parent.

Depends on: T07, T20

## Goal

The clock exercise teaches a five-cycle marker. A genuine NIST broadcast reference lets the clerk distinguish ordinary ticks from deliberately omitted or longer marks.

## Approach

Within the existing clock-practice source disclosure, add an optional minute reader with a directly credited public-domain WWV graphic from NIST. Keep the cold desk light. Distinguish the transmitted marker, minute and hour exceptions, and deliberately omitted ticks; scope any example to stated assumptions. Provide a text way to read the graphic and a legible phone view. No real station clock, external telemetry or background audio. Keep a durable source, credit, retrieval date, file integrity and transformations record.

## Acceptance

Verify NIST credit and reuse statement on primary pages; confirm each modeled example/range against an official source. Check a constrained screen, keyboard, accessible names, offline visit, and that ordinary night capture triggers no request for the archival plate.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Both minute and hour markers, regular ticks and intentionally omitted ticks were checked across all 3,600 positions in a normal hour. The 656×498 NIST illustration retains every decoded pixel of the source. Chromium verified keyboard/touch at 320px, source-only loading, accessible controls and disconnected full-size access.
