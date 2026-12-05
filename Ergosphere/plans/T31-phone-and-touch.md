---
id: T31
title: Phone mode and touch controls
status: in-progress
milestone: build-out
owner: T31 builder (Claude Code subagent)
owns:
  - src/ui/touch/
  - tests/ui/touch/
  - docs/phone-qa.md
  - public/manifest.webmanifest
  - public/icons/
depends: [T00, T11, T12, T14]
updated: 2026-12-04
---

# T31 Phone mode and touch controls

## Goal

The operator's platform answer in full: phones and tablets get a reduced-resolution mode that
still works, with touch controls. The first version already uses pointer events and a narrow
layout; this plan makes a phone a place where the sandbox is good, and proves it.

## Approach

- **On-screen controls** (`src/ui/touch/`), shown on coarse pointers:
  - A mode switch on the canvas edge: look (orbit), fly (a virtual stick for translation and
    drag to turn), and tool (the active tool takes the drag).
  - Ship controls as large pads (prograde, retrograde, radial in and out, engines off) with a
    throttle slider.
  - A compact time control that stays in the thumb's reach: pause and a warp rocker.
  - Gesture help the first time each mode is used.
  - Haptic tick (`navigator.vibrate`, where present) at events: capture, merger peak.
- **Gestures** (through T11's input layer; request changes there rather than adding a second
  path): one finger orbits, two fingers pinch to dolly and twist to roll, two-finger drag pans,
  double tap focuses, long press selects and opens the body's sheet.
- **Layout audit** of every panel at 360 by 640, 412 by 915 and 820 by 1180, portrait and
  landscape: sheets do not cover the thing being edited when avoidable (the sheet goes half
  height and the camera shifts the subject into the free half); safe-area insets; no control
  under 40 CSS px; no hover-only affordance. Fixes inside other plans' paths are reported to
  their owners, not made here.
- **Performance at the phone tier**: confirm the tier is chosen on real devices; measure frame
  time for the hole alone, the solar system, a disruption with 2,048 particles and a merger
  with the grid on; adjust `TIER_BUDGET.phone` by contract change request if the numbers
  demand it. Thermal behaviour: if frame time climbs steadily, the controller should lower
  the scale rather than stutter; add a "battery saver" cap at 30 fps, on by default on phones.
- **Loading on a phone connection**: first load size and time on a throttled profile; defer
  what the first picture does not need (the tour, missions, sound, the fluid's shaders).
- **Devices.** The operator's test devices are an Android phone and tablet (Chrome). There is
  no iPhone to test on: Safari is checked only as far as Playwright's WebKit build allows, and
  the README says which browsers were really used. Record in `docs/phone-qa.md` what was
  tested on what, by whom, with the numbers.
- **Install hint**: a web manifest and icons (`public/`, relative URLs) so it can be added to
  a home screen, landscape allowed. The `<link>` in `index.html` is T14's to add on request. No
  service worker in this plan.

## Checks

- Node: gesture recognition from recorded pointer sequences (tap, double tap, long press,
  pinch with twist, a palm resting while one finger drags); control-state reducers.
- Playwright at the three sizes with touch emulation, both orientations: every panel opens,
  scrolls and closes; nothing overflows; every control at least 40 px; the ship can be flown
  and a body thrown using touch events only.
- On the operator's Android phone and tablet (asked of the operator through the orchestrator;
  not something an agent can claim): the four measured scenes hold 30 fps at the phone tier,
  no context loss in ten minutes, sound starts on the first tap. Recorded as observed, with
  the device and browser version, or recorded as not yet done.
- First load under 500 kB gzipped before deferred parts; time to first picture on the
  throttled profile printed.
- `npm run check:task -- T31` passes.

## As built (2026-12-04)

Where this differs from the Approach above, this section is right.

Files: `src/ui/touch/` `index.ts` (front door), `TouchControls.tsx` and `touch.css` (the
controls), `stick.ts` (the stick's arithmetic), `state.ts` (mode, first-use help, folded
pads; reducer and storage under `ergosphere.touch.v1`), `haptics.ts` (event to buzz, rate
limited); `tests/ui/touch/` (27 tests in 4 files); `public/manifest.webmanifest`;
`public/icons/` (`icon.svg`, `icon-maskable.svg`, PNGs at 192, 512, maskable 512 and 180 for
Apple, rasterised from the SVGs with Chromium); `docs/phone-qa.md` (what was tested, with the
numbers).

- **`TouchControls({ app, camera, toolActive?, force?, storage?, pilot? })`**: shown on a coarse
  pointer only (it watches `(pointer: coarse)` itself). `camera` is `{ rig, setStick }`, which
  T11's controller is as it stands. In the orbit rig it shows nothing. In the fly rig: a stick
  (right and forward; a dead zone of 0.12 of its radius, then quadratic to 1) and an up and
  down rocker, both through `setStick`; the stick also takes the arrow keys and W A S D when it
  has the focus. In the ship's rig: the same stick and rocker (the ship rig reads the stick as
  a push along the view) and, while a ship exists, pads for Prograde, Retrograde, Inward,
  Outward and Engines off and a throttle slider, through T19's pilot store; the pads fold to
  one button. A help card the first time fly and ship are used. A buzz at a capture, a
  merger's peak and a lost ship, at most one per 0.4 s except the peak, only after the visitor
  has touched the page.
- **Not mounted yet.** The shell has no plug-in point for an overlay. It is tried on the built
  site through a scratch build configuration that applies the shell change below at build time.

### Asked of other plans (exact changes; T31 edited none of them)

1. **T14, `src/ui/shell/Shell.tsx`:** add `import { TouchControls } from '../touch/index';` and,
   as the first child of `<footer class="eg-bottom">` in `ShellView`, render
   `<TouchControls app={shell.app} camera={shell.camera} toolActive={shell.activeTool.value !== null} />`
   at both widths.
2. **T14, `index.html`:** in `<head>`, `<link rel="manifest" href="./manifest.webmanifest">` and
   `<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png">` (the theme colour is there).
3. **T14, the time bar** (the orchestrator's report from T19): at 360 and 412 px wide,
   "Paused (1 second = 1 microsecond)" runs under the "+" button. In `shell.css` add
   `.eg-time__warp { grid-template-columns: minmax(0, 1fr); }` and
   `.eg-time__rate { max-width: 100%; white-space: normal; overflow-wrap: anywhere; text-wrap: balance; }`
   (with `.eg-time__warp { min-width: 0; }`, already there below 900 px). Tried in the page:
   the text wraps to two lines and ends 10 px before the button at both widths.
4. **T14, the Ship sheet covering the view** (the orchestrator's report from T19): a sheet is 72
   percent of a phone (`--sheet-max`); with a ship flying the picture can be touched at 11
   percent of points at 412 by 915 and 3 percent at 360 by 640. In `DockedPanel`, when narrow,
   give the kit's `Panel` `collapsed` and `onCollapse` (state per panel, as `ToolPalette` does),
   so any sheet folds to its title bar. With the touch controls mounted, the ship is flown from
   the pads and the stick with the sheet closed; T19 may also choose to show its heads-up strip
   (`ShipHud`) above the folded sheet.
5. **T14 and T12, a phone held sideways:** at 915 by 412 the layout is the wide one (narrow is
   width below 900 only), the catalog opens by itself beside the picture, and the throw
   palette cuts off its own tabs. Make the narrow test
   `(max-width: 899px), (pointer: coarse) and (max-height: 500px)` in `layout.ts` (`isNarrow`
   would need the height), the boot's `narrowQuery`, `shell.css` and the kit's `theme.css` and
   `panel.css`; and open the catalog on a first visit only on a fine pointer.
6. **T12, `controls.css`:** wrap the `:hover` rules of `.ek-btn` in `@media (hover: hover)`. On
   a touch screen the last button tapped keeps its hover colour (seen on "Move up").
7. **T11, `gestures.ts`:** a long press. Today a touch held still past 500 ms gives nothing (no
   tap, no drag; `tests/ui/touch/gestures.test.ts` pins this). Suggested: in `lift`, a lone
   touch that did not drag and was held 500 ms or more gives a `Tap` with `long: true`; the
   shell then selects the body and opens the editor's sheet.
8. **T11, `gestures.ts` and `input.ts`:** a resting palm. A still second touch turns a
   one-finger drag into a pinch and pan (pinned by the same test). Suggested: carry
   `PointerEvent.width` and `height` in `PointerSample` and leave out a touch whose contact is
   over about 35 CSS px (a guess, not measured on a device). Android may already reject palms
   before the browser sees them (assumed, not checked).
9. **T19, `src/ship/link.ts`:** export an idempotent `ensurePilotLink(app)` (the `WeakSet` that
   `ShipView` keeps) and use it in `ShipView`. Today `TouchControls` and `ShipView` each keep a
   set of their own, so with both the link is attached twice and each change of the engine is
   sent twice (harmless, but each command restarts the worker's integrator).
10. **T14, `loop.ts`:** the battery saver of the Approach (a 30 fps cap, on by default at the
    phone tier, a switch in the settings) is the loop's to do. **T06:** lowering the lens scale
    when frame time climbs is the adaptive controller's.
11. **T17, `scripts/serve.mjs`:** `'.webmanifest': 'application/manifest+json'` in `TYPES`.
12. **Deferred loading:** the first load was 459 kB gzipped at the first measurement and about
    490 kB an hour later, against 500 kB. The main script is the whole of the growth. Moving
    panels' heavy parts behind dynamic imports (the registry's note says so) is for each
    panel's owner; the orchestrator should pick which.

Measured (details and numbers in `docs/phone-qa.md`): `npm run check:task -- T31` PASS (27
tests); the touch flow 24 of 24 at each of five sizes; the layout audit at six sizes; frame
time at the phone tier with the CPU slowed six times at most 16.1 ms mean (the solar system);
first load 459 kB gzipped then about 490 kB; manifest read by Chromium with no errors. Not
done: any real device, Safari, a disruption scene, the wave grid, GPU throttling (DevTools
cannot slow the GPU).

## Progress

- [x] On-screen controls (the mode switch is the shell's camera switch: see the Decision log)
- [ ] Gestures through the input layer (long press and palm asked of T11; the rest tested)
- [x] Layout audit and reports to owners
- [x] Phone-tier measurements (emulated; no budget change asked)
- [ ] Deferred loading (reported, not T31's paths)
- [x] Manifest and icons (the `<link>` asked of T14)
- [ ] Device results recorded (the operator's; `docs/phone-qa.md` lists them as not yet done)

## Decision log

- 2026-12-04. A real-device result is the operator's to give; emulation is recorded as
  emulation.
- 2026-12-04. No mode switch of T31's own. The shell already floats its camera switch (orbit,
  fly, ship) and the tool buttons above the time bar on a phone; the controls follow the rig.
  Two switches could disagree.
- 2026-12-04. No time control of T31's own. On a phone the shell's time bar already sits at the
  foot of the screen in the thumb's reach, with pause and the warp buttons at 40 px.
- 2026-12-04. Help for looking round starts as seen: the shell's first-visit hint says the same.
- 2026-12-04. The stick's response is quadratic past a dead zone: a resting thumb asks for
  nothing and small pushes are fine; full push is 1, which the rigs already scale.
- 2026-12-04. The controls sit in the shell's foot, in the page's flow above the camera switch,
  not over the middle of the picture; the layer takes no pointer events, only its boxes.
- 2026-12-04. The pads use the ship panel's words (Prograde, Retrograde, Inward, Outward) so
  the two say the same thing; Normal and Antinormal stay in the panel, to keep the pads to a
  thumb's width.
- 2026-12-04. The pilot link is attached here too when the ship's controls show, because the
  ship panel attaches it only when its sheet opens; see change 9.
- 2026-12-04. Haptics only after user activation, at most one buzz per 0.4 s except a merger's
  peak; nothing where `vibrate` is missing.
- 2026-12-04. The manifest says `display: fullscreen` with `standalone` as a fallback and
  `orientation: any`; no service worker, as the Approach says.
- 2026-12-04. No `TIER_BUDGET.phone` change asked: the emulated numbers give no reason, and only
  a real phone's GPU could.
