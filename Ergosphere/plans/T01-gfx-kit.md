---
id: T01
title: WebGL2 kit
status: done
milestone: first-version
owner: T01 builder (Claude Code subagent)
owns:
  - src/gfx/
  - tests/gfx/
  - dev/gfx.html
  - dev/gfx.ts
depends: [T00]
updated: 2026-12-05
---

# T01 WebGL2 kit

## Goal

The thin layer every drawing and GPGPU task stands on, so that none of them touches raw context
state management, capability checks or shader plumbing by itself. Small: this is not an engine.

## Approach

- **Context and capabilities.** Create the WebGL2 context (`antialias: false`, `alpha: false`,
  `powerPreference: 'high-performance'`, `preserveDrawingBuffer: false`). Probe once and expose:
  `EXT_color_buffer_float`, `EXT_color_buffer_half_float`, `OES_texture_float_linear`,
  `EXT_float_blend`, `KHR_parallel_shader_compile`, `EXT_disjoint_timer_query_webgl2`, max
  texture and draw-buffer sizes, the unmasked renderer string when the browser gives it. Handle
  `webglcontextlost` and `webglcontextrestored` by rebuilding every resource the kit made
  (resources register a rebuild callback).
- **Quality tier.** `pickTier(caps, screen, pointer)` returns a `QualityTier` (contracts) from
  the capabilities, screen size and pointer type; the visitor's choice overrides it. A tier
  never changes physics, only the budgets of architecture §7.
- **Programs with chunks.** `registerChunk(name, source)` and
  `program(vertexSource, fragmentSource, { defines })`. A line `#include <name>` is replaced by
  the chunk, once per shader, recursively, with `#line` directives so that an error names the
  chunk and line. Compile without blocking: start every program, poll
  `COMPLETION_STATUS_KHR` when available, report progress, and only then read link status. A
  compile or link failure throws with the numbered source around the error.
- **Targets.** `target({ width, height, format, depth, count, filter })` for RGBA8, RGBA16F,
  RGBA32F, R32F with one to four colour attachments; `doubleTarget` for ping-pong; resizing in
  place. Fall back from 32F to 16F where the capability is missing and say so in `caps`.
- **Draw helpers.** One full-screen triangle; `uniforms(program, values)` with cached
  locations and typed setters, arrays included; point and instanced-quad draws from typed
  arrays; scissored tile draws for long passes (`drawTiled(rows, each)`), so no single draw
  call runs past the budget of architecture §7.
- **Readback.** `readPixelsAsync(target, rect)` through a pixel-pack buffer and `fenceSync`,
  never a blocking `readPixels` in a frame.
- **Timing.** A GPU timer per named pass when the timer-query extension exists, else frame
  time only; the adaptive-resolution controller (T06) reads it.
- **Shader self-test harness.** `runSelfTest(name, fragmentSource, inputs: Float32Array):
  Promise<Float32Array>` renders a function of a float input texture into a float target and
  reads it back. T02, T03 and T21 use it to compare GLSL with their TypeScript reference; T17
  runs them all in the smoke test.

## Interfaces

`src/gfx/index.ts` exports `createGfx(canvas): Gfx` with the members above, and the types.
`dev/gfx.html` shows the capability report, a chunk-include example and a ping-pong target.

As built (import everything from `src/gfx/index.ts`):

- `createGfx(canvas, { depth? }): Gfx`. `Gfx` extends `GfxCore`; `caps: Caps` extends `GfxCaps`
  with `float32Target`, `float16Target`, `notes` (one sentence per missing thing) and limits.
- Context: `lost`, `onLost(fn)`, `onRestore(fn)`, `dispose()`.
- Shaders: `registerChunk`, `hasChunk`, `program(vs, fs, { name, defines })`,
  `compile(onProgress)`, `uniforms(program, values)`; `Program` has `status`, `use()`,
  `attribute(name)`, `ignored`, `dispose()`. Constants `FULLSCREEN_VERT` (gives `v_uv`),
  `COPY_FRAG`; chunks `quad` (`quadCorner()`) and `selftest` are registered by the kit.
- Targets: `target(spec)`, `doubleTarget(spec)`, `dataTexture(spec)`, `bind`, `clear`,
  `state({ blend, depthTest, depthWrite, cull })`. `Target` extends `TargetCore` with
  `formats`, `requested`, `format`, `filter`, `depthTexture`, `resize`, `write`, `dispose`.
  `format` may be a list, one per attachment (`['rgba16f', 'r32f']` for the lens target).
- Drawing: `drawFullscreen()`, `pass(program, target, values)`, `geometry(spec)`, `points`,
  `quads`, `drawTiled(rows, each, first?, count?)`.
- Readback: `readPixelsAsync(target | null, rect?, attachment?)`, `readFloatsAsync`. Always four
  channels per texel, bottom row first.
- `timers`: `frame(now)`, `begin(name)`, `end()`, `last(name)`, `mean(name)`, `frameMs`,
  `frameMeanMs`, `gpu`.
- `runSelfTest(name, fragmentSource, inputs, { texelsIn, outputs, defines, uniforms })`. The
  shader includes `<selftest>` and reads `selfTestInput(j)`; one fragment is one case; the
  result has `4 * outputs` floats per case. The header of `src/gfx/selftest.ts` is the manual.
- Pure helpers: `pickTier`, `explainTier`, `classifyRenderer`, `readDevice`, `expandShader`,
  `formatShaderLog`, `resolveFormat`, `tileCount`, `tileStart`, `selfTestLayout`.

## Checks

- Node tests for what needs no GPU: chunk expansion (nesting, once-only, unknown chunk is an
  error, `#line` mapping), `pickTier` over a table of capability sets, uniform-name handling.
- `dev/gfx.html` on the development machine in Chromium (D3D11 and Vulkan back ends) and
  Firefox: all formats render and read back the values written; context loss is simulated with
  `WEBGL_lose_context` and everything redraws.
- `npm run check:task -- T01` passes.

Results, 2026-12-04:

- `npm run check:task -- T01`: PASS. Typecheck 0 errors, lint clean, 2 shader files with 0
  findings, 96 tests in 6 files passed.
- `dev/gfx.html`, driven by a Playwright script through `window.gfxDev`, headless, on the
  development machine (a discrete NVIDIA card). Each run is 22 checks, then two simulated
  context losses with 24 checks after each: 73 lines, all passing, in each of
  Chromium on ANGLE D3D11, Chromium on ANGLE Vulkan, Firefox (its build reported an ANGLE D3D11
  renderer) and Chromium on SwiftShader. Formats rgba8, rgba16f, rgba32f and r32f, with one and
  with four attachments, and rgba16f + r32f with depth, read back what was written: error 0
  for 8-bit and 32-bit float, 7.0e-4 relative for 16-bit float (the format's own rounding).
- Compiling a deliberately slow shader (120 small functions in a loop), D3D11 with
  `KHR_parallel_shader_compile`: `program()` returned in 0.3 ms, `compile()` resolved after
  592 ms, the longest stretch the page could not run a timer was 6 ms; a blocking `use()` of
  another such shader took 679 ms. Firefox (no such extension in that build): 655 ms, all of it
  blocking. ANGLE Vulkan: 88 ms, blocking, no such extension.
- Not checked: a real phone, Safari, a GPU without `EXT_color_buffer_float` (the fallbacks are
  covered by Node tests of `resolveFormat` and `summarizeCaps` only), a context loss the
  browser itself causes, and how long any real pass takes per tile.

## Progress

- [x] Context, capabilities, loss and restore
- [x] Chunks and asynchronous program compile
- [x] Targets and readback
- [x] Draw helpers, tiled draws, timers
- [x] Self-test harness
- [x] Tier picking
- [x] Dev page checked in two browsers

## Revisions

### Rev 2 (2026-12-05): what a fallback format can hold

**Reported** (code review, through T06): a caller stored the sentinel 1e30 in an R32F target
that had fallen back to R8, which clamps to 1, so the sentinel read back as a real value. The
fallback itself is correct and was reported in `caps`; what was missing was a way for the
caller to see which numbers the format it got can hold.

**Change.** `FormatInfo.largest`: 1 for the normalized 8-bit formats, 65504 for half floats,
the largest single float for 32-bit ones. The file's header says what a fallback does to
stored values. T06 picks its distance encoding from it (T06 Rev 3).

**Gate.** `npm run check:task -- T01`: PASS (typecheck 0 errors in T01's paths, 13 elsewhere;
lint clean; 2 shader files, 0 findings; 6 test files, 97 tests).

### Rev 3 (2026-12-05): warming a program before its first draw (backlog D4)

**Observed** (scratch probe of every WebGL call, frame timestamps and a Chrome trace, production
build, GPU Chromium on ANGLE Direct3D 11): the 3.6 to 5.2 s with no frame after the first picture
was T04's warm-up draw of the several-hole lens program, and a link does not cover it. ANGLE's
Direct3D 11 back end builds a pixel shader at link time for ONE colour attachment
(`GetDefaultOutputLayoutFromShader` in ANGLE's `ProgramExecutableD3D.cpp`); a program that writes
two or more is built again at its first draw into a framebuffer with that many attachments,
synchronously, on the GPU process's main thread, so no page draws meanwhile. The key is which
attachments are bound, not their formats. KHR_parallel_shader_compile cannot help with it. The
CPU profile's ~3 s in `Target.allocate` was the main thread waiting at the first synchronous call
(`checkFramebufferStatus`) behind such a build, not allocation work.

**Change.** `src/gfx/warm.ts` (`countOutputs`, `warmAttachments`, `nextFrame`); `Program.outputs`
and `Program.ready()` (completion status, never blocks); `Gfx.warm(program, attachments?)` draws a
linked program once into a cached 1 x 1 probe of `rgba8` attachments; `Gfx.prepare(programs?,
onProgress?)` waits for the links without blocking, then warms the multi-attachment programs one
per animation frame (waits while the page is hidden: a build stalls every tab's GPU work). Never
rejects. Programs are marked warmed; a restored context clears the mark.

**Gate.** `npm run check:task -- T01`: PASS (7 test files, 101 tests; `tests/gfx/warm.test.ts`
new). Measurements are in T04 Rev 8; `npm run smoke` on the build: 142 passed, 0 failed.

### Rev 4 (2026-12-05): outputs counted per variant (with T04 Rev 11)

**Observed** (scratch probe, production build, Direct3D 11): `countOutputs` read every
`layout(location = n) out` in the text, also those in a branch the preprocessor drops, so the lens's
packed one-output variant counted as four and `prepare` warmed it into a four-attachment probe.
**Change.** `countOutputs` follows `#define`, `#undef`, `#ifdef`, `#ifndef`, `#if` / `#elif` of
`defined(X)` / `!defined(X)`, `#else`, `#endif`; a condition it cannot read keeps every branch, as
before. **Gate.** `npm run check:task -- T01`: PASS (7 files, 103 tests; `warm.test.ts` 2 new).

## Decision log

- 2026-12-04. Our own kit rather than a library: the build needs float multi-target passes,
  exact shader text and tiled GPGPU draws; a general library would be mostly unused and would
  hide the state these passes depend on.
- 2026-12-04. Matrix uniforms are taken row-major and GL is asked to transpose them, because
  `Mat3` in the contracts is row-major: a layer passes a contract matrix as it is.
- 2026-12-04. A sampler uniform takes a texture. Each sampler gets its own texture unit when
  the program links and `uniforms()` binds there; the kit's own uploads use the last unit, so
  they never unbind a texture a pass is about to read.
- 2026-12-04. `#line` carries a source string number, since GLSL ES 3.00 has no file names: 0
  is the shader, 1 and up the chunks in order of first inclusion. Observed in Chromium (both
  back ends) and Firefox: the driver's log reads `ERROR: <source>:<line>:` and `#line N` numbers
  the next line N, so an error comes out as `demo_broken:3` with the source around it.
- 2026-12-04. One chunk name, one text: registering other text under a used name throws. A
  second include of a chunk in one shader becomes a comment, which also ends include circles.
- 2026-12-04. `use()` on a program that is still compiling waits for it (blocking) instead of
  throwing, so a layer written without `compile()` still draws; `compile()` is how loading
  stays smooth. Without the parallel-compile extension `compile()` finishes one program per
  turn of the event loop, so a progress line can paint between them.
- 2026-12-04. After a restored context the kit swaps new GL handles into the same wrapper
  objects (`target.textures` keeps its array, with new textures in it) and rebuilds in the
  order things were made, then calls `onRestore` listeners. Target contents are gone; whoever
  owns them refills them in a listener. Callers must not keep raw handles between frames.
- 2026-12-04. `colorFloat32` and `colorFloat16` come from building a small framebuffer and
  asking whether it is complete, not from the extension list alone.
- 2026-12-04. Fallbacks: rgba32f to rgba16f to rgba8, r32f to r16f to r8, linear filtering of
  32-bit floats to nearest. Never silent: `target.formats`, `caps.float32Target`, `caps.notes`.
- 2026-12-04. Readback asks for the framebuffer's own format (half floats from 16F, one channel
  from R32F, found through `IMPLEMENTATION_COLOR_READ_FORMAT` once per format) and converts on
  the CPU. Observed: on ANGLE Vulkan, reading RGBA16F or R32F as RGBA/FLOAT into a pixel-pack
  buffer logged "GPU stall due to ReadPixels"; the native format did not. D3D11 logged nothing
  either way. ANGLE Vulkan is what many Android phones run, hence the care.
- 2026-12-04. The self-test harness lays cases out up to 256 per row, takes 1 to 16 input
  texels and 1 to 4 outputs per case, passes the layout to the shader as defines, and refuses
  to run without a real RGBA32F target: on half floats it would measure rounding.
- 2026-12-04. `drawTiled` keeps the viewport whole and moves only the scissor, so
  `gl_FragCoord` is the same as untiled, and flushes after each band. `first` and `count`
  draw part of the bands, for a pass spread over frames. It reads the size of the target last
  given to `bind`.
- 2026-12-04. `pickTier` never returns `ultra`; an unnamed GPU gets `laptop`; a software
  renderer gets `phone`. `readDevice` takes the larger of screen and window, because headless
  Firefox reported a 911 by 512 screen behind a 1280 by 900 window.
- 2026-12-04. Shaders used only by the dev page live in `src/gfx/demo.glsl.ts`, because shader
  text must be in a `*.glsl.ts` file and this plan owns no such path under `dev/`. Nothing in
  the app imports it.
- 2026-12-04. The timer-query extension was present in Chromium on both back ends and absent
  in the Firefox build tried; there only `frameMs` is filled.
- 2026-12-05 (rev 2). `FormatInfo.largest` rather than a test-only caps override or a new
  fallback (packing a float into RGBA8): the kit does not know what a caller stores, so it
  says what the format holds and the caller chooses an encoding. Forcing the no-float path in
  a browser needs no kit change: hiding `EXT_color_buffer_float` and
  `EXT_color_buffer_half_float` from `getExtension` in an init script is enough (done for T06
  Rev 3).
