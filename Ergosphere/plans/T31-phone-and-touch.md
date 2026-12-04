---
id: T31
title: Phone mode and touch controls
status: planned
milestone: build-out
owner: unassigned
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

## Progress

- [ ] On-screen controls and mode switch
- [ ] Gestures through the input layer
- [ ] Layout audit and reports to owners
- [ ] Phone-tier measurements and budget changes
- [ ] Deferred loading
- [ ] Manifest and icons
- [ ] Device results recorded

## Decision log

- 2026-12-04. A real-device result is the operator's to give; emulation is recorded as
  emulation.
