# T90 · Public second-reader keyboard and privacy review

Status: complete

Owned paths: this plan, scripts/qa/public-reader-access.mjs, src/second-reader/public.js, src/second-reader/worksheet.js, src/second-reader/worksheet-style.js, the forced-color rules in src/logbook/trace-figure.js and the worksheet-only tab-stop option in src/samples/csv.js. Release owner controls staging.

## Plan

Build the current public route in isolation and exercise the real entry in fresh narrow browser contexts with reduced motion and forced colors. Follow the event index, read plots and source records, make and revise five decisions by keyboard, collect the receipt and return to the desk. Inspect browser accessibility roles and axe results across editions and a signed handover for comparison. Observe what reaches browser storage, URLs and requests on the public sheet. Limit source corrections to reproducible user-facing defects, then rerun the route and ordinary worksheet checks. These are browser measurements and do not measure screen-reader speech.

## Progress

Read the project instructions, architecture and foundation contract before investigation.

## Findings and changes

- On the original public worksheet, Enter on an event-index link, the event’s return link and the receipt link updated the fragment and scrolled, but each left the browser’s active element on BODY. Their destinations now receive visible keyboard focus as a named article, navigation landmark or receipt region.
- On the pinned WebKit engine’s initial keyboard configuration, plain Tab from the page start cycled directly through the five radio groups and back to the start. It skipped the links to the events, sample CSVs, index, receipt and desk. An explicit sequential tab stop on those native links restored access. The worksheet opts into this behavior for CSV links. The duty-desk link now also tells the reader that it opens another tab.
- A screenshot in the dark forced palette showed a black sheet with two light-background plots still using the authored teal and brown strokes. The shared figure now uses system canvas and ink in forced colors, with a lighter grid. The worksheet explicitly uses system text, link and table-heading colors in that mode. In the baseline dark-palette scan axe reported 525 contrast nodes. Its heading example combined the authored dark text with the forced black background, while the actual heading rendered white on black. Rendered pixels and the automated results were checked separately.

## Verification

On a freshly built nested local route, the new Chromium program completed 320 px, reduced-motion keyboard sessions for original duty, extended duty, comparison, relief and Juniper changeover using seed 0000020. It followed the event index, paged to the source tables, checked native captions and header roles across 103 tables on 25 slips, downloaded the actual first CSV in each edition and compared every value. All five independent radio choices produced the expected receipt, a revised choice updated it, and the text could be selected by keyboard. Opening the duty desk retained the public sheet and gave the exact new desk zero signed calls.

During these fresh public-sheet visits, the instrumented Storage methods recorded no reads or writes, local and session storage contained zero keys, the query remained the public night code, and interacting with the sheet produced no additional page requests. A signed clerk then cited an actual clock paper and entered a private note. Its downloaded handover showed the named citation list and note. A newly opened public sheet on that same origin remained blank and made no instrumented Storage calls.

Full axe scans reported zero violations on the five public sheets in the tested light and dark forced palettes and on the signed handover in its regular palette. Screenshot pixel checks confirmed the selected dark or light canvas was the majority of each plot and a strong contrasting ink remained visible on each channel. Additional Firefox and WebKit keyboard visits reached the event, CSV download, index, receipt and new duty-desk tab with native Tab and Enter. The ordinary cross-engine public-reader, blank worksheet and portable plot programs passed. The working source gate passed 145 tests. The observations cover programmatic accessibility roles, browser focus and rendering; this review did not exercise a screen reader or physical device.

Run `node scripts/qa/public-reader-access.mjs --keyboard-engines` after the production build to repeat the complete check.
