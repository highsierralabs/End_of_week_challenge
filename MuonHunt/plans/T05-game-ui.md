---
id: T05
title: Game state and user interface
status: done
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
- 2026-12-05: done. `src/game`: `store.ts` (createStore, MuonStore), `judge.ts`, `lab.ts`, `limits.ts`,
  `save.ts`, `share.ts`. `src/ui`: `App.tsx` plus the screens (`Menus`, `LevelScreen`, `FieldBook`,
  `Telescopes`, `CountDock`, `Instruments`, `Radiograph`, `ClaimBar`, `ResultCard`, `LabEditor`,
  `HowItWorks`), the pure parts (`pixels.ts`, `format.ts`, `guide.ts`, `names.ts`) and `styles.css`.
- Tests: 181 in `tests/game` (judge, store flows with a fake engine including races, saving, share
  links) and `tests/ui` (formatting, radiograph maths and drawing, next-step guide, and the whole App
  rendered by Preact into a small fake DOM: every screen, desktop and phone layouts, buttons driven).
  Checked by mutation: breaking detector-day accounting, cancel handling, the epoch guard and the
  wrong-claim cap each fails a test.
- Looked at in headless Chromium with the real store, real sites and the in-thread engine, with a
  painted dusk standing in for the scene (harness in `shots/ui/`, not shipped, git-ignored):
  1920x1080, 1366x768, 390x844, 360x640 and 844x390, every screen. No console messages, no sideways
  overflow, the middle of the window is the canvas on every desktop screen, phone touch targets are
  at least 40 px, keyboard focus rings show, Escape closes the dialog, cancels the marker and puts
  the result away.
- 2026-12-05 (integration pass, against the real scene; screenshots in `shots/ui/real/`, driver
  `shots/ui/real.mjs`): the result card waits for the stone to open (a small "The stone is opening"
  bar with "Show the result now", focused so Enter works; 2.2 s; none with reduced motion or when the
  card is brought back); the first-minute guide is tied to par (says "1 day first" when a week would
  blow par, counts down detector-days left, warns that air pressure can fake a signal while the
  correction is off); count buttons show the run (active button, "day 3 of 7", bar); "?" explains
  detector-days and counted vs expected, with units; readout numbers carry units; after a miss "Try
  again" is the main button; peak labels keep clear of the N/S/E/W letters; the phone sheet is
  near-opaque. 192 tests.
- 2026-12-05 (visitor-QA pass): the three-column layout now needs 420 px of scene between the panels:
  under 1120 px of width (a 1366 px laptop at 150% zoom, a tablet) the interface is the sheet, at the right
  in landscape (`is-side`) and at the bottom in portrait; the result card and claim bar scroll inside
  themselves and never leave the window. On a laptop (height under 800 px) the briefing folds to a card of
  about 16 em that scrolls, with "Read the whole briefing"; the goal, the hint link, the legend and the
  readout stay in view, and the 3D controls sit behind "Adjust". Sliders are named by their label and read
  their value in words; arrow keys move a marker by a voxel (Shift: a tenth); a real focus trap for the
  dialogs (`src/ui/focus.ts`); focus follows the interface (screen headings, placed telescope, marker, count
  button); page title per screen; one calm live region (`Announcer.tsx`) for milestones instead of live
  numbers; "Sound" as one name with a pressed state. Messages: a wrong claim says which part was wrong, the
  direction, and why a high evidence number does not contradict it; a two-star result says why; the guide
  keeps suggesting another spot (and a bigger telescope) past par and leads with it after twice par; Run is
  explained beside its button and ends at 365 days with a message; share links validate pad duplicates,
  bounds and height and the Copy button says "press Ctrl+C" when it cannot copy; the tilted telescope's
  orientation is stated; one-decimal marker positions; 12 px minimum and 40 px targets on the sheet.
  Tests: 307 across `tests/game`, `tests/ui`, `tests/tour`.
- Not done here (other plans): the 3D scene's reaction to `onInsets`, sound, the app wiring and share
  hash handling (T07), and the browser smoke test (T09). The Sky and Validation links point at
  `./sky.html` and `./validation.html` (T08).

## Decision log
- **Detector-days are spent, not present.** `exposure.detectorDays` in the store's signal is
  detector-days spent in this attempt (telescopes placed at the time times days actually run). It
  keeps the days of removed or moved telescopes and of cleared counts, so par cannot be beaten by
  tidying up. The engine's own figure is replaced in that one field.
- **Seeds.** Engine seed is FNV-1a (32 bit) of the level id; the lab uses `lab:<site id>`; retry reuses
  the seed (operator note from the level designer).
- **Claim rules.** A `locate` claim is right when the marker's distance to the target's surface is
  within `toleranceM` and its sign matches; precise when its distance to the target's centre is within
  `preciseM`. `nothing` and `choose` are precise when right. Stars: 1 right, 2 precise, 3 precise and
  within par. A wrong claim caps that level at two stars from then on (saved, so it survives a
  reload); the result says so. A dig needs some counts first.
- **One answer, then the stone is open.** After a result is put away the level stays closed to counts,
  telescope changes and claims until Retry; the lab reopens instead.
- **Run** counts up to a year (365 days) until Stop. Changing a telescope, resetting counts or
  switching the barometer stops a run first.
- **Engine calls** go through one queue; the telescope list, the confidence and the 3D picture are
  coalesced, so a slider drag sends one update. Work for an older level (epoch) is dropped. Engine
  errors become a toast, never a blank page.
- **Extras beyond the contract**, on `MuonStore` (assignable to `GameStore`): `toast`, `dismissToast`,
  `openShareLink(hash)`, `today()`, `idle()`. `dispose()` stops the engine but does not dispose it.
- **Share links** open with the hidden things hidden, so a friend can hunt them; a link is validated
  (length, base64url, version, site, counts, finite numbers, pads) and ignored whole when bad.
- **Positions** read as meters east and north of the middle and height above ground (north is -z),
  the way the hints write them. The sigma picture is called "Excess" (operator note). Under each
  radiograph: counted vs expected over all directions as a percentage with its chance, so a uniform
  weather offset shows (operator note, level 5).
- **Layout.** Desktop: field book left, instruments right, claim bar bottom centre, next-step guide
  top centre; the panels mark themselves `data-inset` and `onInsets` reports what they cover (capped
  at 75% of the window, so the scene is never given nowhere to draw). Compact (under 760 px wide or 500
  px high): header plus one bottom sheet with tabs; on a phone on its side the sheet stands at the
  right. `src/ui/styles.css` also sets the page, `#stage` and `#ui` basics.
- **Interface only through contracts.** The UI imports geometry (frame helpers) and a few pure limits
  from `src/game/limits.ts`; nothing from physics, analysis, engine, render, app or audio. The ESLint
  boundary rule matches `./App` case-insensitively against `app`, so `src/ui` has no `index.ts`
  re-exporting it; import `src/ui/App` directly.
- **Co-edits for the guided tour (plan T10, 2026-12-05).** `App.tsx`: a `tour?: TourEnv` prop (what the
  tour may drive besides the store: the scene's `flyTo` and `reveal`, and a way to play a sound), `touring`
  and `tourSpot` state, `<Tour>` mounted after the HUD, `data-tour="none|radiograph"` on the root while it
  runs (the tour's style sheet shows the real radiograph panel from that), the HUD `inert` while it runs,
  the interface's Escape ignored while it runs (the tour owns the keyboard), and focus sent to the first
  control of the HUD when it ends. `Menus.tsx`: the title's Tour card now starts the tour ("A 90-second
  walk through the idea") and the old three-picture panel moved to a "How it works" link in the title
  footer, so nothing was lost; `HowItWorks.tsx`: an `onTour` prop adds a "Take the guided tour" button
  beside "Got it" (so the help panel of a level offers it too). `tests/ui/app.test.tsx`: the "How it works
  from the title" test presses "How it works" instead of "Tour". The interface imports `../tour/`, which is
  not a layer the ESLint boundary rule names; the tour imports a few things back from `src/ui` (the
  radiograph canvas, formats, icons).
- **Co-edits for plan T11 (2026-12-05).** `src/game/store.ts`: `openChallenge(hash)`, `challengeLink(title)`,
  `startLevel` follows a `challenge-` id, a challenge is judged by `judgeChallenge` and never passes through
  `record()`, `nextLevel` from a challenge goes to the title. `src/ui`: `LabEditor` ("Challenge a friend", and
  the copy box factored out as `LinkBox`), `ResultCard` (headline "Challenge solved" / "Missed", no stars,
  Make your own), `LevelScreen` (Back goes to the title), `CountDock` (detector-days used, no par), `App`
  (page title), `names` (eyebrow "Challenge"), `styles.css`.
- **Faults found by an independent review (2026-12-05), each with a regression test in `tests/game/review.test.ts`.**
  (1) A marker exactly on a limit counted as a miss (1.5000000000000004 m against 1.5 m): `within()` allows a
  millionth of the limit, and distances are rounded to a micrometer (`judge.ts`). (2) A lab edit while a dig's
  evidence was being worked out made the old dig judge the new target: a lab change of the hidden things or the
  weather is now a new epoch (everything in flight is dropped when it lands, the counts are cleared at once, no
  detector-days are given back). (3) A second tab overwrote a better save: every write reads the stored save first
  and merges (best stars, most wrong claims, newest settings), and the `storage` event brings in another tab's
  changes (`save.ts`, `store.ts`). (4) Detector-days are the store's own tally: a day counter that goes down is an
  engine counting again, not a refund. (5) A 3D picture is asked for with the data version of the moment and is
  built again if the counts changed while it waited. (7) A telescope update the engine refuses puts the list back
  to what the engine acknowledged (or retries with the whole list if the visitor changed it again), and runs are
  charged for the acknowledged telescopes. (8) A confidence is published only if the draft claim and the counts
  are still the ones it was asked about, and is cleared the moment the draft changes. (9) The lab judges what is
  left of a hidden body after later bodies are laid over it (`src/game/effective.ts`); no campaign level has such
  an overlap. (11) A lab with nothing hidden publishes no `revealed` list (an empty list locked the marker);
  `wire.ts` still treats any non-null `revealed` as "dug", so a lab whose hidden things are shown cannot have its
  marker dragged: one line there, `open = result === null`, would fix it. (12) A saved game with more than 600
  keys keeps the campaign's and the daily hunts' records first. (13) A share link's weather must be 0 or 1.
- **Chapters (2026-12-05).** `src/ui/chapters.ts` splits the campaign by order (1 to 8, then 9 on), the list shows
  a heading and stars for each chapter, the title says "11 expeditions in two chapters", the totals are out of
  three stars a level. The marker has a line that ties its kind to the colors of the pictures.

## Revision 3 (2026-12-05): first-use stalls, and three insight features
Requested by the orchestrator after the app agent measured a cold real session (Playwright tracing and the CDP
profiler; scripts in `shots/app/`, mine in `shots/t12/gaps.mjs`: frame gaps over 40 ms in the first minute, four cold
browsers each).
- **First-use stalls.** (1) `audio.unlock()` built the AudioContext in the first click (41 to 67 ms): `createAudio`
  now makes it when the page has had its first frame and is idle (`requestAnimationFrame`, then `requestIdleCallback`
  with a 2.5 s timeout, a timer where there is none), asleep; `unlock()` only wakes it, and nothing is heard before
  it (a `unlocked` flag gates `play`, `tick`, `setMuted`, the wind). A click that comes first builds it as before.
  (src/audio is the T06 author's, who is idle: logged in plan T06.) (2) The big panels (`.panel`, `.claim`,
  `.result`) had a 16 px `backdrop-filter` and a 60 px `box-shadow`: both go. The glass is more opaque (0.84 to
  0.93), and the top highlight, an inset shadow, is a 1 px background line. Measured with the panel's shadow
  swapped for a 6 px blur, a 1 px ring, then nothing: the gap stays until **no** `box-shadow` is left on the panel,
  so panels have none. The guide pill, the title's menu cards, the phone bar and the dialog scrim lose their blurs
  too (the scrim is a little darker). Before and after screenshots at 1920 x 1080 differ by nothing a visitor would
  name. (3) `int()` built an `Intl.NumberFormat` on every call (`toLocaleString`): one formatter, made at load.
  **Gaps, worst of four cold runs, before then after:** first click (audio and the campaign panel) 61 to 73 and
  73 ms, then 41 to 43 ms (nothing over the 40 ms line but the frame itself); opening level 1 49 to 55 ms, then 42
  to 43 ms (its main task 33 ms, then 26 ms, 16.7 of it layout); placing the first telescope 140 ms, then 115 ms
  (what is left is 56 ms of GPU raster in the panel that appears and 22 ms in the worker: not shadows, not mine
  to chase further here). Guarded by `tests/ui/styles.test.ts` (no blur and no shadow on the big panels).
- **Time machine** (`src/game/timeline.ts`, `TimeMachine` in `src/ui/Instruments.tsx`). The store keeps the
  radiographs of the days the engine reports (every day to 14, then every 2nd, 4th, 8th ...; held to about a
  megabyte by dropping the picture whose neighbors are nearest on a log scale; the rock above each telescope is
  one shared array) and drops them with the counts: a reset, a retry, a telescope added, moved or removed, the
  barometer, a lab edit. A slider under the radiograph, "Show day N of M", replays every telescope's picture, in
  any mode, with that day's patches; the header says "Replay · day N of M"; the far end, a button and Escape go
  back to live; counting again goes live; it is not shown while counting or before a second day.
- **Where it really was.** After the dig (a level stays open on its answer; the lab needs a result) each radiograph
  gets a dashed outline of every hidden body as that telescope sees it, a label ("where it really was" for the
  thing to find, "also hidden" for the rest), a cross for the visitor's marker, and a key under the picture; it
  fades in with the reveal. `src/ui/truth.ts` projects the body's span points through the telescope's own frame
  (`detectorFrame`, `uvFor`) and takes the convex hull (every contract solid is convex). Nothing, not a word, is
  in the page before the dig.
- **Save picture.** A button in the radiograph panel header (off until something is counted) makes a 1104 x
  1424 PNG in an unseen canvas (blocks, outlines, patches and the edge letters as on the page; a header with
  the game, the level or lab, the telescope, days and muons counted and the mode; the legend; the address
  `highsierralabs.github.io/End_of_week_challenge/muon-hunt` in the footer) and hands it to the browser as a
  download named like `muon-hunt-test-block-day7.png`: no dialog, no clipboard. The picture shows what the page
  shows: a replayed day, the mode, the outlines after a dig.
- **Chapter 2, looked at in the real build (1920 x 1080, 1366 x 768, 390 x 844).** Level 10's three answers
  wrapped two and one (the card was narrow): they sit in one row now. Level 9's marker, level 11's 96
  detector-day par bar and the two-telescope tray read well. On a short window the Run explanation takes no room
  (still read out).

## Revision 4 (2026-12-06): visitor QA pass 3 and independent review 4
Fixed in src/game, src/ui, src/challenge, src/audio, src/tour (and one line of src/app/boot.ts, logged in T07); each with a
regression test, checked in a real build copy at 1920 x 1080 and 390 x 844 (`shots/t13/verify.mjs`).
- **Time machine.** The memory is per telescope (`placementKey`: letter, size, aim, spot): a telescope that is taken away,
  moved or turned takes its own pictures and no one else's, so removing B leaves A its slider (it showed none until the counts
  were cleared) and moving B leaves A's. A report is kept as the engine counted it (its acknowledged telescopes) and then pruned
  to the telescopes as they stand (`sync`), so a run stopped by moving a telescope cannot bring the old aim's picture back
  under the new one ("day 4 of 2"). Shown for any telescope with two counted days or more; while counting it stays, asleep
  (`is-busy`, "Replay is back when counting stops."), so the page does not jump. The slider is its own widget (a `role=slider`
  with a rail and a thumb, `touch-action: pan-y`): a mouse goes where it is pressed; a finger moves it only by a drag that
  starts on the thumb or by a clean tap (under 10 px, under 450 ms), so a vertical swipe on the track scrolls the sheet and
  leaves it alone. Checked with real touch events (CDP) on a 390 px window.
- **Outlines on the radiograph.** No text on the picture any more: the target's outline has long dashes, the others short, and
  a key under the picture (and in the saved PNG) lists only what is drawn (a cross only when the marker is in the picture). The
  patch labels ("+132σ") are laid out by one function (`peakLabels`) shared by the page, the saved picture and the outlines, which
  are cut out around them and keep the cross's room clear. The outline is what a telescope could count: a body is cut to the
  directions in front of the telescope, above its horizon and inside the picture (the cut is not drawn as an edge of the body;
  a body that reaches the telescope's plane runs off to the border instead of to a made-up corner), and a telescope inside the
  body draws nothing ("the telescope stood inside it"). The saved picture clips the image and the outlines to the square.
- **Result words.** "20 m south of your marker and 9 m lower", "about 12 m east and 11 m north of it". A marker on another hidden
  thing of the kind it said: "That is a different hidden thing (the air pocket), not the one you were after", with the
  body's label if it has one (the challenge's decoys have none), and where the wanted one is. Campaign rows keep the rule
  of an earlier QA pass (the site's name, or its one-line description where the title already is the name); it reads
  uniformly once no title is a site's name.
- **Challenge maker.** `challengeProblem` (maker and decoder): the first body must be still there under the later ones, differ in
  density from the site where it lies (an air ball inside the cone's known crater changes nothing), and be in the field of some
  pad's telescope, above its horizon. The maker says why in a line and offers no link; a hand-made link for such a puzzle is
  not opened. (A clamped link whose body ends up where no telescope looks is turned away for the same reason.)
- **Judging touching bodies.** `effectivePart` cuts boxes square to the axes exactly (the target minus the boxes over it is a few
  boxes): a block that only touches a face takes nothing, a 0.1 m strip is a strip. Other shapes keep the grid, and a grid that
  finds nothing covered gives the whole body.
- **Smaller.** A result card brought back with "Result" is put away by "Look around" and by Escape (one `reshown` flag for the
  card, the screen and Escape). Run says its plan once ("Counting 7 more days", "Runs on until you press Stop, or for up to 365
  more days") beside the overall "Day 57". The live region is cleared on a screen or level change. The tour's dots have a 24 px
  hit area. The Excess note says "Past 4σ is worth a look, not proof: chance alone makes one now and then" with the rate in
  its tooltip (a run of three telescopes counting nothing but chance showed a 4σ patch somewhere in about one run in five;
  `src/pages/scenarios.ts`, `tests/pages/scenarios.test.ts`, the Validation page). The briefing's "Read the whole briefing"
  button is there whenever the text overflows (at any size; opened it takes all of its text and the column scrolls). The right
  panel fits two telescopes at 1920 x 1080 (the picture gives up height) and carries scroll glows at head and foot. Level
  and chapter text untouched.
- **Audio.** A wind that is stopped while the clock is not running (muted, or the browser kept the context asleep) is cut at once and
  its nodes let go (a fade would never end and the wind came back, audible, when it woke); a wind fading out when the sound is
  muted is cut then; dispose cuts at once. `settled()` says when a gesture has done its work.
