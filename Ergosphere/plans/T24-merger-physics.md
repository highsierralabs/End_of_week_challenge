---
id: T24
title: Merger physics, remnant, ringdown, waveform
status: planned
milestone: build-out
owner: unassigned
owns:
  - src/physics/merger/
  - tests/physics/merger/
depends: [T00, T02, T07]
updated: 2026-12-04
---

# T24 Merger physics, remnant, ringdown, waveform

## Goal

The pure physics of two black holes becoming one (architecture §5.6): the remnant's mass, spin
and kick from published numerical-relativity fits, ringdown frequencies, a merger waveform that
joins the simulated inspiral, and the quadrupole formula for any source.

## Approach

Every fit below has coefficients. **Take them from the paper (arXiv), not from memory**, quote
the equation and table numbers in a comment beside them, and guard each with the paper's own
check values.

- **Quadrupole radiation** (general): `quadrupole(masses, positions)` (trace-free),
  its second time derivative from positions, velocities and accelerations analytically (no
  numerical differentiation of noisy positions), the radiated power and angular momentum flux
  from the third derivative for the energy bookkeeping. The projection to `h+`, `hx` for an
  observer is `strainAt` in the contracts; this module supplies what feeds the wave history.
- **Final spin**: Hofmann, Barausse and Rezzolla (2016) for generic spins.
- **Final mass**: Barausse, Morozova and Rezzolla (2012).
- **Recoil**: the mass-asymmetry term of Gonzalez et al. (2007), the in-plane spin term of
  Campanelli et al. (2007) and the out-of-plane "superkick" and "hang-up" terms of Lousto and
  Zlochower (2011, 2013), combined as in Gerosa and Kesden (2016), section on kicks. The
  out-of-plane term depends on an orbital phase at merger; take it from the simulated orbit's
  phase at hand-over, so the same set-up always gives the same kick, and say that in nature
  this phase is effectively random.
- **Ringdown**: frequency and quality factor of the `l = m = 2`, `n = 0` mode from the fits of
  Berti, Cardoso and Will (2006), table VIII: `M omega = f1 + f2 (1 - j)^f3`,
  `Q = q1 + q2 (1 - j)^q3`; also `l = m = 2, n = 1` and `l = m = 3, n = 0` for later use.
- **Merger waveform.** From the hand-over state (masses, spins, separation, orbital frequency
  and phase from T07's integration) produce the rest of the signal as a function of time:
  - Primary: the backwards-one-body model of McWilliams (2019): amplitude a hyperbolic secant
    in time around the peak, frequency rising to the ringdown frequency by the model's closed
    form, with the time scale set by the fundamental mode's damping time and the peak time and
    phase fixed by continuity of frequency and its rate with the inspiral at hand-over.
  - Fallback if the paper's formulas cannot be obtained or its checks not met: the implicit
    rotating source form of Baker et al. (2008). Record which is used.
  - The two holes' separation and orbital phase through the merger, for the picture: continue
    the phase from the waveform's frequency (half the wave frequency) and shrink the
    separation smoothly from its hand-over value to zero at the peak. This trajectory is
    **illustrative** and is exported with that word in its name.
  - Hand-over criterion: when the orbital frequency reaches the frequency of the innermost
    stable circular orbit of the *remnant* estimate, or the PN expansion parameter `v/c`
    exceeds a threshold near 0.35, whichever comes first; exported as `shouldHandOver(state)`.
  - Energy check: the energy radiated through inspiral (from the simulation's 2.5PN loss) plus
    the model's merger and ringdown should approach the final-mass fit's total; report the
    mismatch rather than hide it, and normalise the model's amplitude so the totals agree.
- **Skip ahead** helper: given a binary, the state `N` orbits before hand-over (Peters for the
  bulk, then a short 2.5PN integration), for the "skip to the last N orbits" control.
- **Unequal and extreme cases**: mass ratios beyond the fits' calibrated range (state the range
  from each paper) are extrapolated and flagged `outside-calibration` in the result.
- **Three or more holes**: mergers are handled pairwise; the fits apply to each pair in turn.
- **Notes**: inspiral, plunge, ringdown; why the remnant is lighter than the sum; why it spins
  at about 0.7 even when its parents did not; kicks; what "from fits to supercomputer
  simulations" means; what is illustrative.

## Interfaces

`src/physics/merger/index.ts`: `remnant(m1, m2, chi1, chi2, orbit): Remnant`, `qnm(M, chi, l,
m, n)`, `mergerWaveform(handOver): { duration; sample(t): { q2: number[6]; sep; phase } }`,
`shouldHandOver`, `skipTo`, the quadrupole functions.

## Checks (tests under `tests/physics/merger/`)

- Equal masses, no spin: final spin 0.686 (within 0.002), radiated energy about 4.8 percent of
  the total mass (within 0.3 points), zero kick. Use the papers' quoted values.
- GW150914's published component masses and spins (T09) give a remnant within the published
  uncertainty of 62 solar masses and spin 0.67; GW190521 likewise.
- Maximum recoil without spin about 175 km/s near mass ratio 0.36 (Gonzalez et al.); equal
  masses with opposite in-plane spins give thousands of km/s; aligned equal spins give none.
- Ringdown: spin 0 gives `M omega` about 0.3737 and `Q` about 2.1 (the fit is good to a few
  percent there: assert the fit's own value and compare with the exact number in a comment); a
  62 solar mass, spin 0.67 remnant rings near 250 Hz in the detector frame after the published
  redshift.
- Quadrupole: a circular binary radiates Peters' power to 1e-6; `h+` and `hx` through
  `strainAt` have the textbook amplitude `4 (G Mc)^(5/3) (pi f)^(2/3) / (c^4 D)` and
  inclination dependence; GW150914's peak strain at its published distance is of order 1e-21.
- Waveform: frequency and its first derivative continuous at hand-over (to the tolerance the
  model allows); amplitude peaks once; late time decays at the fundamental mode's rate and
  frequency; total energy consistent with the final-mass fit after normalisation; no NaN for
  mass ratios 1 to 100 and spins up to 0.998.
- `skipTo` then integrating forward reaches hand-over after `N` orbits within one.

## Progress

- [ ] Quadrupole, its derivatives, fluxes
- [ ] Final spin, final mass
- [ ] Recoil
- [ ] Ringdown modes
- [ ] Merger waveform and illustrative trajectory
- [ ] Hand-over criterion, skip ahead
- [ ] Notes

## Decision log

- 2026-12-04. The wave comes from the simulated orbit by the quadrupole formula, and only the
  last moments from a model: whatever the visitor builds radiates, not only tidy circular
  pairs.
- 2026-12-04. A closed-form time-domain merger model rather than a frequency-domain
  phenomenological family: it joins a time-domain simulation directly and has few numbers to
  transcribe.
