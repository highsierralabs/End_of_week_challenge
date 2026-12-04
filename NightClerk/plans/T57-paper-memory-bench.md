# T57 · Commission a paper transport and a rolling frame drawer

Status: complete

Owns: src/commission/**, scoped tests/commission*.test.js, scripts/pack/bench-copy.mjs and scripts/qa/bench-machines.mjs; leave contextual return links to T58

Depends on: T20, T26, T36, T55

## Goal

The two relief instruments have the least familiar physical readouts: millimetres on moving paper and numbered frames in a finite circular drawer. The existing commissioning bench covers time, gain and sources. Give returning clerks a worked, manipulable reference for these two instruments.

## Approach

Extend the existing bench with a paper-transport fixture and a circular memory fixture. For the paper, relate physical position to elapsed time and show how an erroneous motion or missing stamp affects a known input. For memory, show actual numbered slots, the write head or ordered writes, a retained frame and an overwritten request, and fresh verification. Build diagrams from known quantities and use the same logic as the comparison forms; distinguish expected overwrite from an actual storage fault. Keep controls and equivalent textual quantities legible at 320px. Preserve the independent downloadable single-file bench, including its new fixtures and actual count of conditions. Preserve existing three instruments and their old fixture outputs.

## Acceptance

Analytical fixtures should verify exact quantities, boundary conditions and slot arithmetic, and directly compare to the existing relief logic. Inspect actual diagrams on desktop and narrow screens, navigate with keyboard and touch, test in the disconnected station and in a downloaded file with zero requests, and retain prior bench functionality. Record conditions and any precision limits.

## Progress

The paper fixture drives the chart for two half-second spans at 20 and 40 mm/s. The independent wheel starts at 12 mm. The nominal change and end punches land at 22 and 42 mm. Moving only the change punch by 1 or 2 mm keeps the same total travel while producing signed, opposite span errors. The ±1 mm limit accepts the first case. A separate setting leaves the archived punches intact and misses both fresh pulls. The diagram places both sets of marks on one physical ruler and prints their positions and timestamps below it.

The drawer fixture freezes slots 0–3 holding 108, 109, 110 and 107. A raw request for 106 addresses slot 2 and should return 110. Requests for 107 and 108 address retained frames. The second condition returns neighboring frame 109 on the first pull. The final two conditions leave the snapshot intact and miss one or both fresh writes. The plate labels the next writer, marks the addressed slot, and distinguishes a neighboring return. The table separately records all three frozen pulls and both immediate tests.

The fixtures have four settings each. Unit checks compared the exact physical advances, three sampled wheel punches, canonical paper and drawer rulings, frozen addresses and subsequent reads against the relief issuers. The three original instruments kept their existing readback tests. The source gate passed with 122 tests in the shared checkout.

The production bench switched all eight new conditions at 320 and 1200 CSS pixels, with touch and keyboard controls, and repeated them on the installed station after disconnection. Desktop and narrow screenshots were inspected for both drawings. Both viewports passed the scoped WCAG A/AA browser scan of the active drawer. The downloaded file retained the selected legacy gain fault and exercised all 18 conditions across five instruments with no HTTP requests. Its footer reports the actual readback count.

## Decisions

Use exact integer millimetres and frame serials for these analytical settings. The relief wheel has a small synthetic oscillation between punches; only values at the three timed punches are compared here. The drawer drawing is a frozen snapshot. Later writes appear on the separate verification rows and cannot retroactively change the picture. The fixtures have no dependency on a visitor's desk state. Instrument IDs are `paper` and `ring`, with `nominal` as the initial condition.
