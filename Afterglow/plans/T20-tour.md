---
id: T20
title: A guided tour for a first visit
status: done
owner: Opus
owns:
  - src/ui/tour/
  - tests/ui/tour/
  - dev/tour.html
  - dev/tour.tsx
depends: [T10, T14, T15, T16, T17, T19]
updated: 2026-12-04
---

# T20 A guided tour for a first visit

## Goal

A visitor who has never used a sequencer is shown, in about six short steps, where things are
and what to press: play a demo, the song grid, a clip in the editor, Write this part, the sound
panel, the scene and the take-away. It is offered once on a first visit after the start gesture,
can be skipped at any step, and can be taken again from the song menu. Architecture §3 lists a
tour among the views; backlog item 7.

## Approach

- `src/ui/tour/`: a small step machine (pure, tested in Node) and a Preact overlay that points at
  real controls found by accessible name or a `data-tour` attribute, with a short sentence each,
  Back, Next and Skip. Desktop: a callout beside the control. Phone: a card at the bottom that
  switches the bottom tab to the right view first.
- Mounted by the shell (T14's paths, edited under T14's plan for this task only): one menu entry
  "Take the tour" and the first-visit offer, remembered in preferences.
- Keyboard: focus moves into the callout, Escape skips, focus returns where it was. Reduced
  motion: no animation.

## Checks

- `npm run check:task -- T20` and `-- T14` pass.
- In Chromium on a dev server, at 1440x900 with a mouse and 390x844 with touch: the offer appears
  once after Start on a fresh profile and not after a reload; every step points at a visible
  control; Skip and Escape end it; the menu entry starts it again; nothing overflows.

## Progress

- [x] Step machine and its tests
- [x] Overlay, desktop and phone
- [x] Mounted in the shell, first-visit offer and menu entry
- [x] Browser checks
- [ ] `dev/tour.html` and `dev/tour.tsx` (not written: the tour is checked in the studio itself, where its targets are real)

## Interfaces

- `src/ui/tour/index.ts`: `Tour` (`{ open, narrow, onClose, onView }`), `TourOffer` (`{ onTake, onDismiss }`),
  `TOUR_STEPS`, `TOUR_OFFERED_PREF` (`'tourOffered'`), `tourReducer`, `shouldOffer`, `placeCallout`,
  `placePhoneCard`, `stepLabel`, `accessibleName`, `findTarget`, `findFirst`, `isShown`, `visibleBox`, and their types.

## Decision log

- 2026-12-04 Six steps: Play, the song grid, the editor, Write or vary a part, Sound and mixer, Scene and take-away. Each finds its control by ARIA role and accessible name (`src/ui/tour/find.ts`, a small subset of the name computation: aria-label, aria-labelledby, text), the way the smoke test does, so no other view was edited. A step lists fallbacks: the wide layout's "Notes" and "Sound, mixer and effects" regions, the phone's "Notes" and "Sound" tab panels. A control not found leaves the card centred with no ring.
- 2026-12-04 The tour is not modal and not a dialog (a `region` named "Tour"). Step one asks the visitor to press Play, so the studio stays live behind it; and because `src/app/shortcuts.ts` skips every Space inside a dialog, a dialog would have broken the studio's Space rule. As a region, the rule holds unchanged: Space on Next reached by Tab presses Next; Space with focus on the card itself (where it lands on open) or on a clicked button plays or stops. Both seen in Chromium.
- 2026-12-04 Focus moves to the card on open (tabIndex -1), Escape (listened in the capture phase on the document, ignored while a menu or a modal box is open, so those close first) and Skip end it, and focus returns to where it was; when that element is gone (the offer's button) it goes to Play.
- 2026-12-04 The offer is a small card in a corner (above the tab bar on a phone), not a modal, with "Take the tour" and "Not now". It is offered once: `tourOffered` is set through `storage.setPref` when the card is shown, not when it is answered, so a reload never shows it again.
- 2026-12-04 Share links: no offer at all when a share link opened the song (`app.shared`), and that visit does not count as the offer. That visitor came to hear one song, which plays at once after "Start and play"; a card over it would be the first thing in the way. A later visit without a link offers the tour; the song menu's "Take the tour" is always there.
- 2026-12-04 Placement: wide, the callout goes below, above, right or left of the control, the first side with room, else over the control's lower right part, always inside the window (`placeCallout`). Phone: full width above the tab bar, moved above a small control it would cover (`placePhoneCard`). Rings and placement use the control's visible part, cut by the panes that scroll it (`visibleBox`): the song grid is wider than its pane, and its first ring ran across the editor.
- 2026-12-04 The card is re-measured every 200 ms and on resize while open (views change shape under it, the phone switches tabs); state is set only when the layout changed. Each step first calls the shell's `onView(view)`: on a phone that switches the bottom tab; on a wide screen it brings the Sound drawer tab or the scene dock forward. Focus is not moved, unlike the 1 to 5 keys.
- 2026-12-04 Reduced motion: the card and rings move with transitions only under `prefers-reduced-motion: no-preference`; otherwise they jump.
- 2026-12-04 Checked in Chromium (Playwright 1.64.1, dev server on 5263), fresh contexts at 1440x900 with a mouse and 390x844 with touch: `shots/t20-check.mjs`, 74 checks, all passed (offer after Start, buttons 40 px on the phone, each of six steps lit with a ring on a visible control and inside the window, Done, no offer after a reload, the menu entry, Escape and Skip end it and focus returns, Space on the card plays, Space on Next reached by Tab presses Next and does not play, no console errors). Screenshots in `shots/t20/`, looked at. The share-link rule is tested in Node only.
- 2026-12-04 Phone tour card off screen for its first frame (orchestrator's smoke test). Before the card is measured it is transparent but has its role and box, and it started at `left: 50%`; on a phone, whose card is full width, that put its right edge at 569 px of 390, and the smoke test read the box at that moment (reproduced 2 runs of 2 with `shots/fix-shell/tour-phone.mjs`). `tour.css`: the unmeasured card now rests inside the window (`left: max(12px, 50% - 170px)`, `top: 30%`; `left: 8px` on a phone). After the fix 3 runs of 3 on the dev server and 3 of 3 on a production build showed the card inside the window from the first read.
