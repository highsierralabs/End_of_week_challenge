---
id: T29
title: Guided tour
status: done
milestone: build-out
owner: T29 builder (Claude Code subagent)
owns:
  - src/tour/
  - tests/tour/
depends: [T00, T10, T11, T12, T13, T14, T30]
updated: 2026-12-05
---

# T29 Guided tour

## Goal

The operator's tour: a narrated walk-through of what a horizon is, why the disk looks
lopsided, how a star is eaten, how a merger chirps. It drives the real app, so everything a
visitor sees in the tour they can then do themselves.

## Approach

- **Engine** (`src/tour/engine.ts`): a tour is a list of stops. A stop has a caption (two or
  three short sentences), an optional scenario to load, a camera pose or move (`goTo`),
  view-setting changes, a time-control change, an optional highlight of a control (a ring
  around a panel's control by its accessible name), and an optional "try it" prompt with a
  condition on the app's state that lights a tick when the visitor does it. Stops only use
  `AppServices` and the camera controller: the same commands the UI uses.
- **Player UI** (`src/tour/panel.tsx`): a caption card at the bottom with back, next, a
  progress row, and "explore from here" which leaves the tour with the scene as it stands.
  Keyboard: arrows and Escape. Captions are text first; optional speech through the browser's
  speech synthesis is a switch, off by default, and its absence is not an error.
- **Stops whose feature is not built yet are skipped** (each stop names the system or panel
  ids it needs), so the tour grows with the build and never shows a broken stop.
- **Content** (`src/tour/stops.ts`), in the visitor's words, each fact tied to a note:
  1. A black hole with nothing around it: only the shadow and the bent stars. The Einstein
     ring as a star passes behind.
  2. The horizon overlay on: the surface of no return, and why the shadow is 2.6 times bigger.
  3. The photon orbit: light going round; the thin bright ring.
  4. Add the disk: why you see the far side over the top and under the bottom.
  5. Why one side is brighter: Doppler beaming; orbit the camera to the other side.
  6. Spin it up: the innermost orbit moves in, the disk gets hotter, the shadow goes lopsided;
     the ergosphere overlay.
  7. Sizes: step through the catalog from a stellar hole to TON 618 on the size strip.
  8. Gravity far away is ordinary: the Sun replaced by a hole; the planets carry on.
  9. An intruder in the solar system.
  10. S2 around Sagittarius A*: a real orbit that precesses.
  11. Ride the ship: the two clocks; the tides; over the horizon (needs T19).
  12. A star comes too close: stretch, stream, fallback, the `t^(-5/3)` plot (needs T22, T23).
  13. Too big to chew: the same star swallowed whole by a giant.
  14. Two holes: inspiral, the grid rippling, the slice's spiral (needs T25, T26).
  15. The chirp: the strain trace, the spectrogram, the sound (needs T27, T28).
  16. The remnant: lighter than its parents, spinning, kicked.
  17. What this sandbox does not model, and where to read more.
- A stop restores whatever it changed that the next stop does not set, so stepping back works.
- Reduced motion: camera moves become cuts with a cross-fade.
- A "Tour" button in the top bar and an offer on first visit, dismissible for good.

## Checks (tests under `tests/tour/`)

- Every stop's requirements name real ids; every stop's note ids exist; every highlighted
  control's name exists in the panel it points at (checked against the rendered panels in a
  DOM-less render or in the smoke test).
- Engine: next, back and leaving restore or keep state as specified; a stop with unmet
  requirements is skipped in both directions; a "try it" condition fires once.
- Captions: none over 320 characters; sentence case; no claim without a note.
- Smoke (handed to T17): every available stop is entered in turn; after each, no page error,
  the frame is not black, and the stop's scenario is loaded.
- `npm run check:task -- T29` passes.

## As built (2026-12-04)

Where this differs from the Approach above, this section is right.

Files in `src/tour/`: `types.ts` (the tour's own types: `TourStop`, `SceneRef`, `CameraMove`,
`HoleState`, `TryIt`; tour types were left out of the frozen contracts), `scenes.ts` (the one
scene the tour builds: a black hole of 10 solar masses, alone), `stops.ts` (the content,
`STOPS`, plus `PENDING_FEATURES`, `cameraTurned`, `warpRaised`), `engine.ts` (`createTour`, no
DOM), `panel.tsx` (the `PanelDef` and `tourFor(app)`), `TourView.tsx` (the card), `shared.ts`,
`speech.ts`, `highlight.ts`, `tour.css`. Tests in `tests/tour/` (28 tests, 3 files, plus the
fake `AppServices` in `fake.ts`).

- **The panel** is `tour`, docked left beside the catalog, icon `play`. The shell (T14) opens it
  from its top-bar "Tour" button and its first-visit offer (both built by T14 on request).
- **The tour outlives its panel.** One tour per app (`tourFor`). Closing the panel, or another
  sheet covering it on a phone, leaves the tour at its stop; opening the panel shows that stop
  again. "Explore from here" or Escape in the card leaves it with the scene as it stands (and
  closes the panel through `closePanel`, CCR-8); the start card then offers "Continue" and
  "Back to the scene you had".
- **Stops are states, not actions.** A stop names its scene (a registered scenario, the tour's
  own lone hole, or `current`), and spin, disk, overlay switches, wave switches and exposure
  that are sticky within a scene; time is per stop. The engine applies the difference from the
  app's state: an edit for spin and disk when the scene is loaded, the state built into the
  scene when it has to load it. Stepping back restores; a scene the visitor replaced meanwhile
  is loaded again.
- **17 stops** (the plan's list less "sizes" and "an intruder", plus "a lopsided shadow" and
  "the kick" split out of others): a black hole, the horizon, a disk of gas, light in orbit,
  why one side is brighter, spin it up, a lopsided shadow, gravity far away is ordinary, a real
  orbit that turns (S2), over the horizon (ship into M87*), a star comes too close, swallowed
  whole, two black holes, the chirp, lighter and spinning, the kick, what is left out. With
  every feature present all 17 show; without T19, T22/T23, T25 or T27 the stops that need them
  are skipped.
- **Keys** belong to the card: arrows step and Escape leaves while the focus is in it; on the
  picture the same keys fly the camera. After a step the focus returns to the card's next button.
- **Phone**: panels the tour would open are not opened (a sheet would cover the card), camera
  moves stand back 1.6 times, and the subject is put 0.6 of half a picture higher so the sheet
  does not cover it.
- **Reduced motion**: every move is a cut (T11's `goTo`), with a 450 ms darkening of the picture
  as the cross-fade.
- **Speech**: "Read captions aloud", off by default, shown only where the browser has speech
  synthesis; the choice is kept under `ergosphere.tour.v1`.

Measured on the development machine, 2026-12-04, production build (`npx vite build --outDir
shots/t29-dist`, served by `scripts/serve.mjs 5298` with `ERGOSPHERE_DIST`), GPU Chromium through
Playwright, scratch scripts `shots/t29-*.mjs`:

| Check | Result |
|---|---|
| `npm run check:task -- T29` | PASS: typecheck 0 errors, lint clean, 28 tests in 3 files |
| Whole tour at 1440 by 900, pointer for stops 1 to 7, keyboard after | 17 of 17 stops entered; each: right scene loaded, no page error, no NaN texel, brightest pixel 142 to 254 of 255; screenshots `shots/t29-desk-01.png` to `-17.png` looked at |
| End card, ArrowLeft twice, Escape, reopen, back to the scene from before | all pass; the visitor's scene (TON 618) comes back |
| 412 by 915 with touch, stops 1 to 5 by tap | no control under 40 px, no page error; card is a sheet 446 to 537 px tall |
| `prefers-reduced-motion: reduce` | the first move is a cut (distance exact after 1.5 s), fade seen |

## Revisions

### Rev 2: return keeps the visitor's pause and warp (2026-12-05)

The independent review found that from a paused scene at warp 64, entering the first stop and
then `returnToSaved()` gave the visitor their scene back playing at warp 0.0005 (the last stop's
time; a scene carries no time). Reproduced in `tests/tour/engine.test.ts` with those numbers.
`start` now keeps the pause and the requested warp at the call, beside the scene, and
`returnToSaved` sets both right after the load, in the same call, so no frame advances in
between. `check:task -- T29`: 29 tests pass.

*Note, 2026-12-05 (by T18 Rev 2's builder, on the orchestrator's brief):* `TOUR_DISK.displayKelvin` in `src/tour/scenes.ts` now imports `DISPLAY_KELVIN.supermassive` (8,000 K) from `src/scenarios/known.ts` instead of a literal 5,500 K, which the scenario owner had replaced; no other line of T29 changed; `check:task -- T29` PASS, 29 tests.

### Rev 3: captions that match the scene (2026-12-05)

- A stop may have `live`, a line under the caption read from the app every 250 ms
  (`src/tour/live.ts`): the star's state from the fluid through T23's `massBudget` (the
  numbers the disruption panel shows), and the merger's from T27's `liveNumbers` and the
  merger payload. On `torn`, `whole`, `inspiral`, `chirp`, `remnant` and `kick`.
- `torn` now says "is falling past ... It will come apart" (it said "It comes apart" while the
  panel showed 96 percent still a star). `kick` says "when they merge".
- Two claims had gone stale under other plans' changes and were brought back in line: GW150914
  runs at warp 0.05 now, "20 times slower" (was 50); the superkick's caption says 3,300 km/s
  (was 3,200). The stops test checks both against the scenarios.
- Walked in the real app (`shots/qa3/tour.mjs`, 1440 by 900): torn: "coming apart, about 75
  percent still a star", then "torn apart, about 52 percent bound, 43 to 47 leaving"; whole:
  "crossed the horizon whole" (blank for the first 6 s before this fix: the encounter is not
  reported until the star is near, now "still whole, on its way in"); inspiral: an estimate
  counting down, then the model's; chirp and remnant: about 63 Suns, about 0.68; kick: still two
  holes after 10 s. The other stops' captions are unchanged and were not re-checked by eye.
- Checks: `npm run check:task -- T29` PASS (4 files, 34 tests; `tests/tour/live.test.ts` new).

### Rev 4: side branches, "Go deeper" (2026-12-05)

Depth without a longer main tour (`BACKLOG.md` C9). The main tour keeps its 17 stops; four side
branches are offered at the stop they deepen, each a short tour of its own on the same engine.

- **Branches** (`src/tour/branches.ts`, `BRANCHES`; type `TourBranch` in `types.ts`): each names the
  main stops it is offered at (the first one this build shows), three to five stops, and the
  missions of T30 it offers at its end, best first.
  - *Spin* (at "A lopsided shadow", else "Spin it up"): space dragged round and the ergosphere; the
    D-shaped shadow (2 M and 7 M, size changing by only about 4 percent); the Penrose process; an
    orbit dragged round (`precessing-orbit`: 67 and 11 degrees a loop); spinning pairs
    (`merger-precession`, tipping by about 26 degrees; the hang-up, 4.5 / 3.6 / 2.4 orbits). Mission:
    Penrose, else Make it wobble.
  - *How we found them* (at "A real orbit that turns"): Cygnus X-1 (`known-cygnus-x-1`), S2 weighing
    Sagittarius A* (`s-stars`), the Event Horizon Telescope's shadows (`known-m87-star`), GW150914 heard
    (`known-gw150914`), Gaia BH3's loop on the sky (`known-gaia-bh3`). Mission: Rosette, else Ring the bell.
  - *Time* (at "Over the horizon", else S2): the two clocks (`ship-clock-orbit`, 38 percent); times
    grow with the mass (`ship-fall-small`: light crosses M in about 49 microseconds, 21 seconds,
    9 hours for 10 Suns, Sagittarius A*, M87*); why a merger is quick (`gw150914`); why an inspiral is
    slow (`merger-giants`, Hulse-Taylor's 300 million years). Mission: Slow clock, else The long fall.
  - *Eating* (at "A star comes too close", else "Swallowed whole"): half leaves, half returns (41 days);
    a ring forms (`tde-tight-orbit`, the cooling choice rung); the flare and the light curve (the disk
    gained above 1 percent of Eddington); the Hills mass (`tde-white-dwarf`: 110 million, 80,000);
    spin moves the line (`tde-swallowed-whole`: 90 and 630 million). Mission: Tear a star apart, else
    Swallowed whole.
- **Engine** (`engine.ts`): the stops shown are a track, the main tour's or a branch's; `enterBranch`,
  `backToMain`, `branchesAt`, `branchAvailable` (the main stop it is offered at, and at least two of its
  stops), `originOf`, `resume`, `start(index, branch)`. State gains `branch`, `origin`, `resumeBranch`.
  Back from a branch's first stop, or "Back to the main tour", enters the main stop it came from.
  Leaving mid-branch continues in the branch; leaving from its end card (to play the mission)
  continues the main tour at that stop.
- **Card** (`TourView.tsx`): "Go deeper: <branch>" with its one-line offer under the caption of the
  main stop; in a branch the count reads "Side branch: Spin. Stop 2 of 5" with its own dots, Back on
  the first stop goes back to the main tour, and a quiet "Back to the main tour" is always there. The
  end card offers "Mission: <title>" (T30's `controllerFor(app).choose` and the missions panel, in
  `src/tour/missions.ts`) and "Back to the main tour". The start card lists the branches under "All
  stops" and continues a branch where it was left.
- **Live lines** (`live.ts`), each read from the scene: the hole's spin and horizon radius (T02's
  `horizonRadius`); the scene's own time; turns of a known hole's companion (T10's staging period); the
  shadow's size for the mass in the scene; the remnant's mass and spin; the ship's two clocks and its
  fall (T19's read-out); what the hole has swallowed and the disk its eating gave it. `shortTime` now
  says minutes, hours and days, for the giant pair.
- **Accessibility audit** (orchestrator, same day): leaving the tour (Escape, "Explore from here")
  gives the focus back to the control that opened it, else the shell's "Show Tour" tab; the "go round
  the hole" try-it names the keyboard way (the free camera's arrow keys, `CAMERA_KEYS`).
- **Claims**: the stops test now reads every track. A number in a caption must be in one of the stop's
  notes, in the caption or text of the scenario it shows (which the scenario's owner tests against the
  scene or the catalogue's sources), or be derived in the test: the light-crossing times from
  `SIM_TIME_S` and the catalogue's masses; 12.5 days from `ship-fall-giant`'s text; 20 from
  `gw150914`'s warp.
- **Walked in the real app** (production build in `shots/tour2/dist`, `scripts/serve.mjs 5326`, GPU
  Chromium, scratch `shots/tour2/walk.mjs` and `eatlong.mjs`): all four branches by pointer at 1440 by
  900, by keyboard only (start card, arrows, ArrowLeft once per branch, Enter on the mission), by touch
  at 412 by 915, and Spin under reduced motion. 19 of 19 branch stops entered each way, each back to its
  main stop; no page error; buttons 40 px on the phone; the mission brief opened (Penrose, Tear a star
  apart) and "Continue" resumed the main tour at the stop left; Escape left the focus on the top bar's
  Tour button. Screenshots of every stop looked at. On the ring stop the hole gained a disk after about
  100 s and had swallowed about 1 percent of the star at 150 s. Fixed on the way: the focus lost when a
  branch was started from the start card, and kept on a reused button at a branch's end.
- `check:task -- T29`: PASS, 4 files, 47 tests.

### Rev 5: the D-shaped shadow shows, and says which side (2026-12-05)

Visitor QA: at "A lopsided shadow" the disk, edge-on, covered the shadow, and the D could not be
seen; the Spin branch's "A shadow shaped like a D" had the same view.

- [x] Both stops take the disk away (`hole: { disk: null }`) and brighten the stars by 2 stops,
  as the first stop does; the camera stays 30 M out on +y, 1.5 degrees above the equator, spin
  0.998 along +z. Seen from there +x is on the left of the picture (the camera's right is z x back
  = -x), and the spin carries +x towards the camera: the flat side is on the left. The captions
  now say so and why ("flattened on the left, where the hole turns towards you").
- [x] The disk is coloured for the spin (plan T10 Rev 6): `TOUR_DISK` is the catalog's stellar
  colouring at spin 0 (9,100 K), `TOUR_DISK_FAST` at 0.998 (15,400 K), set by the "Spin it up"
  stop and the Spin branch; "Energy from spin" puts the disk back after the D-shape stop.
- [x] Looked at in the app (production build, port 5336, `shots/qa2fix/tour-lopsided.png`,
  `tour-dshape.png`, `tour-penrose.png`, not tracked): the shadow against the Sagittarius star
  clouds, its left edge straight and about a third as far from the centre as its round right
  edge; the disk back at the Penrose stop, white inside and warm outside.
- [x] `npm run check:task -- T29`: PASS (47 tests in 4 files).

## Progress

- [x] Engine with requirements and restore
- [x] Player UI
- [x] Stops 1 to 10 (first-version features)
- [x] Stops 11 to 17 as their features land (all features were present on 2026-12-04)
- [x] Speech option (switch and storage; no voice was listened to: headless Chromium)
- [ ] Smoke checks handed to T17: what to check is in the Checks above; `shots/t29-tour.mjs` is
  a working starting point (it enters every stop and reads `capture`, `exportScene`, `probe`)

## Decision log

- 2026-12-04. The tour scripts the live app rather than playing recordings: it cannot go stale
  and it leaves the visitor in a scene they can keep playing with.
- 2026-12-04. Docked left, not bottom: the bottom slot is the waves panel's (T27), which the chirp
  stop points at, and the left side is the catalog's, which would only change the scene under
  the tour.
- 2026-12-04. Every number in a caption must appear word for word in one of the stop's notes, or
  be derived in `tests/tour/stops.test.ts` (2.6 from the square root of 27 over 2; 50 from the
  scenario's warp; 4 from 36 + 31 - 63; 3,200 from T25's scenario caption).
- 2026-12-04. The star stops use T23's scenarios (`tde-star-torn-apart`, `tde-swallowed-whole`);
  the tour's own star-and-hole scenes, written before those existed, were deleted (one
  implementation). The torn stop opens T23's disruption panel, which plots the return against
  the t^(-5/3) law, and looks from closer (220 M, 50 degrees up) than the scenario.
- 2026-12-04. The lone hole is 10 solar masses (a horizon of about 30 km, a figure in the note
  `ship-tides`), its disk 0.1 Eddington out to 40 M shown at 5,500 K like TON 618's, warp so the
  innermost orbit turns in about 8 s. The first two stops add 2 stops of exposure: without a
  disk the shadow is only where stars are missing, and dim stars hid it.
- 2026-12-04. "Light in orbit" comes after the disk: without a disk the thin ring was not visible
  at all in the picture; with one it is a sharp arc inside the shadow.
- 2026-12-04. The chirp stop rings the Waves tab instead of opening the panel: opened, it was
  430 px tall at 1440 by 900, covered the pair and squeezed this card to 270 px (reported).
  Back and Next are sticky at the foot of the card so they stay in reach when it is squeezed.
- 2026-12-04. `start` waits for `exportScene` before loading anything: the store fills the
  exported scene's name, view and camera when the worker answers, so a load in between gave a
  scene named "A black hole" with TON 618's bodies (seen in Chromium).
- 2026-12-04. After a load the tour waits for a snapshot of the new scene, then (free camera
  only) cuts back to the scene's own camera if the camera is more than 3 times farther: the
  camera's keep-out is worked out against the previous scene's snapshot, so GW150914 opened
  after TON 618 at 1.28e11 instead of 3,599 (reported). Panels a stop opens also wait for that
  snapshot: the ship panel opened on the old scene offered "Launch a ship here" beside the
  scene's own falling ship (reported).
- 2026-12-04. A visitor's input ends a camera move (T11), and the tour then drops the rest of
  that stop's moves: the camera is theirs.
- 2026-12-04. "Try it" checks are plain functions of the services (camera turned 40 degrees from
  where the stop left it; warp raised twice), evaluated on each snapshot and time change, and
  fire once per visit to the stop.
- 2026-12-05. The visitor's pause and requested warp are kept with their scene, read when `start`
  is called, and set after the load in `returnToSaved`: the store's load leaves time alone, so
  the last stop's would stand (review; Rev 2).
- 2026-12-05 (Rev 3). A live line under the caption rather than a caption that waits: the set piece goes on while the visitor reads, and the line follows it.
- 2026-12-05 (Rev 4). Branches are separate tracks played by the same engine, not stops spliced into the main list: the main tour's count, dots and order stay as they were, and stepping and restoring work unchanged within a branch.
- 2026-12-05 (Rev 4). A branch comes back to the main stop it was entered from, not the one after it: the visitor sees where they were and goes on with Next.
- 2026-12-05 (Rev 4). The tour does not play a mission: it shows the mission's brief through T30's controller and opens its panel, and the tour waits at the main stop; T29 now depends on T30.
- 2026-12-05 (Rev 4). A branch stop may take its numbers from the scenario it opens, because each scenario's owner tests its text against the scene (T10, T19, T23, T25) or the catalogue's sources (T09); the tour does not restate them in notes of its own.
- 2026-12-05 (Codex review, finding 8). The merger stops' live line (`live.ts`, `mergerLive`) took an eccentric turning point for a circular orbit through T27's `liveNumbers`; mended there (T27 Rev 4), so nothing changed here.
- 2026-12-05 (Rev 5). The D-shape stops take the disk away rather than turning it faint: an edge-on disk crosses the shadow's middle at any brightness, and the stars behind are what the shadow is seen against.
