---
id: T14
title: App shell
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/app/
  - index.html
  - src/ui/shell/
  - tests/app/
  - tests/ui/shell/
  - public/favicon.svg
depends: [T00, T06, T08, T11, T12, T13]
updated: 2026-12-04
---

# T14 App shell

## Goal

The page: boot, the canvas, the frame loop that ties worker, camera and pipeline together, the
layout that hosts the registered panels, the time bar, and the test hook. It replaces the
scaffold's placeholder `src/app/main.ts` and `index.html`.

## Approach

- **Boot** (`src/app/main.tsx`): create the graphics kit; if there is no WebGL2 or no float
  target at all, show a plain explanation and set `window.ergosphere.error`. Otherwise pick
  the tier, start the sim client, create the store, camera and pipeline, compile shaders behind
  a progress line, load the scene from the URL fragment or the last session or the default
  (Sagittarius A*), and set `window.ergosphere.ready`.
- **Frame loop** (`loop.ts`): on each animation frame: read input; `advance` the worker to the
  store's target time (one in flight at most); take the newest snapshot; update the camera;
  `pipeline.render`. Pause the loop when the tab is hidden. Report frame statistics.
- **Layout** (`src/ui/shell/`): full-window canvas; panels from `src/registry/panels.ts` docked
  left and right with a rail of icon tabs to show and hide each; the time bar along the
  bottom; a top bar with the scene's name, the catalog button, undo, redo, share, sound,
  settings and help. Below 900 px: one panel at a time as a bottom sheet over the canvas, the
  rail becomes a bottom tab bar, the time bar stays in reach. The canvas keeps the whole
  window; panels float over it.
- **Time bar**: pause and play, single step, warp down and up with the value shown as
  "1 second = 3.2 days", the achieved warp and its limiter when they differ, simulation time
  elapsed (and a calendar date when the scene has an epoch), Reset.
- **Settings**: quality tier (auto or chosen), units per dimension, bloom, exposure trim, true
  colour, reduced motion, the debug HUD.
- **Selection and labels**: click a body on the canvas to select it (using T11's `project` to
  find the nearest drawn body); a label and a ring follow the selection; double-click focuses
  the camera on it.
- **Keyboard**: space plays and pauses unless a control has focus; comma and period change
  warp; F focuses the selection; Escape closes the top sheet; `?` shows the shortcut list.
- **Errors**: a layer or system disabled by the pipeline or the worker shows one dismissible
  notice naming it; an uncaught error shows a recoverable message with Reset.
- **Test hook** (`hook.ts`): implements `ErgosphereHook` from the contracts.
- **First-visit hint**: three short lines on how to look around, dismissed by any input.
- `index.html`: keep the relative URLs, the no-script note and the boot background.

## Interfaces

`window.ergosphere`; nothing else is imported from the shell by other plans.

## Checks

- Node (`tests/app/`, `tests/ui/shell/`): the loop's ordering with fakes (never two `advance`
  in flight; a late snapshot is not drawn twice); layout reducer for both widths; shortcut
  handling does not fire inside a text field.
- In the browser on the development machine at 1440 by 900 and 412 by 915, production build
  served under a subfolder: boots to Sagittarius A* in under 5 seconds on a warm cache;
  panels open and close; time bar works; a click selects a planet in the solar-system scene;
  no page error; nothing overflows; every control has an accessible name.
- With the tier forced to `phone`, the frame rate target of architecture §7 is met on the
  development machine (a necessary check, not a sufficient one: real phones are T31's).
- `npm run build` output has no absolute URL.
- `npm run check:task -- T14` passes.

## Progress

- [ ] Boot and failure paths
- [ ] Frame loop
- [ ] Layout at both widths, panel hosting
- [ ] Time bar
- [ ] Settings
- [ ] Selection, labels, keyboard
- [ ] Test hook
- [ ] Browser checks at both sizes

## Decision log

- 2026-12-04. Panels float over a full-window canvas rather than shrinking it: the picture is
  the product, and the lens pass's cost should not change when a panel opens.
