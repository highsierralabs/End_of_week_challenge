---
id: T07
title: Audio host: worklet, analyser, WAV, export worker, recorder
status: planned
owner: Opus
owns:
  - src/audio/
  - tests/audio/
  - dev/audio.html
  - dev/audio.ts
depends: [T00, T06]
updated: 2026-12-03
---

# T07 Audio host

## Goal

The main-thread owner of the engine (`AudioHostApi` in `src/contracts/engine.ts`, architecture
§4 and §8): it creates the `AudioContext`, loads the engine into an `AudioWorklet`, carries
messages both ways, builds the `VizFrame` the visualizer reads, renders WAV files in a worker
and records video. It is where the pure engine meets the browser, so it is where the browser's
quirks are handled: autoplay rules, a suspended or interrupted context, a tab that was hidden.

## Approach

- `worklet.ts`: the `AudioWorkletProcessor` (`registerProcessor('afterglow-engine', ...)`). It
  creates one engine with `createEngine(sampleRate, REGISTRY)` (`src/dsp/engine`,
  `src/dsp/registry.ts`), passes port messages to `handle`, calls `process` with the output
  channel arrays (128 frames), and posts what `drain()` returns (batched: at most one
  `postMessage` per process call, none when empty). It must be one self-contained module:
  bundle it the way `../Drumhead` and `../Endpaper` bundle theirs (read their source and their
  `vite.config.ts`; verify in a production build that the worklet file is emitted with a
  relative URL and loads from a subfolder). A stereo output node, `outputChannelCount: [2]`.
- `host.ts`: `createAudioHost(): AudioHostApi`.
  - `start()` from a user gesture: `new AudioContext({ latencyHint: 'interactive' })`, add the
    module, make the node, connect node -> analyser tap and node -> destination, and node ->
    a `MediaStreamAudioDestinationNode` made lazily for `outputStream()`. `state` goes idle ->
    starting -> running or failed (keep the error message readable). Calls before `start`
    (`setSong`, `setParam`, `play`) are remembered and replayed once running: the latest song,
    the loop setting.
  - `resume()` on later gestures if the context is suspended; when the page becomes visible
    again resume too. If the context's sample rate is not 44100 or 48000, still run (the engine
    takes any rate).
  - `onFrame` subscribers, `position()`, and a small interpolation of the position between
    frames so a playhead drawn at 60 fps moves smoothly (`positionNow(): Position` using
    `AudioContext.currentTime` against the frame's arrival; export it on the host object as an
    extra beyond the contract).
  - `setParam` is sent at most once per animation frame per (target, id) (coalesce a fast drag).
- `vizFrame.ts`: builds the `VizFrame`. Pure part (testable in Node): `createVizState()` and
  `advanceViz(state, engineFrame, song, dtSeconds)` that turns engine frames and the song into
  beat, beatPhase, barPhase, section, progress, kick/snare/hat impulses (from note-ons on drum
  tracks: lanes 0, 1 and 2, 4 and 5) with exponential decay, smoothed per-track levels, the
  recent melodic notes with ages (cap 32), `chordRoot` from the section's chords under the
  playhead, `keyRoot`, `palette`. Browser part: spectrum (64 log-spaced bands, 30 Hz to 16 kHz,
  from an `AnalyserNode` with fftSize 2048, mapped to 0..1 and smoothed) and waveform (512
  samples), `level` and `low`. `host.vizFrame()` returns one reused object.
- `wav.ts`: `encodeWav(left: Float32Array, right: Float32Array, sampleRate: number): ArrayBuffer`
  (16-bit PCM with triangular dither, RIFF header, clipped to -1..1), and `decodeWavHeader` for tests.
- `renderWorker.ts` + `render.ts`: a module Worker that receives `{ song, section?, loops? }`,
  runs `renderSong` at 48000 Hz, posts progress and transfers the two buffers back;
  `host.renderWav(song, opts)` wraps it and returns a `Blob` of type `audio/wav`. Cancelable
  (terminate the worker) through an optional `AbortSignal` (extra beyond the contract).
- `recorder.ts`: `recordVideo(opts: { canvas: HTMLCanvasElement; audio: MediaStream; fps?: number; videoBitsPerSecond?: number; onProgress? }): { stop(): Promise<Blob>; mimeType: string }`.
  Combines `canvas.captureStream(fps)` with the audio track in one `MediaRecorder`, choosing the
  first supported of `video/mp4;codecs=avc1,mp4a`, `video/webm;codecs=vp9,opus`,
  `video/webm;codecs=vp8,opus`, `video/webm`; `canRecordVideo(): boolean` for the UI.
- `download.ts`: `saveBlob(blob, filename)` (an object URL and a temporary link; revoke later).
- `dev/audio.html` + `dev/audio.ts`: a bare page with a Start button, play/stop, a section
  loop toggle, a level meter, the position, a canvas drawing the spectrum and waveform from
  `vizFrame()`, "render WAV" and "record 5 s video" buttons, playing a small hard-coded song
  (a kick on every beat, a bass line, a chord with the arpeggiator on) through whatever the
  registry holds (placeholders at first, real instruments once they land).

## Interfaces

`src/audio/index.ts` exports `createAudioHost`, `type AudioHost` (the contract plus the extras
named above), `encodeWav`, `recordVideo`, `canRecordVideo`, `saveBlob`, `advanceViz`, `createVizState`.

## Checks

- `tests/audio/` (Node): `encodeWav` header fields, length, clipping and round trip of a sine within 1 LSB plus dither; `advanceViz` (beat and phases advance with engine frames, impulses fire on drum note-ons and decay, notes age and cap at 32, `chordRoot` follows the section's chords, everything in range); the host's call-queue logic with a fake context where practical.
- In Chromium by a script of your own in `shots/` (dev server on port 5247; launch with `--autoplay-policy=no-user-gesture-required` and click Start anyway): the worklet loads; pressing play gives frames with an advancing position at about 45 per second; the analyser hears sound (`vizFrame().level` above 0.01) and silence after stop and the tails; position interpolation is monotonic; `renderWav` returns a WAV whose header says 48000 Hz stereo 16-bit, whose length matches the song plus tail, and which is not silent; the render of a 2-minute song takes under 15 s (print the time); a 3-second video recording returns a non-empty blob of the reported MIME type that a `<video>` element can load with both a video and an audio track (`videoWidth > 0`, duration about 3 s); no console errors.
- The same script against the production build (`npm run build`, then serve `dist/` under a subfolder path such as `/afterglow/` with a tiny static server of your own in `shots/`): the worklet and the worker load from relative URLs. If the placeholder `index.html` does not exercise them, test by temporarily importing your dev page's module from a copy under `shots/`, or report exactly what you could not check.
- Glitch check: play the dev song for 30 s and count underruns (compare the frames' sample positions with `AudioContext.currentTime`; print the result).

`npm run check:task -- T07` passes.

## Progress

- [ ] worklet and bundling verified in a production build
- [ ] host (start, queueing, resume, frames, position)
- [ ] vizFrame
- [ ] wav, render worker
- [ ] recorder, download
- [ ] dev page, browser checks

## Decision log
