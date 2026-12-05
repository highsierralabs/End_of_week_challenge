---
id: T12
title: UI kit
status: done
milestone: first-version
owner: T12 builder (Claude)
owns:
  - src/ui/kit/
  - tests/ui/kit/
  - dev/kit.html
  - dev/kit.tsx
depends: [T00]
updated: 2026-12-05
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

`src/ui/kit/index.ts` exports everything and imports `theme.css`. Code that runs without a page
(the store, Node tests, the overlay render layer) imports the pure files directly; they import
no CSS and no Preact.

- **Pure, `quantity-core.ts`**: `parseQuantity(text)` gives `{ value, unit }` or null;
  `formatNumber(x, digits = 4, { notation })` (`'e'` writes `4.3e6`, `'times'` writes it with a
  multiplication sign and superscripts; both are read back by `parseQuantity`);
  `formatQuantity(sim, unit, digits = 4)` (a sim value in a unit, with its label);
  `unitsFor(dimension, reference)`, `autoUnit(sim, dimension, reference)`, `findUnit`, `rgUnit`,
  `ANGLE_UNITS`, `nudgeValue`, and the control's reducer `initQuantity`, `reduceQuantity`,
  `clampQuantity`. A `UnitDef` of the contracts is a `QuantityUnit` as it is.
- **Pure, others**: `scale.ts` (`sliderFraction`, `sliderValue`, `decadesOf`, `roundSig`,
  `sparklineRuns`), `vector.ts` (`toPolar`, `fromPolar`, `wrapTurn`), `overlays.ts`
  (`OVERLAY_STYLES`, `OVERLAY_KEYS`: label, colour, sRGB triple, dash pattern and CSS token for
  horizon, ergosphere, photonOrbit, isco, tidalRadius, orbitPaths, alert).
- **Controls**: `Quantity`, `UnitSelect`, `Vector3`, `Button`, `IconButton`, `Toggle`,
  `Segmented`, `Select`, `Slider`, `Tabs`, `TabPanel`, `Disclosure`, `Tooltip`, `Dialog`,
  `toast` / `dismissToast` / `ToastHost`, `Progress`, `DataList`, `DataRow`, `Sparkline`,
  `OverlaySwatch`, `Panel`, `PanelSection`, `Icon` (`ICON_NAMES`, `isIconName`).
- **Helpers**: `useReadable` (a control re-renders by itself from a `Readable`), `cx`,
  `safeHref`.
- `Quantity`, `Vector3`, `DataRow`, `Progress` and `Sparkline` take a plain value or a
  `Readable` of it. `Quantity` and `Vector3` values are sim units; `min`, `max`, `stepFloor` and
  the slider's ends are sim units too.
- The shell renders one `ToastHost`, sets `--sheet-bottom` to the height of what stays under a
  sheet, and may set `data-reduced-motion="true"` on the root element.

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

- [x] Theme tokens and overlay palette
- [x] Quantity and Vector3
- [x] The other controls and the panel frame
- [x] Icons
- [x] Dev page checked at both widths

Results, 2026-12-04. `npm run check:task -- T12`: PASS (typecheck 0 errors in T12's paths, lint
clean, 72 tests in 3 files). Browser check (a scratch Playwright script in `shots/`, not
tracked) against `dev/kit.html` on the dev server: 260 checks passed, 0 failed, in Chromium and
Firefox at 1440 by 900 and 412 by 915 with touch. Per run: 96 interactive elements all named; 71
of 71 tab stops reached by Tab; no sideways overflow of the page or of any panel; with a coarse
pointer no control under 40 CSS px; no page error or console warning; with reduced motion only
opacity transitions. Lowest text contrast: faint text 4.90 to 1 (on a hovered raised surface),
5.43 to 1 on the panel over white.

Not done: the smoke test has no accessible-name sweep yet (T17 owns it), so the sweep used here
is the scratch script's own; nothing was tried with a screen reader, in WebKit, or on a real
phone.

## Decision log

- 2026-12-04. A dedicated numeric-with-unit control: the operator asked for every quantity to
  be tunable numerically in units of their choice, and the ranges span seventeen decades.
- 2026-12-04. The pure number code is `quantity-core.ts`, not `quantity.ts`: beside
  `Quantity.tsx` the two names differ only in case, which the compiler refuses on Windows
  (TS1149).
- 2026-12-04. The Quantity field is a text input with role `spinbutton`, not
  `type="number"`: a number input refuses `4.3e6` on some keyboards, cannot show an invalid
  entry for marking, and spins by a fixed step. No `inputmode`: the decimal keypad of a phone
  has no `e`.
- 2026-12-04. Numbers are fixed notation from 0.001 up to a million and powers of ten outside;
  whole-number digits are never rounded away. A field shows 4 significant figures at rest and
  12 with focus, so editing never loses value. Committing happens on Enter and on leaving the
  field, never per keystroke: one edit per commit.
- 2026-12-04. Thousands separators and decimal commas are refused, not interpreted: "1,000" is
  a thousand to one visitor and one to another.
- 2026-12-04. A step (arrow key, scrub) is one unit in the second significant figure of the
  shown number, so it scales with magnitude and lands on round values; stepping down from a
  power of ten uses the finer step, so up and down undo each other. Shift or Page keys give ten
  times the step, Alt a tenth. Scrubbing is a sideways drag on the label, 5 CSS px a step,
  which leaves text selection in the field alone and lets a panel still scroll up and down.
- 2026-12-04. While a field has focus a live value does not rewrite its text (the caret and
  the selection would be lost every frame); the live value shows again on leaving. 0.4 s after
  an edit ends the field reads its owner's value back, in case the owner did not accept it;
  not at once, because a store that answers through the worker would make the field flash the
  old value.
- 2026-12-04. An automatic unit holds still during focus and gestures, and a Vector3 chooses
  one unit from the vector's length for all three fields. `autoUnit` lives in the kit because
  the field needs it; the store (T13) has its own chooser: see the report, one should go.
- 2026-12-04. The unit menu and Select are the browser's own `<select>`: a phone's picker,
  type-ahead and every keyboard habit come free and correct. The unit menu's select is
  invisible over words the control draws, so the closed menu is as wide as its unit and can
  say "auto"; a styled select is as wide as its longest option in Firefox.
- 2026-12-04. Slider is a `role="slider"` element, not `<input type="range">`: on a
  logarithmic track a range input would report its position, not the value. A logarithmic
  range with an end at or below zero falls back to linear instead of returning NaN.
- 2026-12-04. Dialog is the kit's own (inert on the other children of body, a document key
  listener, a MutationObserver for lost focus) and not `<dialog>`: toasts must stay usable
  over it, and Escape must work after the focused node is removed in every browser. The
  toast host renders under body marked `data-ek-keep`. Tooltips render inside an open dialog.
- 2026-12-04. Tooltips do not open on touch, and an icon button's name is its `aria-label`,
  never its tooltip. A describing tooltip reaches screen readers through a hidden element
  named by `aria-describedby`.
- 2026-12-04. Overlay colours are six of Okabe and Ito's eight plus a neutral for orbit paths;
  the dark blue of that palette is left out (3.9 to 1 on the sky was the weakest). Every
  overlay also has its own dash pattern. `alert` (a tidal radius inside the horizon) is that
  palette's vermilion with short dashes. The hex values were checked against one published
  copy of the palette, not against the 2008 original.
- 2026-12-04. Amber marks only what is active or chosen; the focus ring is a cool blue so that
  "focused" and "active" are never confused. Panels are 90 percent opaque: at that opacity
  the faintest text still passes 4.5 to 1 with pure white behind the panel.
- 2026-12-04. Every control's height is the token `--ctl-h`, 28 px, which becomes 40 px under
  `(pointer: coarse)`; a test refuses a literal height in the control stylesheets. Field rules
  are inset shadows, not borders, so the input inside keeps the full 40 px.
- 2026-12-04. `Panel` takes an optional `dock`: with one it sits flush against that window
  edge, without one it is a floating box; below 900 px it is a bottom sheet by CSS alone
  unless `sheet={false}`.
- 2026-12-04. No uppercase styling anywhere: AGENTS.md asks for sentence case.
- 2026-12-04. Text files hold the characters themselves (the multiplication sign,
  superscripts, the degree sign) in UTF-8, not escapes.

## Rev 2 (2026-12-04)

Four changes asked for by the orchestrator, three of them routed from T18's report. Every
earlier export and prop works as before; only additions.

- **Disclosure title that wraps.** `.ek-disc__button` had a fixed height, so a title of two
  lines spilled out of it. It now has a least height (`--ctl-h`) and grows.
- **Disclosure name.** New optional prop `label`: the button's accessible name where the
  title alone does not tell it from its neighbours (eleven "All values and sources" in the
  catalog). Callers should begin it with the visible title.
- **`TextField` and a `search` icon.** One line of text: `value`, `onChange` on every
  keystroke, `label` (always the accessible name), `hideLabel`, `placeholder`, `type` 'text'
  or 'search', `icon`, `clearable`, `clearLabel`, `onCommit` on Enter, `hint`, `maxLength`,
  `disabled`, `layout`. A search field has the search icon, a clear button that the keyboard
  reaches and that hands focus back, and Escape empties it before anything around it hears
  Escape. T18's `SearchField` in `src/ui/catalog/` can now be replaced by it; that file is
  T18's to change.
- **Singular unit labels.** `formatQuantity` writes "1 solar mass", "1 year", "1 gravitational
  radius" when the number as shown is exactly one (plus or minus). New export
  `singularLabel(unit)`; `QuantityUnit` has an optional `singular`; `findUnit` reads the
  singular back, so "1 solar mass" typed into a field is understood. The words come from a
  table in `quantity-core.ts` keyed by unit id, because the contract's `UnitDef` has one
  label. Unit menus and the words beside a field keep the plural.

Results. `npm run check:task -- T12`: PASS (typecheck 0 errors in T12's paths, lint clean, 74
tests in 3 files). Browser check on `dev/kit.html`, Chromium and Firefox at 1440 and 412 px:
296 checks passed, 0 failed, including the new field, the clear button by keyboard, and the
long title measured inside its button.

Decisions.

- 2026-12-04. Singular follows the number that is read, not the value: 1.00004 at four digits
  is shown as "1" and so reads "1 solar mass".
- 2026-12-04. The singular words live in the kit, not in the contracts: a frozen contract
  change for wording was not worth asking for. If `UnitDef` ever gains a singular, drop the
  table.
- 2026-12-04. `TextField` reports every keystroke (a search filters as you type) and has
  `onCommit` for Enter; it does not buffer text as `Quantity` does, because any text is valid.
- 2026-12-04. Preact types an `<input>` by its literal `type`; a prop that may be 'text' or
  'search' is spread from one of two constant objects.

## Rev 3 (2026-12-05)

- **Hover only where there is hover.** The `.ek-btn` hover rules are under `@media (hover:
  hover)`: on a touch screen the last button tapped kept its hover colour (T31).
- **A key press always moves a slider.** New pure `keyStepValue` in `scale.ts`: an arrow or page
  step that rounds back to the value shown (a log slider with 2 digits from 0.1 to 10 at 1.0)
  steps further until the value changes or an end is reached. `Slider` uses it.
- **Narrow test.** `theme.css` and `panel.css` use the shell's narrow query, `(max-width: 899px),
  (pointer: coarse) and (max-height: 500px)`.
- **Fold labels.** The collapse button is "Fold <title> to its title" / "Unfold <title>": "Hide
  <title>" was also the name of the shell's tab that closes the same panel.

Decision log of Rev 3:

- 2026-12-05 (Rev 3). The key step grows by whole steps rather than jumping to the next rounded value, so Shift (a tenth of a step) still moves by the least amount that shows.

## Rev 4 (2026-12-05): input feedback in Quantity (visitor QA, finding 4)

- **Errors while typing.** `reduceQuantity` marks the field on `input` (not only on Enter) when
  the text can never become a number ("abc", "1,000"; new `typingError`, which waits on text that
  is only unfinished, such as "4.3e" or "-"), and when a field refuses the sign.
- **Sign errors, not clamps.** A field whose `min` is 0 or more refuses a negative number, and
  one whose `min` is above 0 refuses zero, as errors with the smallest allowed value in the
  message ("This cannot be negative. The smallest allowed is 1 solar mass."). Values merely out
  of range are still clamped.
- **A clear note when a value is changed for the visitor.** A clamp, or invalid text put back on
  leaving the field (which now says why), shows in the accent colour with an info icon and the
  field's edge marked (`data-noted`); errors keep the red mark, an alert icon and `aria-invalid`.
- **One check for everyone.** `checkQuantityText(text, unitId, config)` (exported from the kit,
  with `typingError`, `NOT_A_NUMBER_ERROR` and the type `QuantityCheck`) is the check Enter and
  leaving the field make; a panel with an input of its own calls it to get the same messages.
- **For the editor (T15).** Give every `<Quantity>` the `min` (and `max`) of what it edits, for
  example `min={MASS_MIN}` for a mass and `min={0}` for a radius or distance: the kit then
  refuses text, a negative mass and a zero mass with the messages above, notes clamps, and
  `onChange` only ever receives a valid, in-range value.
- **Panels.** `.ek-panel__body` has one column `minmax(0, 1fr)` and no sideways scroll, and a
  segmented choice wraps onto a second row instead of widening its panel (the throw palette
  scrolled sideways at 1440 px).
- Checks: `tests/ui/kit/quantity-core.test.ts` (sign errors, typing errors, `checkQuantityText`).
  `npm run check:task -- T12`: PASS (3 files, 79 tests).

Decision log of Rev 4:

- 2026-12-05 (Rev 4). A negative number in a field whose least value is zero or more is an error, not a clamp: "-5 solar masses" is a mistake to mend, and clamping it to the least mass hid it.
- 2026-12-05 (Rev 4). Leaving a field with bad text still puts the value back (not an error left on a valid number), but the note now says why and is drawn in the accent colour.
- 2026-12-05 (Rev 4). Panel bodies are one `minmax(0, 1fr)` column: grid items no longer widen a panel to their min-content width.

## Rev 5 (2026-12-05): a number that is infinite in sim units (Codex review, finding 10)

- `checkQuantityText('1e308 au', 'au', ...)` returned ok with sim Infinity. Now a value that is
  not finite after conversion is refused with `TOO_LARGE_ERROR` ("This number is too large to
  use here."): on typing (`typingError`), on Enter (the field keeps its value and shows the
  error) and on leaving it (the value is put back). A nudge that would overflow keeps the value
  it stepped from. `Quantity` and `Vector3` also refuse to pass on a value that is not finite.
- Checks: `tests/ui/kit/quantity-core.test.ts` (two new tests). `npm run check:task -- T12`:
  PASS (3 files, 81 tests).

Decision log of Rev 5:

- 2026-12-05 (Rev 5). An overflow is an error that keeps the last valid value, not a clamp to the field's `max`: most fields have no `max`, and Infinity is a typing mistake.

## Rev 6 (2026-12-05): accessibility audit (forced colours, switch names, focus targets)

- **Forced colours** (WCAG 1.4.11): a pressed button, a chosen segment and tab take a Highlight
  fill with HighlightText; a switch's track and thumb, a slider's track, fill and thumb and the
  progress line use system colours with `forced-color-adjust: none` (`controls.css`, `panel.css`).
  Seen in Chromium with forced colours on: Orbit, Throw and the open tab now stand out.
- **Switch names**: `Toggle` is named by its label (`aria-labelledby`) and described by its hint
  (`aria-describedby`); before, its name ran the two together.
- **Focus targets**: a `Panel`'s title has `tabindex="-1"` and `[tabindex="-1"]:focus-visible`
  draws the focus ring; `Panel` takes `marks` (data attributes) so the shell can find a frame.
- Tests: `tests/ui/kit/theme.test.ts` (forced-colour rules present). `npm run check:task -- T12`:
  PASS (3 files, 82 tests).

Decision log of Rev 6:

- 2026-12-05 (Rev 6). System colour keywords (Highlight, Canvas, CanvasText, GrayText) are allowed in the kit's sheets inside forced-colours blocks: they are the visitor's theme, not our palette, and the token test only forbids literal colours.

## Rev 7 (2026-12-05): five icons (visitor QA)

`flag` (missions), `camera` (photo and clip), `pointer` (select and move), `expand` and `shrink` (a
sheet's full-size button, T14 Rev 9), so no two tabs or tools share a picture. 40 icons in all; the
theme test's uniqueness check passes. `npm run check:task -- T12`: PASS (3 files, 82 tests).
