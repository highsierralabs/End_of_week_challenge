---
id: T04
title: Falcon pursuit and phone framing
status: done
owns: []
amends: [src/sim/falcon.ts, src/sim/flock.ts, tests/sim/]   # T01's paths; T01 stays their owner
depends: [T01, T02]
---
## Goal
The falcon reaches the pointer quickly enough that steering it feels direct, and the flock on a phone
fills the screen instead of sitting as a tight ball at one side.

## Approach
1. With a target, raise the falcon's turn acceleration and allow a sprint toward a distant target, so it
   covers most of the screen within about 1 s and settles near a still pointer instead of orbiting widely.
2. Keep the autopilot behaviour as it is.
3. Make the roost drift and spread scale with `params.boundsX`, so a narrow screen gets a flock that
   uses its width.

## Done when
- A vitest case: from rest, a falcon with a target 120 m away is within 20 m of it after 1.5 s.
- Existing tests still pass; `npm run check`, `npm run build`, `npm run smoke` pass.

## Progress
- 06:56 plan written by the orchestrator.
- 07:01 built. `src/sim/falcon.ts`: pursuit sprint, harder turn, braking on arrival, turn-back after
  a straight overshoot. `src/sim/flock.ts`: on a narrow box the roost pulls from closer in, drifts
  further up and down and weighs height less. `tests/sim/falcon.test.ts`: two new cases.
- Measured in vitest (1/60 s steps): from rest, 120 m from the target, the falcon is 18 m away at
  1.0 s and 0.6 m away at 1.5 s, then circles the still target at about 3 to 4 m.
- Measured in vitest (1500 birds, 60 s, falcon parked far away): with `boundsX` 40 the centroid
  ranges over x -48..45 and y 28..74 and no bird is beyond the screen's half width (`boundsX` / 0.55)
  at any half-second sample; with `boundsX` 30 at most 13 of 1500 are.
- `npm run check` passes (15 tests). `npm run build` and `npm run smoke` were NOT run by this
  builder: the orchestrator's brief forbade a build while screenshots were being taken from `dist/`.
  Status is set to done on the brief's rule (check passes); the build and smoke lines of "Done when"
  are still to be run by the orchestrator. Nothing was looked at in a browser.

## Decision log
- Pursuit numbers: sprint 140 m/s, turn gain 8, acceleration limit 320 m/s2, wanted speed 2.5 m/s per
  metre left. The acceleration limit falls with distance (16 per metre, never under 25), so the
  falcon brakes into the target and then circles it gently instead of spinning on the spot.
- Found while testing: a falcon that flew straight past a still target was held on its way out at
  the least speed for good, because the least-speed rule rescales along the present heading and a
  straight-back pull never turns it. In pursuit only, such a falcon now gets a level sideways push
  toward the target's side. The autopilot path is untouched (same constants, same code path), and
  its 45 m/s top-speed test still passes.
- The falcon in pursuit is now up to three times faster than a stoop. The birds' fear depends on
  where the falcon is, not how fast it is, so the flock rules were left alone.
- Phone framing: the smallest change that could be measured. `narrow` = 1 - boundsX / 150 (0 at the
  default width, so a desktop flock is unchanged to the bit, and the determinism tests agree). On a
  narrow box the roost's free radius shrinks (30 m at 100 and wider, down to 15 m), its up-and-down
  drift grows (13 m, to about 23 m at the narrowest box the camera gives, 30) and height weighs less in
  its pull (2.5, down to 1.7 there).
- Tried and dropped: moving the soft wall outward on a narrow box. The flock already overshoots the
  wall, and with the wall 22 percent further out its edge reached the screen's edge.
- The roost's drift across the width already scaled with `boundsX` (0.55 of it); what kept the flock
  at one side was the fixed 30 m free radius, larger than the drift on a phone, so the roost never
  pulled. Inferred from the code and the numbers above, not seen on a phone.
