# Visitor QA pass, 2026-12-04

An Opus subagent that had built none of the views used the production build of commit `ac8978c`, served under
`/afterglow/`, from 04:58 to 05:18 Pacific: Chromium at 1440x900 with a mouse, 390x844 with touch, and briefly
844x390. It acted only through visible controls, read state through the page's test hook, and wrote nothing but
scratch files. No console error or warning appeared in any run. Its findings, most severe first, with what was done
about each (the "Done" column is the orchestrator's):

| # | Severity | Finding | Done |
|---|---|---|---|
| 1 | Major, desktop | "Make the drawer taller" lets the piano roll overflow onto the drawer's tab strip, and the roll's canvas then takes the clicks meant for the drawer's buttons | Fixed (shell): the editor keeps the height it needs and scrolls inside its pane |
| 2 | Major, desktop | The drum grid shows bars 1-2 of an 8-bar clip and does not follow the playhead; its page buttons sit below the grid's visible area | Fixed (editors): the grid follows the playhead page by page; the page bar is above the lanes |
| 3 | Minor, phone | After "Write this part" the message promises Undo, which is two taps away in the menu | Fixed (shell): an Undo button in the phone's top bar |
| 4 | Minor, desktop | A drag from the middle of a short note resizes it instead of moving it; a move onto an identical note leaves two stacked | Fixed (editors): no resize grip inside a note under 14 px; a drop on an identical note replaces it |
| 5 | Minor | Shortening a clip deletes the notes past its new end without saying so (undo restores them) | Fixed (editors): a toast says how many notes were removed and that undo brings them back |
| 6 | Minor, phone landscape | The start screen's top is cut off and cannot be scrolled to | Fixed (shell): the start card is centred with auto margins and scrolls to its top |
| 7 | Polish | Chord and key names use sharps only, even in flat keys (A# for Bb) | Not fixed: the note names are in the frozen contracts; recorded as a limit in the README |
| 8 | Polish | The "Write this part" panel shows the style's bass-specific description on every track | Fixed (composer buttons): one sentence for what will be written for this role and style |
| 9 | Polish, desktop | The mixer's master strip is clipped at the right edge | Fixed (panels): the master strip is pinned; only the track strips scroll |
| 10 | Polish | With key lock off the piano roll labels only the C and root rows | Fixed (editors): every row at least 12 px tall is named |
| 11 | Polish, keyboard | About 55 Tab presses reach the editor (four stops per track header, no skip link); some number inputs report no outline | Fixed in part: skip links to the editor and the sound panel come first in the tab order; the outlines were not checked |
| 12 | Polish | Removing a track or section takes effect at once, with undo but no confirmation | Not fixed: undo is the studio's answer throughout |

Also checked and found working: the start screen and share-link start; play, stop, loop and section switching;
all six demos listed and one played; a new song and its undo; the drum grid by pointer and keyboard; the piano roll's
draw, move, delete and key lock; Write and Vary on four roles; knobs by drag, arrows, Home and double-click; presets
and the engine change with its question; mute, solo and faders; tempo and title; sections and tracks added, renamed,
moved and removed; WAV, link, song file, video and picture exports; play mode; the library with undoable delete;
the export dialog's focus trap and the help dialog; every phone tab with no overflow and no control under 40 px.

Not covered by the pass: mouse drags on faders and pan, effect knobs and rack presets, a whole-song WAV or video,
track reordering, the arpeggiator, two-finger gestures, reduced motion, listening, and any browser but Chromium.

## Second pass, on the fixed build

A second Opus subagent, also not a builder of the views, tested commit `e41d4e7` from 05:37 to 05:51 at 1440x900,
1280x720, 390x844 and 844x390, focused on what had changed: the shell and tour, the drum grid's paging, the piano
roll, the composer panel, the mixer, the scene tab, the fourth scene and new songs in all five styles, then the first
pass's main path again. No console error, warning or page error in eight runs. No blocker, major or minor finding.
Three polish findings:

| Finding | Done |
|---|---|
| On a phone the tempo buttons measured 39x42 px, under the 40 px rule, once the top bar gained Undo | Fixed: 44x42 px at 390 and 360 px wide |
| On a phone the toast after "Write it" covers the drum grid's last lane until it fades | Fixed: a narrower toast just above the tab bar |
| On a desktop the toast after shortening a clip covers the scene dock's buttons for a moment | Fixed: toasts sit bottom left over the dock's picture, clear of its buttons |

Not covered by the second pass: the note grips and drop-to-replace (covered by the editors' builder's own browser
check), Space in the composer panel reached by keyboard, the tour staying away after a reload (tested in Node),
video, picture and library exports, and listening.

