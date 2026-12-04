# T55 · Read all seven comparison families from anonymous worksheets

Status: complete

Owns: scripts/review/** or minimal shared masked collector changes, scripts/qa/workpaper-audit.mjs, T55 plan and reviewer observations. Coordinate release verifier registration.

Depends on: T12, T26, T36, T51

## Goal

Automated solvers validate the mathematical rulings. Determine whether someone who has never seen the numeric generator can discover the applicable rules and reproduce each call from the text and tables actually issued by the desk.

## Approach

Stratify to one case for each of the three rulings in each of the seven numeric families (21 sheets). Acquire the four actual visitor-visible forms from a nested production build, including all directions and units available to a new clerk. Hide seed, family and any answer, prioritize near-boundary cases if feasible, shuffle deterministically and hash before sending only the papers and orders to a fresh reviewer. Compare signed calls only after a complete reason for each is saved. Preserve any editorial corrections and key verification.

## Acceptance

Exercise both C- and C2- editions. Test file/watch/wake distinctions from actual quantities and state which clues or missing facts make any decision ambiguous. Record prior exposure, scope, per-family outcome and hashes. Identify mistakes in wording even when the final call matches. Existing deterministic regression and browser suites continue to pass.

## Progress

The December 4 issue contains 21 desk transcripts, one file, watch and wake ruling per numeric family. Sample label `juniper-paper-01` selects reproducibly from 96 hashed seeds. The first comparison posting supplies its five instruments; the relief posting supplies its two additional instruments. Within a stratum the selector favors numerical edges, then breaks ties by a deterministic shuffle hash. This is a stress sample. Its distribution does not estimate visitor accuracy or the frequency of particular calls.

The collector opened each instrument in an isolated Chromium context at the production Pages prefix, with alternating 390 px and 1280 px viewports. It captured the visible standing orders, station entry, text trace including the two channel extrema, and all four expanded papers including headings, tables and directions. It signed five temporary calls, opened the selected slip at dawn and verified the production ruling. The anonymous reader packet contains no generator key, seed, stratum labels, staff finding or signed calls. The sealed key lives outside the reader folder.

Issue with `node scripts/qa/workpaper-audit.mjs blind RUN juniper-paper-01`. Use a fresh run name. A reader saves a disposition and a reason per worksheet in `shots/workpaper-audit/RUN/reader/judgments.json`, with optional wording comments. Record prior exposure before opening the key. Compare with `node scripts/qa/workpaper-audit.mjs compare RUN` only after all 21 calls are signed. The command rejects an incomplete review and reports the SHA-256 hashes, disagreements and family counts.

The fresh model reader had no prior exposure to the quantitative generators and read the shuffled papers and standing orders before signing its calls and reasons. All 21 matched the sealed production rulings. Clock, gate, counter, gain, coverage, paper and ring each scored 3 of 3. The original papers hash to `627e41d88959f00d17c635786dfe9d5bb1298600920ac5adbf873f2cc4fb4c8f`, the original sealed key to `49d27a4c62eff273012fe66f5017dc1e1f1c3ad25d22169bf26acac094af1d0e` and the signed original judgments and wording notes to `f8b5d5cfa39c9dabc52dfd2b2ee23dac49706880b95dd2c9f7e5dc6439d6131a`.

The reader identified five wording issues despite agreeing about the calls. The latch paper now distinguishes a measured shorter closure still within both edge allowances from a closure that leaves an edge outside the allowance. The aperture paper distinguishes partial coverage from a wholly unseen interval. The clock trace locates both peaks on each hut head. The frame ring explains how to recover a whole-number serial from a rounded level and where the clerk can check the exact tickets for the same pulls. Each drawer receipt places three input-to-readback marks before the event at the displayed station time and limits the evidence to the drawer at changeover.

The post-edit production visit used the same 21 anonymous positions and source readings. The revised papers hash to `a4bfc70c8eac46e9dd9412b55a9d5131a8a54dfe964ef3f75068548057b0b2a8` and their separate key hashes to `8940377e69c00bff249ba6b6bab25a173b5c5a2477de772d61afe7389c26eaf3`. Both keys have identical identity and call records. Comparison of the two issues confirmed all 21 orders, titles, entries, channel peak summaries, instrument headings and printed tabular rows. On reissue the same reader reported all five wording issues resolved and signed all 21 rulings again. The independent key comparison found zero differences. The two sets of reasons and their hashes are in T55-readings.json. A before/after SHA-256 comparison of 1,310 generated slips matched for edition order, identity, elapsed times, waveform samples, model records, printed table cells, plots and rulings (`cf8f7b586d9544836a73832028ed27926aec1baa98eb298f14a790fdca9a9740`). The checked seeds were 0 through 127, 41207, 0x80000000 and 0xffffffff for each posting.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The revised review used the original reader and sample. It tests the wording changes, without adding an independent second reader.
