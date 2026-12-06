---
id: T05
title: Game state and user interface
status: todo
owns:
  - src/game/
  - src/ui/
  - tests/game/
  - tests/ui/
depends: [T00]
---
## Goal
architecture.md section 2 and the `GameStore` contract (`src/contracts/store.ts`): all game logic
(level flow, claim judging, stars, saving, share links, lab) and the whole Preact interface,
including the radiograph canvases.

## Approach
- `src/game/store.ts` exports `createStore(deps: StoreDeps): GameStore`. Signals from
  @preact/signals. Engine calls are serialized so fast clicks cannot interleave; a level change
  cancels a running exposure. `src/game/judge.ts` judges claims exactly as `level.ts` documents
  (use src/geometry's distance helpers if present, else write your own shape distance there).
  Progress and settings are saved through `deps.storage`, surviving a null or throwing storage.
  Share links: `#lab=<base64url JSON>` restoring site, secrets, placements; validate what is
  read (sizes, finite numbers, counts) and ignore a bad link.
- `src/ui/App.tsx` exports `App({ store }: { store: GameStore })` and `src/ui/styles.css`. The
  3D canvas is behind (id `stage`, owned by the app); the UI overlays it and never covers the middle
  of a desktop screen. Panels: title, campaign list (stars, lock nothing), level field book,
  instruments (radiograph canvas per detector with the four image modes, colour legend, cursor
  readout in plain words: angle off the axis, muons counted, expected, sigma, rock thickness),
  3D picture controls, claim bar with sliders and the confidence meter, result card, lab editor
  (add/edit/remove hidden bodies: room or dense block, sphere or box, position and size sliders,
  reveal toggle, surprise me, weather, share link).
- The panels report how much of the window they cover through a prop or an event the app can read:
  export `useInsets` or call `onInsets` given to App (`onInsets?: (i) => void`).
- Keyboard: every action reachable; focus visible; Escape closes or cancels. Phone (< 760 px wide):
  panels become bottom sheets with tabs, nothing overflows sideways, touch targets >= 40 px.
- Look: dark smoked glass panels, brass rules, ivory type, system serif headings and sans body,
  cyan = emptier, magenta = denser, plus a hatch or shape so colour is not the only cue. Words:
  plain, short, concrete; no jargon without a gloss; numbers with units.
- A "How it works" panel reachable from the title and from a level: three pictures-in-words steps.
- Tests: judge, store flows (with a fake engine in the test), saving, share-link round trip.
  UI components are tested lightly; the smoke test covers them in the browser.

## Done when
- A dev harness or tests show every screen renders; `npm run check:task -- T05` passes.

## Progress

## Decision log
