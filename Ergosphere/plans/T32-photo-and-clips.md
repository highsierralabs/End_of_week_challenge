---
id: T32
title: Photo mode, clip export and embed mode
status: in-progress
milestone: build-out
owner: T32 builder (Claude Code subagent)
owns:
  - src/capture/
  - tests/capture/
depends: [T00, T01, T06, T11, T12, T13, T14, T28]
updated: 2026-12-05
---

# T32 Photo mode, clip export and embed mode

## Goal

Backlog E6 to E8. A visitor can (1) take a still of the current view at up to 8K (7680 px wide)
as a PNG, with the interface out of the way, a fixed exposure and time optionally paused; (2)
record the picture to a WebM clip of a chosen length and size, with the sound track if they want
it; (3) open one scene with minimal chrome from a URL flag (`?embed=1`), for embedding in another
page.

## Approach

- **Plugging in.** One panel, `src/capture/panel.tsx`, id `capture`, docked right. No tool: a
  photo is not a pointer gesture. Nothing in `src/app/`, `src/ui/shell/` or `src/registry/` is
  edited; what this feature needs from them is asked for in the report (Interfaces, "Needs").
- **The link to the picture.** A panel gets `AppServices` only, which has no pipeline, canvas or
  exposure. The app shell hands them over once at boot through `linkCapture(host)`
  (`src/capture/link.ts`), the same pattern as `linkGas` (T23) and `setToolOverlayHost` (T20).
  Until it does, the panel says photos are not available in this build; clips fall back to the
  page's canvas found by its class.
- **Photo by tiles.** A shot of W x H is cut into tiles (`tiles.ts`), each drawn by the
  pipeline as a window of the whole picture (T06 Rev 6, requested: `capture(w, h, { whole, x,
  y, maxSteps, lensScale })`), with a margin round each tile that is drawn and thrown away so
  that bloom near an edge sees the light beyond it. The lens stage draws a window by a narrower
  field of view and a shift of its pixel grid (the `lensJitter` it already honours); the
  rasterized stages draw it by an offset viewport. Exposure is locked at the value on screen for
  the whole shot, the lens scale is 1 and the step cap is the ultra tier's (400).
- **PNG.** Written here (`png.ts`), streamed: rows go through the browser's `CompressionStream`
  ('deflate' is zlib, which is what PNG's IDAT holds) as each band of tiles arrives, so an 8K
  shot never holds more than one band of pixels and never needs an 8K 2D canvas. CRC-32 from
  the PNG specification (ISO/IEC 15948, annex D). A `tEXt` chunk records the scene and the time.
- **Sizes offered** (`sizes.ts`): the screen's size, 1080p, 4K, 8K, each only if the device can
  allocate a tile and hold a band (`gfx.caps.maxTextureSize`, `navigator.deviceMemory` where
  the browser tells it).
- **Clips** (`clip.ts`): `canvas.captureStream` of a copy canvas at the chosen size (2D
  `drawImage` of the picture every frame, cover-fitted), `MediaRecorder` to WebM (VP9, else VP8,
  else whatever WebM the browser has), stopped after the chosen seconds. Sound: the sound
  graph's stream when T28 offers one (requested), else a silent clip and the panel says so.
- **Photo mode** (`PhotoMode.tsx`): the interface hidden by an attribute on the root element and
  one rule in `capture.css` (until the shell offers a switch, requested), a small bar of its
  own outside the shell (take, pause, leave), Escape leaves.
- **Embed** (`embed.ts`, `EmbedChrome.tsx`): `readEmbed(location.search)`; the shell would hide
  its chrome and show `EmbedChrome` (the scene's name and a link to the full sandbox) instead.
  Needs the shell: requested, with the exact change.

## Interfaces

- `src/capture/link.ts`: `linkCapture(host: CaptureHost | null)`, `captureHost` (a `Readable`).
- `src/capture/embed.ts`: `readEmbed(search): EmbedOptions | null`, `EMBED_ATTRIBUTE`.
- `src/capture/EmbedChrome.tsx`: `EmbedChrome({ app })`.
- Pure, tested: `planTiles`, `tileView` (`tiles.ts`); `encodePngChunks`, `crc32`, `filterRow`
  (`png.ts`); `photoFileName`, `clipFileName` (`names.ts`); `photoSizes`, `clipSizes`
  (`sizes.ts`); `pickClipType`, `coverRect` (`clip.ts`).

## Checks

- Node: tiles cover the picture exactly once and their margins stay inside it; the window
  arithmetic reproduces the whole picture's ray directions for every pixel of every tile; the PNG
  writer's output decodes back to the same pixels (Node's zlib) with valid CRCs; names are safe
  file names; sizes respect the texture limit; the clip type falls back in order.
- In the app (production build, port 5317): a 4K and an 8K photo of TON 618, looked at: no seams
  between tiles, the same exposure as the screen, stars crisp. A 5 s clip of GW150914 that plays.
- `npm run check:task -- T32` and `npm run plans:check` pass.

## Progress

- [x] Plan, link, pure modules and their tests (`tests/capture/`, 3 files, 27 tests)
- [x] Panel, photo mode, clip export
- [x] Embed mode's parts here (`embed.ts`, `EmbedChrome.tsx`, the embed code in the panel)
- [x] T28's part (sound stream), applied at the orchestrator's word: T28 Rev 4
- [ ] T06 Rev 6 (windowed capture, `holdFrame`) and the T14 hunks (`linkCapture` in boot,
  embed in the shell): the orchestrator applies `shots/t32/requested-changes.diff` when the
  agents now in those files are done. Until then the real build's panel says photos are not
  connected, clips work (canvas found by its class), and `?embed=1` shows the full app.
- [ ] After that lands: the photo checks again on the real build, not the scratch copy.

## Measured (2026-12-05)

Production builds served by `scripts/serve.mjs` on port 5317, GPU Chromium (Direct3D 11),
1440 x 900, driven through the panel by `shots/t32/verify.mjs`.

- **Real tree** (`npm run build -- --outDir shots/t32/dist`): the panel loads as its own chunk
  (22 kB, not in `main`), says photos are not connected; a 5 s clip of GW150914 saved
  (1.9 MB WebM, VP9) and played back in the page: 4.97 s, 1440 x 900, frames decoding.
- **Scratch copy with the requested T06 and T14 hunks** (`shots/t32/tree`, built to
  `shots/t32/dist-patched`): TON 618 at 4K (3840 x 2400, 6 tiles, 2.2 s, 1.6 MB) and 8K
  (7680 x 4800, 15 tiles of at most 2048 with a 160 px margin, 7.2 s, 5.0 MB). Looked at: no
  seam at any tile edge, also at 3x zoom; stars single crisp points; lensed stars streaks near
  the hole as on screen. Mean of the brightest channel (of 255) over the top 80 percent: photo
  20.0 (4K) and 19.9 (8K) against the screen's 20.3 (exposure held at 0 stops, its value on
  screen). Column-to-column difference across a seam against beside it: 0.00 to 0.69 against
  0.01 to 0.36 code values; no seam visible where it was largest. A 720p clip (copied from the
  canvas, cover-fitted) played: 4.97 s, 1280 x 720. `?embed=1` at 800 x 450: no shell, only
  "TON 618" and "Open in Ergosphere" linking to the address without the flag.
- Phone size (the smoke test's): the panel opens; no control under 40 px; 8K offered because
  the browser reported 32 GB (desktop machine). Not run on a real phone.
- Not run: a clip with sound (the automated browser does not start sound); Firefox, Safari;
  a scene with gas in a tiled photo (see the gap below).

## Smoke check proposed for T17

On the built site: open TON 618, `showPanel('Photo and clip')`, choose 4K, click Take photo,
wait for the download (60 s): the file name matches
`^ergosphere-ton-618-t\+.*-3840x\d+\.png$`, the PNG decodes to that size, and the mean of its
brightest channel is within 15 percent of the canvas capture's. Then GW150914, length 3 s,
Record clip: a download ending `.webm` larger than 100 kB that a `<video>` loads with a
duration over 2.5 s. Both need `acceptDownloads: true` in the context.

## Known gaps

- The gas layer (T23) rebinds `ctx.targets.scene` itself (`src/render/gas/layer.ts`, line 210),
  which resets the viewport: in a tiled photo of a scene with gas the gas would be drawn
  wrongly. T23 needs to set the viewport the pipeline gave the stage again after its rebind.
- The icon is the kit's `target`; the kit has no camera icon.
- Photo mode hides the shell by a rule naming `.eg-shell` and `.eg-labels` (`capture.css`);
  a shell switch for it would be cleaner.

## Decision log

- 2026-12-05. One panel and no tool: taking a photo is not a gesture on the picture.
- 2026-12-05. The PNG encoder is written here, streaming, instead of `canvas.toBlob` on an 8K 2D
  canvas: 7680 x 4320 is 33 million pixels, over the 2D canvas limit of some phones, and the
  whole picture would be held twice.
- 2026-12-05. Tiles as windows of the whole picture, not separate camera turns: the lens stage
  already adds a pixel shift to `gl_FragCoord` (`lensJitter`), so a narrower field of view and a
  shift give each tile pixel exactly its ray in the whole picture (tested to 1e-12); the
  rasterized stages project to pixels of `ctx.width` x `ctx.height`, so a viewport offset does
  the same for them without touching any layer.
- 2026-12-05. A 160 px margin round each tile: the bloom's share beyond radius r falls as 1/r
  (T06 Rev 4), about 3e-4 of a source's light beyond 160 px.
- 2026-12-05. Exposure locked at the screen's value for a shot and for photo mode; the clip has
  a switch for it, on by default, so a merger does not pump.
- 2026-12-05. A clip of another size than the canvas is a 2D copy each animation frame
  (`drawImage` of the WebGL canvas works in Chromium here without `preserveDrawingBuffer`,
  checked in the 720p clip); the canvas's own size records the canvas itself.
- 2026-12-05. 8K is offered on a touch device only when `navigator.deviceMemory` says 6 GB or
  more, and nowhere where the largest texture side is under the photo's long side (the
  viewport of a tile is as large as the whole photo).

## Rev 2 (2026-12-05): accessibility audit

- Escape out of photo mode now goes through `leave()`, and the focus returns to Photo mode (or to
  Record clip after a recording with the interface hidden) in a layout effect, after the page's
  hidden mark is removed; before, Escape left it on the body. Checked in Chromium and Firefox.
- The two menus named "Size" are "Photo size" and "Clip size".
- `npm run check:task -- T32`: PASS (3 files, 27 tests).

Decision log of Rev 2:

- 2026-12-05 (Rev 2). The hidden mark on the root moved to a layout effect so the button it hid can take the focus in the same commit; a timer after the effect raced the mark's removal.

## Rev 3 (2026-12-05): a clip recorder that fails to start leaked

Found by an independent review. For a clip of another size than the canvas, the copy loop
started before `MediaRecorder.start()`; a synchronous exception from `start` rejected the
promise without cleaning up (one animation frame scheduled and never cancelled, the picture's
track never stopped), and an exception from the `MediaRecorder` constructor escaped
synchronously with the picture's track live. Now the picture stream, the stream and the recorder
are made under a `try` that releases the picture's own tracks and the copy canvas, and the first
copy frame plus `start` sit under a `try` that runs the same `cleanUp` as a stop (made
idempotent). The borrowed sound track is never stopped. `tests/capture/clip.test.ts` (new, four
tests with a fake recorder, canvas and frame counters): before, three failed (resized start
failure: 1 frame scheduled, 0 cancelled, 0 tracks stopped); after, all pass (1 scheduled, 1
cancelled, 1 picture track stopped, sound track 0 stops).

Decision log of Rev 3:

- 2026-12-05 (Rev 3). Recorder construction and start are under cleanup of everything the clip acquired, and both failures reject rather than throw; the sound track is left running because it belongs to the sound graph (T28).
