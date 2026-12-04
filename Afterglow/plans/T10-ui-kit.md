---
id: T10
title: UI kit and theme
status: done
owner: Opus
owns:
  - src/ui/kit/
  - tests/ui/kit/
  - dev/kit.html
  - dev/kit.tsx
depends: [T00]
updated: 2026-12-04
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

- [x] theme tokens and base styles
- [x] Knob, Fader, Meter, drag maths
- [x] buttons, toggles, segmented, select, stepper, pad
- [x] panel, tabs, toolbar, tooltip, dialog and sheet, menu, toast, progress
- [x] icons
- [x] ParamGroup
- [x] gallery checked in the browser at both sizes

## Decision log

- 2026-12-03. Panels are near-black (`--s1`) on a dark indigo ground with a faint 32 px grid, the
  inverse of the usual raised-card look, so panels read as screens set into the instrument.
- 2026-12-03. Every colour token is a plain hex or rgba value (no `var()` or `color-mix()`), so
  canvas views can read them with `readToken()` / `roleColors()`; no `color-mix()` anywhere.
- 2026-12-03. Hue scoping: `--hue`, `--hue-dim`, `--hue-glow` set by `data-role` / `data-tone` or
  `roleStyle(tone)`; a tone is a track role or one of `accent`, `ok`, `warn`, `danger`. Mute uses
  `warn`, solo `ok`, so they never borrow a track's meaning.
- 2026-12-03. Glow is reserved for active or lit states: an idle knob's sweep, a pad that is only
  on, and fader fills do not glow; a touched knob, a lit button, an on pad under the playhead do.
- 2026-12-03. Knob drag is relative and absolute-from-start: 200 px for a continuous full range,
  28 px per step for stepped specs (96 to 240 px in all), Shift a tenth; Shift changed mid-drag
  rebases so the value never jumps. Up and right both turn up.
- 2026-12-03. Commit rule: onInput on every change, onCommit once per gesture and only if the
  value changed (pointer up, key up or blur, 350 ms after the last wheel event), since each commit
  is one undo step in the store.
- 2026-12-03. Double tap or double click resets to the default, detected in pointerdown (not the
  dblclick event) so it works the same for touch.
- 2026-12-03. Wheel always acts on a knob or fader under the pointer and prevents page scroll, as
  the plan asks; stepped specs accumulate 50 px per step so trackpads do not spin enums.
- 2026-12-03. A range is bipolar (drawn from zero) when lin, crossing zero and not in dB: gain is
  a level from the bottom, pan and envelope amount sweep from the centre.
- 2026-12-03. Meters show linear level on a -48..+6 dB scale; hue below -6 dB, hot to 0 dB, red
  above. A Signal level is applied by two transforms outside Preact's render, so meters cost no
  layout and no re-render.
- 2026-12-03. Faders move relative to the drag (thumb follows the finger 1:1 over the track), never
  jump to the pressed point.
- 2026-12-03. ParamGroup puts bool and enum controls in a row above the knobs: enums with at most
  4 options and 18 characters become Segmented, others a native Select. Knob cells are a fixed
  64 px (68 on touch) so knobs of neighbouring panels line up.
- 2026-12-03. Dialog makes every other child of `<body>` inert and restores focus in a layout
  effect (same frame). Menu and Tooltip portal into the nearest open dialog (`portalHost`), else
  `<body>`, so they work inside a dialog. Sheet is a centred dialog at 641 px and wider, a bottom
  sheet below.
- 2026-12-03. Coarse pointers raise control heights to 40 to 48 px, pads to 40 px and each
  Segmented option to 40 by 40 (`--touch-min`); inputs use 16 px text there so phones do not zoom.
- 2026-12-03. Display type prefers Bahnschrift / DIN Alternate (system fonts with a technical
  DIN feel) and falls back to the UI stack; values use the monospace stack with tabular numerals.


## Revision 2 (2026-12-03): review findings

Two independent reviews of the view layer by the other model (Codex Astra) are in
`docs/reviews/ui-review-a-20261203.md` (findings A1 to A25) and
`docs/reviews/ui-review-b-20261203.md` (B1 to B22). Each finding has a file, a line, what is
wrong, a demonstration and a suggested smallest fix. The demonstrations are in
`shots/review-ui-a/` and `shots/review-ui-b/`; the orchestrator re-ran them (15 failing and 7
passing; 20 failing and 7 passing, as reported). Eight findings were made by both reviewers
independently.

For every finding listed below: fix it and move its demonstration into this plan's tests as a
regression test (keep the assertion as strict as the reviewer wrote it), or decline it here with
the reason and the evidence. A finding marked "by reading" has reproduction steps instead of a
test: fix it, write a test for the logic where one is possible, and check it in the browser.
A demonstration is never dropped because it fails.

1. **A4 and B5** A wheel change reaches the sound at once but is committed to the song 350 ms
   later; if the control unmounts first (a change of tab), the commit is dropped and the value
   is lost from the saved song. Flush the pending commit on unmount, against the target the
   gesture began with.
2. **A22 and B17** The dialog's focus trap counts controls a visitor cannot reach (a hidden
   file input with a negative tab index), so Shift+Tab from the first control lands on nothing
   visible: leave out negative tab index, hidden and inert controls.

Also, reported by the scene and export builder and seen by the orchestrator:

3. `Dialog`: Escape is handled only on the dialog box, so when the focused control inside is
   removed (a button replaced by a progress bar) focus falls to the page and Escape stops
   closing the dialog.
4. `Knob` and `Fader`: `aria-valuenow` carries the raw value (52.123288042056075); round it to
   what the control can show, and keep `aria-valuetext`.
5. `Pad` has no `tabIndex` prop, which is why the song grid could not use it for its cells.

Progress:

- [x] wheel commit flushed on unmount (A4, B5)
- [x] focus trap and Escape (A22, B17, item 3)
- [x] aria-valuenow, Pad tabIndex
- [x] the gallery's browser checks (`shots/kit-check.mjs`) still pass at both sizes

Decision log (revision 2):

- 2026-12-03. **Item 1 (A4, B5) fixed.** A gesture (drag, keys, wheel) records the `onCommit` it
  began with and the parameter id; it commits once to that `onCommit`, never to a later prop.
  An effect keyed on `spec.id` ends every gesture in progress in its cleanup, so unmounting the
  control, or giving it another parameter, commits the gesture's value once and cancels the
  wheel timer; each path clears the gesture's record before committing, so nothing commits
  twice. A target is the parameter id because the kit cannot see tracks: every view keys its
  knobs by track (InstrumentPanel by track, MixerPanel strips by track id), so a change of
  track is an unmount. An event that arrives between that render and the effect ends the old
  gesture first. After an early end the next gesture starts from the new prop value.
  Regression tests: `tests/ui/kit/gesture.test.ts` (both reviewers' demonstrations, kept with
  their assertions, plus drag, key, target and no-double-commit cases; 8 of its 11 fail against
  the committed hook, the 3 that pin the unchanged commit rule pass on both).
- 2026-12-03. The hook still uses only `useRef`, `useState` and `useEffect`, and its effect
  always returns its cleanup: the reviewers' demonstrations mock exactly those hooks, and call
  every effect's return value.
- 2026-12-03. **Item 2 (A22, B17) fixed.** `focusables()` lists candidates and keeps those
  `isTabbable()` accepts: tab index 0 or more (an editable region without a tabindex counts),
  not `:disabled`, not inside `[inert]` or `[hidden]`, rendered (`getClientRects`), computed
  `visibility: visible`, not in the closed part of a `details`, and `checkVisibility()` where the
  browser has it. A visually hidden element that keeps tab index 0 (a skip link) still counts.
  `trapStep()` decides Tab and Shift+Tab: wrap at both ends, wrap from a control outside the
  list (the box, a tabindex -1 control, the page) when nothing lies further that way, otherwise
  leave the move to the browser as before. Regression tests: `tests/ui/kit/focus.test.ts`.
- 2026-12-03. **Item 3 fixed.** While open, a dialog also listens for keys on `document`, for
  key events whose target is outside its root (focus fell to `<body>`), and only while no dialog
  opened from it has made it inert: Escape closes, Tab and Shift+Tab come back in, any other key
  puts focus on the box. A MutationObserver on the box notices focus lost to `<body>` and puts it
  on the box, after the views' own effects (next frame, then a timeout; 100 ms fallback), so a
  view that focuses the replacement itself (the export cards' `useKeepFocus`) still wins.
  Checked in the browser (both the gallery and the studio's export dialog); `trapStep(..., null,
  ...)` covers the Tab part in Node.
- 2026-12-03. **Item 4 fixed.** `sliderAria` puts `shownValue(spec, v)` in `aria-valuenow`: the
  value rounded to the digits `formatParam` shows (whole steps for int, enum, bool; 0 digits from
  100, 1 from 10, else 2), clamped to the range, never -0. `aria-valuetext` is unchanged.
  Regression tests: `tests/ui/kit/drag.test.ts`, "aria-valuenow as shown".
- 2026-12-03. **Item 5 fixed.** `Pad` takes `tabIndex?: number`, passed to its button; without it
  no attribute is set, as before. Regression test: `tests/ui/kit/pad.test.ts`.
- 2026-12-03. Gallery: a "Focus and gestures" panel (a dialog with unreachable controls and a
  button that turns into a progress bar, a knob that can be hidden, a roving row of pads).
  `shots/kit-check.mjs` passed 36 of 37 after the change: its PageUp check compared
  `aria-valuenow` with the raw value to 1e-6, which item 4 rounds on purpose (39.905 is now
  39.9). `shots/kit-check-r2.mjs` keeps the other 36 unchanged, asserts that one against the
  exact rounded value and text (39.9, "39.9 Hz"), and adds 25 checks: 62 of 62 pass at 1440x900
  and 390x844 with touch.

## Visitor QA fixes (2026-12-04, second pass)

Decision log:
- 2026-12-04 Toast placement (QA2: on a phone the toast after "Write it" covered the drum grid's last lane; on a desktop the toast after shortening a clip covered the scene dock's play and settings buttons). Wide (900 px and up): bottom left, over the scene dock's picture, which has nothing to press, `max-width: min(400px, 44vw - 120px)` so it ends left of the dock's buttons at every wide size (the left column is at least 440 px). Bottom right over the drawer was tried first and covered the drawer's last row of knobs (Click, Drive, Level, Pan at 1440x900); top centre would sit on the editor's toolbar, which the visitor is using right after an edit. Phone (below 900 px): centred just above the tab bar (57 px tall at 390x844, measured), `max-width: min(320px, 100vw - 32px)`, compact padding: 320x42 instead of about 358x52. A toast never covers the top bar's transport.
- 2026-12-04 Pointer events: the toast container lets clicks through (`pointer-events: none`); a toast itself takes its own click or tap (`pointer-events: auto`) and is dismissed by it (`dismissToast(id)`, exported from `Toast.tsx`). Before, a toast inherited `none`, so a click on it pressed whatever it hid, unseen. It holds nothing focusable, so it never blocks the keyboard; the live region is unchanged.
- 2026-12-04 `TabPanel` takes an optional `tabIndex` (the shell passes -1 on the phone's view panels so its skip links can focus the panel; the panel's name comes from its tab through `aria-labelledby`).
- Checked by `shots/fix-final/probe.mjs` (Chromium, 1440x900 and 960x720 mouse, 390x844 touch): no toast overlaps the top bar or any of the dock's buttons or Play; on the phone the toast ends above the tab bar; a tap on the toast removes it and the page just above it takes the pointer. Screenshots `shots/fix-final/*-toast.png`. `npm run check:task -- T10` passed.
