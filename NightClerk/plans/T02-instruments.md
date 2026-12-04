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

Status: complete.

**Goal.** Provide an optional reference cursor to measure sample-to-sample elapsed time, and an aligned comparison view with distinct stroke patterns. Preserve full keyboard, text and touch access, initial quiet layout, and correct values under zoom. Use real strips for boundary tests.

**Implementation.** Opening Compare traces reveals the overlay and pin controls. Overlay shares one graticule, keeps the cyan channel solid and draws the amber channel dashed. The slider continues to report both channel names and values. A pin anchors to a recorded sample index. The elapsed reading retains its sign when the cursor passes the pin. Offscreen pins retain their timestamp, show which side of the window they occupy and can be reached with Go to pin. Closing the controls preserves the comparison. A fresh recorder starts with two separate strips.

**Verification.** Six recorder unit tests pass, including timing on the opening five actual captures, both signed endpoint intervals, offscreen pins in both directions and zero interval. The integrated check passed. A fresh isolated production build served at the Pages prefix passed a 1280 px keyboard pass and a 320 px touch pass: overlay plot rectangles were identical, the second stroke was dashed, pin/replace/return/clear worked across zoom, modal and desk state remained independent, and the visible time labels stayed separated in the narrow dialog. Both expanded recorder views returned zero axe-core WCAG A/AA violations and no horizontal overflow. In a synthetic browser dispatch of 500 alternating arrow keys with a reference set, handlers took 12.4 and 12.5 ms on these two runs and left both SVG paths unchanged. This measurement excludes frame painting and physical input latency.

**Decision.** A reference interval is the signed index difference multiplied by the sample period. Display precision is applied after subtraction. Narrow recorders label the start, midpoint and end of the window; every sample remains reachable.
