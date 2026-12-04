# Backlog

What would make Afterglow better, kept current by the orchestrator through the run. The top item
that fits what is left of the allowance is taken next, given a plan (or a revision section in the
plan that owns its paths), and moved out of "Next".

Updated 2026-12-03 20:52. The first version (T00 to T18) is committed and passes its check, build and
smoke test on a clean export of the committed tree.

## In flight

| Work | Plan | Builder |
|---|---|---|
| Drum machine rendered by block: the last large source of garbage in the audio thread | T04 rev 2 | Opus |
| The composer in the studio: write this part, vary this part | T19 | Opus |
| A deeper composer: arrangement, drums, bass, lead | T09 rev 2 | Codex Astra |
| Engine: the independent review's findings (pump envelope, recompile on every edit, swing and tempo edits, play once, and more) | T06 rev 2 | Opus |
| Audio host: the review's findings (recorder failures, fault restart, message ordering, visual timing) | T07 rev 2 | Opus |
| FM synth: allocation per note event; timing and heap tests moved to the slow suite | T03 rev 3 | Codex Astra |
| View layer: the findings of two independent reviews (`docs/reviews/ui-review-*`), 47 in all, eight made by both | T08, T10, T14, T15, T16, T17 rev 2 | Opus, and Codex Astra for the state layer |

## Next, in order

1. **Drum machine rendered by block** (T04 rev 2), as soon as the core's block methods are in:
   92 kB of garbage per audio block when playing.
2. **Visitor QA in a real browser**, on a built copy on its own port, at desktop and phone size,
   by an agent that did not build the views: every menu, dialog and gesture with the six demos,
   with a list of what a first-time visitor trips over. Then its fixes.
3. **A looped-section video that ends cleanly** (review finding B7): the recording polls to
   stop an endless section loop and can catch the next pass's downbeat. Needs the engine to
   play a section a set number of times and then end: a contract addition (`play` with a loop
   count) for after the engine and host revisions have landed. Whole-song video is unaffected.
4. **Find what the assembled studio still allocates.** Measured 2026-12-03 21:13, each in its
   own process: about 9,000 B per audio block with everything playing, 543 B with the drum
   machine silenced. The drums' block rendering (in flight) should remove the first; the 543
   is unexplained: the synths, FM and rack measured alone add up to about 10 B per block at
   this song's density. Profile the engine with the real instruments (V8's sampling heap
   profiler found the synth's and FM's) once the drums are done, then set thresholds.
   **Re-measure the whole studio** after the block-rendering revisions (`npm run test:slow`):
   cost by part and garbage per block, and add thresholds to the integration tests once the
   numbers have settled. Then decide whether a phone needs an economy mode (fewer voices, a
   lighter reverb) on top.
5. **The composer in the studio**: "write this part again" and "vary" in the clip editor's
   toolbar (it has a slot for it). The operator chose this in the second round of questions and
   the architecture promises it; a reviewer flagged its absence (finding A24). The new-song
   dialog already offers the styles (seen in the source by a reviewer; not yet by the
   orchestrator in a browser).
6. **A deeper composer**: it is the thinnest part of the build (about 670 lines), and the demo
   builder had to hand-arrange an intro or a break in every demo because the sketches' section
   assignments varied little. More pattern families, fills, and section-to-section development.
7. **A guided tour** of the studio for a first visit.
8. **Mastering**: the demos' whole-song level is about 18 dB under their peaks, much more
   dynamic than music of this kind is usually mastered. Try more glue and tape drive in the rack
   presets and compare by measurement (crest factor, gain reduction).
9. **A validation page**: what the instruments and the engine were measured to do (tuning,
   aliasing, filter response, timing to the sample, cost), from the tests' own numbers.
10. **More scenes** for the visualizer, and more presets and demo songs.
11. **Loading**: with the demos and the composer in it the main script is 532 kB (172 kB
    gzipped) and the build warns about it. Load the composer and all demos but the first on
    demand, and measure the time to the start button on a throttled connection.
12. **README, pictures and the lead clip**; third-party notices; the build cost. Last.

## Small defects and polish, by the plan that owns the path

Reported by builders about each other's paths, or seen by the orchestrator. Since 2026-12-03 21:00
the kit, shell and state items below are part of those plans' second revisions, with the
reviews' findings; the others are not yet assigned.

- **Kit (T10).** `Dialog`: Escape is handled only on the dialog box, so when the focused button
  inside is removed (replaced by a progress bar), focus falls to the page and Escape stops
  closing the dialog; the export cards work around it. `Knob`/`Fader`: `aria-valuenow` carries
  15 decimals (52.123288042056075); round it. The mouse wheel turns a knob under the pointer, which
  will catch scrolling on long panels. `Pad` has no `tabIndex` prop, so the song grid could not
  use it.
- **Shell (T14).** The space bar plays or stops even when a button has focus, where a keyboard
  user expects it to press the button: revisit. `src/app/placeholders.tsx` is no longer used.
  The dock opens its own play mode and export dialog beside the shell's: pass the dock the
  shell's (`onPlayMode`, `onRecord`) so there is one of each. At 900 px tall the sound drawer
  shows only the top of its knobs until expanded.
- **State (T08).** `toggleStep` matches only a note exactly on a step, so it cannot clear one
  that starts between steps; `moveNotes`, `resizeNotes` and `setNoteVelocity` take indices that
  the store's re-sort invalidates (the editors use `setClipNotes` instead). No `duplicateTrack`
  (the song view composes one).
- **Contracts (T00).** Note names are sharps only, so the key of B flat mixolydian shows as
  "A# mixolydian"; give keys their usual spelling.
- **Core (T01).** The ladder's own drive is a plain tanh on the full-band input and aliases on
  bright notes (the subtractive synth does its own drive; nobody else uses it).
- **Drums (T04).** `room.size` moved while the room rings shifts the comb delays at once (a
  short glitch).

- **Audio host (T07).** After an engine fault the visitor is shown the raw exception ("The sound
  engine stopped: TypeError: song.tracks.slice is not a function"): say it in plain words and
  keep the detail for the console.
- **State (T08), song files.** `songToFile` writes indented JSON, which makes a song file
  several times larger than it need be.

## Cannot be verified here

- **By ear.** Nobody building this has heard it. The instruments, presets, mixes and songs were
  designed from knowledge of how such sounds are made and judged by measurement and by reading
  notes. Whether the songs are good to listen to is the operator's to say.
- **On a phone.** Everything ran in Chromium on a desktop, with phone-sized viewports and touch
  events. Cost and garbage figures say a real phone would struggle with the busiest songs today.
- **In Safari or Firefox.** Not run. The MP4 recording path and the screen wake lock were never
  exercised: Chromium records WebM.
