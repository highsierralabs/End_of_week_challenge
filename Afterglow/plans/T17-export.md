---
id: T17
title: Scene view, play mode, export and share
status: done
owner: Opus
owns:
  - src/ui/export/
  - src/ui/scene/
  - tests/ui/export/
  - tests/ui/scene/
  - dev/scene.html
  - dev/scene.tsx
depends: [T00, T07, T08, T10, T11]
updated: 2026-12-04
---

# T17 Scene view, play mode, export and share

## Goal

The picture and the take-away (architecture §8). Components, each taking `{ app }` where `app`
is `{ store: Store; host: AudioHost }` (`src/app/app.ts`, written by T14 in parallel: import the
type only; build your dev page with your own store and the real host from `src/audio`):

- `SceneDock`: the visualizer, small, in a corner of the studio.
- `SceneView`: the visualizer large, with its controls (the phone's Scene tab, or the dock expanded).
- `PlayMode` (`{ app, open, onClose }`): the scene full screen with the song's title, for watching and for showing someone.
- `ExportDialog` (`{ app, open, onClose }`): WAV, link, video, song file.

## Approach

- One stage per visible canvas from `createStage(canvas, () => host.vizFrame())` (`src/viz`);
  never two stages animating at once (the dock pauses while the scene view or play mode is open
  and while its tab is hidden). Scene and palette come from `song.viz` and are changed with
  `setViz` (so they are saved, shared and undone like anything else). Before the audio starts
  the scenes still idle (the host returns a quiet frame; if `host.vizFrame()` cannot be called
  before `start`, use `createFakeFrames` only in the dev page and show the idle frame the host
  gives in the app).
- `SceneView` controls: scene (`Segmented` or a row of small live or still thumbnails), palette
  (swatches from `PALETTES`), "Play mode", "Take a picture" (stage `snapshot()` to a PNG
  download), "Record video".
- `PlayMode`: the Fullscreen API where allowed, a fixed full-window layer otherwise; the title,
  the section name and a thin progress line that fade away after a moment and return on pointer
  move; play/stop, next scene, close; Escape and the back gesture close it; keeps the screen
  awake with the Wake Lock API where available; respects reduced motion (the stage does).
- `ExportDialog`, four parts, each a card with one clear action and honest progress:
  - **Sound**: "Download WAV" for the whole song (or the selected section, looped a chosen number
    of times). Calls `host.renderWav`, shows a progress bar and the elapsed time, can be
    cancelled, then saves with `saveBlob` under a file name made from the song title. Says the
    format: 48 kHz, 16-bit stereo, and the length.
  - **Link**: "Copy link" builds `shareUrl(song, location.origin + location.pathname)`, copies it
    (Clipboard API with a selectable text field as fallback), shows its length, and uses the Web
    Share API when present. Says plainly that the whole song is inside the link and nothing is
    uploaded.
  - **Video**: choose the scene, a size (720p or 1080p; square and vertical 9:16 as options),
    and the range (whole song, or the current section looped). It mounts a hidden or preview
    canvas of that exact size with its own stage, starts the song from the top with `once`
    (through the host: `stop`, `play(0, 0)`; extend only through `src/audio` exports), records
    with `recordVideo({ canvas, audio: host.outputStream() })`, shows the time recorded and a
    stop button, stops at the song's end (the engine's position stops advancing and the host
    reports not playing) plus a 2 s tail, and saves the file with the right extension for the
    MIME type. Recording is real time: say so, and say how long it will take. If
    `canRecordVideo()` is false, explain and offer the WAV. A small title card (song title,
    "made with Afterglow") is drawn into the first seconds by a 2D overlay canvas composited
    onto the recorded canvas, or left out if that cannot be done cleanly: decide and record why.
  - **File**: "Save song file" (`songToFile`, `.afterglow.json`) and "Open song file" (a file
    input, `songFromFile`, then `store.load`), with a clear message when a file is not a song.
- Pure helpers in their own files: file names from titles (safe characters, length cap), time
  and size formatting, video size presets, the recording state machine.

## Interfaces

`src/ui/scene/index.ts` exports `SceneDock`, `SceneView`, `PlayMode`. `src/ui/export/index.ts`
exports `ExportDialog`.

## Checks

- `tests/ui/export/`, `tests/ui/scene/` (Node): the pure helpers and the recording state machine.
- In GPU Chromium by a script of your own in `shots/` (dev server on port 5248, page `dev/scene.html` with a real host and a small song; launch flags as in `plans/T11-visualizer.md`'s checks and `--autoplay-policy=no-user-gesture-required`; `acceptDownloads: true`), at 1440x900 and 390x844 with touch: the dock and the scene view draw and react when the song plays (pixels change with the beat) and only one stage animates at a time; changing scene and palette updates `song.viz` and is undoable; play mode opens, shows the title, closes with Escape; the WAV downloads, is a valid 48 kHz 16-bit stereo file of the right length and is not silent; the copied link, opened in a new page of the same dev page or decoded with `readShareFromHash`, gives back an equal song; a video of a short song (make one of 8 bars for the test) records to its end, downloads, and loads in a `<video>` element with picture and sound and the expected duration within 1 s; a song file saves and opens; a text file that is not a song is refused with a message; no console errors.
- Screenshots of the dialog and the scene view at both sizes, looked at and improved at least twice.

`npm run check:task -- T17` passes.

## Progress

- [x] helpers and tests
- [x] scene dock and view
- [x] play mode
- [x] export: WAV, link, file
- [x] export: video
- [x] browser checks at both sizes; screenshots reviewed twice

## Decision log

- 2026-12-03 The views take `{ app: AppLike }` (`src/ui/scene/app.ts`: `{ store: Store; host: AudioHost }`), not the shell's `App` type, so nothing here imports `src/app` (orchestrator's correction). The shell's App fits structurally.
- 2026-12-03 One stage at a time is decided by an arbiter (`src/ui/scene/arbiter.ts`, pure, tested): every stage holds a claim ranked dock < view < play < record; the highest-ranked visible claim animates (newest wins a tie) and the rest hold their last frame. Visibility comes from an IntersectionObserver on each canvas, so a dock in a hidden tab or a collapsed panel stops by itself. The arbiter turns the old stage off before the new one on.
- 2026-12-03 The dock and the scene view are self-sufficient: without `onOpen` / `onPlayMode` / `onRecord` they open their own scene view (in a Dialog), play mode and export dialog. The shell may pass the callbacks to use its own single instances instead.
- 2026-12-03 Scene and palette changes go through `store.edit` with `setViz` (labels "Change scene", "Change scene colours"); one click is one undo step. A song whose `viz.scene` this build lacks shows the first scene (`resolveScene`), as the stage does.
- 2026-12-03 Palette swatches draw the palettes' own colours (from `PALETTES`, passed as custom properties); they are the visualizer's data, not theme colours, so a swatch shows what the scene will look like. Everything else uses tokens.
- 2026-12-03 Play mode's play button plays the whole song from the top (`host.play(0)`), since play mode shows the song's title and a progress line over the whole song; stop goes through the store. The progress line and time are written to the DOM from one animation-frame loop, never through signals.
- 2026-12-03 Play mode goes full screen with the Fullscreen API where allowed (it was, in headless Chromium) and is a fixed layer otherwise; leaving full screen by the browser's own Escape closes play mode, because that key never reaches the page. The back gesture works through one `history.pushState` entry, taken off again on any other close. A screen wake lock is held while open and taken again when the tab returns. The page behind is made inert, as the kit Dialog does.
- 2026-12-03 Video frames are composed on a 2D canvas: each animation frame the recording's own stage (on a hidden canvas laid out at exactly the video size, `pixelRatio: 1`, `maxPixels: W*H`, checked against `stage.width/height`) draws the scene, the frame is copied with `drawImage` in the same task (the only time a WebGL buffer without `preserveDrawingBuffer` is readable), and the title card is drawn on top. The recorder captures the 2D canvas, which is also the live preview in the dialog, so the title card was possible cleanly and is in (first 4 s, fades in and out, fonts and colours read from the theme tokens).
- 2026-12-03 Picture and sound sync: the host applies engine frames to the VizFrame at the audible time (speaker time), which is 52 ms behind what the engine renders (measured: `currentTime` minus the `getOutputTimestamp` audible time). Recording `host.outputStream()` directly gave video whose picture lagged its sound by 60 ms (cross-correlation of frame brightness rises against sound onsets, three windows, all 60 ms). The recorder now takes the master through a DelayNode set to that measured lag (`outputLag`, from `host.node` into a MediaStreamDestination of our own); after it the lag measured +15 ms or -15 ms, within half a frame at 30 fps.
- 2026-12-03 A recording owns the transport: it stops and panics whatever plays, sets the loop (none for the whole song, the section for a looped range), waits three frames so the first video frame is a picture, starts the recorder, then plays (`once` for the whole song). The end is `onEnded` (whole song) or the audio clock passing the range's length (a looped section, then `stop`), with a 2 s tail; a clock check at length + 3 s is the safety net. Afterwards the studio's loop setting is restored.
- 2026-12-03 Video is 30 fps at 6 to 10 Mbps by size (720p, 1080p, square 1080x1080, vertical 1080x1920); Chromium recorded WebM (VP9 and Opus) here. The file extension comes from the recorder's MIME type.
- 2026-12-03 WebM Duration is patched in (`src/ui/export/webm.ts`, a small EBML reader and writer, tested): the Duration element is added to the Segment Info in the file's TimecodeScale and Info's size is rewritten (grown from one to eight bytes when needed); a known Segment size is rewritten; a file with a SeekHead before its first Cluster, or anything unexpected, is left as it was. Only the first 64 KB is read and rewritten. The value is the wall-clock time between recorder start and stop. The recorded files then report 18.01 s on load, without seeking.
- 2026-12-03 Closing the export dialog cancels a video recording (it plays aloud and holds the transport) and says so in a toast, but a WAV render goes on and is saved with a toast: the jobs live in `ExportDialog`, not in the Dialog box. A recording that has reached "saving" is allowed to finish.
- 2026-12-03 When the pressed button is replaced by the work it started (Download becomes Cancel, Record becomes Stop and save), focus would fall to the page and Escape would stop reaching the kit Dialog; `useKeepFocus` puts focus on the card's first button after each phase change.
- 2026-12-03 Opening a song file uses `store.load(song, { keepHistory: true })`, so it is one undoable step; files over 4 MB are refused unread.
- 2026-12-03 The link card says the length in characters and warns about links over 2000 characters; copying falls back to selecting the field with a sentence saying how to copy by hand; Share appears only where `navigator.share` exists.
- 2026-12-03 Browser checks: `shots/t17/check.mjs` (58 checks at both sizes), `shots/t17/extra.mjs` (touch sizes and names, the dock's own dialogs, looped ranges, cancel, stop early, close during recording), `shots/t17/sync.mjs` (picture to sound lag), `shots/t17/look.mjs` and `shots/t17/frame.mjs` (screenshots and video frames). Untracked scratch; dev server on 5248.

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

1. **B15** Play mode's "play from the start" inherits the studio's section loop and never
   leaves the first section: suspend the loop while play mode has the transport, and restore it.
2. **A17 and B4** After another song is opened, Copy link and Share still offer the previous
   song's link while the new one is made: tie each link to the song it encodes.
3. **A20 and B13** A recorder error or a failed audio host leaves the card saying "Recording":
   end the job, release everything and say what happened. The audio host is being revised at the
   same time (plans/T07-audio-host.md, Revision 2: recorder failures, fault restart); do these
   two last, against the host as it then is, and say in your report which host behaviour you
   relied on.
4. **A5 and B6** A song file can be opened while a video is recording, changing the music
   under it: no import while video has the transport.
5. **A25 and B10** Cancelling during the warm-up leaves the stage claimed, and its late cleanup
   can change the next recording's range: register the cleanup before the warm-up and run it once.
6. **B9** A slower file read can undo a newer choice of file.
7. **A2 and B2** The studio can save a song file it then refuses to open (over 4,000,000 bytes):
   one size policy for both.
8. **B16** A WAV that fails after the dialog was closed fails silently. **B20** A finished
   video loses its warning that the picture froze while the tab was hidden.
9. **B21** The WebM length patch can invalidate a seek table that precedes the first cluster
   (a made-up header; no browser was seen to write one): leave such a file untouched.

Deferred by the orchestrator, not to be attempted here: **B7** (a looped-section video can
include the next pass's downbeat). It needs the engine to play a section a set number of times
and then end, a contract addition that waits for the engine and host revisions to land. Say so
in the video card's text if the looped range is offered meanwhile.

Progress:

- [x] B15, A17 and B4
- [x] A5 and B6, A25 and B10, B9
- [x] A2 and B2, B16, B20, B21
- [x] A20 and B13, against the revised host
- [x] the first version's browser checks (the scripts in `shots/t17/`) still pass at both sizes

Decision log (Revision 2):

Every finding of this plan was fixed; none declined. Each demonstration is in `tests/ui/export/` or
`tests/ui/scene/` under its reviewer's title with "(review <id>)" added, its assertion as written;
a finding by reading got a test of its steps on the real handlers and a check in the browser
(`shots/t17/rev2.mjs`, 16 checks at each size).

- 2026-12-03 B15 fixed (`tests/ui/scene/transport.test.ts`: "play from the start advances beyond a previously looped first section (review B15)"). New `src/ui/scene/transport.ts`: `playWholeSong` lifts the loop (`setLoop(null)`) before `play(0, 0)`; `restoreStudioLoop` gives the store's setting back (moved here from jobs.ts, which uses it too). Play mode restores it when it closes, only if its own Play took the transport. The reviewer's demonstration drives the engine with the old messages (loop 0, then play), so it cannot pass from the view; the moved test replays the messages play mode now sends, through a host stand-in that maps `setLoop` and `play` one to one to the engine's `loop` and `play` messages as the audio host does, against the real engine, with the same assertion. Browser: with the studio's loop on the Intro, play mode was in section 1 at 9.5 s (Intro is 8 s), and after closing it studio play was still in section 0 at 9.5 s.
- 2026-12-03 A17 and B4 fixed (`tests/ui/export/cards.test.ts`: "copy during re-encoding never shares the previous song (review B4)", "a link copied right after opening another song is that song's, or nothing (review A17)"). A ready link holds the Song object it encodes; `linkFor(link, song)` gives the URL only while that very object is current. Copy, Share, the length and the field use it at render, and Copy and Share check `store.song.peek()` again at the press, since a render can be older than the song. Browser: a Copy pressed by script in the same task as `store.load` found the button still enabled (no re-render yet) and copied nothing; pressed normally after opening a file, the link decoded to the new song.
- 2026-12-03 A5 and B6 fixed ("no song file is opened while a video records, even one chosen before it began (review A5, B6)"). `FileCard` takes the dialog's video job (`video`, only its `state` signal, so the card does not load jobs.ts): while it is busy, Open and the picker are disabled with a note saying why, and a read that finishes after a recording began is refused with a message.
- 2026-12-03 A25 and B10 fixed (`tests/ui/export/jobs.test.ts`: "cancel during preparation releases the recording stage without another frame (review A25)", "a cancelled preparation cannot reset the next recording loop (review B10)"). The job's cancel handle is installed synchronously when the job starts and runs the cleanup list at once; the three-frame warm-up registers its own cleanup, so a cancel ends the wait without more frames, and the studio's loop is back before a retry can start.
- 2026-12-03 B9 fixed ("the most recent file choice wins even when the earlier read finishes last (review B9)"). Each file choice takes a number; a read applies, or speaks, only if no newer choice was made and the card is still mounted (unmount bumps the number). No await was added before the read, so a fast read still loads within one microtask.
- 2026-12-03 A2 and B2 fixed ("the file card reopens its own legal dense song (review B2)", "the file picker reopens a legal exported song (review A2)"). One limit for saving and opening, `SONG_FILE_MAX_BYTES` (32,000,000) in format.ts: saving measures the Blob and refuses over it with a message; opening refuses over it unread. 32 MB because clips per track are not bounded, so no file size follows from the song contract; the reviewers' largest legal songs were 5.8 and 5.9 MB, pretty-printed by `songToFile` (indent 2). The save status now reports the Blob's bytes, not the string's characters.
- 2026-12-03 B16 fixed ("a failed background WAV announces the error outside the card (review B16)"). A failed render toasts "The WAV could not be made: <reason>" (tone danger), like a finished one; a cancel does not.
- 2026-12-03 B20 fixed ("a saved recording keeps the warning that its picture froze (review B20)"). `hiddenWarning` is cleared when the next recording starts (and by `reset`), not by the cleanup, so the done card keeps it.
- 2026-12-03 B21 fixed (`tests/ui/export/webm.test.ts`: "a pre-cluster seek table prevents duration insertion after Info (review B21)"). `locate` now reads every top-level element from the Segment's start to the first Cluster before anything is written: a SeekHead or Cues anywhere there, an element of unknown size, or a head ending before the first Cluster leaves the file exactly as recorded. `webmDurationMs` still reads a head without a Cluster. Chromium's own files are still patched: 18.01 s in the header on load (check.mjs, both sizes).
- 2026-12-03 A20 and B13 fixed ("encoder failure reaches the recording card immediately (review A20)", "an audio host fault ends the recording with an error (review B13)"), against src/audio as it stood with plans/T07-audio-host.md `done` (Revision 2). Relied on: `recordVideo`'s optional `onError` (called once while recording; `stop()` rejects with the same error), and `host.onState` firing when `state` changes, with `state` 'failed' and `error` set after a worklet fault (the context closed). The job's `abort` ends at once: stops the transport and the recorder, runs the cleanup, drops the preview and fails with "<reason>. Nothing was saved."; it subscribes to `onState` from the moment the host runs (warm-up included) and aborts when `state` is anything but 'running', so a contextState notice alone does not end it. `host.onState?.()` is called optionally so a host stand-in without it (the reviewers' rigs) still records. Browser: a simulated encoder error (an `error` event on the MediaRecorder 2 s in) and a real worklet fault (a malformed song posted to the node) each ended the recording with the message, no download, the transport stopped and the view animating again.
- 2026-12-03 B7 not attempted (deferred by the orchestrator). The looped range stays on offer; the video card says under it: "A looped section is cut by the clock, so the end of the video may catch the first beat of the next time through."
- 2026-12-03 The recorded sound is now `host.alignedOutputStream()` (the host's master output through its measured output delay), replacing this plan's own DelayNode from `host.node` (orchestrator's direction: one implementation, in the host). The host owns the stream and the recorder never stops its track, so nothing is disposed per recording. A host without it falls back to `outputStream()`.
- 2026-12-03 Picture-to-sound offset measured both ways (positive: the picture is late; 30 fps, so one frame is 33 ms). In the browser (`dev/scene.tsx` syncCheck: `decodeAudioData` and `<video>` seeks, brightness rises against sound onsets, three windows) and on the files' own timestamps (`shots/t17/sync-ffmpeg.mjs`: the timestamp handling of `shots/t07r2-align-ffmpeg.mjs`, audio padded onto the timeline with `aresample=async=1:first_pts=0`, frames at their pts, the same cross-correlation; the T07 script itself found 0 white flashes in a scene video, so its flash pairing does not apply here). This plan's own delay: 720p +5 / -15 ms, vertical -15 / -40 ms (browser / timestamps). `alignedOutputStream()`: 720p +15 / -10 ms and a second take -15 / -30 ms, vertical -15 / -30 to -35 ms. The files' audio tracks start 30 to 39 ms in, which the browser method ignores; the two methods differ by 15 to 25 ms, every reading lies within 40 ms of zero and inside the orchestrator's bounds (45 ms sound-first to 125 ms picture-first), so the host's stream stays and no constant was tuned. The earlier "52 ms" lag and "+-15 ms after the fix" (first version, above) were browser-method numbers. Other agents' slow tests were running on the machine during these takes.

- 2026-12-04 The scene view's controls sit in a panel at every width (padding `--sp-4`, `--rule` border, `--r-3`, `--s1`), not only in the wide container layout, because on a 390 px phone the Scene and Colours labels and the palette name touched the screen's left edge (QA, `shots/t20/phone-step6.png`). That matches the kit panels' inner padding the other phone views have. Checked in Chromium at 390x844 (`shots/fix-polish/probe.mjs`): labels and palette name 17 px from the left, no sideways page scroll.
