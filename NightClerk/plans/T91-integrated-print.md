# T91 · Integrated portable print proof

Status: complete

Owns: this plan, the Firefox print rules in src/logbook/print-identity.js, the receipt-heading wrappers in src/logbook/report.js and src/second-reader/worksheet.js, and ignored local proofs. The release owner approved the scoped fixes after the native reproductions.

Depends on: T76, T78, T83 and T87.

## Approach

Freeze the integrated source, build it, sign a five-event shift in each of the five editions and download the actual handover and blank worksheet. Print those ten files on Firefox A4 and Letter, offline and script-disabled through the existing private-profile BiDi tool. Compare the resulting paper with the issued source cells, notes, clock identities, both channel scales and event rulings. Check continuation sheets, render representative paper from every edition and compare Chromium examples wherever that helps distinguish an engine-specific anomaly. Record reproducible evidence, input identity, scope and physical-printer limits.

## Reproduction

Build the integrated candidate. Use the ordinary desk at night 0000VSN, then repeat with D2-, C-, C2- and J- on that same seven-character seed. In event order, open reading indices 1, 2, 3, 4 and 1, add a different clerk note to each, cite the opened reading, and sign File, Watch, Wake, File and Watch. At dawn save the handover and the blank worksheet through their normal download buttons. Run the existing platform tool on each pair:

```sh
node scripts/platform/firefox-paper.mjs SIGNED.html BLANK.html OUTPUT_DIRECTORY
```

The tool uses its own temporary Firefox profile, opens the local files with scripting disabled and applies offline network conditions. It requests portrait A4 and Letter, scale 1, without background graphics or fit-to-page scaling. The Windows Firefox 157.0 run measured 596 × 842 pt and 612 × 792 pt. The final frozen build’s station-worker.js SHA-256 was fd6dedc15ddedcf6a5fd88d91ad131491be236efc1cd4fbf7221a5bf3b661723.

## Defect and correction

Before the change, all eight signed non-Juniper outputs printed an extra final sheet containing only the one-line end-of-night footer. The last event still had room for it. In Firefox’s existing fallback for browsers without page margin boxes, the event table already provides its own repeated identity. Resetting named-page assignment for the event table, appendix and footer lets the footer flow onto the last evidence page. The explicit event and appendix breaks still apply.

## Final paper checks

| Edition | Signed A4 / Letter | Blank A4 / Letter |
| --- | --- | --- |
| Ordinary | 11 / 11 | 11 / 11 |
| Extended | 11 / 11 | 11 / 11 |
| Comparison | 11 / 11 | 11 / 11 |
| Relief | 11 / 11 | 11 / 11 |
| Juniper | 12 / 13 | 11 / 13 |

The 20 Firefox files contained 225 pages. Every page carried the proper public night code. Every event page began with its correct packet type, event number and original local time. All ten signed files ended on the last evidence sheet or the Juniper appendix, with their end-of-night text.

Compared each event’s extracted PDF text with its source HTML table cells, scanning in row and cell order. All 2,888 cell occurrences matched across both documents and sizes. Also checked the issued entry, trace caption, signed orders, clerk note, crew finding, deciding evidence, response byline, and reading states. The blank signatures kept their own event identity and optional pencil area. No private test note appeared in a blank event.

Every one of the 100 printed figures contained both original channel labels, three amplitude references per channel, the shared elapsed ticks and both scale headings on the same sheet. Compared PDF vector paths against the original channel samples at each native time, using each printed lane’s own grid to transform relative amplitude to paper coordinates. Across 69,512 comparisons, the largest vertical difference was 0.031 pt. The largest horizontal discrepancy between a printed guide or tick label center and its ideal elapsed-time position was 0.364 pt. The minimum side clearance measured over printed words was 12 mm. Inspected rasterized chart pages from all five editions, including continuous, stepped and missing-beat signals, and the final signed Letter evidence sheet.

In Chromium, rendered all before/after pages for relief and Juniper in both document types and formats. All 97 page images matched pixel-for-pixel at 72 dpi. The signed packet, five-edition blank worksheet and dedicated portable-trace browser checks passed, as did type checking, lint and all 145 unit tests.

This proof used one deterministic night per edition and PDF output. Physical printers were not exercised. The initial footer fix still allowed four outputs to end a sheet with a source heading. The follow-up below resolved this.

## Heading-break follow-up

Inspect the three signed receipt headings and the blank worksheet source heading that ended sheets. Test changes on copies first. Retain a change only if the opening content stays with its heading, long tables still fragment, source rows and labels survive, no sparse extra sheet appears, and Chromium keeps its reference layout. Repeat the native matrix for any adopted change.

The three signed cases were C/A4 and C2/A4 event 05 ("Punch ticket") plus C2/Letter event 02 ("Freeze counter"). The blank case was J/Letter event 05 ("Source records"). Adding adjacent break rules alone did not pull the Juniper record onto that page. The adopted wrappers group each signed heading with its introductory paragraph and each worksheet heading with its instrument line. In the Firefox fallback, the worksheet paper section lets its table fragment between rows. Its separator travels with the heading. Elsewhere the wrapper uses display:contents.

Reissued all ten integrated downloads and reprinted the 20-file matrix. Every one of 400 receipt headings and introductions appeared together on one page. All 100 instances of “Source records” shared a page with the first receipt introduction. The four problem areas were inspected as rasterized page crops. No edition gained a page. The 225-sheet total and the set of pages with at most seven extracted lines remained unchanged. All 2,888 ordered cells, 69,512 vector sample comparisons and 97 pixel-identical Chromium pages passed again, along with the three browser checks and 145 unit tests.
