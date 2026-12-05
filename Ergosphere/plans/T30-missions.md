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
- `src/missions/list.ts`: `MISSIONS` (twelve), `GROUP_TITLES`.
- `src/missions/controller.ts`: `controllerFor(app)`, one per app, outlives the panel.
- `src/missions/progress.ts`: marks under the storage key `ergosphere.missions.v1`.

## Missions (2026-12-04)

| Id | Needs | Goal | Recorded solution |
|---|---|---|---|
| rosette | none | orbit turns a full circle within 20 orbits | launch at 50 % of circular speed |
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
| kick-out | merger, gw | kick above 2,000 km/s | 0.9, in-plane opposite, angle 0 |

## Smoke check handed to T17

Through the interface (as `shots/t30-play.mjs` did on 2026-12-04, not tracked): show the
panel "Missions", press the button whose name starts with the mission's title, set each
slider named as the lever's label with the keyboard (focus, arrow keys; wait for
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
