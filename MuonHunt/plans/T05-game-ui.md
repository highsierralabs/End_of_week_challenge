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

## Resume (2026-12-06): a run survives a reload, Back and Forward, a restored tab, the Android back button
Files: `src/game/resume.ts` (new: the record, its checks, the one storage slot, the coalesced writer), edits in `src/game/store.ts`
(`createStore(deps: StoreOptions)`, `MuonStore.fromAddress`), `tests/game/resume.test.ts` (93 tests). Outside this plan, logged in T07:
`src/app/router.ts` (one wrapper) and `src/app/boot.ts` (one line). `src/game/save.ts` is untouched: the progress (stars) in
`localStorage` is not changed in any way; the run is a separate thing, in `sessionStorage`.
- **What is saved.** Only inputs, in one `sessionStorage` slot (`muon-hunt:run`), for the screen the visitor is on (a campaign level,
  today's hunt, a challenge, or the lab; the slot's `key` is `level:<id>`, `daily:<id>`, `challenge:<id>` or `lab:<site>`, so one is never
  taken for another): `{ v: 1, key, placements (id, padId, position, azimuthDeg, tiltDeg, size, since), days, barometer, hints, spent,
  claim }`, and for the lab also `lab: { secrets, weather, revealed }` (the visitor's own hidden things are an input; a level's are
  not saved, the level supplies them). No counts, no pictures, no peaks. About a kilobyte.
- **`since` is an addition to the brief's list, and is needed.** The engine draws a telescope's muons from the RUN's day number
  (`createRng(hashSeed(station.seed, day))`, and the weather record is indexed by it too), so counts depend on the day a telescope was
  put down, not only on its place and the days counted. A telescope put down on day 3 and rebuilt from day 0 would count other
  muons (`tests/game/resume.test.ts` shows the two differ). The store therefore tracks, for each telescope the engine holds, the day it
  began counting (`startedAt`, by `placementKey`; every telescope is back to day 0 after Clear the counts), and the record carries it.
- **Written** a moment after any change (at most one write per 300 ms, however often the counts report: `createCoalescer`, so a long
  run is saved every 300 ms too), only when the engine is between changes, at once when the page is hidden or goes away (`pagehide`,
  `visibilitychange`) and when the visitor leaves for the campaign or the title. Every storage call is in a `try`; a missing, null or
  throwing storage leaves the game as it was.
- **Rebuilt** (`replay` in the store) on a start that answers an ADDRESS: configure the engine as for any start, put down the
  telescopes of day 0, `expose` in steps (every day a time-machine picture is kept for, `keepsDay`, and every day a telescope was put
  down), recording each step in the timeline with the telescopes the engine counted with (as the live run does), so the time machine
  has the days it would have had. No animation (no duration), nothing in `running`. Real engine, worker, level 3, two telescopes,
  100 days: 121 ms, to the muon the same counts (`shots/rs/check.mjs`). The screen shows the run at once (telescopes, hints,
  barometer, marker, detector-days); the counts arrive behind it, `busy` meanwhile; then the note "Picked up where you left off: 2
  telescopes, 6 days." (the store's toast, non-blocking, five seconds). If the engine fails, or comes back on another day (it was
  swapped for the same-thread one), the level starts again from nothing, with "Your earlier counts could not be rebuilt, so this hunt
  starts again.", and the record is dropped.
- **Honest accounting.** `spent` is the store's own tally and resumes from the saved value; a record that claims less than the
  telescopes standing must have counted (`sum of days - since`) is raised to it. A reload gives no days back (removed telescopes and
  cleared counts stay spent) and no days free (it does not recount anything as new). Nothing about stars or progress is saved here.
- **Checked on read** (`parseRun`; anything wrong and the whole record is ignored, never mended): version, key equal to this screen's,
  telescope count within the level's limit (and 8), letters A to H once each, pads that exist, are offered by the level and are used
  once, a pad's own position, azimuth in 0..360 and tilt in 0..90, sizes the level allows, a free position only in the lab and inside
  its bounds, `since` a whole day within the days, days a whole number 0..400, spent a whole number 0..100000, hints within the
  level's, the barometer the level's own unless it can be switched, a marker inside the analysis box with a radius in the marker's
  range (and none on a choose-one level), the lab's hidden things as the lab editor makes them (boxes and spheres of three numbers, at
  most six). Text over 24 KB, not JSON, or not an object is ignored.
- **Cleared** on a finished result (a level's record goes with the dig; the lab stays open for more tries, so its inputs stay and the
  result is never saved), on Try again, when the visitor starts another screen, and when a run passes 400 days (too long to rebuild
  in a moment; an older, cheaper record must not come back in its place). **Kept** when the visitor goes to the campaign or the title,
  so Forward and a reload there bring it back.
  **Clear the counts does not clear the record** (the brief says it should): it rewrites it with day 0 and the same spent, and the
  telescopes in place. Clearing the whole record there would let a reload reset the detector-days spent after Clear the counts, which is
  the one thing the brief says a reload must not do; the store itself does not reset them on Clear the counts either.
- **Only an address resumes.** `startLevel`, `startDaily`, `openLab`, `openShareLink` and `openChallenge` resume a saved run only when
  called inside `store.fromAddress(...)`, which the router wraps around what it does for an address (the page's own address on load, a
  pop: Back, Forward, the Android back button, a restored tab). A click on a level in the campaign, Try again, Next and the guided
  tour start fresh, as they always did. The brief put the resume in the start actions themselves; that was not done because the tour
  calls `startLevel` and expects "a fresh level 1, with nothing placed, counted, marked or opened" when it ends (T10), and a resuming
  `startLevel` would hand it the run it had itself just made. A visitor who clicks the same level in the campaign after Back therefore
  starts it over, as before, and that start drops the saved run.
- **The lab.** A saved lab run is taken over the page's own empty lab whole (secrets, weather, whether they are shown). Over a share
  link with hidden things of its own it is taken only when they are the same (and then its telescopes win over the link's); otherwise
  the link wins and the record is dropped.
- **Known, not fixed.** (1) The guided tour's own telescopes and counts are saved like any run (the store cannot tell the tour from a
  visitor), so a Forward to level 1 after skipping the tour brings back what the tour had counted; ending the tour starts level 1 fresh
  and drops it. (2) After a barometer switch, the time machine of the rebuilt run holds pictures of the days before it, which the live run
  had dropped (the rebuilt ones use the setting the run ends with). (3) A telescope the visitor has put down but the engine
  has not yet acknowledged is saved with the day the store last knew (at most a few days early, in the middle of a stopped run).
- **Tests.** Mutation-checked: no `since` (3 fail), spent not restored (13), resume on every start (3), record kept after the dig
  (2), no day check on the rebuild (1), no flush on leaving (1), no "restoring" guard (1), `since` not zeroed by Clear the counts (1).
  Browser, my own build copy (`shots/rs/check.mjs`, port 5308, GPU Chromium): level 3, two telescopes, six days, a hint; reload;
  Back and Forward: the same telescopes, 889,727 muons and every count the same, 12 detector-days, one more day costs 2, the time
  machine has days 1 to 6, the note is on the page; a click on the level starts fresh; a dig empties the slot; a second tab starts
  fresh; no console messages.

## Accessibility (2026-12-06)
Requested by the orchestrator: audit every screen automatically, fix what is real, keep the check repeatable. Checked in a build copy
(`npx vite build --outDir shots/ax/dist --emptyOutDir`), in GPU Chromium, at 1920 x 1080, 1366 x 768 and 390 x 844 by touch.

**The check: `node scripts/axe.mjs`** (after `npm run build`; `--dir`, `--port`, `--only title,lab,...`, `--viewports`, `--no-contrast`, `--no-keys`,
`--json`, `--shots`). It runs axe-core 4.14.1 (tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice; the dev dependency, injected from
`node_modules`, never shipped) on every state a visitor reaches: the title and its site list, How it works, the campaign (both chapters, then with
stars), level 1 empty, with a hint, placed, aimed, counting, counted (radiograph and time machine), the readout, the overall note, the 3D picture
and its controls, the marker, the "nothing there" question, a wrong dig (stone opening, card, stone open), the large radiographs, a right dig, a
question level, two telescopes, a level with sizes, the barometer level and its live meter, the daily hunt, the tour (preparing, a card, the
radiograph stop, the last stop), the lab (empty, hidden note, editor, share link, challenge maker, challenge link, telescopes), a friend's
challenge (open, missed), the page with no WebGL 2, `validation.html` and `sky.html` (with every `details` table open). Then, because axe
cannot see through the 3D canvas or read the canvases of the charts, it measures contrast itself: the page's text is made transparent, the page is
screenshotted, and each line of text is compared with the worst pixel behind it (4.5:1, 3:1 for large text; text of disabled controls and of a
screen under a dialog is exempt); the charts' lettering is measured by noting every fill style used for `fillText`. And the checks axe has no rule
for: Tab through every screen (each control named, on the screen, no trap, a focus ring of 3:1 or more measured from pixels, with the ring off, on
and on again), Escape on every dialog and on the marker, focus back to the opener, the page title per screen, `lang`, `prefers-reduced-motion`
(nothing animating, the card at once, the tour manual), `prefers-contrast: more` (solid panels, 7:1 text) and forced colors (a chosen button looks
chosen), and a window zoomed to 200% (1280 x 800 is 640 x 400 at twice the density: no sideways scroll, nothing cut off). It prints one line per run,
each distinct violation once, the contrast numbers, and `axe: PASS` only when there is no serious or critical violation, every measured line of text
is at its ratio and every other check is ok (moderate and minor ones are listed and fail nothing; there are none left).

**Result, nodes in violation before then after (all three sizes added up):** 766 nodes in 157 runs (0 critical, 32 serious, 734 moderate), then 0 in 155 runs. By screen, the three sizes added up: title 3,
site list 3, How it works 4 (1 serious), campaign 3 (both chapters, and with stars), level 1 empty or with a hint 12, placed 18 to 20, counting
and counted 25, readout 23, 3D picture 26 to 28, claim 12, the marker 42, the wrong card 7, stone open 9, large radiographs 3, a right card
7, question level 15, two telescopes 13 to 27, the barometer level 29 and its live meter 43, the daily hunt 12, the tour 3 for "preparing"
and 13 on each of its three stops (10 serious each), the lab 12 to 30, a friend's challenge 11 and 7, the page with no WebGL 2 3, the
validation page 0, the sky tables 3: each now 0.
Before, by rule: `region` 691 places (moderate), `target-size` 30 (serious: the tour's dots at 1366 and 1920), `landmark-unique` 17 and
`landmark-no-duplicate-banner` 14 (moderate), `heading-order` 12 (moderate), `scrollable-region-focusable` 1 (serious: How it works on a
phone) and `color-contrast` 1 (serious: axe reading the author's colors under forced colors, which it does not model: forced colors are
screenshotted and no longer run through axe). After: 0 critical, 0 serious, 0 moderate, 0 minor over 155 runs and 118 other checks.

**What was wrong and what was done** (each fix measured by the check):
- *Landmarks.* The 3D canvas, the guide, the claim bar and the sheet stood outside any landmark (`region`, 92 distinct places), the phone's header made
  two banners, and the field book and instruments were `aside`s. A level and the lab are one `main` now holding two labelled `section`s (Field
  book, Instruments; on a phone, Your tools); `index.html` wraps the canvas in a labelled region; the tables behind the charts are each named for
  their chart (`pages/dom.ts`, `figure`).
- *Contrast over the scene.* Panels, claim bar, result card and dialogs are 0.90 to 0.97 opaque: over a pure white scene behind them, ivory text
  is 11.7 to 14.2:1, muted ivory 6.8 to 7.8:1 and brass 6.5 to 7.9:1 (the tour card, at 0.90, is the weakest), so no camera can cost them
  4.5:1. What is not on a panel is the
  title: the wordmark was 1.8:1 and the lede 4.3:1 at the brightest frames; the shade behind the column now holds 0.74 where the words end (it was 0.28; a little wider, so
  it still fades out) and on a phone is 0.88 a quarter of the way down. Measured at three frames a size: body text 5.4:1 (was 2.7 to
  5.1), the wordmark 5.3 to 6.8:1 (was 2.2 to 4.0; 1.8 in an earlier frame). The pages' footer, whose brass links sat on the
  ember end of the dusk at 1.9:1, is on a panel. Smaller: `--faint` 0.5 to 0.64 (tour keys, the quiet chip, the pages' implementation tag,
  the charts' scale lettering 4.2:1 to 6.3), the glow that says "more below" 0.45 to 0.26 (it cost the last line 3.7:1), the sleeping time machine
  dims only its rail, placeholders 3.3:1 to 7.
- *Target size (WCAG 2.2, 24 px).* The tour's 11 stop dots were 8 px buttons with a bigger pseudo-element hit area, which no tool counts: each is a
  24 px button with its dot drawn inside (the row reaches 10 px into the card's padding on the narrowest card). `tests/ui/styles.test.ts`
  follows.
- *Keyboard.* The 3D view's inline `outline: none` left no focus ring: a ring of its own, inside a dark band (it was 1.2:1 on sand). The briefing's
  scroll box lost its ring to the mask of its soft edge. The help dots' ring crossed the row's border. How it works scrolls on a phone and had
  nothing a keyboard could reach inside it (`scrollable-region-focusable`, serious): the box is a Tab stop while it scrolls (`useScrolls`). Two "Jump
  to" buttons, shown only while focused, before the field book's 25 or so controls: to the radiograph and to the answer (buttons, not `#` links:
  the address belongs to the router).
- *Headings and names.* "Challenge a friend" was an `h3` under the lab's `h1` (`heading-order`): `h2`.
- *Layout found on the way.* At 1366 px the tour's last stop ran "Play level 1" off the card (296 px for three buttons): they wrap. On a phone the
  marker's panel scrolled inside the sheet's scroll box and its dig bar never stuck to the foot (a nested scroll box is the nearest one): the sheet is
  the one box, the bar sticks (`bottom: 0`, it hung 14 px out of sight), the Dig sheet may take 72% of the window so 844 px fits it, and a glow
  at head and foot says there is more where it does not (360 x 640).
- *Modes.* `prefers-contrast: more`: solid panels, full-strength text, plain 2 px brass edges, brighter brass and ember (7:1). Forced colors: edges on
  the panels, chosen and selected buttons filled with Highlight, switches and bars drawn in system colors, the pictures' key swatches kept in color.
  `prefers-reduced-motion` was already honored (checked). Zoom 200% passes at 1280 x 800.
- *iOS (the cross-browser agent's notes).* The share and challenge links are selected with `select()` and `setSelectionRange(0, length)`
  (`selectText`, `focus.ts`) in a read-only field with `spellcheck`, `autocomplete`, `autocapitalize` and `autocorrect` off; a saved picture's
  address is let go after 60 s or when the page is left (`pagehide`), not after 2 s (`savepic.ts`).
- *Fourth visitor-QA pass (same unit).* The result card no longer shows "counts say no" beside a right find: a negative score is not a score for a
  slab or a box, so the card says "Your marker was a ball of radius R m. The real thing is not a ball of that size, so this score does not
  describe your find." (a wrong find: "The counts fit that ball worse than they fit nothing there."), the number is a tooltip; the readout lists
  every patch the picture labels; the live region is cleared when the card is gone (Try again); the phone's Dig sheet fits or scrolls (above).
  `tests/ui/a11y3.test.tsx` (12 tests) covers these, the landmarks, the iOS selection, the picture's address and a plain read of the style sheets.

**Not verified, and why.** No screen reader (NVDA, JAWS, VoiceOver, TalkBack) was run: names, roles, order and live regions are checked by axe and
by reading the page, not by listening. Safari and Firefox were not used (Chromium only); the iOS fixes follow the known behavior and were not tried
on a phone. Forced colors and more contrast are Chromium's emulation of them, not Windows' own. The scene is measured at the frames a run meets
(the title three times a size, a level at its opening view), not at every camera: the bound for panels is arithmetic (above), the title's is
measured. The numbers on the radiograph canvases (peak labels, degree rings) are drawn on a dark label or the picture itself and are not measured;
the charts' marks are not part of what their lettering is measured against. 400% zoom, text spacing (1.4.12) and a pointer-gesture alternative
for dragging the marker in the 3D view (the sliders are the alternative) were not tested.

**Left to others.** `src/app/fallback.ts` sets its "details" line at 0.62 alpha (4.2:1): `index.html` carries a stronger rule for it, and the file
itself is the app owner's. `package.json` has no `axe` script (not this plan's file): `node scripts/axe.mjs`.

**Last full run (2026-12-06, a fresh build):** `axe: PASS (155 runs, 118 checks, 0 failed)`; 396 screens and 12,550 lines of text measured, worst body text
4.55:1, worst large text 5.34:1; 0 critical, 0 serious, 0 moderate, 0 minor. (The first full run after the fixes found two false alarms in the
script's own measuring, a line box one pixel taller than its control and a placeholder scrolled out of its box; both were corrected and the sessions
they belonged to run again before this one.)

## Polish 2 (2026-12-06): the last QA's minor items
Seven items from the final QA, each looked at in a real build copy before and after (GPU Chromium, `shots/pl/`: `title.mjs`, `phone.mjs`,
`claimgeo.mjs`, `forced.mjs`, `forced2.mjs`, `skip.mjs`, `resume.mjs`, `targets.mjs`; the before build is `shots/pl/before`, the after one
`shots/pl/dist`). Tests: `tests/ui/polish2.test.tsx` (11) and 17 more in `tests/game/resume.test.ts` (110 in all).
1. **Resume keeps the picture choices.** The record has an optional `ui: { mode, scope, size }` (`src/game/resume.ts`): the picture mode, the
   telescope whose radiograph is shown, and the plate width chosen for the next telescope. Checked on read like the rest (a mode that is one of
   the four, a telescope that is one of the record's own, a size the level allows; anything else and the whole record is ignored); a record without
   it (an older one) is still good and opens on the first telescope and Excess. The phone sheet's tab is not kept: a reload opens it on its first tab,
   as asked. The size choice moved from the tray's own state to the store (`MuonStore.newSize`, a writable signal, null for the level's default;
   `Telescopes.tsx` reads and writes it, and keeps a local fallback for a store without it): it was lost every time the tray was closed (a phone tab
   change, the lab's other tab) as well as on reload, and a new level starts it over. `src/game/store.ts` (the one outside file, inside this plan's
   `owns`): `newSize`, the `ui` of `saveRun`, and `begin` putting the saved mode, size and telescope back (it used to select the first telescope
   and Excess); `newSize` is among the signals that schedule a save. A size chosen before anything is placed is not kept on its own (a record is
   only written when there is a run to keep). The record was not worth a version bump: the field is optional. Real browser, lab, desktop and a phone:
   two telescopes, 1 m for the next, telescope B, Counted, then 2 m; reload; B, Counted and 2 m are back and on the page (`resume.mjs`).
2. **Skip links come right after the heading.** `SkipButtons` is now inside `Heading`, directly after the `h1` that `focusHeading` focuses, so the first
   Tab after a screen change reaches "Jump to the radiograph", the second "Jump to your answer", then the page (in the lab, before the site picker).
   They were ahead of the field book's own header in the page, so the first Tab went on into the briefing and a visitor reached them only by cycling
   round. Fixed position (`position: fixed`, the same place as before: under the guide) so where they show does not depend on the panel they stand in;
   nothing changes for a mouse or a finger (they are still out of sight until focused). Tab order read in the browser, before: h1, briefing, "Read the
   whole briefing", hint; after: h1, the two buttons, briefing. (A level opened by its address has no focus on the heading, as before: Tab then goes
   Back, How it works, Sound, and the buttons.)
3. **Targets of 24 px.** Found by `shots/pl/targets.mjs` (every visible control under 24 x 24 on the desktop screens, 1920 x 1080 and 1366 x 768;
   an inline link in a sentence is exempt): the two "?" buttons (20), the range inputs (22), the time machine's slider (22), the mini size selector in the
   tray (22 high), "Clear the counts" (22) and the title's Sky and Validation links (18 to 20 high), and the switch (an input of 34 x 20). Now: the "?"
   is a 24 px button with its 20 px circle drawn by `::before` and a margin of -2 px, so the rows keep their size and the look is the same (compared at
   2x; the focus ring is still round); the range input and the slider are 24 px tall (the rail and thumb are centered as before); the switch's input
   is 34 x 24 and the pill has a pointer area of 34 x 24 by `::before` (the pill itself is still 34 x 20); the others take `min-height: 24px`. The phone
   keeps its 40 px. After the change the script finds only the inline link.
4. **Phone sheet.** `.sheet.panel` is solid (it was 0.96: the 3D scene's labels, "Trench, west end", ghosted through its head on the Picture tab). The
   difference to a 0.96 sheet over a dark scene is not visible; the contrast is now the same on every frame.
5. **Title.** (a) The Sound button no longer wraps alone: the three links are in their own flex row (`.title-links`) that wraps among itself, and the
   button stays at the right of the first row (at 1366 x 768 "Validation" goes to a second row; before, the button did). (b) The dark portrait title:
   the shade behind the words was a fraction of the window (0.88 from 24% of the height), and the words start much lower (43% at 390 x 844, 55% at
   768 x 1024), so the pyramid, which the scene frames in the clear part above them, was shaded to near black. The shade is now the height of the
   column of words plus a 72 px ramp above it (`--title-col-h`, set by `Title` from a `ResizeObserver` on the column, so it follows the type size and
   the list of sites; taller than the window, the ramp is off the top). It holds 0.9 behind the first line, as before, so the contrast is the same
   (`axe.mjs` measures it). The camera framing was already right (the pyramid sits in the clear part), so `scene.ts` was not touched. The landscape
   phone and `prefers-contrast: more` keep their own shades (the latter given the same shape).
6. **Short phones (up to 700 px high).** The marker's sheet was 72% of a 640 px window and left a 179 px strip of the scene. Now: 60% at most, the four
   sliders in two columns (the last row stays clear of the Dig bar, which the sticky layout holds 10 px up into it), the hint under "Your marker"
   and the line that ties the kinds to the colors left to the screen reader (the sign keys show the colors), tighter gaps; 379 px of 640 at 360 x 640,
   with nothing to scroll (the scene is 261 px, from 179). The fold control is a button with a word under its arrow, "Hide" and "Show", in a framed
   box (it was a bare arrow); its accessible name is "Hide the panel" or "Show the panel", which holds the visible word. At 390 x 700 the same.
7. **Forced colors.** Light and dark emulation. The legend's swatches: the outline one (`.key-line`, near white on a white Canvas), the dashes and the
   "your marker" cross (white arms) had vanished or nearly; all `.key` now have a 1 px edge in `CanvasText`, `.key-line` a 1.6 px one, and the cross
   and the dashes `forced-color-adjust: none` with `CanvasText`. The patchy paragraphs: the panels keep their 0.93 alpha under forced colors, so the
   browser put a patch of Canvas behind every line of text; panels, the claim bar, the card, the guide, the dialogs and the phone sheet are `Canvas`
   now, and `.app p` too (for the ones that stand on the scene, the title's). Looked at in both schemes: the swatches and the cross show, the panels are
   even, the title is readable on its Canvas patches.

**Checks (2026-12-06).** `npm run check:task -- T05` (515 tests), `-- T10` (94), `npm run check` (typecheck, lint, plans, 1343 tests): pass.
`MUONHUNT_DIST=shots/pl/dist npm run smoke`: PASS (97.7 s). `node scripts/axe.mjs --dir shots/pl/dist --port 5310`: `axe: PASS (155 runs, 118 checks, 0 failed)`, worst body text 4.55:1 and worst large 5.32:1 as before (the title's body text 5.46:1 at 390 x 844 and 1366 x 768, where it was 5.4:1).
`node scripts/xbrowser.mjs --dist=shots/pl/dist --port=5310`: PASS (Chromium 90 ok, Firefox 90 ok, WebKit 88 ok and 2 warnings that are about this WebKit build: no Web Audio, and the result screenshot's brightness against Chromium's, not compared with an earlier run).

**Not done, and why.** The 1366 x 768 title still wraps "Validation" to a second row (the links need 430 px of a 407 px row; making the column wider
would change the menu's look). The marker's hint line is hidden on a short phone, not folded away behind a control. No real device: a touch screen was
emulated, and Windows' own forced-colors palettes were not used (Chromium's emulation, light and dark).

## Review 5 (resume) (2026-12-06): faults of an independent review of the newest code
Files: `src/game/` (`store.ts`, `resume.ts`, `timeline.ts`, `share.ts`, `lab.ts`), `src/ui/` (focus only, plus the one wiring line below),
`tests/game/review5.test.ts` (new, 51 tests; helpers in `tests/game/resumekit.ts`), `tests/ui/review5.test.tsx` (new, 16), `tests/ui/fakedom.ts`
(a removed node is no longer "connected", nothing inside `[inert]` takes focus, `document.querySelector`), `scripts/smoke.mjs` (a `review 5`
section). Each fault has a test that fails against the old code (mutation-checked: the engine generation read, the pending reset, the share
identity, the rock cache, the sibling rule, the pending traversal, the focus targets, the live-region mark). Real browser, my own build copy
(`shots/rr/check.mjs`, port 5312, GPU Chromium): every item below, no console message.
1. **A long run kept its record.** `MAX_RESUME_DAYS` is 2000 (was 400), measured: a record of 1500 days is rebuilt to the muon in 0.85 s with the
   whole page booting, a 401-day run (365 and 36 more, as in the review) in 0.43 s, so 2000 days is about a second. Past it the record is a CHECKPOINT,
   never dropped: the telescopes, hints, marker and ALL the spend are kept, `days` is 0, every `since` is 0, and the record carries `lapsed: <days
   counted>`; the rebuilt run says "Your 2,226 days of counts were too many to rebuild, so counting starts again at day 0. The 4,452 detector-days you
   used still count." and goes on at the full price. `MAX_RESUME_SPENT` is 1,000,000,000 (a bound on a hostile record; the writer clamps to it, it
   never deletes). `parseRun` takes a checkpoint only when it is one (`lapsed` a whole number, no days, no `since`).
2. **An engine replaced under a run.** `ResilientEngine.generation` (src/app/engine.ts, an addition to the client object; the `Engine` contract is
   unchanged) counts replacements. The store reads it after each engine call and in each progress report (`engineReplaced`): every telescope's `since`
   goes back to 0, the day the store holds goes to 0, the time machine's pictures go, and the new engine's days are charged from zero ON TOP of the
   spend (the old rule inferred a swap from a day that went down and skipped charges when the first report was at or above the old day: 5 days then
   a replaced engine reporting 8 charged 3 instead of 8). A call that brings no counts (a confidence, a 3D picture) that finds the engine replaced
   drops its answer and asks for the new engine's state (`resyncEngine`), so the screen shows its counts (none yet).
3. **A shared lab has a run of its own.** `runKey(level, 'lab', shareId)` is `share:<site>:<16 hex>`, `shareIdOf(link)` two FNV-1a passes over the link
   text; the plain lab stays `lab:<site>`. A shared run is matched by its link and brings back the edits (rooms, weather, shown or hidden), the
   telescopes and the counts, though the address still holds the original. `labFits` is gone: identity makes it unnecessary. The lab of the page opened
   from a friend's lab (or after a level in between) starts empty; it keeps its own rooms through a level, as before (`labShare` names whose lab the
   `lab` signal holds).
4. **A page that goes away mid-command.** `saveRun` writes the engine's last ACKNOWLEDGED checkpoint (the day it reported, the spend charged for
   exactly those days, each telescope's start day) and puts the visitor's unanswered commands on top of it explicitly: Clear the counts pending
   (`resetsPending`, set when the button is pressed) is written as day 0, every telescope from day 0, the spend kept; a telescope the engine has not
   installed begins at the checkpoint's day (the answer then writes the day it really got); a barometer change pending writes its cutoff. An exposure
   still running is saved at its last report (day and spend together). While the page is hidden every change is written as it comes (a hidden tab's timers
   are slowed to a crawl, and the page may be discarded: the answer to a Stop given just before is in the record, not waiting for a timer). Honest limit: the
   days an engine counted after its last report and before its reply are in no record, so a page killed in that moment reloads at the last report, with the
   spend of that report (never a day more than was charged).
5. **The time machine.** The rock above a telescope is kept by `placementKey` (letter, size, aim, spot) and let go with the last picture that uses it
   (`dropUnusedRock`, after `sync` and `thin`): count at one pad, move A, count again, replay the new day shows the new spot's rock (0 of 1024 bins differ,
   was 814). The record carries `tlFrom`, the day of the last barometer change (acknowledged by the engine; a clear and a new attempt reset it), and a
   rebuilt run keeps no picture up to it, as the live one did not. The guided tour's own attempt is kept out of the slot: `MuonStore.holdSaves(on)`,
   called by `App` when the tour begins and when it is over (3 lines in `src/ui/App.tsx`, outside "focus only", reported); a skipped tour leaves the slot empty.
6. **Router** (logged in T07).
7. **Angles and lab records.** `decodeShare` turns a link's azimuth into 0 up to 360 (`canonicalAzimuth`: -1 is 359, 360 is 0) before the engine seeds
   the telescope, so the number the engine counted with is the number the record holds; a record that holds exactly 360 (older, or hand made) is still
   read and the engine is given that very number, so its seed does not change. A lab record is validated against what the editor makes
   (`secretsAreExact`: material air or the site's dense one, middle inside the analysis box, sizes inside the limits, at most six) and REFUSED otherwise;
   nothing is clamped (`sanitizeSecrets` still mends a stranger's link). The spend floor (`spent` raised to what the standing telescopes must have counted)
   is tested to hold in every record the store writes, after counting, clearing, removing, a replaced engine and a checkpoint; no failing case was found.
8. **Focus** (`src/ui`). Clear the counts hands focus to the "1 day" button before it goes away. Try again (the card, the bar after a dig, the lab's
   "Clear counts, try again") focuses the screen's heading (`headingAfter`). The tour's question cancelled (Stay here, Escape, the scrim) goes back to
   the control that opened the help panel before it (`App` keeps it across the handoff: the panel is gone when the question starts), the heading if that
   is gone; `ConfirmDialog` no longer restores by itself, and no dialog restores to `body`. The radiograph panel has its own heading (`h2#radiograph-heading`,
   `tabindex -1`); "Jump to the radiograph" goes there (it landed on the "Sight lines" switch before a telescope was placed). The live region says a
   repeated sentence again: each announcement is a new node (`key`), and a sentence equal to the last one is told apart by a zero-width mark.
- **Known issues of "Resume" settled:** (1) the tour's attempt is no longer saved; (2) the barometer cutoff is kept; (3) a telescope the engine has not
  installed is saved at the checkpoint's day, and the answer writes its own.
- **Not done.** A page killed between an exposure's last report and its reply (above). The Escape key of the tour's question is covered in the browser
  (smoke), not in the fake DOM (its `window` takes no listeners). Phone layout has no "Jump to" buttons (none before either).
- **Checks.** See T07's "Review 5" for the commands run and their results.
