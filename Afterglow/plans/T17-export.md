---
id: T17
title: Scene view, play mode, export and share
status: planned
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

- [ ] helpers and tests
- [ ] scene dock and view
- [ ] play mode
- [ ] export: WAV, link, file
- [ ] export: video
- [ ] browser checks at both sizes; screenshots reviewed twice

## Decision log
