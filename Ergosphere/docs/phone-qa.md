# Phone and tablet checks (plan T31)

What was tested on what, by whom, with the numbers. **No real phone or tablet has been tested
yet.** Everything below was run by the T31 builder (a Claude Code agent) on 2026-12-04 on the
development machine: Chromium 156 through Playwright 1.64.1, on the machine's desktop GPU
(ANGLE, Direct3D 11), with phone emulation (a mobile viewport, a coarse pointer, touch input).
Emulation is recorded as emulation. The operator's test devices are an Android phone and an
Android tablet, both on Chrome; there is no iPhone, so Safari has not been checked at all
(Playwright's WebKit on Windows cannot stand in for it, AGENTS.md).

The touch controls were tried on a production build with the two shell changes T31 asks of
T14 applied at build time by a scratch build configuration (not in the repository): the
`TouchControls` mount in the shell's foot and the manifest link in `index.html`. Until T14
makes those changes, the published site has neither.

## On a real device (asked of the operator, not yet done)

| Check | Phone | Tablet |
|---|---|---|
| Tier chosen is `phone` | not yet done | not yet done |
| The hole alone, the solar system, a disruption with 2,048 particles, a merger with the wave grid: 30 fps at the phone tier | not yet done | not yet done |
| No context loss in ten minutes | not yet done | not yet done |
| Sound starts on the first tap | not yet done (no sound in the build yet, plan T28) | not yet done |
| Stick, rocker, ship pads and throw tool by finger | not yet done | not yet done |
| Add to home screen; opens full screen in either orientation | not yet done | not yet done |
| A buzz at a capture and at a merger's peak | not yet done | not yet done |

Record each with the device, the Chrome version and the date.

## Emulated, on the development machine

### Touch controls, by touch events only

`shots/t31-touch.mjs` (scratch): taps through Playwright's `tap` on a touch page, drags and
holds through DevTools `Input.dispatchTouchEvent`. 24 checks at each of 412 by 915, 360 by 640,
915 by 412, 820 by 1180 and 1180 by 820: all pass at every size (120 of 120). They cover:
the layer shows nothing in orbit; fly shows the stick and the rocker and, the first time, the
help card; the stick with a second finger turning the view moves the fly camera; holding
"Move up" moves it; the stick returns to rest when the thumb lifts; a ship launched from the
Ship sheet shows the engine pads; Prograde locks the engine and the worker reports "Engine on";
Engines off releases it; the stick while aboard gives "Pushing where you look"; the pads fold;
back in orbit a body is thrown with the throw tool by a touch drag (bodies 2 to 3); the stick
steps aside while a tool is in hand; nothing scrolls sideways; no page error. Every stick,
rocker and pad measured at least 40 by 40 CSS px (the stick 112 px at 412 by 915; by its CSS,
2.3 touch targets, about 92 px, in a window under 500 px tall).

With time paused, the camera after the stick is let go settles exactly as it does after the
W key is let go (same glide of the distance spring, the position still to 2e-3 of a length
unit in 30 frames): the stick leaves nothing held (`shots/t31-drift.mjs`).

### Layout audit

`shots/t31-audit.mjs`: at 360 by 640, 640 by 360, 412 by 915, 915 by 412, 820 by 1180 and
1180 by 820, every panel (Catalog, Editor, Ship, Physics notes) opens from its tab, scrolls to
its end where it is longer than its box, and closes; Settings and Help open and close on
Escape; nothing scrolls sideways; no visible control is under 40 CSS px. What it found:

- A sheet on a phone is 72 percent of the window (the kit's `--sheet-max`): Catalog and
  Physics notes at every narrow size, the Editor at 640 by 360. With a ship flying, the Ship
  sheet is 72 percent too and the picture can be touched at 11 percent of points at 412 by 915,
  3 percent at 360 by 640 (`shots/t31-shipsheet.mjs`).
- The time bar paused at the slowest warp, "Paused (1 second = 1 microsecond)", runs under the
  "+" button at 360 by 640 (text to 387 px, button from 328 px) and 412 by 915 (403 against
  375). The rule recommended to T14 (below) was added to the page and fixed both (text ends at
  318 and 365).
- A phone held sideways at 915 by 412 gets the wide layout: on a first visit the catalog is
  open beside the picture, and the throw tool's palette is a box too narrow for its tabs
  ("Gas c", "Facing the" cut off). At 640 by 360 it gets the narrow layout. Recommended to T14
  below.
- After a tap, a kit button keeps its hover colour (seen on "Move up"): touch screens keep
  `:hover` on the last thing tapped.

### Frame time at the phone tier

`shots/t31-perf.mjs`: 412 by 915, device pixel ratio 2.625, `?tier=phone`, four seconds of a
slow one-finger drag, CPU slowed through DevTools `Emulation.setCPUThrottlingRate`. The GPU
cannot be slowed this way, so these are a desktop GPU's numbers and say nothing about a
phone's GPU. The canvas was 618 by 1373, the lens pass 309 by 687 (scale 0.5). Headless
Chromium here runs at 165 frames per second at most.

| Scene | CPU | Mean frame | 95th percentile | GPU per frame |
|---|---|---|---|---|
| TON 618 with its disk (the hole alone) | x1 | 6.1 ms | 6.2 ms | 3.4 ms |
| | x4 | 6.1 ms | 6.2 ms | 4.2 ms |
| | x6 | 9.4 ms | 18.1 ms | 3.7 ms |
| The solar system | x1 | 6.1 ms | 6.2 ms | 4.4 ms |
| | x4 | 8.0 ms | 12.2 ms | 4.6 ms |
| | x6 | 16.1 ms | 24.3 ms | 7.6 ms |
| GW150914, the last orbits | x1 | 6.1 ms | 6.2 ms | 3.9 ms |
| | x4 | 6.5 ms | 12.1 ms | 4.5 ms |
| | x6 | 13.3 ms | 24.1 ms | 7.9 ms |

All within the 33 ms of 30 fps. Not measured: a disruption with 2,048 particles (no scenario of
one is registered in this build) and the wave grid (no switch for it in the build's panels), so
the merger row is without the grid.

### First load

`shots/t31-load.mjs`: the files fetched before the first frame, gzipped at level 9 in Node:
index.html 0.9 kB, the main script 316.7 kB, styles 9.8 kB, the worker 41.3 kB, the star map
89.9 kB, the icon 0.2 kB: **459 kB** (kB here are 1,024 bytes), under the 500 kB of
architecture section 7. Built again about an hour later, with other plans' work landed
meanwhile, the main script alone was 346.6 kB gzipped and the same set about 490 kB: the margin
is nearly gone. The touch controls are about 3 kB of it (2.7 kB of script, 0.5 kB of styles,
measured as the difference between two builds of the same tree). At 1.6 Mbit/s and four round trips of 150 ms
that is about 2.9 s of transfer. Boot to the first frame at 412 by 915: 5.5 s unthrottled;
10.1 s with the network at 1.6 Mbit/s down, 750 kbit/s up, 150 ms latency and the CPU slowed
four times, moving the bytes uncompressed (the local server does not compress), so an upper
bound. The throttling numbers are Lighthouse's mobile profile as remembered, not looked up.

### Install

Chromium reads `manifest.webmanifest` with no errors (name, `display: fullscreen`, four icons,
all served); its only installability complaint was that the test profile was incognito.
`scripts/serve.mjs` sends the file as `application/octet-stream`; GitHub Pages sends the right
type.

## Changes asked of other plans

Reported through the orchestrator; none is made here. The plan file `plans/T31-phone-and-touch.md`
has the exact text of each.

- **T14 (shell):** mount `TouchControls` in the shell's foot; the manifest link in `index.html`;
  the time bar's wrapping rule; the narrow layout for a phone held sideways; a fold on every
  sheet (the Ship sheet first); a 30 fps cap on phones.
- **T12 (kit):** hover colours only where the pointer can hover.
- **T11 (camera input):** a long-press event; set a resting palm aside.
- **T19 (ship):** one idempotent way to attach the pilot link.
- **T17 (scripts):** the web manifest's media type in `scripts/serve.mjs`.
