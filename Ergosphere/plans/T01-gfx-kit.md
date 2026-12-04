---
id: T01
title: WebGL2 kit
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/gfx/
  - tests/gfx/
  - dev/gfx.html
  - dev/gfx.ts
depends: [T00]
updated: 2026-12-04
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

## Checks

- Node tests for what needs no GPU: chunk expansion (nesting, once-only, unknown chunk is an
  error, `#line` mapping), `pickTier` over a table of capability sets, uniform-name handling.
- `dev/gfx.html` on the development machine in Chromium (D3D11 and Vulkan back ends) and
  Firefox: all formats render and read back the values written; context loss is simulated with
  `WEBGL_lose_context` and everything redraws.
- `npm run check:task -- T01` passes.

## Progress

- [ ] Context, capabilities, loss and restore
- [ ] Chunks and asynchronous program compile
- [ ] Targets and readback
- [ ] Draw helpers, tiled draws, timers
- [ ] Self-test harness
- [ ] Tier picking
- [ ] Dev page checked in two browsers

## Decision log

- 2026-12-04. Our own kit rather than a library: the build needs float multi-target passes,
  exact shader text and tiled GPGPU draws; a general library would be mostly unused and would
  hide the state these passes depend on.
