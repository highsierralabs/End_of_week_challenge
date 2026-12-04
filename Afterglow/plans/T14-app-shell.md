---
id: T14
title: App shell, transport and song view
status: done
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
updated: 2026-12-04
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
- 2026-12-03 Shortcuts never fire while typing, inside a dialog or menu, or while a modal is open; Space on a focused button plays rather than pressing it (buttons still work with Enter) [superseded in revision 2: Space now presses a focused control]. L also matches a capital (Caps Lock). Keys 3 and 4 on a wide screen open the drawer's Sound or Mixer tab; 5 opens the dock.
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

- [x] B1, A6, A9
- [x] one export dialog and one play mode (A18, B11)
- [x] B3, A14, A19, A21, A8, A23, B22
- [x] space bar, placeholders, drawer height
- [x] the first version's browser checks (`shots/t14-check.mjs`) still pass at both sizes

Revision 2 decision log (2026-12-03). Each finding: outcome, then the regression test.

- **B1 fixed.** "Save a copy to the library" saves `libraryCopy(song)` (`src/app/app.ts`): the same song under a fresh `newId()`, so every copy is its own library entry; the song on screen keeps its id. Test `tests/app/dialogs.test.ts` "a second library copy preserves the first arrangement" (the reviewer's assertion unchanged; its two saves now go through `libraryCopy`, since `storage.save` keys entries by song id by design and src/state is not mine; the reviewer's original, which saves one id twice straight into storage, still fails in `shots/review-ui-b/`) and "a library copy is the same music under a new id".
- **A6 fixed.** "Edit notes" in the clip chooser selects the cell's assigned clip (`store.select` with `clipId`); a silent cell keeps the track's fallback. Test `tests/ui/song/dialogs.test.ts` "Edit notes opens the clip named by the cell" (reviewer's, unchanged).
- **A9 fixed.** A shared song is saved as current, and the `#s=` fragment is removed only when `storage.persistent` is still true after that save; otherwise the link stays and the visitor reads "This browser is not keeping data, so the link stays in the address. Bookmark it, or save a song file from Export and share." Same rule for a link pasted into an open studio. Notices now go through `app.onNotice` (held until the shell listens) instead of the shell reading `app.notice` once. Tests `tests/app/share.test.ts` "a shared song keeps its recovery link when persistence fails" (reviewer's, unchanged) and three more.
- **A8 fixed.** Each `hashchange` takes a navigation number; a decode acts only if it is still the latest and its fragment is still the address. One `then` with both handlers, so the newest song opens on the first turn after its decode. Test "the most recent share navigation wins" (reviewer's, unchanged).
- **A23 fixed.** A pasted link that does not decode (or whose decode throws) clears the fragment and says "That link could not be read. The song on screen is unchanged." Test "a bad link pasted into an open studio says so and keeps the song"; seen in the browser.
- **A18 and B11 fixed.** `src/app/views.ts` types `SceneDock` as taking `onOpen` and `onPlayMode`, `SceneView` as taking `onPlayMode` and `onRecord`, and `ExportDialog` as taking `focus` (`ExportCard`). The shell passes them: the dock's "Open the scene view" opens a shell Dialog with the scene view (the dock's own dialog, play mode and export are then not mounted), and Record video opens the shell's one export dialog at its video card. `wiring.ts` and `content.ts` were not changed (the existing VIEWS satisfy the narrower types). Test: browser only (`shots/t14r2-extra.mjs`): one export dialog and one play mode at both sizes; on the phone a WAV started from Scene, Record video, with the dialog closed and the tab switched to Song, finished and downloaded (6.7 s).
- **B3 fixed.** Deleting a library song marks its row "Deleted when you close the library" with an Undo button; storage removes it only when the dialog closes (the dialog's unmount). Tests `tests/app/dialogs.test.ts` "deleting a library-only song leaves a way to recover it" (reviewer's, unchanged) and "a deleted library song can be brought back in the dialog, and goes for good only when it closes".
- **A14 fixed.** `kindChangeNotes(song, trackId, kind)` (`src/ui/song/edits.ts`) measures what `setTrackKind` does to the notes (by running it): notes clamped to the last drum lane and notes lost; `kindChangeWarning` words it. The track dialog shows it before Apply and turns Apply to the warn tone. I wrote my own helper rather than import the Sound panel's `kindChangeLosses`, which is internal to src/ui/panels (not in its index). Tests `tests/ui/song/dialogs.test.ts` (three); no reviewer test existed (by reading).
- **A19 and B12 (tempo) fixed.** A finished gesture is its own undo step: `src/ui/shell/gesture.ts` gives each control a key that changes on every new pointer press or non-repeating key press (bound on a `display: contents` wrapper, capture phase), so a held stepper is one step and two presses are two. Tap tempo has its own key per run of taps (a new count begins a new step). Applied to the top bar's tempo and swing, the settings sheet's tempo, tap and swing, and the section-length stepper. Tests `tests/app/topbar.test.ts` "tempo step and tap retain separate undo steps" (reviewer A's, unchanged) plus two; `tests/app/dialogs.test.ts` "tap tempo and the tempo stepper undo independently" (reviewer B's, unchanged).
- **A21 fixed.** `previewRects` lists every note start the cell plays in time order and, past the budget of 640, draws every k-th, so the budget spans the whole section. Tests `tests/ui/song/grid.test.ts` "a dense repeating preview shows that the last bar plays" (reviewer's, unchanged) and "spreads a capped preview evenly"; my first version's "caps the rectangles" test expected exactly 640 and now expects 512 (every second of 1,024).
- **B22 fixed.** The new-song styles are native radios sharing one name inside a fieldset, each in its styled label (the input covers the card, invisible; focus ring through `:has(:focus-visible)`). Tab enters once, arrows move focus and choice (seen in Chromium). Test "the new-song styles are one group of native radios".
- **Space bar (extra item), corrected by the orchestrator.** Space plays or stops everywhere except in a typing target, a dialog or menu, and a control (button, select, textarea, summary, any input but hidden, a link with href, contenteditable, or the roles button, link, tab, checkbox, switch, radio, menuitem*, option, slider, spinbutton, combobox, textbox, searchbox, treeitem, grid, gridcell, listbox, radiogroup, tablist, scrollbar) that focus reached BY KEYBOARD. A control focused by a click or a tap lets Space play. How focus arrived is recorded at `focusin` (capture, window): it matched `:focus-visible` then (guarded: an unknown selector reads false) and it was not on or around the target of a pointer press or release less than 100 ms earlier (`focusCameByKeyboard`); a `pointerdown` or `pointerup` forgets it, and so does focus leaving to the page. Why not at the keydown: in Chromium any key press makes the focused element match `:focus-visible` before keydown handlers run (observed: a clicked mute button read true at the Space keydown). Why the pointer window: a view that focuses itself in script from its pointerdown (the step grid) inherits `:focus-visible` from the element focused before, which an earlier key press made visible. When Space plays, its keyup is prevented too: in Chromium's mobile mode preventing the keydown did not stop a tapped button from pressing itself on keyup. Tests `tests/app/shortcuts.test.ts` (both branches as pure functions with the facts passed in); browser `shots/t14r2-space.mjs`.

- **Placeholders (extra item).** `src/app/placeholders.tsx` and `placeholders.css` deleted (nothing imported them). `wiring.ts`'s header comment still says every slot holds its placeholder; it is the orchestrator's file and was left alone.
- **Drawer height (extra item).** The wide layout's drawer row is `minmax(300px, 42%)` (was 260px, 34%), tall `minmax(300px, 64%)` (was 58%): at 1440x900 the analog synth's first row of knobs and their labels are now whole, and the piano roll still shows two octaves.
- Browser checks: `shots/t14r2-check.mjs` (a copy of `t14-check.mjs`; its placeholder checks, written against the placeholders, now check that each slot holds its real view) plus `shots/t14r2-extra.mjs`: 152 checks, all passed. `t14-fail.mjs` passed; `t14-prod.mjs` against a build in `shots/dist-t14r2` served on 5264 printed PROD OK.

## For T20 (2026-12-04): mounting the tour

- `TopBar.tsx`: `SongCommand` gains `'tour'`; the song menu gains "Take the tour" after Help (both layouts).
- `Shell.tsx`: `showView` split into `revealView` (the view, drawer tab and dock, without moving focus), which the tour calls for each step, and `showView` (that plus focus), unchanged in behaviour. `finishStart` offers the tour once through `shouldOffer` and `storage.setPref('tourOffered', true)`, never when a share link opened the song (T20's decision log). `<TourOffer>` and `<Tour>` are mounted beside the Start overlay, outside the inert studio root; "Not now" returns focus to Play. `npm run check:task -- T14` passed after the change.

## Visitor QA fixes (2026-12-04)

- **Tall drawer covered by the editor (major).** At 1440x900 the tall drawer took 64%, the editor row was 290 px, and the piano roll (which needs 366 px for its keys and velocity lane) drew its velocity lane over the drawer's tab strip, where its canvas took the clicks. `Shell.css`: the tall row is now `max(52%, min(64%, 100% - 366px - gap))` (with a 300 px floor), so at 1440x900 the editor keeps 366 px and the drawer still grows from about 344 to 450 px; and `.sh-editor` gets `overflow: auto`, so wherever the editor is shorter than its view (1280x720, either height) the view scrolls inside its pane instead of painting over the drawer. 366 px is a measurement of T15's roll, kept in `--sh-editor-min`; if the roll grows, it scrolls rather than overlaps. Checked by `shots/fix-shell/drawer.mjs` at 1440x900 and 1280x720, both heights, roll and drum grid: no drawer tab or button is covered at its centre, and the Mixer tab and "Make the drawer shorter" take mouse clicks.
- **Start screen cut off on a phone held sideways (minor).** At 844x390 the card was centred by the overlay's flex alignment, which pushes a card taller than the window up past the top, out of reach of `overflow: auto`. `Start.css`: the card is centred by `margin: auto` (which falls to zero when it does not fit), and its lift above the middle moved from the card's `margin-bottom: 14vh` to the overlay's bottom padding, so desktop placement is unchanged (logo top 121 px at 1440x900, as before). Checked by `shots/fix-shell/start.mjs` at 844x390, 390x844, 1440x900 and 1280x720.
- **Undo out of reach on a phone (minor).** The narrow top bar now has an Undo icon button (44 px on touch, disabled when there is nothing to undo) between tempo and the song menu; the menu keeps its Undo too. At 390 px the bar is play, position, tempo, Undo, menu with nothing overlapping and no sideways overflow (also at 360 px). Chosen over an action on the composer's toast, which is not the shell's. Checked by `shots/fix-shell/undo.mjs`: after Write this part, one tap on the bar's Undo restores the song.
- All three, and T20's tour fix, checked again on a production build in `shots/fix-shell/dist` served under `/afterglow/` on 5265 (`shots/fix-shell/prod.mjs`): every probe passed. `npm run check:task -- T14` passed.
- 2026-12-04 (orchestrator). The regression QA pass measured the phone's tempo steps at 39x42 px after the
  top bar gained Undo; `TopBar.css` gives them `min-width: 40px` in the narrow layout.

## Visitor QA fixes (2026-12-04, second pass)

Decision log:
- 2026-12-04 Skip links (QA finding 11: about 55 Tab presses reached the editor). Two links, "Skip to the editor" and "Skip to the sound", first in the studio's tab order (before the top bar), visually hidden until focused, then shown top left above the top bar (40 px tall). Wide: Enter brings the view forward (`revealView`, so "the sound" also selects the drawer's Sound tab) and focuses the region, the editor pane (`data-pane="clip"`, named "Notes") or the drawer ("Sound, mixer and effects"); the next Tab enters it (the editor's first control, or the drawer's Sound tab). Phone: Enter switches the bottom tab to Notes or Sound and focuses that view's tab panel (`tabIndex={-1}`, named by its tab). The region, not a control inside it, because the views are other builders' and the shell never reaches inside them. The tab order is otherwise unchanged. Space: the links are links, so a link reached by keyboard keeps Space (it does nothing), as `src/app/shortcuts.ts` says; a focused region is not a control, so Space there plays.
- 2026-12-04 Known limit: after Start, focus is put on Play (unchanged), which comes after the skip links, so a keyboard visitor reaches them with Shift+Tab from Play, or with Tab from a fresh document position. Not changed: focusing a skip link at start would take Space from Play.
- 2026-12-04 (orchestrator's request) `.sh-dock__body` has `width: 100%`: in Firefox, when `max-height` clamps the 16:9 box, the auto width shrinks to keep the ratio (320x180 at 1440x900 instead of 621x180); the orchestrator measured 622x180 in Firefox with it and Chromium unchanged at 621x180. Not re-measured here in Firefox.
- Checked by `shots/fix-final/probe.mjs` (Chromium, 1440x900 and 960x720 mouse, 390x844 touch): the first Tab from the document start lands on "Skip to the editor", the second on "Skip to the sound"; Enter on each lands on the editor pane or drawer (wide) or the Notes or Sound panel with that tab shown (phone). Screenshots `shots/fix-final/*-skip*.png`. `npm run check:task -- T14` passed.
