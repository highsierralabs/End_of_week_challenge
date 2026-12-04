---
id: T30
title: Scenario missions
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/missions/
  - tests/missions/
depends: [T00, T10, T12, T13, T14]
updated: 2026-12-04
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

## Progress

- [ ] Engine and goal library
- [ ] Panel: list, brief, progress, result, hints
- [ ] First-version missions with recorded solutions
- [ ] Ship missions
- [ ] Fluid missions
- [ ] Merger missions
- [ ] Smoke checks handed to T17

## Decision log

- 2026-12-04. Every mission ships with a recorded solution that a test replays: a goal that
  the physics makes impossible would otherwise be found by a visitor, not by us.
