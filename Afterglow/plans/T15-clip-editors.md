---
id: T15
title: Clip editors: drum grid and piano roll
status: planned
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

`src/ui/editors/index.ts` exports `ClipEditor` (`{ app: App }`), and `StepGrid`, `PianoRoll`
for direct use. A slot for extra toolbar buttons: `ClipEditor` accepts an optional
`toolbarExtra?: ComponentChildren`.

## Checks

- `tests/ui/editors/` (Node): the pure logic above, including: with key lock in A minor the rows are exactly the scale notes and row/pitch mapping round-trips; snapping at each grid setting; a move that would leave the clip is clamped; resize never goes below one tick; marquee selection picks what it covers; velocity cycle order.
- In Chromium by a script of your own in `shots/` (dev server on port 5245, page `dev/editors.html`, with a store holding a song that has a drum clip and a melodic clip), at 1440x900 with a mouse and at 390x844 with touch: toggling, painting and erasing steps changes `store.song` as expected and each gesture is one undo step; velocity cycling; adding, moving, resizing, selecting, deleting notes by pointer and by keyboard; key lock on allows only key notes and off allows all; changing clip length doubles and halves; the playhead moves with a fake position source; no horizontal page overflow on the phone; accessible names; no console errors.
- Screenshots of both editors at both sizes, looked at and improved at least twice.

`npm run check:task -- T15` passes.

## Progress

- [ ] pure logic and tests
- [ ] step grid
- [ ] piano roll
- [ ] toolbar, clip switching
- [ ] playhead, audition
- [ ] keyboard and screen-reader path
- [ ] browser checks at both sizes; screenshots reviewed twice

## Decision log
