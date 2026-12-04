# T54 · Save the measured recorder view as a figure

Status: verified in an isolated production build

Owns: src/figure/**, scoped recorder, threshold and alignment snapshot integration; tests/figure.test.js and scripts/qa/figure.mjs

Depends on: T27, T29, T39, T40, T44

## Goal

CSV preserves the native samples, and the handover prints the complete trace. A clerk who wants to show a specific zoom, pin or threshold currently cannot send that measurement alone. Export an original legible plot that another reader can interpret without a Night Clerk installation.

## Approach

Place one save action inside Compare traces. Generate a self-contained PNG using the native sample grids and the exact current time window; maintain the source channel colors plus a redundant line style. Label the synthetic station, event time/edition, both channel identities, units, cursor readings, pin/delta including off-screen cases, and the visible threshold or issued paper when present. Distinguish copied positions from uncertain originals. Keep private pencil notes, calls and crew findings outside the figure. No external assets or service. Produce a paper-quality result a phone reader can enlarge and a bounded failure message if the browser refuses. Reuse existing projection methods. Leave the interactive display and its signed evidence untouched.

## Acceptance

Verify entire file decode, dimensions, labels/geometry and native numerical agreement on desktop and phone with unequal grids, zoom, clipped pin, threshold, overlay and independent, copied and absent paper. Inspect actual exported images at full size and scaled down. Try disconnected and canceled/repeated save, and compare state before/after. Include remaining render or handset limits.

## Progress

Compare traces now offers one keyboard- and touch-accessible PNG download. The snapshot captures the view at the instant of the request, including each channel’s interpolated path, the cursor, reference pin, visible threshold and selected paper. Both the live desk and sealed review use the same export. The image carries the edition, night code, event and station time. A circle and a diamond identify the probe readings on the solid and dashed traces.

`npm run check` passed 120 tests. `node scripts/qa/figure.mjs` decoded complete downloaded files from a desktop and a disconnected installed station at 320 CSS pixels. The tested exports were 1440 × 1130 pixels (228,505 bytes) for the separate lanes and original paper, and 1440 × 1099 pixels (201,646 bytes) for the overlaid relay copy. Pixel checks exercised the two edges of the ±10 ms band, the copied mark, channel B’s 0.373 threshold, and curves and readings calculated on unequal 3- and 5-sample grids. The fixture supplies the unequal grids because current postings use paired counts. The test also checked the offscreen pin, absent paper, signed review, unchanged storage/read count/probe, keyboard focus, an interrupted export, repeated and canceled downloads, and privacy of notes and findings. A forced encoding failure recovered on the next save.

Inspected the full-size files and the overlay at a 390 px display width. The plot and major readings survive reduction. Enlarging the figure is necessary to read the smallest paper text at that width. The phone is emulated. The operating system’s final download picker and actual device storage were outside this check. Chromium, Firefox and WebKit each produced a 1440 × 926 comparison-night PNG through their production desk.

## Decisions

The existing optional desk-tools loader carries the canvas renderer. Starting the desk issues the same requests. The sum of the initial minified JS bodies rose from 182,137 to 183,586 bytes (+1,449), or from 65,103 to 65,546 under local gzip (+443). The optional bundle rose from 39,769 to 45,133 raw bytes, or 15,188 to 17,542 under gzip. Measurements use two isolated builds and exclude the offline worker and HTTP headers.

An installed offline station returned the cached optional module for its canonical URL, then failed to load the same file with the retry fragment. The worker now discards fragments when matching its integrity catalogue. The browser regression removes one cached response, observes the failed user-initiated save, returns its original response, and successfully saves the PNG on retry while still disconnected. Only the two-line fragment normalization in the worker belongs to this task.
