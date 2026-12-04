# T39 · Measure excursions across a chosen recorder level

Status: complete

Owns: src/threshold/**, tests/threshold.test.js, scripts/qa/threshold.mjs, narrowly scoped T02 recorder integration. Parent mounts stylesheet.

Depends on: T02, T19, T27, T29

## Goal

A visitor can see and export every sample but must hand-count crossings and interpolate a threshold time. Give them a reproducible way to measure the shape on the desk.

## Approach

Add an optional level inspector inside the existing Compare traces disclosure, out of the way for ordinary policy decisions. Choose channel and normalized level, show the observed number of distinct connected excursions and the entry/exit time and duration of the selected span, and allow inspecting it on the existing cursor. State the exact interpolation and edge/equality convention. Keep it a measurement of the stored waveform, independent of origin, crew verdict and scoring. Use the same normalized scale for overlay mode, and keep controls accessible on a phone. Mount expensive calculations on demand; do not persist them or alter stored slips.

## Acceptance

Test crossings against analytical piecewise-linear examples including a plateau, singleton, endpoints, zero-duration touches, never/always above, unequal channel lengths and both threshold extremes. Compare real drawn and exported values, exercise a narrow phone by keyboard/touch and check that adjusting a level changes no calls, evidence-read counts or notes. Audit collapsed-boundary performance with sustained play.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Analytical fixtures and the real 320 px browser confirmed interpolation, singleton touches, level changes and focus transfer to the original probe. Receipt, opened evidence and notes stayed unchanged. Sustained playback and teardown passed the T38 audit.
