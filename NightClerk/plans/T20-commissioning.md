# T20 · Instrument commissioning

Status: planned

Owns: src/commission/**, tests/commission.test.js

Depends on: T00, T02, T07, T12

## Goal

Give visitors an independent way to check how the fictional desk measures intervals, gains and missing evidence.

## Approach

Provide a compact offline calibration sheet reachable from the manual. On synthetic reference strips verify cursor scale, elapsed-time units, source provenance and gain against analytical fixtures. Let visitors introduce a single known change and see its measured consequence. Show actual checked quantities with expected and observed values. Keep active shift answers out of this route. Explain simplified synthetic instrument semantics.

## Acceptance

Known-answer fixtures test the runtime calculation and displays independently, including boundary, off-grid and missing observations. Page works in subfolder and offline export context where applicable; validate browser input, narrow layout and the route back to the desk.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.
