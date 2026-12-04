---
id: T25
title: Merger and wave-history systems of the worker
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/sim/systems/merger/
  - src/sim/systems/gw/
  - tests/sim/systems/merger/
  - tests/sim/systems/gw/
depends: [T00, T08, T24]
updated: 2026-12-04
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

- [ ] Wave system: quadrupole history, resampling, snapshot hand-off
- [ ] Merger system: hand-over, claimed trajectory, remnant, events
- [ ] Momentum and mass bookkeeping
- [ ] Skip ahead
- [ ] Render hand-off data
- [ ] Scenarios
- [ ] Smoke checks handed to T17

## Decision log

- 2026-12-04. The wave history is kept by the worker for every scene, merger or not, so the
  wave displays work for anything the visitor builds and need no special case.
