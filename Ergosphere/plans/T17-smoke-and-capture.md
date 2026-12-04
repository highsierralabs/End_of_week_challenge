---
id: T17
title: Smoke test and capture scripts
status: in-progress
milestone: first-version
owner: unassigned
owns:
  - scripts/smoke.mjs
  - scripts/serve.mjs
  - scripts/shot.mjs
  - scripts/clip.mjs
depends: [T00, T14]
updated: 2026-12-04
---

# T17 Smoke test and capture scripts

## Goal

`npm run smoke`: prove the built site works the way a visitor meets it (architecture §10), and
keep proving it as build-out plans add features. Plus the scripts that take screenshots and
clips for review and for the README.

## State

The scaffold's `scripts/smoke.mjs` (0.1) and `scripts/serve.mjs` exist and pass: they serve
`dist/` under `/ergosphere/`, boot the page in GPU Chromium at a desktop and a phone size and
check the hook, WebGL2, sideways overflow, outside requests and page errors. This plan replaces
the body of the smoke test once the shell (T14) is in. It can be written against the hook
contract before then.

## Approach

All through the real page and `window.ergosphere` (`ErgosphereHook` in the contracts; ask T00
for additions). One ASCII line per check, `smoke: PASS` or `FAIL`, exit code.

First-version checks, desktop size (1440 by 900):

1. Boots under the subfolder; no request leaves it; no page error (kept from 0.1).
2. Shader self-tests (T02, T03 through T01's harness): GLSL against the Float64 reference,
   worst relative error printed and bounded.
3. Loads Sagittarius A* from the catalog by clicking it. Captures a frame at a fixed size with
   the disk off: the shadow's diameter is `2 sqrt(27) M` at spin 0 within 2 percent (set spin
   through the editor's field, not the hook).
4. Disk on, camera at 80 degrees inclination: the approaching side is brighter than the
   receding side by at least the factor the reference predicts minus a margin; the image is
   not black, not saturated, and has no NaN texels (the pipeline exposes a count).
5. The sky: with no hole in view, the brightest texel sits at Sirius's projected position.
6. Loads the intruder scenario, runs to a set simulation time at high warp: energy conserved to
   1e-8, at least one planet's semi-major axis changed, the achieved warp reported, no body at
   NaN.
7. Editor: change a planet's mass by typing a value with a unit; the snapshot shows it; undo
   restores it.
8. Share link: copy, open in a new page, the scene is the same.
9. Every control in every open panel has an accessible name.
10. Frame time at the desktop tier: median under 16.7 ms over 300 frames with the hole filling
    a third of the screen (printed; asserted with a wide margin, since the machine may be busy).

Phone size (412 by 915, touch): boots at the `phone` tier, loads a hole, a one-finger drag
orbits and a pinch zooms (synthesised pointer events), a panel opens as a sheet, nothing
overflows, no page error.

Then once on the software renderer (`--use-angle=swiftshader`): the page boots and either
draws at the lowest tier or shows its plain explanation; it must not hang or throw.

Each build-out plan adds its checks in a section of its own in this file and in the script,
through a revision of this plan (the plan's builder writes the check; this plan's owner merges
it): the ship's clock, a throw, a disruption with fallback, a merger with a chirp and remnant
values, the wave displays, sound starting on a gesture, every tour step, every mission's
goal being reachable.

**Capture scripts**: `shot.mjs` (`--url`, `--out`, `--size`, `--wait`) and `clip.mjs` (frames
to a GIF through the ffmpeg that Playwright installs, or a WebM), both driving the built site
in GPU Chromium. Output goes to `shots/` (not tracked) unless told otherwise.

## Checks

- `npm run build && npm run smoke` passes on the development machine, three runs in a row.
- Breaking a physics constant on purpose (the factor 27, the Doppler sign) makes the smoke test
  fail at the named check; restore it afterwards. Record that this was tried.
- The script leaves no server or browser running, also when a check throws.

## Progress

- [x] `serve.mjs`
- [x] Boot checks at both sizes (0.1)
- [ ] Hook-driven first-version checks
- [ ] Software-renderer run
- [ ] `shot.mjs`, `clip.mjs`
- [ ] Deliberate-break trial recorded

## Decision log

- 2026-12-04. The smoke test measures physics in the picture (the shadow's size, the bright
  side), not only that something is drawn: a wrong sign still draws a pretty disk.
