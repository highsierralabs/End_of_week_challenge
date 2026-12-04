# T02 · Strip recorder

Status: complete

Owns: src/recorder.js, src/recorder.css, tests/recorder.test.js

Depends on: T00

## Goal

Let visitors inspect the two detector traces on a common clock.

## Approach

Build an accessible, responsive recorder with visual traces and equivalent textual readings. Use real samples from each case.

## Acceptance

Verify sample-to-coordinate transforms, extremes, two distinguishable channels, pointer and keyboard operation.

## Progress

Implemented the two-channel recorder, common clock, fixed normalized amplitude axes, 1×/2×/4× time magnification, shared pointer and keyboard cursor, numeric readouts, trace description and peak readings.

Four Node tests exercise interpolation, sampling endpoints, unequal channel lengths, fixed magnification and preservation of visible extrema. The recorder passes its TypeScript and ESLint checks. In an isolated Chromium component fixture, the 960 px desktop and 320 px touch layouts both passed keyboard and pointer inspection, zoom, textual descriptions and horizontal overflow checks. An axe-core WCAG A/AA scan of the mounted recorder found zero violations in both layouts.

## Decisions

Both channels keep the same 0–1 vertical scale at every zoom level so a weak channel stays weak and a raised quiet level remains visible. Straight segments join recorded samples. Cursor values and the cropped edges at higher magnification use the same linear interpolation. Arrow keys move one recording sample, Shift with an arrow or Page Up/Down jumps a tenth of the visible range, and Home/End reach the recording endpoints.

## Revision 2 · Comparing features

Status: planned. Provide an optional reference cursor to measure sample-to-sample elapsed time, and an aligned comparison view with distinct stroke patterns. Preserve full keyboard, text and touch access, initial quiet layout, and correct values under zoom. Use real strips for boundary tests.
