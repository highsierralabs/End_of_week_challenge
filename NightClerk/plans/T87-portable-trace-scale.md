# T87 · Calibrated portable trace figures

Status: complete

Owned paths: this plan, src/logbook/trace-figure.js, src/logbook/report.js, src/second-reader/worksheet-style.js, tests/portable-trace-scale.test.js and scripts/qa/portable-trace-scale.mjs. The release owner handles staging.

## Plan

Inspect both portable figure templates and their current mobile and print constraints. Add a shared elapsed-time scale, channel-specific amplitude references and accessible descriptions using the native sample coordinates. Cover unequal channel sample counts and nontrivial duration endpoints with independent coordinate assertions. Build at the nested route, inspect signed and blank examples at 320 px, print them to A4 and US Letter and inspect the rendered result. Run the normal handover/worksheet checks. Keep verification artifacts in temporary storage.

## Progress

Read the station instructions, architecture and foundation contract before implementation.

## Result

Both portable documents now label each native trace by channel, place elapsed milliseconds on one time axis and align its vertical guides through both strips. Each strip labels its normalized amplitude at 0, 0.5 and 1, with a dashed half-height guide. The exact capture endpoints remain labeled when a rounded interior step does not divide the duration. A single sample sits at zero. The existing trace note and downloadable sample values remain available.

The accessible chart name gives each channel’s position, name and sample count, the elapsed-time range and interior guides, and the relative amplitude scale. A light plotting surface and dark traces work without background printing. Relative luminance ratios from the CSS colors were 7.79:1 and 7.31:1 for the screen traces and 3.63:1 for the screen grid. Printed trace and grid ratios on white were 15.83:1 and 3.91:1.

## Verification

The working source gate passed 145 tests. Pure assertions checked a 725.5 ms duration against the actual coordinates of both sets of vertical guides, unequal three- and five-point grids, fractional amplitudes, a single sample, zero elapsed time and near-end tick suppression.

At 320 CSS pixels, the dedicated Chromium check compared all tick label centers with both SVG plot positions across ten figures. Both channel lengths, accessible ranges, caption text, contrast and screen bounds passed. Inspected both 320 px figure screenshots. Printed the signed and blank J-0000VSN examples to each of A4 and US Letter with background graphics off. Verified physical page sizes and inspected grayscale Poppler page renders of the first event in all four files. The channel headers, dashed midlines, time guides and end labels remained distinct on those pages.

The production blank-worksheet check also exercised five real edition downloads, 25 events, full native CSV, A4/Letter printing and receipt round-trip. The signed print and packet checks passed, covering five edition handovers and three offline packet readings. The print evidence is browser-produced PDF output; no hardware printer was used.
