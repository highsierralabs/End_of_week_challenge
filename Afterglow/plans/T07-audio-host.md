---
id: T07
title: Audio host: worklet, analyser, WAV, export worker, recorder
status: done
owner: Opus
owns:
  - src/audio/
  - tests/audio/
  - dev/audio.html
  - dev/audio.ts
depends: [T00, T06]
updated: 2026-12-04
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

- [x] worklet and bundling verified in a production build
- [x] host (start, queueing, resume, frames, position)
- [x] vizFrame
- [x] wav, render worker
- [x] recorder, download
- [x] dev page, browser checks

## Decision log

- 2026-12-03 Worklet bundling as Drumhead does it: `import workletUrl from './worklet.ts?worker&url'` (browser.ts) with the existing `worker: { format: 'es' }`. The production build emits `assets/worklet-<hash>.js` with no import statements, referenced as `new URL('worklet-<hash>.js', import.meta.url)`, so it resolves next to the bundle under any subfolder. The export worker uses `new Worker(new URL('./renderWorker.ts', import.meta.url), { type: 'module' })`, also emitted self-contained. Only browser.ts imports these URLs, so Node tests never meet them; `createHost(env)` in host.ts takes every browser object through `HostEnv`.
- 2026-12-03 Worklet to host: one `{ at, msgs }` post per process call, only when `drain()` returned something; `at` is `currentFrame + 128`, the audio frame at the end of the block that produced the frame. With it the host knows exactly which audio time each position belongs to, so positions carried from any frame agree, and frame cadence can be measured on the audio clock. If the engine throws, the processor posts `{ fault }` once and plays silence; the host shows `failed` with the message.
- 2026-12-03 `positionNow` follows what is heard, not what is rendered: the audible context time is `getOutputTimestamp().contextTime` carried forward by `performance.now()` (else `currentTime - outputLatency - baseLatency`), never going back. It carries the newest stamped frame not ahead of that time (`carryPosition` in position.ts, which mirrors the engine's swing, section order, loop section, wrap and `once` end, and is tested against the real engine to within one sample), at most 0.25 s past the last frame. A small step back inside a section (clock jitter) holds the playhead; a play or a frame that disagrees with the prediction by more than 2 ticks re-anchors.
- 2026-12-03 Engine frames reach the visualizer when their sound is heard: `vizFrame()` applies queued frames whose stamp is at or before the audible time, so a kick flashes with its sound rather than an output latency early. `onFrame` subscribers still get each frame on arrival.
- 2026-12-03 Calls before the worklet is ready: the latest song, the coalesced parameters, the loop setting and the last play (cleared by stop or panic) are replayed in that order; live noteOn/noteOff are dropped, being stale by then. `setSong` clears queued parameters (the song carries every value). Every message flushes the parameter queue first, so the engine sees calls in order; parameters otherwise go out once per animation frame per (target, id), on a 16 ms timer when the tab is hidden.
- 2026-12-03 `start()` resolves rather than rejects on failure: state becomes `failed` and `host.error` holds a readable sentence. A failed host can be started again (a new context). The context is made and `resume()` is called synchronously inside the gesture; Safari is asked for the `playback` audio session first, as Drumhead does. The host resumes a suspended context on any later pointerdown or keydown (capture phase), on `pageshow` and when the tab becomes visible.
- 2026-12-03 `sampleRate` reads 48000 before start. `outputStream()` throws before start (there is no context to make it from); the MediaStreamAudioDestinationNode is made on first call and reused.
- 2026-12-03 VizFrame mapping: impulses are set to 1 on a hit and decay with time constant T/5 (kick 300 ms, snare and clap 220 ms, hats 150 ms), snapping to 0 below 0.01. Track levels and the engine-driven fallback level are peaks on a 48 dB scale, eased up in 20 ms and down in 200 ms, and fall to 0 when no frame has come for 250 ms. Spectrum: 64 log bands 30 Hz to 16 kHz from an AnalyserNode (fftSize 2048, its own smoothing off), mean power over wide bands and interpolation in narrow ones, +3 dB per octave tilt around 1 kHz, -80..-20 dB mapped to 0..1, eased 30 ms up and 150 ms down. `level` is the analyser's RMS (times sqrt 2) on the 48 dB scale; `low` is the mean untilted band energy below 150 Hz. The wave starts at a rising zero crossing. Notes older than 8 s leave the list; note objects are pooled.
- 2026-12-03 WAV: encoded in the export worker (only the finished file crosses back), 16-bit with TPDF dither of +-1 LSB from a fixed-seed xorshift generator, so one song always exports to the same bytes. Scale is 32767 both ways (`decodeWav` divides by 32767). Exports are always 48 kHz; tail is the engine's default 4 s unless given.
- 2026-12-03 Video: the first supported of mp4 avc1/mp4a, webm vp9/opus, webm vp8/opus, webm, then plain mp4 (added for Safari builds that accept only the bare type). Data is collected in 1 s slices. Only the canvas track made here is stopped at the end; the audio track is the host's and shared. MediaRecorder WebM carries no duration in its header (the check seeks to the end to read it); fixing the header is left to the export task if wanted.
- 2026-12-03 The dev page imports its song from `tests/audio/fixtures.ts` (one source for the tests and the page) and exposes its checks on `window.__audio`; scratch scripts in `shots/` (t07-check.mjs, t07-prod.mjs, t07-quirks.mjs, vite-t07.config.mjs) drive it.

## Revision 2 (2026-12-03): review findings

An independent review by the other model (Codex Astra) is in `docs/reviews/engine-review-20261203.md`:
29 findings, each with a failing demonstration in `shots/review/` (`host.test.ts`,
`hidden.test.ts`) that the orchestrator re-ran (31 failing, 6 passing, as reported). The numbers
below are that document's. For every host finding: fix it and move its demonstration into
`tests/audio/` as a regression test, or decline it here with the reason and the evidence. A
demonstration is never dropped because it fails.

In the orchestrator's order of what a visitor would notice:

1. **#1 A failed video recording can be returned as a success, and a final chunk can be lost.**
   `recorder.ts` installs its error and stop handlers only when asked to stop. This is the
   take-away a visitor shows someone: it must be whole or it must say it failed.
2. **#21 A recorder that fails to start leaves capture and the progress timer running.**
3. **#4 Restart after a processor fault** loses the song, keeps the old context and stream, and
   still reports playing.
4. **#15 A start listener can send Play before the song arrives**; **#16 Panic drops a pending
   knob value**; **#17 hiding the tab strands queued controls**.
5. **#18 Stop is shown before its sound is heard; #19 an old drum flash replays on returning to
   the visualizer; #20 a queued frame is read against a reordered track list.**
6. **#22 A render dispatch error leaks its worker and abort listener.**

Also from the scene and export builder: `host.outputStream()` runs about 52 ms ahead of what
`vizFrame()` shows, so a recording of it against the picture is out of step; that builder now
takes the sound from `host.node` through a delay of its own. Offer this from the host instead:
an output stream aligned with the picture (document which one `outputStream()` is), so the next
caller does not have to rediscover it.

Progress:

- [x] recorder: failure is reported, final chunk kept, failed start cleaned up (#1, #21)
- [x] fault restart (#4)
- [x] message ordering and pending controls (#15, #16, #17)
- [x] visual timing (#18, #19, #20)
- [x] render dispatch cleanup (#22)
- [x] picture-aligned output stream offered and documented
- [x] carryPosition: a play once outranks a selected loop (reported by the engine's builder)
- [x] browser checks, dev server and production build

Decision log (Revision 2):

Every host finding was fixed; none declined. Each demonstration from `shots/review/` is in
`tests/audio/` under the name `review <n>: <the reviewer's title>`, its assertion unchanged, and
each was run against the committed (unfixed) sources and failed there before passing on the fix.

- 2026-12-03 #1 fixed (`tests/audio/recorder.test.ts`: "review 1: a recorder failure during capture rejects the file", "review 1: stop waits for the final chunk of an already inactive recorder"). Error, data and stop handlers are installed before `start`; the file resolves only from the stop event, which follows the last data event; any error settles the shared promise as a rejection at once (a failed file is never wanted). `stop()` on an inactive recorder waits for its stop event rather than resolving with what it has, and gives up with "The recording did not finish." after `STOP_TIMEOUT_MS` (15 s) so a recorder that never reports back cannot leave the export saving for good. New optional `onError` reports a failure while recording, not only at `stop()`.
- 2026-12-03 #21 fixed ("review 21: a recorder start exception releases capture and progress"). Everything from the canvas capture on is inside cleanup that stops the canvas track (never the shared audio track) and rethrows the original error; the progress timer starts only after `recorder.start` succeeds.
- 2026-12-03 #4 fixed (`tests/audio/host.test.ts`: "review 4: restarting a faulted processor restores the song and recorder output", plus the same through the worklet's `{ fault }` message). Both fault paths and a failed start go through one `teardown()`: the node's handlers are detached and it is disconnected, the context closed, the streams dropped, the song queued for replay, the transport shown stopped where it was, and the audible clock, position history, picture queue and song numbering reset. A play is not replayed after a fault: the visitor presses Play again. Handlers ignore a node that is no longer the host's. Checked with a real fault in Chromium (a malformed song posted to the node).
- 2026-12-03 #15 fixed ("review 15: a running listener can play the queued song"). The startup queue is replayed before `running` is announced.
- 2026-12-03 #16 fixed ("review 16: panic preserves the last knob value queued before it"). Panic no longer clears queued parameters; the ordinary send path flushes them first, and before start they stay queued for the replay (panic still drops a queued play).
- 2026-12-03 #17 fixed (`tests/audio/browser.test.ts`: "review 17: queued controls flush when a pending paint becomes hidden"). `browser.ts` `requestFrame` races the animation frame with a 100 ms timer (`FRAME_FALLBACK_MS`), whichever comes first runs the callback once. Chosen over a visibility listener because it also covers any other paint that never comes.
- 2026-12-03 #18 fixed ("review 18: the stop frame takes effect on the audible clock"). Position history is no longer cleared at a stop or a jump: frames are kept (32, about 0.7 s) with a `jump` mark, and `positionNow` uses the newest frame not ahead of the audible clock, playing or stopped. The hold against small steps back is skipped on the first use of a jump frame. `play()` no longer clears the history: until the play's first frame is heard, the old sound is what plays. The first version's test that expected a stop at once was changed to expect it when heard.
- 2026-12-03 #19 fixed ("review 19: an old kick is expired on the first draw after a hidden interval"). `vizFrame` applies queued frames each after the audio time since the one before (from the audible time the picture last reached), capped in all at the wall time since the last draw, then advances by what is left, so `VizFrame.time` still follows the wall clock.
- 2026-12-03 #20 fixed ("review 20: a queued drum frame keeps its track identity across a reorder"). The worklet counts the `song` messages it has taken in and stamps every batch with that number (`WorkletBatch.songs`); the host numbers the songs it posts the same way (last 8 kept) and reads each queued frame against the song that produced it, so frames already in flight when a reorder is sent are read right too. A batch without the stamp uses the latest song sent.
- 2026-12-03 #22 fixed ("review 22: a synchronous render dispatch failure releases its worker"). `postMessage` is inside try; on a throw the worker is terminated and the abort listener removed before rejecting.
- 2026-12-03 Picture-aligned stream: `host.alignedOutputStream()` (an addition; `outputStream()` is unchanged) is the master output through a DelayNode set to the measured output lag (`currentTime` minus the audible time the picture uses), with `host.outputDelay` reporting it; one stream, reused; the delay moves only when the lag changed by more than 5 ms. Measured in recorded WebM files with ffmpeg reading each track's timestamps (as a player does): at the default latency (lag 44 to 54 ms) the picture came 18 to 23 ms after `outputStream()`'s sound and 22 to 39 ms before the aligned stream's; with a 0.2 s latency hint it came 223 to 228 ms after `outputStream()`'s and 0 to 127 ms before the aligned stream's (the lag reading is noisy at that latency). So neither is exact: the delayed stream is kept as the one to record because it stays close when the latency is large and leaves the error on the side where sound trails picture. In-browser offsets from `decodeAudioData` are biased by the audio track's start time in the file (20 to 120 ms) and were not used for these numbers. The engine reports a note in the frame after it and the canvas changes at a paint, so even a perfect stream shows a flash 0 to about 38 ms after its sound.
- 2026-12-03 `carryPosition` with `once` now ignores the selected loop, as the engine does since its revision 2 (review finding 10). Reported by the engine's builder from reading the code; confirmed by a test against the real engine that failed before the fix ("a play once goes through the song past a selected loop", `tests/audio/position.test.ts`).

## Revision 3 (2026-12-04): a fault in plain words

After an engine fault the visitor was shown the raw exception ("The sound engine stopped:
TypeError: song.tracks.slice is not a function").

- 2026-12-04. A fault now sets `error` to `ENGINE_STOPPED`, "The sound engine stopped. Press play
  to start it again.", for both the worklet's `{ fault }` message and `processorerror`; the
  exception or event goes to `console.error` only. The recovery is the one that exists: the
  studio's play control (`togglePlay` and `ensureSound` in `src/ui/shell/TopBar.tsx`, and the
  scene's) calls `start()` when the host is not running, which builds a new context and replays the
  song, and the play pressed with it goes through (the test drives exactly that). If the song
  itself made the engine throw, the restart replays the same song and can fault again; the message
  does not promise more than another start. The two tests that pinned the exception text in `error`
  now expect `ENGINE_STOPPED`; a new test checks the plain message, the logged detail and the
  restart for both fault paths. `npm run check:task -- T07` PASS (64 tests).
