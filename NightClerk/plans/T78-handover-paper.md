# T78 · Print the signed handover

Status: complete

Owns: standalone signed handover template, its scoped print checks and this plan

Depends on: T37, T76

## Goal

Make a completed handover legible and identifiable when its offline HTML is printed on A4 or US Letter. Preserve the signed call, margin, issued paper, day-crew finding and existing handover contents.

## Approach

Download completed duty, numerical and changeover handovers with actual signed notes from the application. Print offline with script execution disabled, using plain browser print options and no injected page margins. Inspect physical page bounds, running identity, continuity at breaks and the attribution of clerk and crew records. Change only demonstrated weaknesses in the signed template.

## Acceptance

Check real A4 and Letter page boxes and printed content on desktop and narrow references. Examine rasterized sheets and numerical text bounds, including continuations and the final page. Check the original signed records remain readable in the offline HTML and PDF. Record observations and physical-printer limitations.

## Progress

The original Chromium proofs had body text at 0.00 mm from the left sheet edge. A detached receipt continuation could start at a service log or table header with no night or event identity. The index distinguished the two rulings, but the clerk’s margin followed the day crew’s signed reply on event sheets. No isolated final-line heading was found on the baseline reference sheets.

The signed handover now sets physical page margins of 16 mm top, 13 mm at both sides and 15 mm bottom. A running header names the night and event, cover or Juniper appendix. The footer numbers each page within the complete packet. The event sheet places the clerk’s call, signed note and cited readings together, followed by the day crew’s expected call, basis and byline. Both sections have textual headings and distinct borders. Longer source tables can continue between rows with their column headings repeated. Their captions, receipt labels and introductory prose stay with the paper where space permits.

## Verification

From a frozen production build, Chromium signed all five events in each of 0000VSN, C2-0000VSN and J-0000VSN. Each event had one cited reading, a 279-code-unit clerk note and a selected call cycling through the three orders. Each actual downloaded HTML opened through file:// offline with JavaScript disabled. The initial local file was the sole request. Screen widths of 320 and 1200 CSS pixels had no horizontal overflow.

Before and after, printed each signed file at both widths on A4 and US Letter, with browser headers and print backgrounds off and no test-injected margins. Extracted words and physical coordinates with pdfplumber. Chromium’s A4 media box measured 595.92 × 842.88 pt, and Letter 612 × 792 pt. On the final 138 pages, minimum left/right body-text clearances were 12.96/12.85 mm and minimum top/bottom body clearances were 16.67/16.36 mm, excluding running marks. Width pairs produced identical extracted text, positions and page breaks.

| Night | Baseline A4 / Letter | Final A4 / Letter |
| --- | --- | --- |
| 0000VSN | 13 / 13 | 11 / 11 |
| C2-0000VSN | 11 / 11 | 11 / 11 |
| J-0000VSN | 17 / 17 | 12 / 13 |

Every final page carried its correct night, event or section and position in the packet. Compared every issued slip’s clerk and crew orders, note marker, crew finding, deciding evidence, response and four read/unread labels with extracted PDF text. No event title, decision/receipt heading or checked exhibit title ended its page alone. Inspected final rasterized C2/A4 event 01, J/Letter continuing ledger and Juniper appendix. One Letter changeover receipt continued to a short page before the appendix, with the complete event and sheet identity.

The permanent packet browser check also exercises the original C comparison edition. It checks signed clerk and crew grouping, all four receipts per event, declared page furniture, both viewport sizes and actual A4/Letter media boxes without overriding page margins. It passed against the frozen build. Type checking, lint and 143 unit tests passed. These are Chromium print-to-PDF checks. Physical printers and other engines’ paged-media renderers were not tested.
