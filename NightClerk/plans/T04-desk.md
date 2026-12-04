# T04 · Duty desk and handover

Status: complete

Owns: src/index.html, src/main.js, src/desk.css, src/desk/**, tests/desk.test.js

Depends on: T00, T01, T02, T03

## Goal

Deliver a complete shift with unlimited follow-ups and feedback at dawn.

## Approach

Compose the instrument, station panorama and casebook. Include guidance, persistence, responsive inputs and the final comparison.

## Acceptance

Finish and reload a five-event shift on desktop and phone. Confirm calls remain sealed until dawn.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Implemented the responsive two-column desk, unrestricted follow-up checks, sealed file review, visible standing orders, persistent state and dawn handover. Completed the five-scenario opening docket in Chromium at 1440 and 390 CSS pixels. Inspected the rendered desktop and phone views.

## Revision 2 · Review integrity and accessibility

Status: planned. Freeze the evidence record at signing, distinguish later review, improve contrast and headings, preserve a visible phone read indicator, group landmarks and name each dawn slip action. Exercise desktop and 320-pixel review with axe and a browser.

Revision 2 complete. Reviewing a slip leaves its signing-time evidence count intact. Phone reading labels are visible, button names distinguish the five dawn slips, and the landmarks, dialog text and docket contrast passed the automated browser audit.

## Additional desk integrations

Integrate planned instrument exhibits, day-crew correspondence, pencil notes, and the relief roster through their owned modules. Preserve the original first shift and the dawn-only reveal.

## Revision 3 · First-visit phone desk

Status: complete. T18’s phone findings apply to the active duty and comparison desks. Put standing-order criteria beside the three dispositions, give every closed evidence drawer an outcome-neutral purpose or instrument label, and provide a compact phone-only navigation row across the full desk. Anchor its destinations to focusable section headings. Keep signing controls in document flow. Use the light table’s archived health exhibit to display the earlier drawer receipt once.

The radio labels now reference the actual station rules as descriptions. The three links use native fragment navigation, transferring focus to the destination heading for keyboard visitors. The light-table comparison keeps the earlier check receipt inside its source paper once on each side. The project check passed. A freshly built candidate with the phone row wired at the main landmark passed desktop (1366 px), 320 px keyboard and 390 px touch checks, both editions’ drawer labels, signing, review IDs, scoped WCAG A/AA and horizontal overflow. The opening views and phone decision card were also inspected visually. Chromium’s safe-area override placed the bar at 23 px with the target below it. Earlier drawer receipts occurred exactly once in both original and alternate cards for first-duty and later handoffs.
