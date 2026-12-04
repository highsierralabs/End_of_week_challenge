---
id: T15
title: Clip editors: drum grid and piano roll
status: in-progress
owner: Opus
owns:
  - src/ui/editors/
  - tests/ui/editors/
  - dev/editors.html
  - dev/editors.tsx
depends: [T00, T08, T10]
updated: 2026-12-03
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

- [ ] A10, A3, A13
- [ ] A11, A12
- [ ] A1, A15, A16
- [ ] the first version's browser checks (`shots/t15-check.mjs`) still pass at both sizes
