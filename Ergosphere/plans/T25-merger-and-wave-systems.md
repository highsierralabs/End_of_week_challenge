---
id: T25
title: Merger and wave-history systems of the worker
status: done
milestone: build-out
owner: T25 builder (Claude Code subagent)
owns:
  - src/sim/systems/merger/
  - src/sim/systems/gw/
  - tests/sim/systems/merger/
  - tests/sim/systems/gw/
depends: [T00, T08, T24]
updated: 2026-12-05
---

# T25 Merger and wave-history systems of the worker

## Goal

Put T24's physics into the live world: holes that spiral together hand over to the merger
model and come out as one remnant with the right mass, spin and kick; and every massive body's
motion is recorded as a wave history that the displays and the sound read.

## Approach

- **Wave system** (`src/sim/systems/gw/system.ts`):
  - After each integrator step, compute the second time derivative of the trace-free mass
    quadrupole of all massive bodies about the scene's barycentre (T24's analytic form, using
    the step's accelerations), and resample onto a uniform time grid into a ring buffer
    (`GwHistory`). The grid spacing follows the fastest orbit present (at least 32 samples per
    shortest orbital period) and is re-chosen with a resampling of the buffer when the time
    scale changes by more than a factor of two.
  - During a merger the merger system supplies the quadrupole from the model.
  - Ship the new samples each snapshot in `extras.gw` (the main thread keeps the full buffer
    and uploads it to a texture for T26; T27 and T28 read the same buffer).
  - Also report the instantaneous radiated power and the dominant wave frequency.
  - Bodies that are fluid ghosts contribute as points; the fluid itself does not (noted).
- **Merger system** (`src/sim/systems/merger/system.ts`):
  - Watch every pair of holes with T24's `shouldHandOver`. At hand-over, `claim` both holes:
    from then on their positions follow T24's illustrative trajectory about their common
    centre of mass, which itself moves on under the other bodies' gravity as one mass. Emit
    `merger-start` with the predicted remnant.
  - At the waveform's peak: remove the two, add the remnant with the fitted mass, spin and
    kick velocity (relative to the pair's centre-of-mass velocity), give it the surviving
    disk settings if any, emit `merger-peak` and `remnant` with all the numbers the panel
    shows (masses in, mass out, mass radiated, spin, kick speed and direction, peak
    luminosity, whether any input was outside the fits' calibration).
  - Keep feeding the ringdown's quadrupole to the wave system until it has decayed.
  - Momentum: the kick is applied to the remnant; the worker's momentum diagnostic adds the
    radiated momentum so its conservation check still holds. Mass: other bodies feel the
    remnant's smaller mass from the peak on.
  - Unequal extremes: below a mass ratio of 1e-3 the small hole is a light body under law 2
    and is simply captured (no merger model); say so in the event.
  - A third body close to the pair at hand-over: allowed; it keeps feeling the pair as two
    moving masses.
  - Replace the first version's "two holes touching" fallback: with this system present that
    path should never fire; if it does, the event is flagged.
- **Skip ahead** command: `setOption { skipToOrbits: N, pair }` places the pair `N` orbits
  before hand-over (T24's `skipTo`), leaving everything else as it is, and labels the jump in
  the event log.
- **Render hand-off** (information only; the lens pass's several-hole mode is T04 rev 2):
  `extras.merger` carries, for each active merger, the two holes' illustrative positions, a
  blend factor from two terms to one, and the remnant parameters.
- **Scenarios** (`src/sim/systems/merger/scenarios.ts`): GW150914 from T09's values, starting
  ten orbits out; an equal pair of supermassive holes; a 10 to 1 pair; a pair with in-plane
  opposite spins (the superkick); a pair with a circumbinary planet; three holes.

## Interfaces (what this plan exports for others)

- **Systems**: `gw` (order 900) and `merger` (order 500), found by the registry. A system that
  adds a force to a body with mass must have an order below 900, or the wave history will not
  see that force.
- **`extras.gw`** (`src/sim/systems/gw/wire.ts`, `GwExtra`, `isGwExtra`, `GW_SYSTEM_ID`): the
  whole history as the contract's `GwHistory` (`dt`, `t0`, `count`, `q2`, `origin`: the state
  store already takes it as the history), plus `epoch` (bumped when the samples are not the
  last payload's plus new ones: replace any copy), `appended` (new samples at the end),
  `capacity` (4,096), `power` (radiated now, units of c^5/G) and `waveOmega` (radians per sim
  time; divide by 2 pi and `SIM_TIME_S` for hertz). The same object is sent again while nothing
  was added.
- **`extras.merger`** (`src/sim/systems/merger/wire.ts`, `MergerExtra`, `isMergerExtra`,
  `MERGER_ID`): `active[]` (ids heavier first, `stage` 'pair' or 'ringdown', `tHandOver`,
  `tPeak`, `tEnd`, `pos1`, `pos2` absolute, `blend` 0 to 1, `remnant`, `energyMatched`),
  `last` (the finished merger for the remnant card: masses in, remnant, spin, kick speed, peak
  luminosity in c^5/G, ringdown frequency and decay time, times, cause, the two matched
  flags), `books` (`radiatedMass`, `radiatedMomentum`: add to `diag.momentum` for the conserved
  total) and `jump` (present in the one snapshot after a skip-ahead).
- **Events**: `merger-start` (with the predicted remnant), `merger-peak`, `remnant` (the
  heavier hole keeps its id and name as the remnant; `info.modelled` true), and `notice` for a
  wave whose energy could not be matched, an interrupted merger and a skip-ahead.
- **Command**: `setOption { key: 'skipToOrbits' (SKIP_OPTION), value: N | { orbits: N, pair?:
  [id, id] } }`. N counts orbits before hand-over; the model then plays about 11.5 more for
  equal masses, 33 at ten to one. Without `pair` the closest bound pair of holes is moved.
  Refusals come back as `refused` events.
- **Scenarios** (group 'merger', need `merger` and `gw`): `gw150914` (with `knownHole`), `gw190412` (Rev 5, with `knownHole`),
  `merger-giants`, `merger-ten-to-one`, `merger-superkick`, `merger-precession` (Rev 3), `merger-planet`,
  `merger-three-holes`. Ids of the holes: 'primary', 'secondary', 'third'; the planet 'planet'.
- **Notes**: `merger-played`, `merger-skip-ahead` (feature 'merger'), `waves-history`
  (feature 'waves').
- **For tests and a main-thread host**: `createMergerSystem`, `createWaveSystem`,
  `mergerSystemDef`, `waveSystemDef` in the two `engine.ts` files; `WaveSystem.ring` and
  `MergerSystem.latest` (the model being played) are there for looking in.

## Checks (headless on `SimCore`)

- An equal non-spinning pair started 20 orbits before hand-over: hands over once, peaks once,
  one remnant with T24's values; total mass-energy bookkeeping (remnant plus radiated) equals
  the initial mass to the fit's stated accuracy; the event sequence is start, peak, remnant.
- The wave history of a circular Newtonian binary is a clean sinusoid at twice the orbital
  frequency with T24's amplitude; across hand-over the history's amplitude and phase are
  continuous (no click: the largest sample-to-sample jump is within a factor of two of its
  neighbours).
- GW150914 scenario: the number of wave cycles from 35 Hz to peak is of order ten and the
  remnant matches T24's check.
- The superkick scenario's remnant leaves at the fit's speed, and the momentum diagnostic
  including radiated momentum is conserved.
- A planet orbiting the pair at a large radius is on a wider, more eccentric orbit after the
  merger, by the amount the mass loss predicts.
- Resampling when the time scale changes keeps the history's power within 1 percent.
- Determinism as for T08.
- `npm run check:task -- T25` passes.

## Progress

- [x] Wave system: quadrupole history, resampling, snapshot hand-off
- [x] Merger system: hand-over, claimed trajectory, remnant, events
- [x] Momentum and mass bookkeeping
- [x] Skip ahead
- [x] Render hand-off data
- [x] Scenarios
- [x] Smoke checks handed to T17 (listed below)

Measured 2026-12-04 on the development machine, with T07 Rev 2 and T24 Rev 2 in the tree
(`npm run check:task -- T25 --slow`: 56 ordinary tests in 6 files and 11 slow tests in 2 files,
all passing):

- Wave history, circular binary of stars: every sample within 6.2e-6 of the amplitude of the
  analytic sinusoid (the post-Newtonian drift of the phase over three orbits); eccentric
  binary (e = 0.6) within 4.8e-8 of the peak against the state itself; strain through
  `strainAt` within 0.5 percent of `4 Mc^(5/3) (pi f)^(2/3) / D`; reported power 0.9968 of
  Peters'.
- Resampling: refining by 2 at 16 samples a cycle keeps 0.99933 of the power; a 20 times finer
  regrid inside the system 1.0035 as read by straight lines.
- Equal pair, 20 orbits before hand-over: taken over once at 12 M after 19.96 simulated orbits
  (8,250 M), peak 2,042 M and 11.5 modelled orbits later, one remnant (spin 0.68646, 4.827
  percent radiated, no kick); 1,526 integrator steps in 0.13 s of wall time; the history's
  grid was re-chosen 5 times (7.6 M to 0.46 M a sample) and never fell below 32 samples an
  orbit. Across hand-over neighbouring sample-to-sample steps differ by at most a factor
  1.39; after it the history is the model to 7e-4 of the peak; the ringdown read off the
  history has M omega 0.5292 and decay time 12.21 M (Berti et al.'s fit: 0.5293 and 12.21).
- While held, the two holes are on T24's illustrative path to rounding at every snapshot.
- GW150914 scene: 15.5 orbits and 1.08 s to the peak (4.0 simulated); remnant 63.04 solar
  masses, spin 0.6832, 3.16 radiated (all inside GWTC-1's intervals); from 35 Hz in the
  detector to the peak 8.9 wave cycles in 0.160 s (observed about 0.2 s); peak power 3.32e56
  erg/s (published 3.6 +- 0.4 e56); peak strain face on at 440 Mpc 1.75e-21 (observed
  1.0e-21, not face on).
- Kicks: 175.2 km/s at mass ratio 0.36; 2,942 km/s for spins of 0.8 in the plane at the best
  phase; the superkick scene (spins 0.9) 3,249 km/s, 98 percent of the fit's best. Momentum
  books (worker's total plus `books.radiatedMomentum`) closed to rounding, also with a third
  hole at 80 M (9e-15).
- Planet at 1,100 M of an equal pair: eccentricity 0 to 0.0505 and semi-major axis times
  1.0532 (a sudden loss of 4.83 percent predicts 0.0507 and 1.0534).
- Ten to one: 36.7 orbits to the peak, remnant spin 0.262, 0.84 percent radiated, 61.9 km/s,
  flagged outside calibration, energy matched (scale 0.579).
- Cost of the two systems in scenes without a merger, 20 s of a visit at the scene's own warp:
  the solar system 0.21 to 0.27 ms a frame, the S stars 0.107 to 0.118, a two-body scene 0.024
  to 0.033.
- In the browser (dev server, GPU Chromium, the real worker): the GW150914 scenario went from
  two bodies to one after 54 s at its warp, with no system disabled and no page error.

### Smoke checks for T17

- The worker reports the systems `merger` and `gw` among those it started.
- Open `gw150914`: within 5 s `extras.gw.count` is above 30 and no number in `q2` is NaN;
  after about 20 s at the scene's warp a `merger-start` event arrives and `extras.merger.active`
  has one entry at stage 'pair' with `blend` 0; after about 55 s the snapshot has one body,
  `remnant` has arrived with `info.modelled` true, and `extras.merger.last.remnant.mass` is
  between 60 and 66.
- `setOption { key: 'skipToOrbits', value: 2 }` in that scene before hand-over is answered by a
  `notice` event and brings `merger-start` within about 12 s.
- In a scene with no pair (`solar-system`), `extras.gw` is present, `power` is finite and
  `extras.merger.active` is empty.

## Revisions

### Departures from the Approach above, made while building (2026-12-04)

- **The remnant is the heavier hole, kept**, not a new body: its id, name and colour stay, so
  the camera's focus, the selection and the trail survive the merger. The lighter hole is
  removed. The remnant gets the heavier hole's disk, or the lighter one's if it had none.
- **Scenes start four orbits before hand-over, not "ten orbits out"**. T24 Rev 2 hands a pair
  over at 12 M and its model then carries about 11.5 orbits for equal masses, so a scene cannot
  start ten orbits before the merger and still show any simulated inspiral. The texts say
  about fifteen orbits (nearly forty at ten to one).
- **The planet scene uses the pair of giants.** Round a pair of 30 solar masses any planet
  close enough to share a time scale with the merger is far inside the distance at which the
  pair's tide would pull it apart; round two holes of 4.3 million solar masses a planet at
  1,100 M (93 au) is 50 times outside it.
- **The sampling of the wave history** is 64 samples to the fastest orbit (the plan said at
  least 32): re-chosen when it drifts by a factor of two, so 32 is the floor. A fast pair
  that radiates under 1e-4 of the strongest pair's power does not set it. Coarsening waits
  until everything held was recorded after the fast motion ended.
- **`extras.gw` is the whole history every time something was added**, not only the new
  samples: the state store (T13) already takes `extras.gw` as a `GwHistory` when it has its
  fields, and no plan owns a main-thread half that could keep the buffer. 4,096 samples are
  98 kB a snapshot. `epoch` and `appended` let a reader that keeps a copy update only the end.
- **Momentum.** The worker's own diagnostic is not changed (it is T08's). The radiated
  momentum is in `extras.merger.books`, and the sum of the two is what is conserved.
- **Pairs that are not inspirals** (not in the Approach): a pair that is not bound is taken
  over inside the core's `plungeRadius` (4 M), because T24's test leaves it until 2 M; a pair
  turning at less than half Kepler's rate (a plunge) has the model's chirp given the time of
  the fall, by passing a rate, and is flagged outside calibration.
- **Below a mass ratio of 1e-3** the event is the core's own `capture`; this system adds no
  text to it.

### Rev 2 (2026-12-04): the stall after a merger scene opens, a review's findings

Asked for by the orchestrator, with four findings of an independent review added on the way.

- [x] **The stall is not in the worker.** Measured in the production build (`serve.mjs`, GPU
  Chromium, the page's messages to and from the worker timed, and CPU profiles of the page and
  the worker). Two different stalls, neither from a system of this plan:
  - *About 3 s* (every merger scene, and any scene, when it happens): the worker answers the
    `load` in 1 to 8 ms and is then sent no `advance` for 2,984 to 3,000 ms, while animation
    frames run on. The frame loop (T14's `src/app/loop.ts`, about line 97) takes one answer
    off `awaiting` per frame, not one per answer: when the answer to the advance in flight and
    the answer to the `load` land between two frames, it waits for one that already came,
    until `STALL_S` (3 s) gives up. The loop saw one snapshot fewer than were on the wire each
    time. The same as the review's finding (d).
  - *About 3 to 5 s, the first scene with two holes after the page opened* (the scene that
    happened to be opened first: `gw150914` 4.5 s, `merger-planet` 4.7 and 3.1 s): no
    animation frame at all, the page's script idle and the worker's longest busy stretch 3 ms.
    A Chrome trace puts the whole time in one `D3DCompile` on the GPU process (4,658 ms, a
    48,978-character fragment shader with `uKerrHoleCount`, `u_sphere...`, `u_maxSteps`: the
    lens march, T04), compiled when the picture first needs it.
- [x] **The worker's own costs, headless, as the app asks** (`advance` every 1/60 s at the
  scene's warp with the 8 ms budget, every registered system): the first advance after a
  load 0.3 to 8 ms, building a scene 8 to 31 ms on the main thread the first time (`skipTo`,
  kept afterwards), the advance that hands a pair over 10 to 16 ms before this revision and 7
  to 14 ms after it (noisy: other agents share the machine), the peak 0.4 to 1.7 ms. Of the
  hand-over, T24's `mergerWaveform` is 3 to 5 ms warm and about 11 ms the first time; it is one
  call and is not sliced here. The search for the peak luminosity (0.3 to 1.9 ms, 2,048 points)
  now runs 128 points after each held step and finishes at the peak.
- [x] **A step across the end of a ringdown no longer erases it** (review (a), reproduced:
  one advance over the rest of the ringdown left the history zero where the model is not). The
  merger system runs before the wave system after a step, and dropped the model in that
  `afterStep`. It now marks it and drops it one step later; `extras.merger.active` leaves it
  out from the moment it ended. Test: `tests/sim/systems/merger/rev2.test.ts` (history against
  the model 3e-8 of its largest value).
- [x] **Probes make no waves and pull on no held hole** (review (b), reproduced: a probe given
  a mass of 5 changed a pair's history by 2.7 percent; now 2.7e-6, the remainder being its pull
  on the pair through the laws of motion, another plan's). The wave system reads every mass
  through `sourceMasses`, a probe's as zero; the merger system skips probes in the pull on a
  held pair.
- [x] **Saving in the middle of a merger** (review (c)): not fixed; written into the notes'
  approximations ("saved or shared"). A save while a pair is held reloads as a pair that is
  taken over afresh (the review saw the peak move from 4063.9153 to 4067.7246); a save in the
  ringdown keeps only the remnant. The smallest real fix is a contract change (an optional
  merger checkpoint in the scene) and is left to the orchestrator.
- [x] **Head-on pairs** (item 2): T24's `mergerWaveform` still gives `peakTime` 2.372e8 M for
  a pair with no angular momentum, at any separation from 4 to 20 M and any closing speed up to
  escape (30 + 30; measured with the current `src/physics/merger/`). The plunge workaround
  stays: with it the peak comes 14 to 108 M after hand-over. The cause is reported to T24.
- [x] **Total momentum in the app** (item 3): no panel shows `diag.momentum`. It reaches a
  reader only through the hook's `diag` probe (`src/app/boot.ts`, `probes.diag`), which returns
  the snapshot's `diag` as it is. Reported, not changed.

### Rev 3 (2026-12-05): spinning holes (T07 Rev 6), the mass at the peak, visitor QA

T07 Rev 6 added the spin-orbit and spin-spin forces and turning spins (Kidder 1995), which broke
two things that assumed spins leave the orbit alone, and the orchestrator added two QA rounds.

- [x] **Spins held from hand-over to the peak** (T07's suggestion). Measured first: with the spin
  system turning the held holes' spins from the drawn motion, a hole's spin moved by 0.75 to 1.5
  (its length is 0.9) during the hold, and in two of four runs grew to 9e172 and 3e183. Chosen:
  the merger system writes the hand-over `chi` back in `place` after every step (in T25's paths;
  the alternative, the spin system skipping claimed bodies, is in T07's). Cost: the core takes the
  write as an edit and restarts the integrator each held step, so a spinning held pair takes more
  steps (superkick scene 2,785 steps against 691; 279 ms of a whole headless run; at the app's
  warps about 1.5 steps a frame). A pair without spin writes the same zeros and pays nothing for
  this. The cleaner fix, for T07/T08: the core's `clearClaimed` could zero the claimed bodies'
  spin rates as it zeroes their accelerations.
- [x] **Radiated mass leaves along the model's energy curve** (orchestrator, from the look agent's
  shadow jump of 45.2 to 47.7 to 45.1 px). The power search now keeps a running sum of the model's
  energy (`(8/5) Omega^2 A^2 + (2/5) Adot^2`, 2,048 points); `shed` takes `radiated x share` off
  the two held holes (by mass) and then off the remnant, at each hole's velocity into the books,
  and the last of it exactly at the ringdown's end. Equal pair: 0.796 of it gone at the peak; the
  largest drop between looks 2 M apart 0.224 percent of the mass (4.83 percent at once before);
  live mass plus `books.radiatedMass` equals the mass that went in to 1e-10 at every look; the
  remnant ends at the fit's mass exactly. The planet round the giants still ends at e = 0.0505,
  a x 1.0532 (sudden loss predicts 0.0507, 1.0534). Interpretation, stated: the dynamics' masses
  are the drawn masses (the lens reads the snapshot), so "keep the dynamics' masses exact" is
  read as exact books at every step and the fit's mass exactly at the end.
- [x] **Superkick** (`merger-superkick`). A sweep of the spins' starting angle with the spins
  turning (4 orbits, 0.9, slices of 2 M): 0.92 to 0.999 of the fit's best from 165 through 0 to
  105 degrees, one dip to 0.079 at 135. The spins turn about 93 degrees on the way in while the
  line between the holes turns 4.26 orbits, so started along that line (`KICK_START_ANGLE = 0`)
  they lie along it again at hand-over: 3,303 km/s headless, 3,307 in the app (fit's best 3,310).
  A fixed number, not a build-time search: the hand-over moment is read at step ends, so the
  landscape has narrow dips; the middle of the broad stretch survives the app's slicing. Started
  135 degrees further round: 145 km/s (the blurb's "three eighths of a turn"). The merger test
  now asserts, for starts at 0, 60 and 120 degrees, that the kick is the fit's leading term
  |Delta_perp| V11 |cos Theta| for the spins and line actually reached at hand-over (1,686 against
  1,681; 1,468 against 1,468; 2,928 against 2,938 km/s), that the spins turned 50 to 54 degrees
  and stood still while held.
- [x] **Precessing spins** (`merger-precession`, new): 30 + 20, chi1 0.9 at 60 degrees from the
  axis, chi2 0.8 in the plane, circular at 20 M by T07's `spinCircularOmega`, warp 0.1. Hand-over
  after 3.34 s (33 s of a visit), the orbit's axis tilted up to 26.1 degrees and turned 1.79 times
  about J (spins 1.95 and 1.57 turns), the wave's strength towards the observer (60 degrees off
  the start axis) 0.80 to 1.17 of its mean pattern, remnant spin 0.815, kick about 340 km/s.
  "Several cycles" is not reached from 20 M: nearly two. Warp 0.1 makes each wobble about 15 s.
- [x] **GW150914 in about 19 s** (QA 1): three orbits out (`GW150914_ORBITS`) and warp 0.05: peak
  after 0.966 s, 19.3 s of a visit headless, 19.2 s in the app (23 s in a fresh page, where the
  first lens shader compile stalls about 4 s, Rev 2). Still 1,304 km apart, 9.2 orbits a second.
  The chirp is moved into hearing by T28 whatever the warp. The other scenes still take 39 to 70
  s; not changed (not asked).
- [x] **Wave grid and slice on** (QA 2) in every merger scene, automatic exaggeration (the display
  chose 370 to 1,100 times); the camera stands at `max(4 x separation, 0.4 x wavelength)` so the
  grid, whole from half a wavelength, shows around the pair. 0.8 wavelengths was tried and left
  the holes a few pixels across.
- [x] **Cameras through star fields** (QA 3): Orion (GW150914, superkick, precession: 61 degrees
  off the axis) or the Southern Cross and the Pointers (giants, ten to one, planet, three holes:
  43 degrees), directions from T05's `SKY_TO_SIM` and checked against it in a test. The lensed
  stars show as arcs round the pair. No disk for the giants: the disk model is one hole's thin
  disk; a circumbinary disk is not something the renderer draws, and a disk on one hole would be
  mislabelled as one.

Measured in the production build (`shots/kick/dist`, port 5311, GPU Chromium): the scenes above
merged with no page error when each was opened in a fresh page. Opened one after another, the
second scene logged `Render layer "gw.slice" (and "gw.grid", "gw.label") was switched off:
DataTexture.update: 1024 by 2 texels of rgba32f need 8192 numbers, got 32768`: T26's
`src/render/gw/shared.ts` line 219 passes the whole grown `tex.data` (sized for an earlier
4,096-sample history) where the texture wants `cols x rows x 4`. Reported, not fixed (T26's path);
with the grid now on by default it hides the waves after the first long scene of a visit.

### Rev 4 (2026-12-05): the spins are frozen inside the step, not only after it (Codex review, finding 2)

- [x] `engine.ts` registers its held pair with T07's `holdSpins` (Rev 7), so the spin system
  gives the two holes no spin rate while the model plays: every force evaluation, a third
  body's included, reads the hand-over spins. `place` still writes them back after each step,
  now a backstop that changes nothing.
- [x] Measured (`tests/sim/systems/merger/spinhold.test.ts`, a test system that reads
  `world.chi` inside every force evaluation): before, the largest deviation of a held spin was
  Infinity (Superkick) and 8.0e295 (Precessing spins); after, 0 in 76,546 and 88,365
  evaluations.

### Rev 5 (2026-12-05): higher modes and a GW190412 scene (backlog B7; T24 Rev 4; CCR-11)

- [x] **Power and energy curve include the harmonics.** `searchPower` now reads T24's `powerAt`, the
  power in all the model's modes. So the peak luminosity and the mass shed along the energy curve
  count the (3,3), (2,1) and (4,4) modes, as the fit's radiated energy does. GW150914 is unchanged:
  peak power 3.32e56 erg/s.
- [x] **`extras.merger`.** `active[i]` has `modes` ((2,2), (3,3), (2,1), (4,4): `omega`, and
  `amplitude` = r|h_lm|) and `i3`/`j2` at the snapshot time. `last` has `rings` (each mode's QNM
  omega, tau and ringdown ratio) and `higherShare`. All optional on the wire, filled always.
- [x] **Wave history (CCR-11, accepted by the orchestrator, contract changed by this agent with its
  authorisation).**
  - A second ring of 16 numbers per sample (i3 then j2) runs in lockstep with the history: every
    `start`, `jump`, `regrid` and `push` is made on both. `WaveModel.addHigher` (link.ts, optional)
    fills it from T24's `sampleHigher`. It is faded in over the first orbit after hand-over (our
    choice), because the simulated inspiral before it records none.
  - `extras.gw` carries `i3` and `j2` only while the history still holds a sample with a non-zero
    harmonic: from hand-over until those samples scroll out. That is about 262 kB more a snapshot at
    4,096 samples. An equal pair's model (only (4,4), held by no tensor) sends none.
  - Measured (`tests/sim/systems/gw/higher.test.ts`, GW190412): 55 snapshots before hand-over without
    the arrays and 133 with them. The newest sample matches the model to 2.65e-8 of the largest.
    `strainAt` of the history equals the quadrupole's strain plus `higherStrain` to 1e-9.
- [x] **GW190412 scene** (`gw190412`, order 505, warp 0.05, `knownHole`). Built from T09's record:
  - Masses 30.1 + 8.3. Primary spin 0.44 tilted 43.5 degrees from the axis, a tilt worked out from
    chi_eff = 0.25 with the secondary's spin, not measured, set to zero. The tilt's direction in the
    plane is our choice.
  - Observer at 740 Mpc, 60 degrees off the axis (our choice: the (3,3) mode vanishes along the axis
    and peaks near 55 degrees; the event's inclination is not in T09's table).
  - Placed by `skipTo` with the spin in the laws (`PairSpec.placeWithSpins`, `startOf` takes spins).
    3.5 orbits before hand-over, 761 km apart, 15.5 orbits a second.
  - Measured headless: 4.4 s to hand-over, peak after 0.854 s of source time, which is 17.1 s of a
    visit. 20.7 orbits to the peak. Remnant 37.13 solar masses (published 37.3 +4.0 -3.8), spin
    0.678 (0.67 +0.05 -0.06), kick 174 km/s. Energy matched, scale 0.891.
  - The (3,3) wave is 1.5 times the (2,2) frequency in the chirp. In the ringdown it rings 1.586 times
    higher at 0.248 of its strength. The overtones carry 12.3 percent of the energy.
  - At 3, 4 and 5 orbits the kick was 236, 236 and 587 km/s: the in-plane spin's kick depends on the
    phase at hand-over, so the blurb gives no kick number.
- [x] The test of "simulated orbits wait 5 to 40 s" allows 4 s for GW190412. Its merger must come
  within 20 s, and the model's own part already takes about 12.7 s at warp 0.05.
- Not changed, reported: T27's strain trace (`src/ui/gw/trace.ts`) builds six coefficients from a
  q2-only unit history, so it does not show the harmonics. T26's grid and slice upload q2 only. T28's
  chirp (`src/audio/feed.ts`) calls `strainAt` per sample, so it now receives the harmonics. Its
  demodulator (`chirp.ts`) treats each channel as one tone, so an overtone of 15 to 30 percent at 60
  degrees will probably be heard as amplitude and pitch flutter at the orbital rate rather than as a
  second voice a fifth up. That is inferred from the code and was not listened to.

### Rev 6 (2026-12-05): the remnant's name, three holes sooner (visitor QA, with T04 Rev 9)

- **"Larger hole" after the merger.** `peak` now renames the remnant: `remnantName(heavier,
  lighter)` gives `REMNANT_NAME` ("Merged hole") when both names end in "hole" (the scenes' plain
  names, a remnant's own), and keeps the heavier hole's name otherwise (a catalogue's or a
  visitor's). Seen in the app: GW150914 and GW190412 label it "Merged hole" from the first frame
  after the peak (`shots/merger2/c-a-gw15-06.png`). Note `merger-played` says so. Tests:
  `merger.test.ts` (the rule; a pair named "First hole" and "Second hole" leaves "Merged hole"),
  `scenarios.slow.test.ts` (GW150914's last snapshot).
- **Three holes merged after about 46 s of a visit.** Its warp is now 0.05 (was 0.02), as
  GW150914's and GW190412's: the slow test measures the inner pair's peak at 18.0 s of a visit
  (pinned between 15 and 20 s); in the production build the body count dropped between 16.3 and
  17.8 s after opening. The blurb's "would be hours" is now "would be more than an hour" (Peters'
  time for the pair left behind, 3.61 minutes of its own time, is 72 minutes at 0.05).
- **The straight lines across the three-hole scene** (`shots/qa2pass-keep/h3-26.png`) are the wave
  grid's lines (T26's "planes" grid seen from inside it): with the grid switched off they are gone
  and nothing else draws them (`shots/merger2/l-all.png` against `l-nogrid.png`). Not in this plan's
  paths; reported to the orchestrator.
- `npm run check:task -- T25 --slow`: PASS (69 tests in 9 files; slow 17 tests in 2 files).

## Decision log

- 2026-12-04. The wave history is kept by the worker for every scene, merger or not, so the
  wave displays work for anything the visitor builds and need no special case.
- 2026-12-04. The history is sampled inside the integrator's steps, not at their ends: the
  `accel` hook is called at every substep with every force already added, so it computes the
  quadrupole's second derivative exactly there (T24's `quadrupole2Into`). The last evaluation
  at each substep time of an accepted step is a true sample; the polynomial through the eight
  of a step (barycentric Lagrange form) is read off on the even grid in `afterStep`. Step ends
  alone would be a few dozen samples an orbit, unevenly spaced.
- 2026-12-04. A re-chosen grid is filled up to the end of the step just taken from that
  step's own polynomial, after the step was recorded on the old grid. Filling the gap by a
  straight line cost 2 percent of the peak at each refinement (measured, then removed).
- 2026-12-04. Regridding interpolates with a cubic through four samples; the straight line of
  `sampleQ2` would lose 2 percent of the power at each refinement at 16 samples a cycle.
- 2026-12-04. A held pair is put on T24's illustrative path between steps (which makes the
  integrator start each step afresh) and turns under a pull of minus Omega squared times the
  separation inside a step. Tried on paper and rejected: giving the holes the path's own
  second derivative as a force. The model's phase is a piecewise cubic, once differentiable,
  with a knot every 64th of a damping time, and IAS15 answers a force that is not smooth by
  cutting its step.
- 2026-12-04. The pull of another body on a held hole is asked of T07's three laws on a world
  of just those two bodies (far, slow bodies get Newton's law written out), so it is the other
  half of what that body feels from the hole. With Newton's pull alone the momentum books
  were off by 7e-2 (of a total mass of 80) after one merger beside a third hole at 80 M,
  because the third hole felt post-Newtonian terms the pair did not return; now 9e-15.
- 2026-12-04. The model's wave is added on the history's grid directly from T24's `sample`,
  and a held pair counts in the point-mass sum as one point at its centre of mass. The two
  systems meet only through a list kept per world (`gw/link.ts`); either works without the
  other.
- 2026-12-04. No rate of the frequency is passed to `mergerWaveform` (orchestrator's message
  after T24 Rev 2: the instantaneous rate swung between 0.5 and 2 times Peters'); the model's
  default is used. The relative acceleration and the pair's last quadrupole value, from T07's
  laws at the moment of hand-over, are passed, so the wave is continuous. `radiated` is not
  passed: nobody keeps count of what a pair radiated before the scene began.
- 2026-12-04. The mass radiated leaves all at once at the peak, with the kick; mass a held
  hole was fed in the meantime is kept. The radiated angular momentum is not booked.
- 2026-12-04. An edit of a held hole's mass, spin, position or velocity, or its removal,
  ends the model with a `notice`; if the two are still close the model takes them again with
  the new values. A new name, colour or disk does not.
- 2026-12-04. Skip-ahead keeps the pair's centre of mass, its velocity, the orbit's plane and
  the direction of the line between the holes; the clock does not move. `skipTo` is one call
  that cannot be sliced: by T24's figure about 0.65 s for 1,000 orbits, in the worker (not
  measured again here).
- 2026-12-04. Scenario placement is `skipTo` called on first build and kept (20 ms the first
  time, on the main thread), not stored numbers: it follows T07's laws when they change.
  Nothing is computed when the module loads. The superkick's spins are aimed along the line
  the holes will lie on at hand-over, predicted from the placement's orbit count.
- 2026-12-04. `-0` in a scene breaks the share-link round trip (JSON has one zero): the
  scenes add 0 to every component.
- 2026-12-04. Peak luminosity is read off T24's `amplitudeAt` and `omegaAt` at 2,048 points
  when the model takes over, by the same (8/5) Omega^2 A^2 + (2/5) (dA/dt)^2 its energy uses.
- 2026-12-04 (Rev 2). A ringdown that has ended is dropped one step later, not at once: the
  wave system samples a step after the merger system has looked at it, and a long step reaching
  back into the ringdown must still find the model. Splitting the step at the end was the other
  choice; it would need the core's integrator to stop there, which this plan does not own.
- 2026-12-04 (Rev 2). The peak-luminosity search is spread over the held steps (128 of its
  2,048 points a step) instead of run at hand-over, the one advance of a merger that already
  runs over the worker's budget. Its answer is the same number: the search finishes at the peak.
- 2026-12-04 (Rev 2). A probe's mass is zero to both systems, whatever its scene says: probes
  have no active gravitational mass (orchestrator's ruling after the review).
- 2026-12-04 (Rev 2). The plunge workaround stays: the current T24 model still puts the peak
  of a head-on pair 2.4e8 M away.
- 2026-12-05 (Rev 3). Held spins are frozen by writing them back in `place`, in this plan's
  paths, rather than by the spin system skipping claimed bodies (T07's paths); the extra integrator
  restarts were measured and are small at the app's warps.
- 2026-12-05 (Rev 3). The radiated mass follows the model's own energy curve from hand-over,
  normalised to the fit's whole radiated mass; the part the inspiral radiated before hand-over
  (the binding energy) is spread along the same curve rather than removed at hand-over, which
  would have been a jump of its own. The kick still comes at once at the peak.
- 2026-12-05 (Rev 3). The share needs the energy's total, so nothing leaves until the sliced power
  search has finished (16 held steps, far less than 1e-3 of the energy); a hold shorter than that
  finishes the search at once.
- 2026-12-05 (Rev 3). `tests/sim/systems/merger/scenes.ts`'s `hosted` now runs the spin system too,
  as the app does (`spins: false` leaves it out).
- 2026-12-05 (Rev 3). The superkick's start angle and the star-field directions are constants
  with tests that fail when the laws or T05's frame move them, not computed at build: the
  simulation layer may not import the renderer, and a build-time search would chase narrow dips.
- 2026-12-05 (Rev 4). The freeze is a zero spin rate given by the spin system, not a write after the step: a write after the step cannot reach the trial values the forces read inside it.
- 2026-12-05 (Rev 5). The higher multipoles live in a second ring in lockstep, not in a wider main ring: `WaveSystem.ring` and its readers keep their six numbers a sample.
- 2026-12-05 (Rev 5). The harmonics are faded in over one orbit after hand-over instead of starting at their leading-order value. The point-mass inspiral before records none, and a step would click in the sound. Computing the point-mass octupole for the whole scene needs Newtonian jerks at every substep and was not asked for.
- 2026-12-05 (Rev 5). GW190412 starts 3.5 orbits out at warp 0.05. At 3 orbits the wait before hand-over was about 3.9 s, and at 4 orbits the merger came at 19.9 s of a visit, too close to the 20 s limit for the app's slicing.
- 2026-12-05 (Rev 6). The remnant is renamed in the worker at the peak, not by the label layer: the name is what the editor, the catalogue of bodies and a saved scene show too. A name that is not a plain one is kept, since the remnant is that hole grown.
- 2026-12-05 (Rev 6). Three holes is brought forward by its warp, not by starting fewer orbits out: GW150914 measured 54 s at four orbits and 0.02 against 47.5 s estimated at three, so the orbits barely matter; four simulated orbits keep the third hole's pull visible before the hand-over.
