---
id: T12
title: UI kit
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/ui/kit/
  - tests/ui/kit/
  - dev/kit.html
  - dev/kit.tsx
depends: [T00]
updated: 2026-12-04
---

# T12 UI kit

## Goal

The controls every panel is built from, and the look. An instrument panel over a dark sky:
quiet, legible, never competing with the picture.

## Approach

- **Theme** (`theme.css`): tokens for colour, spacing, type and radius; views use tokens, never
  literals. Near-black translucent panels with a thin rule; one warm accent (the disk's amber)
  for the active thing; a fixed palette for the science overlays (horizon, ergosphere, photon
  orbit, innermost stable orbit, tidal radius, orbit paths) chosen to be told apart with any
  colour vision deficiency and also by dash pattern. System font stack; tabular figures for
  numbers. Text contrast at least 4.5 to 1 against the panel.
- **Numeric field with unit** (`Quantity`): the control this build lives on. Shows a sim-unit
  value in a chosen display unit with sensible significant figures; typing accepts plain and
  scientific notation (`4.3e6`); a unit menu converts the shown number without changing the
  value; arrow keys and drag-to-scrub change it by a step proportional to its magnitude; an
  optional logarithmic slider beside it for ranges spanning decades (mass from 1 to 1e11).
  Invalid text is marked, never applied. For lengths, "gravitational radii of [hole]" is
  offered when the caller passes a reference mass.
- **Vector field** (`Vector3`): three `Quantity`s, with a magnitude-and-direction alternative.
- Buttons, icon buttons, toggles, segmented choice, select, slider (linear and log), tabs,
  disclosure, tooltip, dialog (focus trapped, Escape closes even when the focused element is
  removed), toast, progress line, a data row (label, value, source link) and a small sparkline
  canvas.
- **Panel frame**: title, collapse, dock side; on narrow screens a sheet that slides up.
- **Icons**: a small set drawn here as inline SVG paths (play, pause, step, orbit, fly, ship,
  throw, layers, notes, sound, wave, plus, trash, link, undo, redo). No icon font, no library.
- Every control: an accessible name, keyboard operation, a visible focus ring, at least 40 CSS
  px to the touch on coarse pointers, pointer events only. `aria-valuenow` rounded to what is
  shown.
- Reduced motion: no transitions beyond opacity.
- `dev/kit.html`: every control in every state, at desktop and phone width.

## Interfaces

`src/ui/kit/index.ts` exports the components; `theme.css`; `formatQuantity(value, unit, digits)`
and `parseQuantity(text)` as pure functions.

## Checks (tests under `tests/ui/kit/`)

- `parseQuantity` and `formatQuantity`: scientific notation, thousands separators refused,
  round trip to 12 digits, sensible digits from 1e-6 to 1e12, negative and zero.
- `Quantity` logic (as a pure reducer): unit change keeps the sim value; scrub step scales
  with magnitude; out-of-range is clamped with a notice.
- On the dev page in Chromium and Firefox at 1440 and 412 px: every control reachable and
  operable by keyboard alone; names present (the smoke test's accessible-name sweep is reused
  here); nothing overflows.
- `npm run check:task -- T12` passes.

## Progress

- [ ] Theme tokens and overlay palette
- [ ] Quantity and Vector3
- [ ] The other controls and the panel frame
- [ ] Icons
- [ ] Dev page checked at both widths

## Decision log

- 2026-12-04. A dedicated numeric-with-unit control: the operator asked for every quantity to
  be tunable numerically in units of their choice, and the ranges span seventeen decades.
