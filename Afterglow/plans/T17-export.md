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
updated: 2026-12-03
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
