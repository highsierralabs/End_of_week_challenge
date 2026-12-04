---
id: T10
title: UI kit and theme
status: planned
owner: Opus
owns:
  - src/ui/kit/
  - tests/ui/kit/
  - dev/kit.html
  - dev/kit.tsx
depends: [T00]
updated: 2026-12-03
---

# T10 UI kit and theme

## Goal

The look of Afterglow and every control the views are made of (architecture §7): the theme
tokens, and a set of Preact components that four later tasks (T14 to T17) assemble into the
studio. The look the operator chose is **neon grid**: flat near-black panels on a dark indigo
ground, thin glowing rules, lit pads, closer to a night-drive dashboard than to drawn hardware.
It must feel designed, not default: this kit decides whether the studio looks impressive.

## Approach

- `theme.css`: CSS custom properties on `:root` and base styles.
  - Ground and panels (very dark indigo to near black, 3 or 4 elevation steps), rule and grid-line colours, text (primary, dim, faint), focus ring.
  - **Role hues**, one per `TrackRole`, each with a base, a dim and a glow value: drums magenta, bass orange, chords violet, arp cyan, lead yellow, pad teal, keys green, fx white. Exposed as `--role-drums` ... and settable per subtree through `--hue`, `--hue-dim`, `--hue-glow` (a `data-role` attribute or the `roleStyle(role)` helper sets them), so any control inside a track's panel takes that track's colour.
  - Spacing scale, radii (small: this look is crisp), control heights (40 px minimum touch size on coarse pointers), z-index layers, durations and easings; `prefers-reduced-motion` turns transitions off.
  - Type: a system stack chosen to look technical and clean (for example `ui-sans-serif, "Segoe UI", system-ui, ...`), tabular numerals for readouts, a monospace stack for values; small caps or letter-spaced uppercase for panel titles. No web fonts.
  - Glow is used sparingly (`box-shadow` / `filter: drop-shadow` on lit things only), and text keeps at least 4.5:1 contrast on its panel.
  - Scrollbars, selection colour, `color-scheme: dark`, `touch-action` defaults for draggable controls.
- Components (each in its own file, exported from `index.ts`, styled by a co-located CSS file imported from the component):
  - `Knob`: `{ spec: ParamSpec, value, onInput(value), onCommit?(value), size?: 'sm'|'md'|'lg', label? }`. An arc with a lit value sweep and a pointer; drag up or down (and right or left) to turn, Shift for fine, wheel, arrow keys, Page keys, Home and End, double-click or Delete for the default; `role="slider"` with `aria-valuetext` from `formatParam`; shows the label below and the value while touched or focused. Enum and bool specs step. Pointer capture, no page scroll while dragging on touch.
  - `Fader` (vertical and horizontal), same props as Knob, with an optional meter drawn beside it.
  - `Meter`: `{ level: Signal<number> | number, peakHold?: boolean, orientation }`, cheap enough for eight at 45 fps (one canvas or a transformed div; no layout per frame).
  - `Button` (`variant: 'solid'|'ghost'|'lit'`, `tone?: role`), `IconButton`, `Toggle` (lit when on), `Segmented` (one-of-n, `role="radiogroup"`), `Select` (native `<select>` styled), `Stepper` (number with minus and plus, typeable, for bpm and bars), `TextField`.
  - `Pad`: a lit square for step grids and clip slots (`on`, `accent`, `playing`, `tone`), usable as a toggle button.
  - `Panel` (titled box with a thin lit rule), `Tabs`, `Toolbar`, `Tooltip` (hover and focus, never the only way to learn something), `Dialog` (modal, focus trap, Escape, returns focus) and `Sheet` (the same from the bottom on narrow screens), `Menu` (button plus popup list, arrow-key navigation), `Toast` (`toast(message)`, polite live region), `Spinner`, `Progress`.
  - `icons.tsx`: an original inline-SVG set drawn on a 24 grid in one stroke style: play, stop, loop, record, undo, redo, plus, minus, close, menu, more, share, download, link, video, song, grid, piano, sliders, mixer, wave, sparkle (for the composer), dice, lock, unlock, mute, solo, trash, copy, chevrons, expand, help.
  - `ParamGroup`: `{ specs: ParamSpec[], values: Record<string, number>, onInput(id, value), onCommit(id, value), title }` draws a `Panel` of knobs (and toggles or segmented controls for bool and enum specs) from a table. T16 builds the instrument panels from this.
  - `drag.ts`: the pure pointer-to-value maths shared by Knob and Fader (tested in Node).
  - `roles.ts`: `roleStyle(role)`, `ROLE_LABELS`.
- `dev/kit.html` + `dev/kit.tsx`: a gallery page showing every component in every state on the
  real theme, with a fake eight-track strip of meters moving, at desktop and phone widths.

## Interfaces

`src/ui/kit/index.ts` exports every component and helper above; `src/ui/kit/theme.css` is
imported once by the app entry (and by the gallery).

## Checks

- `tests/ui/kit/`: `drag.ts` maths (range ends, fine mode, stepped specs, default reset), `formatParam` use in `aria-valuetext`, and component tests that need no browser (render to string is not available; keep these to pure helpers).
- The gallery, checked in Chromium by a script of your own in `shots/` (Playwright is installed; dev server on port 5240): screenshots at 1440x900 and 390x844, read by you; a knob changes by drag, wheel and keys and fires `onCommit` once per gesture; the dialog traps focus and Escape closes it; every interactive element has an accessible name (query the accessibility tree); no console errors; nothing overflows the phone width.
- Look at your screenshots critically, as a designer would, and iterate at least twice: alignment, rhythm, contrast, whether lit things read as lit and whether the page looks like one instrument.

`npm run check:task -- T10` passes.

## Progress

- [ ] theme tokens and base styles
- [ ] Knob, Fader, Meter, drag maths
- [ ] buttons, toggles, segmented, select, stepper, pad
- [ ] panel, tabs, toolbar, tooltip, dialog and sheet, menu, toast, progress
- [ ] icons
- [ ] ParamGroup
- [ ] gallery checked in the browser at both sizes

## Decision log
