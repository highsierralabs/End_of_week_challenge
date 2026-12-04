---
id: T15
title: Clip editors: drum grid and piano roll
status: done
owner: Opus
owns:
  - src/ui/editors/
  - tests/ui/editors/
  - dev/editors.html
  - dev/editors.tsx
depends: [T00, T08, T10]
updated: 2026-12-04
---

# T15 Clip editors: drum grid and piano roll

## Goal

Where notes are written (architecture §7). One component, `ClipEditor({ app })`, shows the
clip selected in the store (`store.selection`): a **step grid** when its track is a drum
machine, a **piano roll** otherwise. Both must be quick and forgiving with a mouse and with a
finger on a phone, and both must make it hard to write something that sounds wrong: that is what
key lock is for.

`app` is `{ store: Store; host: AudioHost }` (`src/app/app.ts`, written by T14 at the same
time as this task; import the type only, and build your dev page with your own store and no
host or a fake one).

## Approach

Canvas 2D for the grids (one canvas per editor, redrawn on change inside `requestAnimationFrame`,
device-pixel-ratio aware, colours read once from the theme tokens with `getComputedStyle`), DOM
for toolbars (kit components from `src/ui/kit`). All edits go through `store.edit(label, fn)`
with the ops in `src/state/ops.ts`; a drag is one undo step (`coalesce`). A parallel DOM
structure or ARIA grid makes the editors usable by keyboard and readable by a screen reader.

### Toolbar (shared)

Clip name (rename), length (1, 2, 4, 8 bars), which clip of the track is shown (a `Select` of
the track's clips, plus new and duplicate), clear, and for melodic clips: transpose by octave
and by scale step, key-lock indicator. A "Loop this section" toggle and a preview-on-edit
toggle. Leave room at the right of the toolbar for buttons other tasks add later (the composer's
"write this part").

### Step grid (drum clips)

- Rows are `DRUM_LANES` (labels from `DRUM_LANE_LABELS`), kick at the bottom or the top (choose,
  be consistent with drum machines: say which in the Decision log); columns are 16th steps, 16 a
  bar, bars separated, beats shaded. Clips of more than one bar scroll or page horizontally on
  small screens and fit on large ones.
- Tap toggles a step (`toggleStep`) at the default velocity (100). Drag paints or erases across
  steps (the first cell decides which). Press and hold, Shift-click, or a second tap cycles the
  velocity: soft (60), normal (100), accent (120); the three are drawn differently (size or
  brightness of the pad). A velocity lane under the grid for the selected row is optional.
- Tapping a row label auditions that drum (`store.audition`) and selects the row. Placing a step
  auditions it too when preview is on.
- Rows that are empty in every clip of the track may be folded away on phones ("show all").
- Keyboard: arrows move a cursor, Space or Enter toggles, 1/2/3 set the velocity, Delete clears.

### Piano roll (melodic clips)

- Vertical axis: pitches. With `song.keyLock` on, only the notes of the key are rows (seven per
  octave, the tonic row marked), so every row is a right note; with it off, all twelve with
  out-of-key rows dimmed. A keyboard strip at the left names the rows and auditions on press.
  The visible range starts around the clip's notes (or the role's usual register when empty:
  bass low, lead high) and scrolls or zooms vertically.
- Horizontal axis: ticks. Grid snap of 1/16 by default, selectable 1/8, 1/16, 1/32, 1/8 triplet,
  1/16 triplet (12, 6, 3, 8, 4 ticks); bars and beats ruled; the section's chords drawn as a
  lane along the top, and the rows that are tones of the chord under a column faintly lit, so a
  visitor can see which notes will sound settled.
- Draw: tap or click an empty cell to add a note of the last-used length (default one step);
  drag while adding to set its length. Drag a note to move it (time and pitch, snapped; pitch
  snaps to the key when locked); drag its right edge to resize. Tap a note to select it; tap
  again or press Delete to remove (on touch, a small "delete" button appears for the selection,
  and a long press also deletes). Shift or a marquee drag on empty space selects several; a
  selection moves, resizes, transposes and deletes together. Double-click removes a note.
- Velocity: a lane under the roll with a bar per note; drag to set; selected notes move together.
- Notes are drawn in the track's role colour, brightness by velocity; overlapping and clipped
  notes are shown honestly. Mono instruments are not enforced here.
- Auditioning: adding or moving a note plays it briefly (`store.audition` then `release`).
- Keyboard: arrows move the selected notes (Shift for an octave or a bar), Ctrl/Cmd+A selects
  all, Ctrl/Cmd+D duplicates the selection after itself, Delete removes, Escape deselects; with
  nothing selected the arrows move a cursor and Enter adds a note there.
- Pinch or Ctrl+wheel zooms time; wheel and two-finger drag scroll. On a phone the roll gets
  the full width and at least 44 px per row when zoomed in.

### Both

- The playhead moves across the clip in step with the transport (the clip loops inside its
  section: position modulo clip length), drawn in a `requestAnimationFrame` loop from
  `host.positionNow()` when a host is present, touching no signals per frame.
- An empty state that invites the first note.
- Pure logic in separate files, tested in Node: hit-testing, snapping, the row model for key
  lock (pitch to row and back), selection and drag state machines, velocity cycling, visible
  range choice.

## Interfaces

`src/ui/editors/index.ts` exports `ClipEditor` (`{ app: AppLike; toolbarExtra? }`, `AppLike = { store: Store; host: AudioHost }`), and `StepGrid`, `PianoRoll` (both take `GridProps`)
for direct use. A slot for extra toolbar buttons: `ClipEditor` accepts an optional
`toolbarExtra?: ComponentChildren`.

## Checks

- `tests/ui/editors/` (Node): the pure logic above, including: with key lock in A minor the rows are exactly the scale notes and row/pitch mapping round-trips; snapping at each grid setting; a move that would leave the clip is clamped; resize never goes below one tick; marquee selection picks what it covers; velocity cycle order.
- In Chromium by a script of your own in `shots/` (dev server on port 5245, page `dev/editors.html`, with a store holding a song that has a drum clip and a melodic clip), at 1440x900 with a mouse and at 390x844 with touch: toggling, painting and erasing steps changes `store.song` as expected and each gesture is one undo step; velocity cycling; adding, moving, resizing, selecting, deleting notes by pointer and by keyboard; key lock on allows only key notes and off allows all; changing clip length doubles and halves; the playhead moves with a fake position source; no horizontal page overflow on the phone; accessible names; no console errors.
- Screenshots of both editors at both sizes, looked at and improved at least twice.

`npm run check:task -- T15` passes.

## Progress

- [x] pure logic and tests
- [x] step grid
- [x] piano roll
- [x] toolbar, clip switching
- [x] playhead, audition
- [x] keyboard and screen-reader path
- [x] browser checks at both sizes; screenshots reviewed twice

## Decision log

- 2026-12-03. `ClipEditor` takes `{ app: AppLike; toolbarExtra? }` with `AppLike = { store, host }` declared in
  `src/ui/editors/types.ts` (orchestrator's correction), so this folder never imports `src/app/`. `AudioHost` is
  imported with `import type`, because under `verbatimModuleSyntax` an `import { type X }` stays as a bare
  `import {} from` and would load the host's worklet bundle.
- 2026-12-03. A gesture draws a local draft and commits once on release through `setClipNotes`. The store's
  coalescing groups pushes only within 800 ms of each other, so a live-edited drag with a pause would split into
  two undo steps; committing on release makes every gesture exactly one step however long it rests.
- 2026-12-03. Note selection is a set of note keys (`t:p:d:v`), not indices: the store re-sorts and de-duplicates
  notes after every edit. `roll.ts` returns notes already in the store's order (a test pins it), so keys survive.
- 2026-12-03. Kick is the top row of the step grid: the order of `DRUM_LANES` and of most step sequencers, so the
  list reads like the drum machine's panel and the most used lanes are nearest the toolbar.
- 2026-12-03. Step taps follow the quality bar ("tap again for an accent"): empty, normal (100), accent (120),
  empty. Press and hold (480 ms, repeating) or Shift-click cycles soft (60), normal, accent. Right-click erases.
  Space or Enter toggles (on at 100, or off); 1, 2, 3 set soft, normal, accent.
- 2026-12-03. A step is the 16th a note starts in (floor(t / 6)); a note between steps lights its step and goes
  with it, so composer output off the grid can always be cleared from the grid.
- 2026-12-03. Step grid paging: the whole clip when it fits at 16 px a step (36 on a coarse pointer), else pages of
  64, 32 or 16 steps. When fewer than 16 fit (a phone gets 8 at 39 px) two half-bar blocks are stacked, so a whole
  bar is always in view and a beat is drawn without paging. Desk rows grow with wide cells (28 to 40 px).
- 2026-12-03. Lanes fold on narrow editors only (under 600 px): the core five (kick, snare, clap, both hats) plus
  every lane any clip of the track uses, with an "All lanes" toggle.
- 2026-12-03. Key lock rows: only the key's notes, plus any out-of-key pitch the clip already holds (shown dark,
  named "out of key"), so nothing is hidden. With lock on a drag or arrow moves by scale degrees (a group moves
  diatonically and keeps its shape); off, by semitones. Toolbar "step" transposes by a degree of the song's key
  either way; octave buttons move 12 semitones. A move or transpose that would leave 0..127 is clamped as a group
  (or refused for the whole-clip transpose, with a toast).
- 2026-12-03. Piano-roll taps on empty space add a note of the last-used length and do not select it, so writing
  a melody is one tap per note; a tap on a note selects it and a second tap (or a double-click, Delete, a long
  press on touch, a right-click) removes it. Shift-drag or the Select tool draws a marquee.
- 2026-12-03. The touch Delete button sits in the roll's foot bar with the selection count and Deselect, not over
  the selection: floating over the notes it covered the note above (screenshot round 1).
- 2026-12-03. Roll keyboard: with a selection, arrows move it (Shift: a bar or an octave), Alt+Left/Right resize,
  1/2/3 set velocity, Delete removes, Escape or Enter deselects; without, arrows move a cursor, Enter adds a note
  of the last length and steps the cursor past it (or selects the note already there), Space plays the row.
  Undo and redo are left to the shell's global shortcuts so they are not handled twice.
- 2026-12-03. Screen readers: each editor is a focusable `role="grid"` with `aria-rowcount` and `aria-colcount`
  and one virtual row and cell referenced by `aria-activedescendant`, whose text describes the cursor cell or the
  selection; a polite live region says what each edit did. Step-grid row labels are real buttons (one tab stop,
  arrows move between them) that play the drum.
- 2026-12-03. Chords are drawn for the clip's first pass through its section (chord `at` below the clip's
  length); rows that are tones of the chord above are faintly lit in the track hue. The playhead shows only while
  the playing section plays this clip on this track, at position modulo clip length.
- 2026-12-03. Two fingers: on the roll they pan (midpoint) and zoom (spread per axis, rows clamped to 22..64 px on
  touch); on the step grid a sideways swipe pages and an upward or downward drag scrolls the nearest scroller.
  A second finger always cancels the first finger's half-done edit.
- 2026-12-03. Desk roll rows fit about two and a half octaves (16 to 28 px); phone rows default to 40 px locked,
  34 unlocked, and zoom to 64. In-key rows are lifted to `--s2`, out-of-key rows stay `--s1` (`--ground-deep` is
  lighter than `--s1` and did not read as dimmed: screenshot round 3).
- 2026-12-03. Each canvas stores the geometry it last drew on itself (`__grid`, `__roll`) for the browser checks
  in `shots/`; the app never reads it.
- 2026-12-03. Verified with `npm run check:task -- T15` (PASS, 46 tests) and `shots/t15-check.mjs` in Chromium:
  77 of 77 checks at 1440x900 with a mouse and 390x844 with CDP touch, no console errors, no horizontal overflow.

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

In the orchestrator's order of what a visitor would notice:

1. **A10** A drag across the folded drum grid on a phone also paints the hidden lane between.
2. **A3** Releasing a drag re-commits the notes as they were at pointer-down, undoing an Undo
   made meanwhile: cancel the draft if the clip changed underneath.
3. **A13** A long press or a repeating drum audition goes on after the editor is left: clear
   hold timers on unmount and on a change of clip.
4. **A11** Moving a note only in time must keep its pitch, even an out-of-key one under key
   lock, and a dragged accidental lands on the row it is dropped on (the orchestrator's first
   state plan said moves snap; the reviewer's expectation is the better one and is adopted).
5. **A12** Under key lock a row kept to show an existing out-of-key note must not take new notes.
6. **A1** At the 2,048-note cap, adding a note silently deletes another: refuse the addition and
   say the clip is full (the state layer gets a predicate for this in its own revision).
7. **A15** Shortening a clip leaves the keyboard cursor past its end.
8. **A16** Paging the drum grid leaves the keyboard cursor on the old page.

Progress:

- [x] A10, A3, A13
- [x] A11, A12
- [x] A1, A15, A16
- [x] the first version's browser checks (`shots/t15-check.mjs`) still pass at both sizes

Decision log (Revision 2). Every finding was fixed; none declined. Regression tests are in
`tests/ui/editors/review.test.ts`, one `describe` per finding; browser checks in
`shots/t15r2-check.mjs` (40 checks) beside the first version's 77.

- 2026-12-03. A10 fixed. A stroke carries the lanes on screen (`startStroke(..., { lanes })`) and
  `extendStroke` draws its line over row positions, mapping each crossed row back to its lane; with no
  lanes given it assumes every lane (the desk). The reviewer's call was adapted to pass the visible lanes,
  since the stroke cannot otherwise know them; the assertion (`[2, 4]`) is as written. Browser: a finger
  drag on the phone from clap to open hat at one step lit clap, closed hat, open hat and not the rim.
- 2026-12-03. A3 fixed. Every commit goes through `commitNotes` (`src/ui/editors/commit.ts`), which reads
  the clip from the store at that moment and refuses (as stale, said in the live region and a toast) when
  its notes differ by value from the notes the gesture began with. Both editors also drop a gesture as
  soon as the clip's notes change under it. Compared by value, not identity, so an edit elsewhere in the
  song does not refuse a gesture. Browser: Ctrl+Z mid-drag on both editors left the Undo and the redo path.
- 2026-12-03. A13 fixed. Hold timers live in `createHoldTimers` (`timers.ts`): cleared with the gesture
  and on a change of clip, disposed on unmount (after which nothing can be scheduled). The step grid's
  repeating hold checks it is still the same stroke. Browser (phone): leaving the editor mid-hold stopped
  the drum audition (4 noteOn before, 4 after 2.2 s) and a long press on a note did not delete it; a long
  press with the editor still there still deletes.
- 2026-12-03. A11 fixed, as the orchestrator decided: `shiftPitch` with zero steps returns the pitch
  unchanged, even an out-of-key one under key lock (the first version's test that pinned the old snap,
  rows.test.ts, now expects the pitch kept). `pitchSteps` counts from an out-of-key pitch as `shiftPitch`
  does (the walk to the key note in the direction of travel is the first step), so a dragged accidental
  lands on any key row it is dropped on (checked for every key pitch 40..80). Both reviewer tests pass
  unchanged.
- 2026-12-03. A12 fixed. `RowModel.canWrite(row)` is false under key lock for a row kept only for an
  out-of-key note; the roll's tap or drag on such a row and Enter there add nothing and play nothing, and
  say why (toast and live region); the note on it stays selectable, movable and deletable. Moving the
  keyboard cursor onto such a row plays no preview; Space and the keyboard strip still play the row (they
  play what is there, they offer no new note). The reviewer's call (`addAt` with that row's pitch) was
  adapted to `addOnRow`, which asks the row model; the assertion that every added note is in key is kept,
  over every row. Ctrl+D still copies a selected accidental (the visitor chose it); say if that should be
  refused too.
- 2026-12-03. A1 fixed. The editors ask the state layer's cap first (`MAX_CLIP_NOTES`, `roomForNotes` from
  `src/state`, which landed during this revision; `commit.ts` holds the only reference) and refuse an
  addition that would pass 2,048: a tap or drag on the roll or the grid (refused at the press), Enter,
  Ctrl+D, a paint stroke, a keyboard step. The visitor is told with the kit's toast ("This clip is full...")
  and the live region. Edits that do not grow the clip (move, delete, velocity) go through at the cap.
  Line 28 of the reviewer's demonstration (the new note is saved into a clip already holding 2,048) is
  declined by the orchestrator: it contradicts the fix the same finding recommends. The regression test
  asserts the refusal instead: still 2,048 notes, all of the original present (line 29 as written), the
  new note absent, nothing to undo.
- 2026-12-03. A15 fixed. The roll uses `clampCursorTick(t, clipLen, grid)`: on a grid line, no later than
  the last whole grid step, so the cursor is right in the very render after the clip shrinks; an effect
  also writes it back and re-clamps the view. Browser: End in an empty two-bar clip, shorten to one bar,
  Enter: a 1-step note at tick 90 announced as bar 1, beat 4, step 4 (was tick 95, 1 tick, "bar 2").
- 2026-12-03. A16 fixed. Page buttons, previous and next, and the two-finger swipe go through `goPage`,
  which takes the cursor to the same place on the new page (`stepOnPage`); an effect does the same for any
  other page change (a narrower editor, a shorter clip). Browser (phone, four bars): page 2 then Enter
  toggled the kick of bar 2, bar 1 untouched.
- 2026-12-03. Dev page: a "Show the editor" toggle and `window.__editors.setShown` unmount the editor, so
  the browser checks can leave it mid-gesture as a tab change does.
- 2026-12-03. Verified: `npm run check:task -- T15` PASS (66 tests); `shots/t15-check.mjs` 77 of 77 and
  `shots/t15r2-check.mjs` 40 of 40, no console errors, no horizontal overflow on the phone. Of the
  reviewer's editor demonstrations, run unchanged, the two A11 tests now pass; A1 (line 28, declined), A10
  and A12 (calls adapted as above) still fail as written.
- 2026-12-03. Space bar (orchestrator's studio-wide decision, after the revision was committed): in both
  editors Space acts (and is default-prevented) only when focus reached the editor by keyboard; after a
  click or a tap it is left alone for the page's play/stop shortcut. Enter still acts at the cursor either
  way. The test is `spaceOwner` in `src/ui/editors/keys.ts` (tests/ui/editors/keys.test.ts). Keyboard focus
  is read with `:focus-visible` in the focus event and cleared by a pointer press, not read at keydown:
  in Playwright Chromium a grid focused by a click matched `:focus-visible` false at rest and true inside
  the Space keydown (a capture listener on window saw true twice; shots/t15r2-fv-probe.mjs). The grid's
  label still says "Space toggles": it is read by keyboard users, for whom that holds. Browser:
  `shots/t15r2-check.mjs` 62 of 62 (22 new Space checks at both sizes); `shots/t15-check.mjs` 77 of 77
  after one check ("desk drums: Space toggles a step on") was changed to Tab into the grid instead of a
  programmatic focus after mouse clicks.
- 2026-12-03. Space bar, second fix (defect found by the shell's builder): clicking INTO an editor from a
  control with keyboard-visible focus made Space the editor's, because the editor focuses itself in script
  from its pointer press and that focus inherits `:focus-visible`. Reproduced on the committed code with
  `shots/t15r2-check.mjs` (the SPACE2 checks: 8 failures, both editors, both sizes: the grid had focus with
  `:focus-visible` true, Space toggled or played and was prevented). Now `spaceOwner` takes
  `{ focusVisible, byOwnPointer }`, and each editor marks its own `focus()` call from the pointer press
  (the focus event fires inside it), so that focus is pointer focus. A 500 ms time window was tried first
  and dropped: it also caught a Tab back into the grid soon after a click (4 browser checks failed).

## Revision 3 (2026-12-04): refit after a fill from outside

Reported by the composer-buttons builder: the roll fitted its view only on a change of clip id, so
after "Write this part" filled or replaced the notes of the same clip the new notes could sit out
of view (on a phone, bass notes below the visible E2 to G2 rows).

- 2026-12-04. The roll fits its view again (`resetView`) when the same clip's notes change from
  outside the roll and either the clip was empty before or no new note is on a row that was in view
  (`shouldRefit` and `visiblePitches` in `src/ui/editors/refit.ts`, tested in
  `tests/ui/editors/refit.test.ts`). The roll's own edits never move the view: after each commit it
  keeps the store's notes (`ownNotes`) and a change equal to them by value is its own. A change
  emptying the clip leaves the view alone. The visible range is read against the rows as they were
  drawn before the change, since new out-of-key notes add rows. Toolbar edits (transpose, clear) and
  Undo or Redo count as from outside: a transpose that takes every note out of view follows them.
  Browser (dev page, port 5262, `shots/t15-refit-check.mjs`): 11 of 11 at 390x844 with touch and at
  1440x900 with a mouse: a fill of an empty clip and a replacement out of view both brought the
  notes into view; a hand tap, and the first hand note in an empty clip, left the view unchanged;
  no console errors. `npm run check:task -- T15` PASS (77 tests).

## Revision 4 (2026-12-04): visitor-QA findings

A visitor-QA pass on the production build (`shots/qa/`, d06, d12, d48, d54) found four defects in
the editors. Regression tests for the logic are in `tests/ui/editors/qa.test.ts`; the browser
check is `shots/fix-ed/check.mjs` (dev server on port 5266, the studio itself, not the dev page).

Progress:

- [x] 1. The drum grid follows playback; its page bar is above the lanes
- [x] 2. Short notes move from their middle; a drop on an identical place replaces
- [x] 3. Shortening a clip says how many notes it removed
- [x] 4. With key lock off the roll names every row that fits a name

Decision log (Revision 4):

- 2026-12-04. The drum grid turns its page with the playhead while the song plays this clip
  (`followPage` in `drum.ts`, run from the frame loop). A page turned by hand (a page button, the
  arrows, a two-finger swipe, the keyboard cursor crossing a page) is held: the grid leaves it
  until the playhead enters the page shown, then follows again from there, or until playback
  stops. Chosen over "until the playhead enters the next page" because a visitor editing bar 7
  while bar 3 plays should keep bar 7 until the music gets there. The grid never turns under a
  stroke in progress. A page turned while stopped is not held: on Play the grid goes to the
  playhead, as a sequencer does.
- 2026-12-04. The page bar moved from under the lanes to a sticky strip above them (`ag-sg__top`),
  so it is in view without scrolling and stays in view while the lanes scroll. On a desk the hint
  shares that strip; on a narrow editor the page buttons keep to one row that scrolls sideways
  (the current page kept in view) and the hint and "All lanes" stay at the foot, so the strip takes
  one line of the phone's height, not three (first try wrapped to two lines plus the toggle).
- 2026-12-04. Roll resize grip (`gripInside` in `roll.ts`): never more than the right third of a
  note, and none inside a note narrower than 14 px (`SHORT_NOTE_PX`): a drag anywhere inside a
  short note moves it, and it is resized from the grip past its end (4 px mouse, 14 px finger),
  which is unchanged. The touch grip inside a long note dropped from 45% to a third as well.
- 2026-12-04. A drag that drops a note exactly on an unmoved note of the same pitch and start
  replaces it (`moveBy(..., replace)`, set by `dragMove`); one Undo brings it back. Replace was
  chosen over refuse because the visitor put the note there on purpose. The arrow keys keep the old
  behaviour (the two stack) so a note can be nudged through a neighbour without deleting it.
- 2026-12-04. A change of length that removes notes says so with the kit's toast, from the
  toolbar (`shortenNotice` in `time.ts`): "Shortened to 1 bar: 60 notes past the end were removed.
  Undo brings them back." Drum clips say "hits". The count is the clip's notes before minus after,
  read from the store after the edit.
- 2026-12-04. Row names (`showRowName` in `rows.ts`): every row is named when it is at least
  12 px tall, key lock on or off (the 10 px label fits); shorter rows name only C and the key's
  root; under 10 px none. Unlocked rows needed 18 px before, which the desk's 16 px rows never
  reached.
- 2026-12-04. Verified: `npm run check:task -- T15` PASS (91 tests). `shots/fix-ed/check.mjs`
  all pass: at 1440x900 and 1280x720 with a mouse the page bar is inside the grid's box at
  scroll 0; after Play from Verse the grid showed "Bars 3 to 4" with the playhead line at bar 3
  (phone 390x844 touch: "Bar 3"); a hand turn to bars 7-8 held while bar 4 played; Space after
  a click stopped the song; a 9 px note dragged from its middle moved 3 steps keeping its length
  (desk and phone); a drop on an identical place left one note; the grip 2 px past a short note's
  end resized it; Bass/Verse A to 1 bar left 8 notes and showed the toast with 60; no console
  errors. The earlier checks, run against port 5266: `shots/t15-check.mjs` 77 pass, 0 fail;
  `shots/t15r2-check.mjs` 82 pass, 0 fail. Screenshots in `shots/fix-ed/`, looked at.
