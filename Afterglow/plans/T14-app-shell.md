---
id: T14
title: App shell, transport and song view
status: planned
owner: Opus
owns:
  - src/app/
  - tests/app/
  - index.html
  - src/ui/shell/
  - src/ui/song/
  - tests/ui/song/
  - public/
depends: [T00, T07, T08, T10]
updated: 2026-12-03
---

# T14 App shell, transport and song view

## Goal

The page itself (architecture §7): the entry point that wires the store (T08), the audio host
(T07) and the views together; the start overlay; the top bar; the responsive layout; keyboard
shortcuts; and the song view. Three other builders are writing the views that fill your layout
at the same time (T15 clip editors, T16 instrument, mixer and effects panels, T17 scene, play
mode and export), so the shell takes them as components and ships with placeholders the
orchestrator swaps for the real ones.

## Approach

- `src/app/app.ts`: `export interface App { store: Store; host: AudioHost }` and `createApp()`:
  make the storage and the store (`src/state`), the host (`src/audio`), attach the host to the
  store, load the song in this order: a share link in the address (`readShareFromHash`), else
  the saved current song, else the first demo if `src/demos` exports one (import
  `DEMOS` defensively: until T13 lands use `emptySong()`), and expose the test hook below.
- `src/app/views.ts`: `export interface Views { ClipEditor, InstrumentPanel, MixerPanel, FxPanel, SceneDock, SceneView, ExportDialog, PlayMode }`,
  each a Preact component taking `{ app: App }` (`ExportDialog` and `PlayMode` also take
  `{ open: boolean; onClose(): void }`). `src/app/placeholders.tsx` implements each as a labelled
  empty panel. `src/app/main.tsx` renders `<Shell app={app} views={VIEWS} />` where `VIEWS` is
  built in `src/app/wiring.ts`: this one small file imports the real views when they exist and is
  the only file the orchestrator edits to plug them in. Start it with the placeholders.
- `index.html`: title, description, theme colour, an inline SVG favicon as a data URL (or a file
  in `public/`), viewport with `viewport-fit=cover`, a `<noscript>` line, relative URLs only.
- **Start overlay** (`src/ui/shell/Start.tsx`): the name, one line saying what this is, and one
  large button ("Start the studio") that calls `host.start()` then, if a share link was opened,
  plays. It names the song that is loaded. While the audio starts it shows progress; on failure
  it says what failed in plain words and offers to carry on without sound. Audio cannot start
  without this gesture, so nothing behind it pretends to play.
- **Top bar** (`src/ui/shell/TopBar.tsx`): brand mark; play/stop (Space), loop-section toggle;
  position readout (bar.beat and section name); tempo `Stepper` (60 to 200) with tap tempo;
  swing; key and scale `Select`s with the key-lock `Toggle`; undo and redo; the song title
  (editable in place); and a song menu: New song (opens the new-song dialog: the T13 builder if
  present, else an empty song), Demo songs (list), Save a copy to the library, Open from the
  library, Export and share (opens `ExportDialog`), Play mode, Help (keyboard shortcuts and a
  short "how this works"). On a phone the bar keeps play, position, tempo and the menu; the rest
  move into the menu.
- **Layout** (`src/ui/shell/Shell.tsx` and CSS): CSS grid.
  - 900 px and wider: top bar; a left column with the song view; the centre with the clip
    editor; a bottom drawer with tabs Sound, Mixer, Effects (resizable or with two heights,
    remembered); the scene dock in a corner of the song column or the right edge, collapsible.
    Nothing scrolls at the page level; panes scroll inside.
  - Narrower: the same five views full width, one at a time, chosen by a bottom tab bar (Song,
    Notes, Sound, Mix, Scene) bound to `store.view`; safe-area insets respected; the transport
    always visible.
  - The current view, drawer height and dock state are UI preferences (`storage.setPref`).
- **Song view** (`src/ui/song/`): a grid with one row per track and one column per section.
  - Row header: role colour, name (rename in place), instrument kind, mute and solo, a small
    meter fed by host frames, and a menu (role, instrument, duplicate, remove). An "Add track"
    row (role and instrument choice) up to `MAX_TRACKS`.
  - Column header: section name (rename), bars (1 to 16), the chord names of its progression,
    a menu (duplicate, move left or right, remove). An "Add section" column. Clicking a header
    selects the section and, when playing, jumps there at the next bar or immediately (choose
    one and say which in the Decision log).
  - Cell: the clip that track plays in that section, drawn as a `Pad` with a tiny preview of its
    notes (a small canvas or SVG), the clip's name, lit in the role colour, pulsing while it
    plays. Click selects (track, section, clip) and shows it in the editor; a second click or a
    menu chooses another clip of the track, a new empty clip, a copy, or silence.
  - A playhead: the playing section's column is marked and a line moves across it, driven by
    `host.positionNow()` in one `requestAnimationFrame` loop that touches no signals per frame.
  - Keyboard: arrow keys move the selection through the grid, Enter opens the cell's menu,
    Delete clears the cell.
- **Shortcuts** (`src/app/shortcuts.ts`): Space play/stop, Ctrl/Cmd+Z undo, Shift+Ctrl/Cmd+Z or
  Ctrl+Y redo, L loop, 1 to 5 views, ? help; never while typing in a field.
- **Test hook** (`src/app/hook.ts`): `window.afterglow = { ready, error, store, host, state() }`
  where `state()` returns plain data (song title, bpm, track and section counts, playing,
  position, audio state, view). The smoke test (T18) drives the app through it. Keep it small.
- Persist nothing but through `src/state`. Never call the worklet directly.

## Interfaces

- `src/app/app.ts`: `App`, `createApp`. `src/app/views.ts`: `Views`. `src/app/wiring.ts`: `VIEWS`.
- `src/ui/shell/index.ts`: `Shell`, `TopBar`, `Start`. `src/ui/song/index.ts`: `SongView`.

## Checks

- `tests/app/`, `tests/ui/song/` (Node): pure helpers (position formatting bar.beat, tap-tempo averaging, chord naming, grid navigation, clip preview geometry).
- In Chromium by a script of your own in `shots/` (dev server on port 5244), at 1440x900 and at 390x844 with touch: the start overlay starts audio; Space plays and the position advances; the song grid shows the tracks and sections of the loaded song; adding a section and a track, assigning a clip, renaming, changing bars and removing all work and each is one undo step; tempo and key changes reach `store.song`; the layout has no page-level scroll on desktop and no horizontal overflow on the phone; the tab bar switches views; the placeholders appear in their slots; a reload restores the song; opening a URL with a share fragment made by `shareUrl` loads that song; every control has an accessible name and is reachable by Tab in a sensible order; no console errors.
- Screenshots at both sizes, looked at and improved at least twice: the studio should look like one designed instrument in the neon-grid look, not like a form.

`npm run check:task -- T14` passes.

## Progress

- [ ] app, views, wiring, hook, index.html
- [ ] start overlay
- [ ] top bar and menus
- [ ] layout at both shapes
- [ ] song view
- [ ] shortcuts
- [ ] browser checks at both sizes; screenshots reviewed twice

## Decision log
