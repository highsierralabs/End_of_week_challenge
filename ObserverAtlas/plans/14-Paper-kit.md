# 14 · A paper volvelle to make

Status — complete

Owns — src/paperkit/, tests/paperkit/, tools/paperkit-proof.mjs, references/paperkit/ and this plan. Lead integrates the entry in the Printing Room.

Depends on — 01, 04, 11.

## Goal

Take the moving instrument off the screen. Print an illustrated base and eight independently adjustable planet hands, join them at one central pin, and set them from a dated table of true longitudes.

## Approach

Design dimensioned one-sided sheets for ordinary A4 or US Letter paper. Use a clear registration scale and consistent true millimetres. Give hands graduated lengths and genuine common pivots, decoration, a planet at each tip, safe practical assembly notes and an eight-row setting card. The stars and dates remain meaningful after export. Offer a simple browser print of all needed sheets and self-contained SVG downloads. Include a checkable assembly preview. Explain manual settings and compressed distances honestly.

## Acceptance

Verify cut shapes and the holes on each hand stay within margins, hands fit their labelled orbits when assembled, planets can be distinguished, target dates match the electronic atlas, SVGs open without network and paper size does not introduce clipping. Render pages at actual dimensions in a production browser. Report what has and has not been physically tried.

## Progress

Made three 190 × 254 mm one-sided sheets, a nine-part interactive workbench and a single print action for A4 or US Letter. Exported base, parts and setting card SVGs embed their engravings, type and font licences. The diagram and printed kit use identical pivots, track radii and one-degree graduations. The dated card preserves a linked UTC instant and allows a fresh manual date at midnight.

Four model tests and private Chromium, Firefox and WebKit production fixtures passed. The tests inspected the actual SVG cut paths, dragged an individual hand without disturbing its neighbour, reopened all three downloads with external HTTP requests blocked, and checked every setting against independent JPL vectors for 8 December 2022. The separate integrated Chromium route passed through the Printing Room and back. Chromium produced three pages in each paper format. PDF raster measurements, the assembly limits and rerun commands are recorded in references/paperkit/PROOF.md.

## Decision log

A practical cut-paper instrument is a separate option in the press. Keep the one-sheet fine-art print intact.

Give all eight hands a common real hub and their own planet tip. Space the rings 8 mm apart, stack the longest first, and add an independent single-edged setting rule reaching the printed divisions. The proof can be moved freely while the setting card retains calculated positions. Physical construction and fastener friction remain unverified.
