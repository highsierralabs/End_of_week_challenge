---
id: T34
title: Planets torn apart inside their Roche limit
status: done
milestone: build-out
owner: builder agent (Claude Code)
owns:
  - src/sim/systems/roche/
  - tests/sim/systems/roche/
depends: [T00, T08, T10, T21, T33]
updated: 2026-12-05
---

# T34 Planets torn apart inside their Roche limit (backlog B11)

## Goal

The operator asked to "place a black hole inside or near a solar system to see how it affects
planets". Until now a planet was a point that orbits, is flung or is swallowed. This plan makes a
planet or moon that comes inside its Roche limit of a hole, a star or a much heavier planet come
apart into a stream of debris that a visitor sees shear into a ring.

## Approach

- **Physics (T21 Rev 3, `src/physics/tidal/roche.ts`).** The Roche limit k R (M / m)^(1/3) with
  k = 2.455 for a fluid body (Chandrasekhar 1963) and k = 2^(1/3) for a rigid one; a planet is a
  fluid giant at 10 Earth masses or more and a mean density of 2.5 g/cm^3 or less, else rigid.
- **Worker system (`src/sim/systems/roche/`, this plan).** After each integrator step, every
  planet against every hole, star and planet at least ten times heavier (`detect.ts`). Inside the
  limit, the planet is torn at the tidal radius (k = 1) or at its closest approach, whichever
  comes first, or before it plunges (6 M of a hole) or hits a surface. It is removed whole, a
  `torn` event (CCR-13) and a `notice` in words name it, and its state and its primary's go to the main thread in
  `extras.roche` (`protocol.ts`), the last eight of the scene in every snapshot.
- **Debris (T33 Rev 2).** `src/swarm/debris.ts` lays out test particles through the planet's
  volume (n = 1 polytrope for a giant, uniform for a rocky body) with the planet's velocity: the
  frozen-in picture, whose energy spread shears the cloud into a stream. The layer
  `swarm-debris` (`src/render/swarm/debris.ts`) runs one swarm engine per cloud, up to four.
- **Scenario** `roche-jupiter`: a hole of ten solar masses passes Jupiter at 0.7 of its tidal
  radius, two days after the start.
- **Notes** `roche-limit`, `roche-debris`.

## Interfaces

- `src/sim/systems/roche/system.ts`: system `roche`, order 65; `createRocheSystem`, `tornText`.
- `protocol.ts`: `ROCHE_SYSTEM_ID`, `ROCHE_KEPT`, `RocheDisruption`, `RocheExtra`.
- `detect.ts`: `probePlanet`, `tearable`, `createProbe`, `ROCHE_HEAVY_RATIO`, `ROCHE_PLUNGE_M`,
  `ROCHE_SURFACE_MARGIN`.
- `scenarios.ts`: `roche-jupiter`, `buildJupiterTorn`, `JUPITER_TEARING_HOLE`.

## Checks

- Roche limits against hand calculations from the sources (T21's `tests/physics/tidal/roche.test.ts`).
- In the real core: a deep pass tears at the tidal radius; a shallow pass inside the limit tears
  at closest approach; a pass outside leaves the planet; a rocky planet uses the rigid limit; a
  planet whose limit is inside a star's surface is not torn; a new scene clears the list.
- Debris: centre of mass and velocity equal the planet's; energy half-spread equal to G M R / d^2
  (Stone, Sari and Loeb 2013, eq. 3) to a few percent; about half bound.
- The scenario: Jupiter torn at about the time and distance the blurb says.
- Real app (production build, port 5325): screenshots in `shots/b11/` before, at and after.
- `npm run check:task -- T34`, `-- T33`, `-- T21` and `npm run plans:check` pass.

## Progress

- [x] Plan
- [x] Roche limits (T21 Rev 3)
- [x] Detection and worker system, tests
- [x] Debris sampler and layer (T33 Rev 2)
- [x] Scenario and notes
- [x] Real app: screenshots
- [x] Contract change: a `torn` SimEvent, accepted as CCR-13 and emitted (with a `notice` in words until T14 captions it)

## Results (2026-12-05)

- Core tests (`tests/sim/systems/roche/`, 13): a Jupiter past a hole of 10 solar masses on a
  pass of closest approach 0.5 tidal radii is torn between 0.93 and 1.0 tidal radii; at 1.5 it is
  torn within 1 percent of its closest approach; at 3 it flies on; an Earth-like planet is torn
  at 1.15 tidal radii (rigid limit 1.26) and survives at 1.5; the Earth inside the Sun's surface
  and a moon of a third of its planet's mass are not torn; a hole of 1e9 solar masses swallows
  Jupiter whole.
- The scene through the core: Jupiter torn at 1.989 days, 1.5 million km, 0.984 tidal radii.
- Real app (production build on 5325, `shots/b11/roche-jupiter-*.png`, looked at): Jupiter
  approaches; at about 2 days it vanishes and a compact cloud appears; a day later a crescent; by
  11 days the bound half has come back round the hole as a loop and the rest streams away. No
  page errors. Desktop tier 8,192 pieces, phone tier 2,048 (phone size, real GPU); layer GPU time
  0.04 to 0.45 ms.

## Contract change request (sent to the orchestrator 2026-12-05; accepted as CCR-13)

A planet torn apart is told with a `notice` today. A typed event would let the interface and the
tour react to it without parsing text:

```ts
// src/contracts/sim.ts, SimEvent, after 'swallowed-whole':
  /** A planet or moon came inside its Roche limit and was torn into debris (B11, T34). */
  | { readonly type: 'torn'; readonly t: number; readonly bodyId: string; readonly byId: string; readonly mass: number }
```

## Revisions

### Rev 2 (2026-12-05): eligibility against the contact distance (independent review, finding 5)

The review found that a star or planet could tear only where its Roche limit was more than 1.2
times the sum of the two radii, so a genuine disruption between the contact and 1.2 contacts was
suppressed: a rigid planet, mass ratio 1,000, contact 1,145.38, limit 1,259.92, at rest at
1,202.65 gave `primary: -1` (floor 1,374.46). `probePlanet` now compares the limit with the
contact distance itself; `ROCHE_SURFACE_MARGIN` stays only in the decision of when to tear, so a
planet in that band is torn at once, before the core's collision. Tests: the review's case now
gives `primary: 0` and `tear: true`, as does a planet at 1.001 contacts; a primary whose contact
(13 R) is outside the limit (12.6 R) still tears nothing. `tests/sim/systems/roche/`: 15 tests
(13 before).

### Rev 3 (2026-12-05): the caption reads well whatever the bodies are called (visitor QA 3)

- [x] `tornText` used the scene body's name as a common noun: "inside its Roche limit of the black
  hole Black hole passing Jupiter and was torn apart". Now "Jupiter passed inside its Roche limit and
  was torn apart by the tide of <name>", with `tideOfName`: a proper name as it is, a name that starts
  with the body's kind ("Black hole", "Star 2") lower-cased after "the", the Sun and the Moon with
  "the". The scene's hole is called "Black hole". In the app: "Jupiter passed inside its Roche limit
  and was torn apart by the tide of the black hole: its gas is pulled into a stream of debris."


### Rev 4 (2026-12-05): the debris readable in the opening view (release polish)

Visitor QA: the Jupiter scene showed only a small arc of debris in one corner. The camera stood
1.5 AU from the hole looking at it, while the stream runs off to one side. It now stands
`JUPITER_VIEW.distanceAu` (1 AU) away and looks `leadAu` (0.25 AU) ahead of the hole along
`debrisHeading`, the outgoing asymptote of Jupiter's two-body orbit about the hole, so the stream
crosses the middle of the picture and the bound part's loop back round the hole shows below it.
No physics changed. Checked in the built app at 6, 14, 20, 30 and 45 s (shots
`shots/polish2/after25-roche-*`). `npm run check:task -- T34`: PASS (3 files, 16 tests).

## Decision log

- 2026-12-05. A planet is torn where its debris' energies are fixed, not where it crosses the
  limit: at the tidal radius on a deep pass (Stone, Sari and Loeb 2013, section 2, as T21's
  `energySpread` already assumes) or at its closest approach on a shallower one. Tearing at the
  crossing would give a debris spread six times too small (the fluid limit is 2.455 tidal radii).
- 2026-12-05. Rocky bodies take the rigid limit, giants the fluid one, as the brief asked. Real
  rock lies between (strength and friction); the notes say so. With the rigid limit the
  Galilean moons cannot be torn by Jupiter (Io's limit, about 64,000 km, is inside Jupiter), so
  the scenario tears Jupiter with a hole instead.
- 2026-12-05. No core is kept for a gas giant: Jupiter's heavy elements are in a dilute core
  (Wahl et al. 2017); for a rocky planet the core is held no better than the rest.
- 2026-12-05. The planet is removed with its mass. Keeping a ghost point of its mass where the
  debris' centre is would be wrong once the stream spreads; the test particles pull on nothing.
- 2026-12-05. Up to four clouds at once, half a belt's particles each (8,192 on a desktop GPU):
  a scene with moons could tear several bodies in one pass.
- 2026-12-05. The system lives in its own plan rather than T33, because T33 runs on the main
  thread only and owns no worker path.
- 2026-12-05. Every scene with planets now runs the check. Existing scenes where a planet can come
  inside a limit (the Jupiter-mass hole through Jupiter's moons, T10) may now show a torn moon;
  that is the feature, but it changes what those scenes do.
- 2026-12-05 (Rev 2). Whether a star or planet can tear compares the Roche limit with the contact
  distance; the 1.2 surface margin decides only when to tear. The margin on eligibility hid real
  disruptions between 1.0 and 1.2 contacts (review finding 5).
- 2026-12-05 (Rev 3). The caption names the tide's owner after "the tide of", so any name reads; the Jupiter scene's hole is just "Black hole".
- 2026-12-05 (Rev 4). The view is aimed from the encounter's own orbit (its outgoing asymptote), not from a screenshot, so it follows any change to the hole's path.
