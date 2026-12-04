# T83 · Check the portable packets on Firefox paper

Status: complete

Owns: src/logbook/print-identity.js, the style assembly in src/logbook/report.js and src/second-reader/worksheet.js, scripts/platform/firefox-paper.mjs and this plan. The release owner approved these source paths after the prototype.

Depends on: T76, T78

## Goal

Print a real completed Juniper handover and blank second-reader worksheet on A4 and Letter using Firefox’s own PDF renderer in a disposable profile. Check page identities, dimensions and signs of duplicated or lost content. Preserve Chromium’s existing output.

## Approach and acceptance

Use an installed Firefox binary with a private profile and local downloaded files. Keep printer settings and the user profile untouched. Compare native printed sheets with Chromium references, measure extracted text and geometry, and inspect rasterized samples. If Firefox omits the designed identity, prototype a small offline fallback on isolated copies and discuss its scope before production edits. Record actual versions, paper settings, checks, and remaining limitations.

## Findings

Built an isolated copy of the current source and signed J-0000VSN through the normal desk, with five notes, four different reading types and rotating orders. Downloaded the signed handover and blank worksheet from the same completed desk. Verified the embedded T78 handover and T76 worksheet before printing. An earlier exploratory result from a stale dist was discarded.

The installed Playwright Firefox 157.0 for Windows (build 20261002120333) exposed native WebDriver BiDi. Firefox recognized a page rule but discarded its nested top-left margin box. Before the change, 10 of 12 signed A4 sheets and 11 of 13 signed Letter sheets lacked the night ID. Six of 12 blank A4 sheets and eight of 14 blank Letter sheets lacked it. A loose ledger page could begin with only its column names.

The Firefox fallback reuses the existing event/time stamp as a repeating table header. It adds the public night ID and the packet type there. It includes no extra HTML and needs no script. A print-only Gecko query also checks for missing page margin box support. Firefox pages can now be sorted by event and time. Firefox does not print Chromium’s generated sequential page numbers. A compact paragraph gap on the worksheet leaves more room for source rows while retaining the signature and its writing lines.

## Native PDF checks

Ran the platform tool on both fresh downloads with a disposable profile, script execution disabled and offline conditions on the browsing context. Firefox produced the files through browsingContext.print at 100%, background printing off and portrait orientation. A4 measured 596 × 842 pt and Letter measured 612 × 792 pt. No user profile or printer settings were changed.

| Packet | Firefox A4 sheets | Firefox Letter sheets | Chromium A4 / Letter reference |
| --- | --- | --- | --- |
| Signed handover | 12 | 13 | 12 / 13 |
| Blank worksheet | 11 | 13 | 13 / 15 |

All 49 final Firefox sheets contained the night ID. Each event sheet had exactly one running identification row with the proper file type, public code, event and local time. The cover and signed appendix retained their own headings. Separately matched all 250 issued source table cells to their own event in each packet on each format. The signed notes and both clerk/crew labels survived. Each blank signature and its optional pencil margin survived, and none of the test clerk’s private notes appeared. Minimum side clearance was 13.0 mm for signed text and 12.0 mm for blank text. Rasterized and inspected an A4 signed opening, Letter ledger continuation and A4 writable signature page.

In offline Chromium, before/after page images at 72 dpi matched pixel-for-pixel on all 53 reference pages across the four outputs. Type checking, lint and all 143 unit tests passed. Existing packet and blank-worksheet browser checks also passed against the isolated build, including five edition downloads and 100 worksheet papers. Tests used one Juniper night, native Firefox PDF output and Chromium PDF references. Physical printers and other Firefox releases were not exercised. Source labels can still precede their detailed entries across a Firefox worksheet page break. The repeated stamp identifies that continuation.

To reproduce the four Firefox files from two saved HTML packets, run `node scripts/platform/firefox-paper.mjs SIGNED.html BLANK.html OUTPUT_DIRECTORY`. The tool requires the pinned Playwright Firefox and a Node version matching the project. It creates a unique output subdirectory and removes its temporary profile on exit.
