---
id: T14
title: App shell, transport and song view
status: in-progress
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

- [x] app, views, wiring, hook, index.html
- [x] start overlay
- [x] top bar and menus
- [x] layout at both shapes
- [x] song view
- [x] shortcuts
- [x] browser checks at both sizes; screenshots reviewed twice
- [x] default sounds for new tracks and empty songs (orchestrator's request, after T12 landed)

## Decision log

- 2026-12-03 `createApp()` is async (a share fragment is decoded with a stream). Song order: share link, saved current song, `CONTENT.demos()[0]`, `withDefaultSounds(emptySong())`. A shared song is saved as current at once and the `#s=` fragment is removed with `history.replaceState`, so a reload restores the edited song rather than reopening the link. A share link pasted into an open studio (`hashchange`) opens too, as one undo step.
- 2026-12-03 `App` = `{ store, host, storage, content, ticker, shared, notice, levels, open }`; `store` and `host` keep the names the other views type structurally. `app.open(song)` stops and loads with `keepHistory`, so opening a demo, a library song or a new song is one undo step back.
- 2026-12-03 The store updates `audioState` only on engine frames, so the app subscribes `host.onState` and writes `store.audioState` itself (starting and failing send no frames).
- 2026-12-03 One `requestAnimationFrame` loop (`src/app/ticker.ts`) hands `host.positionNow()` to subscribers that write the DOM: the bar.beat readout (textContent, only on change), the playhead (`transform`), and the beat pulse (`data-beat` on the grid, flipped once per beat; two identically defined animations under two names restart the pulse). It runs only while it has subscribers. The only transport value read in render is the playing section, through a `computed`.
- 2026-12-03 Track meters: one signal per track index (`app.levels`), written from `host.onFrame` and read only by kit `Meter`, which subscribes without rendering.
- 2026-12-03 Clicking a section header while playing jumps to that section at once (`store.play()` from the new selection), not at the next bar: immediate is what a visitor expects from pressing a section, and the host offers no bar-quantised jump.
- 2026-12-03 Cells: first press selects (track, section; the clip follows the assignment), a second press or Enter opens the clip choice (a kit Sheet: the track's clips with previews, a new empty clip, a copy, silence, edit notes). Delete or Backspace silences. A Sheet rather than a kit Menu, because Menu opens only from its own button and the choice wants previews.
- 2026-12-03 The grid is one tab stop (roving tabindex on the selected cell); arrows, Home, End and Ctrl+Home/End move. Cells are my own buttons, not kit Pads, because Pad has no tabIndex prop. Renaming in place: pressing an already selected track or section name turns it into a field (`NameInput`); the menus also offer Rename.
- 2026-12-03 Section length: the selected section's header shows a Stepper (one tab stop), the others show "4 bars" as text, which keeps the header row calm and the tab order short.
- 2026-12-03 Duplicate track is composed of src/state operations in `src/ui/song/edits.ts` (add, add clips, notes, names, assignments, params, mix with solo off, arp, move) inside one `store.edit`, since src/state has no `duplicateTrack`.
- 2026-12-03 New clip length: the longest of 1, 2, 4 bars that fits the section; new clips are named "Pattern n" so they can be told apart.
- 2026-12-03 Default sounds (orchestrator's request): `soundFor(role, kind)` in `src/app/content.ts` takes the role's default preset only when its kind matches, else the first preset for that kind (role-tagged first), else null; `withDefaultSounds(song)` fills every track whose `preset` is `''` and returns the same object when nothing changes. Add track applies the sound in the same `store.edit` as `addTrack`; changing a track's instrument applies the new kind's sound in the same edit (setTrackKind clears params); an empty song gets sounds at boot and in New song. A song saved by a visitor is left as it is.
- 2026-12-03 Layout: at 900 px and wider a fixed grid (`44fr / 56fr` columns, drawer row 34% or 58% of the height, remembered), the song grid with the scene dock (16:9, at most 20vh, collapsible) on the left, the editor and the Sound/Mixer/Effects drawer on the right. Narrower: one view at a time from a bottom tab bar (Song, Notes, Sound, Mix, Scene) bound to `store.view`; Mix shows the mixer and the effects stacked. Preferences `view`, `drawerTab`, `drawerTall`, `dockOpen` go through `storage.setPref`.
- 2026-12-03 The shell grid needs `grid-template-columns: minmax(0, 1fr)`: without it a wide song grid widened the grid track and a phone widened its layout viewport (seen in the browser check as a sheet whose buttons were covered).
- 2026-12-03 Top bar tiers: under 900 px it keeps play, position, tempo and the menu; loop, key, scale, key lock, undo, redo and the title go; under 1240 px tap tempo and swing go. The song menu always has Song settings (title, tempo, tap, swing, key, scale, key lock), and on a phone also Undo, Redo and Loop, so nothing is out of reach.
- 2026-12-03 Shortcuts never fire while typing, inside a dialog or menu, or while a modal is open; Space on a focused button plays rather than pressing it (buttons still work with Enter). L also matches a capital (Caps Lock). Keys 3 and 4 on a wide screen open the drawer's Sound or Mixer tab; 5 opens the dock.
- 2026-12-03 The start overlay is my own modal (the kit Dialog closes on Escape, which must not dismiss this one); the studio behind is `inert`. With a share link the button reads "Start and play" and plays after start. On failure it shows `host.error`, "Try again" and "Carry on without sound"; then the top bar shows "Sound off", and Play or that button starts the sound from the gesture.
- 2026-12-03 Placeholders: Notes and the phone's Scene are titled panels; the drawer and dock ones are bare (their tab or bar already names them) and lead with their name. Each shows the live selection it would edit.
- 2026-12-03 Checked in Chromium (Playwright 1.64.1, dev server on 5244) at 1440x900 and 390x844 with touch: `shots/t14-check.mjs`, 101 checks, all passed (start, Space play and position, grid shape, add section, add track with its sound, assign, silence, arrows, Enter, rename, bars, remove: each one undo step; tempo and key reach the song; no page scroll on desktop, no horizontal overflow on the phone; tabs and drawer; placeholders; accessible names; 40 px touch targets on the phone; reload restores; a share fragment loads, is dropped from the address, plays after start and survives a reload; L, ?, Ctrl+Z, Shift+Ctrl+Z; Space while typing does not play; no console errors). `shots/t14-fail.mjs`: a refused worklet shows the reason and carrying on leaves an editable studio. `shots/t14-prod.mjs`: the production build served under `/afterglow/` starts and plays at both sizes with no failed request.
- 2026-12-03 Design passes, from screenshots at both sizes: (1) the sun moved out from behind the text into a logo lockup above the wordmark, the floor lowered; the clipped tempo field fixed; doubled titles in the drawer and dock removed; (2) with a full eight-track song: rows tightened so eight tracks fit on desktop, the phone row header narrowed (menu beside the name), the corner label shortened on phones, the selected cell scrolled into view clear of the sticky headers, an empty-song hint added; then the logo's edge artefact and the fine print over the floor fixed.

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

1. **B1** "Save a copy to the library" reuses the song's id, so a second copy overwrites the first.
2. **A6** "Edit notes" in a cell's chooser opens whichever clip was last selected, not the cell's.
3. **A9** Opening a shared link strips it from the address even when the song could not be
   saved (a private window): keep the link until the save is durable.
4. **A18 and B11** There are two export dialogs and two play modes: the dock and the scene view
   open their own, and a WAV started from the phone's Scene tab is cancelled by changing tabs.
   Give the dock and the scene view the shell's (`SceneDock` and `SceneView` already accept
   `onPlayMode` and `onRecord`; type them in `views.ts` and pass them from the shell), so there
   is one of each and its jobs survive a change of tab.
5. **B3** One press deletes a library song for good: make it recoverable.
6. **A14** Changing a track to the drum machine from the song grid collapses its notes without
   the warning the Sound panel gives.
7. **A19 and B12 (tempo)** Tap tempo and the tempo stepper merge into one undo step: a finished
   gesture is its own step.
8. **A21** A dense clip's preview in the song grid spends its drawing budget at the start, so
   the last bars look silent.
9. **A8** An older share link resolving late overwrites a newer one. **A23** A bad link pasted
   into an open studio fails without a word.
10. **B22** The new-song style choices are radios that the arrow keys do not move between.

Also, noted by the orchestrator and the first version's own builder: the space bar plays or
stops even when a button has focus, where a keyboard user expects it to press the button (make
Space activate a focused button, link or control, and play only otherwise); `src/app/placeholders.tsx`
is no longer used; at 900 px tall the sound drawer shows only the top of its knobs.

Progress:

- [ ] B1, A6, A9
- [ ] one export dialog and one play mode (A18, B11)
- [ ] B3, A14, A19, A21, A8, A23, B22
- [ ] space bar, placeholders, drawer height
- [ ] the first version's browser checks (`shots/t14-check.mjs`) still pass at both sizes
