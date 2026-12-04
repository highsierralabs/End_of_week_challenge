---
id: T20
title: A guided tour for a first visit
status: planned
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

- [ ] Step machine and its tests
- [ ] Overlay, desktop and phone
- [ ] Mounted in the shell, first-visit offer and menu entry
- [ ] Browser checks

## Decision log
