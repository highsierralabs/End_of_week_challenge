---
id: T30
title: Scenario missions
status: done
milestone: build-out
owner: T30 builder (Claude Code subagent)
owns:
  - src/missions/
  - tests/missions/
depends: [T00, T10, T12, T13, T14]
updated: 2026-12-05
---

# T30 Scenario missions

## Goal

The operator's missions: game-like goals inside the sandbox, such as "slingshot your probe
around Sgr A*", "disrupt this star", "get the remnant spin above 0.8". Each teaches one piece
of physics by making the visitor use it.

## Approach

- **Engine** (`src/missions/engine.ts`): a mission has a title, a brief, a starting scene,
  which tools and edits are allowed (so the puzzle cannot be skipped by typing the answer into
  the editor), one or more **goals** and optional bonus goals, a fail condition and a time
  limit in simulation time where it makes sense. A goal is a pure predicate over the stream of
  snapshots and events, with a progress value from 0 to 1 for the display. The engine runs on
  the main thread from the snapshot signal; it never changes the physics.
- **Goal library** (`src/missions/goals.ts`), pure and tested: body reaches a region; body's
  orbit about X has elements in a range; speed gain between two radii exceeds a value; an
  event of a kind occurs with properties in a range (a `remnant` with spin above 0.8); proper
  time elapsed on the ship below a fraction of distant time; fraction of a star's mass
  accreted or unbound; survive a periapsis below N gravitational radii; total thrust used
  below a budget.
- **UI** (`src/missions/panel.tsx`): a mission list with completion marks (stored locally), a
  brief card, goal progress bars during play, a result card with what happened in numbers and
  one paragraph of why (linked to a note), retry and next. A hint button reveals up to three
  hints.
- **Missions** (`src/missions/list.ts`); each names the systems it needs and is hidden until
  they exist:
  - *First-version features only*: "Hold the planets": place a passing hole's path so that no
    planet is ejected. "Steal Neptune": make a passing hole capture a planet. "Thread the
    needle": put a body on an orbit with periapsis inside 10 gravitational radii that
    survives 20 orbits (finds the innermost stable orbit by doing). "Rosette": give S2 a new
    orbit that precesses a full turn in under 50 orbits.
  - *Ship (T19)*: "Slingshot": leave Sagittarius A* faster than you arrived, by more than a
    set amount, with a thrust budget (the Oberth burn at periapsis). "One hour for seven
    years": find the orbit where your clock runs slowest and hold it. "Closest shave": lowest
    periapsis and still escape. "The long fall": cross the horizon of the hole that lets you
    live longest inside (pick the biggest; maximise proper time).
  - *Throw and fluid (T20, T22)*: "Disrupt this star": full disruption with one throw. "Just a
    taste": a partial disruption that leaves a core. "Feed it": get at least a third of the
    star accreted. "Two at once".
  - *Mergers (T24, T25)*: "Spin it up": choose the two holes' masses and spins to get a
    remnant spin above 0.8 (aligned spins); "Stop the spin": a remnant below 0.3
    (anti-aligned, unequal); "Kick it out": a recoil above 2,000 km/s; "Hear it": make a
    merger whose chirp plays at true pitch (stellar masses).
- Scoring is by goals met and bonus goals, not points; no timers in wall time.
- Text in the visitor's words, with units following their preference.

## Checks (tests under `tests/missions/`)

- Every goal predicate on synthetic snapshot streams: fires when it should, not before, and
  reports monotone progress where defined.
- Every mission is **solvable**: a recorded solution (a list of edits and commands) run
  headless on `SimCore` meets its goals; and is **not trivially solved**: the starting scene
  run untouched does not.
- Allowed-tools lists are enforced (a refused edit says why).
- Completion storage tolerates a corrupt value.
- Smoke (handed to T17): open each available mission, apply its recorded solution through the
  hook, see the result card.
- `npm run check:task -- T30` passes.

## Interfaces

- `src/missions/panel.tsx`: panel `missions` (left dock, order 20, icon `target`).
- `src/missions/types.ts`: `MissionDef`, `GoalDef`, `GoalTracker`, `Frame`, `Lever`, `Solution`
  (the mission contract, kept here: T00 left it unwritten on purpose).
- `src/missions/engine.ts`: `startRun(mission, levers)` gives a `MissionRun` fed with frames;
  `leversFor`, `available`.
- `src/missions/goals.ts`: the goal library (`precesses`, `closePasses`, `dipsInside`,
  `survives`, `firstEvent`, `fateIs`, `shipLeaves`, `shipWithin`, `deltaVWithin`, `clockHeld`,
  `captured`) and helpers (`relative`, `pairEnergy`, `geodesicFacts`).
- `src/missions/list.ts`: `MISSIONS` (nineteen since Rev 4), `GROUP_TITLES`, `KICK_LEVERS`, `kickPair`, `kickKms`.
- `src/missions/more.ts` (Rev 4): `MORE_MISSIONS`; `src/missions/daily.ts` (Rev 4): `dailyFor`, `DAILY_TEMPLATES`, `shareLine`, best scores under `ergosphere.missions.daily.v1`.
- `src/missions/controller.ts`: `controllerFor(app)`, one per app, outlives the panel.
- `src/missions/progress.ts`: marks under the storage key `ergosphere.missions.v1`.

## Missions (2026-12-04)

| Id | Needs | Goal | Recorded solution |
|---|---|---|---|
| rosette | none | orbit turns a full circle within 20 orbits (starts at 85 %, Rev 3) | launch at 50 % of circular speed |
| thread-the-needle | none | 20 passes inside 10 M, survive (bonus: inside 6 M) | 68 % |
| steal-neptune | none | hole leaves with Neptune bound, without the Sun | 30 au, 6 km/s |
| oberth | probe, ship | leave 0.035 c faster, delta-v at most 0.025 c | prograde at 0.5 local g inside 14 M, to 0.019 c |
| slow-clock | probe, ship | clock at most 0.5 of the far rate for 100 M | burn to 2.7 M, circularize there |
| closest-shave | probe, ship | within 3.5 M and away past 300 M | burn to 3.2 M |
| disrupt | tde | full disruption (T21's fate) | closest approach 20 M |
| partial | tde | partial disruption | 50 M |
| swallowed-whole | tde | swallowed whole | hole of 1.6e8 suns |
| spin-up | merger, gw | remnant spin above 0.8 | equal, both 0.6 aligned |
| stop-spin | merger, gw | remnant spin below 0.3 | four to one, larger -0.9 |
| kick-out | merger, gw | kick above 2,000 km/s | 0.9, in-plane opposite, 0 degrees from the line between the holes (Rev 3) |

## Smoke check handed to T17

Through the interface (as `shots/t30-play.mjs` did on 2026-12-04, not tracked): show the
panel "Missions", press the button whose name starts with the mission's title, set each
slider named as the lever's label (kick-out's angle: "Angle from the line between the holes" since Rev 3) with the keyboard (focus, arrow keys; wait for
`aria-valuenow` between presses), select a choice lever in the combobox named by its label,
press "Start", and wait for `.ms-card__title` to read "Mission complete". Ship missions: after
Start, show "Ship", set the slider "Closest approach" and press "Burn to that closest
approach". The recorded solutions in `list.ts` give the values.

## Progress

- [x] Engine and goal library
- [x] Panel: list, brief, progress, result, hints
- [x] First-version missions with recorded solutions (rosette, thread the needle, steal Neptune)
- [x] Ship missions (Oberth slingshot, slow clock, closest shave)
- [x] Fluid missions (tear a star apart, just a taste, swallowed whole)
- [x] Merger missions (spin it up, stop the spin, kick it out)
- [x] Smoke checks handed to T17 (described above; T17 to write them)
- [x] Won by hand in the production build on port 5299: rosette, tear a star apart, spin it
  up, kick it out (with the bonus), closest shave (flown with the ship panel); an editor
  delete during a mission was undone with the refusal shown; swallowed whole lost as expected
  with a light hole.

## Rev 2 (2026-12-05)

- **An attempt is bound to its own load.** With the store's `onLoad`, every load other than the
  attempt's launch, its own undos and the time bar's reset ends it, whatever the scene is called
  (a file of the same name could win a mission). The name check stays only where `onLoad` is
  missing.
- **Steal Neptune judged on the way out.** `captured` waits for the thief to be leaving
  (separation growing) and past the radius; a launch at 30 au and 60 km/s starts the hole 196.6 au
  out, coming in, and was lost at once.
- **`geodesicFacts`** returns null for a state that is not timelike (`orbitFacts(...).timelike`).

## Rev 3 (2026-12-05): kick-out under turning spins, visitor QA

- **Kick it out.** With T07 Rev 6's spin forces and turning spins the recorded solution reached
  1,051 km/s (1,030 replayed). The angle's old reference, the hand-over line predicted without
  spins (`handOverLine`, removed), no longer held. One orbit out the kick was not fair either: a
  sweep of 10-degree steps at spin 0.9 jumped by up to 2,967 km/s between neighbours (3,205 at 130,
  238 at 140), 7 of 19 winning. Now: the pair starts four orbits out (`KICK_ORBITS`, as T25's
  superkick scene; `buildPair` and `pairTime` take an orbit count), and the angle lever is "Angle
  from the line between the holes" at the start, which the visitor sees. At spin 0.9 the kick runs
  smoothly from 3,306 (0 degrees) through 3,072 (50) and 3,289 (90) to a single dip, 473 at 130,
  and back to 3,248 at 170: 15 of 19 steps win; at spin 0.6, 6 of 19. Recorded solution unchanged
  in levers (0.9, in-plane opposite, 0 degrees): 3,306 km/s headless, 3,291 in the production
  build, with the bonus; 130 degrees lost there with 479 km/s. Brief ("a few orbits from
  merging"), third hint and the why text say that the angle that counts is the one reached at the
  merger. Test: `tests/missions/kick.slow.test.ts`.
- **"All missions" while playing** (visitor QA): the play view has the button the brief and the
  result already had; it ends the attempt, as "Change the set-up" does. Seen in the build.
- **Rosette starts at 85 percent of circular speed** (visitor QA), not 100, where no ellipse turns:
  a visible ellipse whose closest approach (about 84 M) turns about 10 degrees an orbit, some 36
  orbits to a full turn, so the untouched start still loses (`untouched.slow.test.ts`) and the
  brief says it turns far too slowly as set.

## Rev 4 (2026-12-05): seven more missions, the daily challenge, and the load binding

Backlog C8. New files `src/missions/more.ts` (`MORE_MISSIONS`, `spinForPitch`, `predictedRingHz`,
`hzText`, shared bell and wobble levers) and `src/missions/daily.ts` (`dailyFor`, `DAILY_TEMPLATES`,
`localDateKey`, `dateText`, `seedOf`, `shareLine`, `readBests`, `withScore`, `writeBests`, storage key
`ergosphere.missions.daily.v1`). New goals in `goals.ts`: `keptBound`, `periodHeld`, `periodOf`,
`timeInside`, `tiltWatch`, `planeTilts`, `ringHz`, `holeLighter`. `MissionDef.score` (`ScoreDef`) and
`RunStatus.score` are new; `MISSIONS` is now nineteen, sorted by group and order.

| Id | Needs | Goal | Recorded solution (headless) | Untouched start |
|---|---|---|---|---|
| penrose | none | the hole ends lighter after swallowing a fragment of 0.005 suns started on the equator of a 10-sun hole spinning at 0.99 (bonus: by over 20 percent of its mass) | 1.2 M, 0.9 c against the spin: -29 percent | 1.8 M, 0.3 c with: hole gains 87 percent |
| hold-the-planets | none | all eight planets bound to the Sun once a 10-sun hole passing within 10 au is 200 au away (bonus: Earth's year within 1 percent) | 8 au at 3,000 km/s: all kept, year +0.5 percent | 8 au at 30 km/s: Jupiter to Neptune lost |
| long-fall | probe, ship | one day of own time inside the horizon from rest at 10 M (bonus: over 1.8 M of it) | 2e10 suns, "Stop here" below 2.25 M: 2.14 M | Sgr A*'s mass: 1.39 M, 28 s |
| two-at-once | tde | a Sun-like star (n = 3) and a red dwarf (n = 1.5) both fully disrupted (bonus: neither within 12 M) | 20 M and 16 M: beta 2.65 and 1.22, deepest 13.8 M | 120 M each: untouched |
| hear-it | merger, gw, audio | the remnant rings between 20 Hz and 20 kHz; played at warp 1 when the merger fits in 40 s (bonus: within a semitone of 440 Hz) | 41 suns: 438 Hz | 1e5 suns: 0.18 Hz |
| ring-the-bell | merger, gw | 60 suns ring at 360 Hz within 2 percent (bonus 0.5) | equal, both 0.54 along the orbit: 361 Hz | 299 Hz |
| make-it-wobble | merger, gw | the orbit's plane tipped over 25 degrees by the merger (bonus 35), 30 + 20 suns from 20 M, larger hole spinning | 0.95 tilted 120 degrees: 41.5 degrees | axis along the orbit's: 0 |

- **Daily challenge.** The local date's key ('2026-12-05') seeds FNV-1a into the contracts'
  `createRng`; the first draw picks a template, the second its parameter: ring at 315 to 410 Hz
  (score: accuracy out of 100), kick faster than 1,500 to 3,000 km/s in steps of 100 (score: the
  kick), tip the orbit by 15 to 35 degrees (score: the tilt). Each template's recorded solution wins
  at both ends and the middle of its range (`daily.test.ts`) and its untouched start loses at both ends
  (`untouched.slow.test.ts`). The best score per day is kept in the browser (60 days), never marks a
  mission done; the result card shows the score, the day's best and a share line with a "Copy the
  line" button (the clipboard only; no network).
- **Load binding (third review's finding).** An attempt starts only from its own load's answer:
  same body ids, exactly the scene's start time, and a revision newer than any the page had seen at
  launch (a load replaces every meta entry, so the core counts a revision). The start is held back one
  snapshot so a newer load answer replaces it before anything is judged, and once started a snapshot
  with a revision older than the start's is not shown to the goals. The two-wall-second start window is
  gone. `tests/missions/load.test.ts` holds the review's repro (an old ['hole', 'star'] snapshot at
  t = 1 with a disrupted star, then the load answer at t = 0) and the same-time case; both failed against
  the previous controller and pass now. No change to T08's client was needed.
- **Untouched starts** now run to their own time limit (the starting levers', not the solution's)
  with about 3,000 looks, and must end lost, not merely unfinished.
- **Played in the production build** (`shots/t30r4/dist`, port 5319, `shots/t30r4/play.mjs`, GPU
  Chromium): penrose (with bonus, -27 percent), hold the planets (with bonus, all 8, +0.5 percent),
  make it wobble (with bonus, 41 degrees), ring the bell (356 Hz), hear it (435 Hz, with bonus), two at
  once (with bonus, the gas running), the long fall (1.6 days; with "Stop here" pressed at 2.28 M, 2.16 M
  and the bonus), and the day's challenge (4 December 2026: kick faster than 2,400 km/s; 3,236 km/s,
  share line copied, best shown in the list). No page errors.
- Not built: "Feed it" (a disk above an Eddington fraction from a fed star): the fed disk comes only
  from the GPU fluid's pool reports (T22 Rev 3), so no recorded solution can win headless.

## Rev 5 (2026-12-05): the wobble's tilt and the cadence of the looks

An independent review found "Make it wobble" (and the daily tilt challenge, which shares
`tiltWatch`) decided by how often the app looks: spin 0.85, tilt 50 degrees, target 25, read
25.104 degrees from every look (won) and 24.960 from every 32nd (lost).

- **Cause, measured.** Most of the gap was not the slow precession but the Newtonian axis r x v
  nodding by 0.6 to 0.7 degree twice an orbit at the end of the inspiral: a look caught a crest or
  not by chance.
- **Fix in `goals.ts` `tiltWatch`.** The axis is now the pair's whole orbital angular momentum
  L = J - S (Kidder 1995, eq 2.8; J from the worker's diagnostics, which already add Kidder's
  2.9b to 2.9d and the spins, less the centre of mass's part), which turns smoothly; r x v stands
  when a third massive body is present or the two disagree by more than 10 degrees. Between two
  looks the axis is carried along an arc of the precession cone about J (Kidder 2.13 and 2.14,
  T07's `simplePrecessionRate`, to choose the whole number of turns) at the smaller of the two
  polar angles, so a coarse stream reads a little less, never more.
- **Test** `tests/missions/wobble.test.ts`: one inspiral fed to two watches. Spin 0.85, tilt 50:
  24.997 degrees every look, 24.980 every 32nd (both lost, as a run looking 16 times as often:
  24.997); before, 25.104 and 24.960. Spin 0.95, tilt 120: 41.391 and 41.381. No cadence of 8 to
  128 reads more than every look.
- **Not closed on the main thread.** A pair that tips furthest in its very last orbit (spin 0.6,
  tilt 80: 25.098 every look, 24.227 every 32nd) loses what happened after the last look before
  the merger. Extrapolating to the merger's start was tried and over-counted by up to 0.17 degree,
  so it was dropped. **Change asked of T25** (not made: not this plan's path): at hand-over in
  `src/sim/systems/merger/engine.ts` (where `merger-start` is emitted), record the pair's unit
  orbital axis L = mu r x v + Kidder's PN and spin-orbit parts (T07's `addPairAngularMomentumPn`
  with weight 1) and put it in `MergerActive` (`wire.ts`) as `axisAtHandOver: Vec3`; `tiltWatch`
  would then close the last arc on it, exactly. A worker-side running maximum of the tilt from
  the load (every accepted step, same axis) would be exact everywhere but needs the worker to know
  which pair a mission watches; the hand-over axis does not.

## Rev 6 (2026-12-05): briefs that follow the levers (visitor QA 2)

- [x] `MissionDef.briefFor?(levers, format)` (types.ts): a brief that quotes what the set-up does
  is worked out from the levers as set; `MissionsView` shows it, else `brief`. With the starting
  levers it gives `brief` word for word (tested).
- [x] "Hear it": the mass and the pitch follow the slider, the pitch from `predictedRingHz` (the
  fits the remnant is made by), with where it falls: far too slow to hear (below 1 Hz), still too
  low, within hearing, too high. It said "a hundred thousand suns" and "a fifth of a hertz"
  whatever the slider said. "Ring the bell"'s "As set, it rings at about 300 Hz" follows its three
  levers the same way.
- [x] Seen in the app (production build, port 5336, `shots/qa2fix/hear-before.png`,
  `hear-after.png`, not tracked): 100,000 suns, about 0.18 Hz; the slider moved to 399 suns, the
  brief then said about 45 Hz, within hearing.
- [x] `npm run check:task -- T30 --slow`: PASS (92 tests in 8 files, 27 slow tests in 2 files).

## Rev 7 (2026-12-05): the verdict after a star swallowed whole (final Codex review, finding 2)

- [x] At "Swallowed whole"'s starting million suns the star falls straight in; since T22 Rev 9 the
  worker swallows a plunge whole (`swallowed-whole`, then the core's `capture`) but keeps T21's fate
  `disrupted`. `fateIs` skipped the event for a goal that wanted a swallow and then read the fate
  after the capture: "The star was torn apart completely." Now (`goals.ts`) the first
  `swallowed-whole` for the body, or an encounter in state `swallowed`, fixes the verdict's cause and
  nothing later overrides it. The cause comes from that hole's encounter: fate `swallowed-whole`
  means above the star's Hills mass, anything else a straight plunge. A goal that does not want a
  swallow fails at once with the cause named; "Let the star be swallowed whole" is met only above
  the Hills mass, as before once the star is gone, and a plunge into a lighter hole fails with "The
  star fell straight in and vanished, but this hole is below its Hills mass: its tides were already
  pulling the star apart on the way in. Try a heavier hole."
- [x] Tests (`tests/missions/goals.test.ts`, 3): swallowed-whole then capture with the plunge's
  encounter, for both goals, never "torn apart" and the same verdict after the capture; the Hills
  case named, and met when wanted; the verdict from the encounter's state when the event came
  before the first look. `npm run check:task -- T30`: PASS (8 files, 95 tests). Not looked at in
  the app.

## Decision log

- 2026-12-04. Every mission ships with a recorded solution that a test replays: a goal that
  the physics makes impossible would otherwise be found by a visitor, not by us.
- 2026-12-04. Missions are set up by levers in the panel (sliders and choices) that build the
  starting scene, not by the throw tool or the editor. Any scene edit made by hand during a
  mission is undone at once with a sentence saying why. Reason: the result must come from the
  simulation, and an edit can type the answer in; levers also make every solution replayable.
  The only in-play tool allowed is the ship panel (`allow: ['ship']`), whose thrust and burns
  are commands, not edits, and are held to a delta-v budget where it matters.
- 2026-12-04. "Hold the planets", "The long fall", "Feed it", "Two at once" and "Hear it" were
  not built: twelve missions already cover each feature group, and "Feed it" needs the fluid's
  accreted mass, which is not settled while T22 is being finished. "Rosette" uses a probe round
  a hole of a million suns rather than S2, so it runs in seconds.
- 2026-12-04. Disruption missions are judged by T21's fate as the tde system decides it on the
  way in (works with or without the fluid), but the verdict waits until the star is past its
  closest point or gone, so the result does not appear before the visitor sees the pass.
- 2026-12-04. Passes and precession are counted from the radial motion changing sign, with a 2
  percent swing required, never from an instant: the app looks once per frame, which at the
  missions' warps can be a large part of an orbit near the closest point. Precession is read at
  the farthest point, where a coarse look moves the angle least. The closest approach of a
  probe is T19's `orbitFacts` turning point, exact for a test body, not a sampled minimum.
- 2026-12-04. A goal that reports a failure loses the attempt even after it was met (rules such
  as "keep the probe" and delta-v budgets); a bonus is not latched and counts if it stands met
  at the moment of the win.
- 2026-12-04. The untouched-start checks run each mission to its time limit and live in
  `untouched.slow.test.ts`; the ordinary suite replays the winning solutions (about 2 s).
- 2026-12-04. Sliders use three significant figures: with two, one arrow key on a log slider
  (1 percent of its track) rounds back to the same value and keyboard users are stuck.
- 2026-12-05 (Rev 2). Departure is judged by the sign of the radial velocity, not by a crossing: a launch that starts beyond the radius on its way out is judged at once, as it should be.
- 2026-12-05 (Rev 3). Kick-out starts four orbits out rather than one: from one orbit the hand-over moment, read at step ends, swung with the spins' angle and made the result look random. Its angle is measured from the line the visitor sees at the start, not from a predicted line.
- 2026-12-05 (Rev 4). New missions live in `more.ts`, not `list.ts`, so the daily challenge can share their levers without an import circle; `MISSIONS` sorts both sets by group and order.
- 2026-12-05 (Rev 4). "Feed it" was again not built: the fed disk exists only where the GPU fluid runs, and a mission without a headless recorded solution breaks this plan's first rule.
- 2026-12-05 (Rev 4). Penrose is honest because plan T07's capture gives the hole the body's energy at infinity (`swallow`), negative inside the ergosphere against the spin. The fragment's speed is set against the slice observer (3 + 1 split of T02's metric), the same observer the ship's speed read-out uses.
- 2026-12-05 (Rev 4). "Make it wobble" is judged at the merger's start, not when the angle is passed: a bonus is read at the win, so a goal met early would leave a larger-angle bonus unreachable.
- 2026-12-05 (Rev 4). "Hear it" plays at warp 1 whenever the whole merger fits in 40 s, so what the sound engine plays is the true pitch; heavier pairs keep the usual 25-second warp.
- 2026-12-05 (Rev 4). The bell's daily range starts at 315 Hz: the untouched pair rings at 299 Hz, and below about 280 Hz the fits that place the recorded solution and the simulated remnant differ by more than the 2 percent allowed (245 Hz asked, 240 got).
- 2026-12-05 (Rev 4). An attempt is bound to its load by `SimSnapshot.rev` and the start time, both already in the snapshot, rather than by a load generation the client would have to add.
- 2026-12-05 (Rev 5). The wobble's tilt is read from L = J - S, not r x v: r x v nods by most of a degree twice an orbit and a coarse look caught that by chance (25.104 against 24.960 degrees, every look against every 32nd). Between looks the precession arc is held at the smaller polar angle so a coarse stream never reads more; no extrapolation to the merger's start (it over-counted).
- 2026-12-05 (Rev 6). A lever-dependent brief is a function beside the fixed `brief`, not a replacement: every other mission, the tests and the tour's mission links read `brief` as before.
- 2026-12-05 (Rev 7). A plunge below the Hills mass fails "Let the star be swallowed whole" even though the worker swallows it whole (T22 Rev 9): the mission teaches the Hills mass, its solution and bonus sit above it, and a win at the starting setting would teach the opposite. The failure says what the visitor saw (it vanished) and why it does not count.
