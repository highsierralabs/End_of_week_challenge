---
id: T10
title: The guided tour
status: done
owns:
  - src/tour/
  - tests/tour/
depends: [T05, T07]
---
## Goal
A skippable, narrated tour that teaches the whole idea in about a minute and a half by running the
REAL game on level 1 (the test block): cosmic rays, muons, rock stops some, a telescope, counting,
the radiograph forming, the excess, the claim, the dig. Then it hands over with a clean level.

## Approach
- `src/tour/` holds the steps (a typed script: caption text, camera pose, an action on the store or
  scene, how long to hold, what to highlight in the interface), a Preact `Tour` component (caption
  card, progress dots, Back, Next, Pause, Skip; keyboard: arrows, space, Escape; focus managed;
  reduced motion: no autoplay, step by hand) and its logic.
- It drives the real store actions (`startLevel`, `addDetector`, `expose`, `setView`, `startClaim`,
  `updateClaim`, `submit`...) and the scene's `flyTo`, so everything the visitor sees is the real
  simulation. It must leave a clean state: telescope removed, counts cleared, no claim, no result,
  progress and stars not saved by the tour.
- Edits outside `src/tour/` are allowed while plans T05 and T07 are idle (record them in the
  decision logs of those plans): a Tour button on the title and in the in-level help that starts it,
  mounting `Tour` over the UI, passing `flyTo` from the scene (src/app), and not breaking the
  existing "How it works" panel.
- Words: plain, short, true. Physical claims carry the model's own numbers (about one muon per
  square centimeter per minute at sea level; rock stops the low-energy ones; a few hundred meters of
  rock leave about 1 in 100 or fewer). No claim the validation page does not support.

## Done when
- The tour runs end to end in the production build in GPU Chromium, no console errors, leaves a clean
  level 1; Escape and Skip work at every step; keyboard-only works; phone layout fits; screenshots
  of each step looked at; `npm run check:task -- T10`; the smoke test (`npm run smoke`) still passes
  once T09 is unblocked and gains a tour check.

## Progress
- 2026-12-05: done. `src/tour/`: `steps.ts` (the script: eleven stops, about 90 s), `logic.ts` (what to change
  in the game for a stop, where the patch is, the clock), `camera.ts` (the camera path), `controller.ts`
  (the player), `Tour.tsx` and `tour.css` (card, dots, phone cards, curtain). The interface mounts it
  from `src/ui/App.tsx`; the title's Tour button, the help panel's "Take the guided tour" and
  `boot.ts` (which passes the scene and the sound) are the small co-edits, recorded in plans T05 and T07.
- The stops, each real: 1 Rain from space (the sky, camera tilting down from the stars), 2 Falling through
  everything (about one muon a minute per square centimeter; over this roof more than 200,000 a second),
  3 Rock stops some (1 in 15 through 30 m, 1 in 150 through 100 m), 4 The test block, 5 A muon telescope
  (`addDetector`), 6 Count for a day (`expose(1)`, the Counted picture), 7 Count for a week
  (`expose(6)`, the Excess picture), 8 What cyan means, 9 A line of sight (sight lines on; a second
  telescope would give the distance), 10 Mark it, then dig (`startClaim`, `updateClaim` on the patch
  found from the strongest line of sight at 18 m, then the stone opens), 11 Your turn (a fresh level,
  Play level 1 or Watch again).
- Tests: 73 in `tests/tour/`: the script (stops, 75 to 100 s, two sentences, ASCII, American spelling,
  possible states, beats), every number in the captions against the model (flux at the block's altitude,
  the roof, 1 in 15 and 1 in 150, 18 m, the pad) and the recipe run on the real local engine (a day then a
  week, strongest line to 18 m lands within 1.5 m of the room), the pure logic, the camera maths
  (position and speed continuous, no wobble), the player against the real store with a fake engine and
  scene (every stop shown, Back and Next, a count cut short, skipping at every stop leaves a fresh level 1
  and writes nothing, torn down, taken elsewhere, a second run, playing by itself, pausing), and the
  interface in the fake DOM (both layouts). Checked by mutation: dropping the closing `startLevel` and
  shifting the plane of the patch each fail tests.
- Browser (headless Chromium on the GPU, production build served under a subfolder; scratch scripts and
  screenshots in `shots/tour/`, git-ignored): the whole tour played at 1920x1080, 1366x768, 390x844,
  360x640 and 844x390 with no console message of any kind; a screenshot of every stop looked at and the
  camera, captions and card fixed from them; skip at each of the eleven stops (a dot, then Escape) leaves
  level 1 clean (nothing placed, counted, marked or opened, stars and storage unchanged); the way out at
  the end; Space, arrows, Escape, Tab stay in the card; Back and Next keep the game honest; reduced
  motion steps by hand and never plays itself; the card never covers the radiograph; the camera moves
  every moment (no window of 3.9 s without movement); 14 keys in 600 ms and Escape during the opening
  fade are survived; phone touch targets are at least 40 px and nothing overflows sideways.
- `npm run smoke` still passes except its one known failing check (the 3D picture's strongest spot of
  level 1, plan T02 or T03; see T07). It does not yet check the tour: T09 should add one (start the tour
  from the title, wait for "1 of 11", press Escape, expect a clean level 1, no console message).

- 2026-12-05 (visitor-QA fixes, edited by the T05 agent while T10's author was idle): a skipped tour now
  returns the visitor to where it began (title, list of expeditions, the lab, or a fresh copy of the level they
  were on) instead of always landing on level 1; only a finished tour ("Play level 1") opens level 1. The
  controller records the origin when `start()` runs (`returnHome` in `controller.ts`). `Tour.tsx`: a calm
  "Preparing the tour..." card while the level opens behind the curtain (the first ~1.2 s had nothing to read),
  and a real focus trap on the card (`useFocusTrap` from `src/ui/focus.ts`; App returns focus on leaving).
  `tour.css`: the preparing card. In `src/ui/App.tsx` the tour now asks first ("Leave this attempt for the
  tour?") when it would clear counts on a level or lab the visitor is working on. Tests: `tests/tour/
  controller.test.ts` starts from level 1 by default and gains "where a skip goes" (title, campaign, another
  level, lab; finished still opens level 1; no camera flight when returning to a screen of its own);
  `tests/tour/ui.test.tsx` expects a skip from the title to land on the title and gains the preparing card
  and the confirmation (stay, go ahead and return, nothing to lose).

## Decision log
- **The dig is shown, not submitted.** `store.actions.submit` records stars in the visitor's progress and
  in storage, and a wrong claim would cost a star ceiling, and the store has no way to take either back.
  So stop 10 does everything else for real (a telescope, a week of counts, the strongest line of sight, a
  marker placed with `startClaim` and `updateClaim`) and opens the stone with the scene's own
  `reveal`, the call the real dig ends in, plus the dig and chime sounds. The distance on the card is
  measured from the real marker to the real room. Nothing is saved, so no cleanup is owed.
- **The marker is read off the counts, not off the answer.** It goes where the strongest "more muons"
  line of sight crosses 18 m, the height the old drawings give in level 1's goal: the same recipe the
  level teaches. A test runs that recipe on the real engine and checks it lands within 1.5 m.
- **A fresh level 1 at every exit.** Finishing, skipping, Escape, tearing down all end in
  `startLevel('test-block')`, which resets telescope, counts, marker, picture mode, hints and the busy
  state, and `scene.reveal(null)` shuts the stone. If something else takes the screen (a shared link) the
  tour steps aside and does not drag the game back. Starting the tour from the help panel of another level
  leaves that attempt: the panel says nothing, and the tour always opens level 1.
- **Every stop is an absolute state**, not a change from the stop before, and the player reconciles the
  game to it (`plan`). That is what lets Back, Next, a click on a dot and a fast key all work: going back
  from a week to a day clears the counts and counts one day again. The days counted are read from the
  telescope's own picture, not the engine's day count, which a removed telescope leaves behind.
- **Things happen a little way into a stop** (beats): the telescope is put down once the camera has
  arrived, the day is counted after the radiograph has slid in, the stone opens after the marker is down.
  With reduced motion there is no timeline, so a stop shows its final state at once.
- **The camera is driven here, frame by frame,** through `scene.flyTo(pose, 0)`. The scene's timed
  flight eases to a stop at every arrival, and a stop is no place to stand still. Each leg is a cubic
  Hermite curve that starts at the speed the camera has and ends at the stop's slow drift, turned to go
  the way the camera was already going (a camera that stops and creeps back looks hesitant). Position and
  speed are continuous across stops and under Back and Next. Measured at full frame rate: no window of
  3.9 s in which the corners of the block moved less than 13 px, no gap between frames over 60 ms.
- **The interface behind the tour is the real one.** On a wide window the radiograph is the level
  screen's own right panel, shown from the stop that counts (its mode tabs follow the tour); the field
  book, guide and claim bar fade out and the tour's card stands in the left column. They stay laid out,
  so the scene is told the same insets as in play and the camera framing does not jump. On a phone the
  whole level screen is hidden and the tour has two small cards of its own (the radiograph on top, the
  caption below) that mark themselves `data-inset`. The interface is `inert` and a shield stops the 3D
  scene being dragged or tapped (a pad click would add a telescope) while the story plays.
- **Captions are checked.** Every number is a test against the model (see Progress). The scale of the
  drawn muons is said (the picture draws only a few). Not said, because the model does not support it:
  anything about particles other than muons, multiple scattering, or real sites. The last card says the
  block and its room are invented.
- **Keyboard.** Arrows and Page keys step, Home and End jump, Space pauses (captured, so a focused button
  does not also click), Escape leaves; all captured before the interface's own Escape, which would cancel
  the marker. Past the last stop the arrows do nothing: only the button or Escape leaves, never a held
  key. The card is a dialog that takes focus; the live region stays put while its words change.
- **Reduced motion** is read once at the start: no autoplay, no Pause button, no camera animation, no
  fades; a stop shows its final state when reached.
- **Not done / weak:** the tour has no sound of its own beyond the game's (place, count, dig, chime); the
  streaks of muons in play mode are sparse and the tour cannot make them denser without a count running
  (the scene owns the rates); the title screen's Tour card and the "How it works" link both exist now,
  so the old three-picture panel is one click further than it was; nothing was listened to or tried on a
  phone, only emulated (touch events, 390x844, 360x640, 844x390).
- **Co-edit by the T05 owner, from the independent review (2026-12-05).** `src/tour/controller.ts`: the tour watches the
  game from its first moment (Back during "Preparing the tour" ends it and does not open level 1 over the
  visitor; its own opening of level 1 is told from the visitor's by a flag); the wait for the game is bounded
  (`prepareMs`, 15 s) and, when the engine never answers, the visitor goes back where they were; the level is
  checked again before the first stop; a sleep ends when the tour leaves; the chime after the dig is dropped
  when the stone closes, so a second dig within 1.5 s plays only its own. `src/tour/Tour.tsx`: the
  preparing card has a Skip button. Tests in `tests/tour/controller.test.ts` and `tests/tour/ui.test.tsx`.
- **Edit by the T05 owner (2026-12-06, plan T05 revision 4).** `src/tour/tour.css`: the dots' hit area is 24 px square around the
  8 px dot (it was 18 x 24), checked by `tests/ui/styles.test.ts`.
