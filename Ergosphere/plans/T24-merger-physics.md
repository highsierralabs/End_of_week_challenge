---
id: T24
title: Merger physics, remnant, ringdown, waveform
status: done
milestone: build-out
owner: T24 builder (Claude Code subagent)
owns:
  - src/physics/merger/
  - tests/physics/merger/
depends: [T00, T02, T07]
updated: 2026-12-05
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

As built (2026-12-04), all from `src/physics/merger/index.ts`, sim units throughout:

- **Convention**: a pair is given as hole 1 relative to hole 2 (`pos`, `vel`), spins as
  dimensionless vectors. Six-component tensors are in the wave history's order.
- `remnant(m1, m2, chi1, chi2, { pos, vel }): Remnant`: the contract's `RemnantInfo` plus
  `spin`, `kickSpeed`, `radiatedFraction`, `massRatio`, `symmetricMassRatio`, `orbitAxis`,
  `recoil` (the three terms, `cosTheta`, and `speedPeak`, the kick at the best phase). Also
  `finalSpin`, `radiatedFraction`, `recoil`, `iscoEnergy`, `iscoAngularMomentum`, `KICK_FIT`,
  `CALIBRATED_MASS_RATIO_MIN` (0.25), `CALIBRATED_SPIN_MAX` (0.95).
- `qnm(mass, chi, l = 2, m = 2, n = 0): { dimensionless, omega, frequency, quality, tau }` for
  (2,2,0), (2,2,1), (3,3,0) and (2,-2,0); throws for any other mode. `hasQnm`,
  `ringdownFrequencyHertz(massSolar, chi, redshift)`.
- `shouldHandOver(state)`, `handOverReason(state)` (`'contact' | 'isco-frequency' | 'speed' |
  null`), `remnantIscoFrequency`, `orbitalFrequency`, `HANDOVER_RADII` (12) and
  `HANDOVER_SPEED` (its square root inverted, 0.289; 0.35 before Rev 2). Call between
  integrator steps (it allocates). It answers only for two holes of mass ratio above the
  contract's `LIGHT_RATIO`; whether both bodies are holes is the caller's to check.
- `mergerWaveform(handOver): MergerWaveform`. `handOver` is the pair's state plus, optionally,
  `acc` (relative acceleration, used for the first wave sample only), `omegaDot` (rate of the
  orbital frequency **averaged over at least one orbit**; since Rev 2 the default without it
  is Peters' rate at the hand-over frequency, and an instantaneous value from the state should
  not be passed: it swings by a factor of two with the least eccentricity), `radiated` (energy
  the pair had radiated before hand-over, if the caller kept count) and `q2` (the pair's last wave-history sample
  about its own centre of mass, which the model then starts from exactly). The result has
  `duration`, `attachTime`, `peakTime` (show one hole from here), `strainPeakTime`,
  `strainPeakAmplitude`, `remnant`, `ringdown`, `omega0`, `omegaDot0`, `attachOmega`,
  `rateMatched`, `energy` (`total`, `inspiral`, `target`, `unscaled`, `model`, `scale`,
  `matched`), `basis`, and the functions `sample(t, out?)` (no allocation when `out` is
  given), `omegaAt(t)`, `amplitudeAt(t)`, `illustrativePositions(t)`. Times are since
  hand-over. `q2` is the pair's quadrupole about its own centre of mass: the caller adds the
  rest of the scene and the motion of that centre.
- `skipTo({ m1, m2, chi1?, chi2?, axis?, phase? }, orbits): { pos, vel, separation, orbits,
  timeToHandOver, exact }`. It integrates the pair alone with `standardForces()`: about 0.25 s
  for 300 orbits and 0.8 s for 1,000 on the development machine, so call it from the worker
  or accept the pause. Above 2,000 orbits, or for a pair the dynamics do not move by the
  post-Newtonian law, it returns Peters' estimate with `exact: false`.
- Quadrupole: `quadrupole`, `quadrupoleInto` (trace-free), `quadrupole2Into` (what the wave
  history stores), `quadrupole3Into`, `pointMassJerkInto`, `radiatedPower`,
  `angularMomentumFlux`, `traceFree6`, `contract6`.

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

- [x] Quadrupole, its derivatives, fluxes
- [x] Final spin, final mass
- [x] Recoil
- [x] Ringdown modes
- [x] Merger waveform and illustrative trajectory
- [x] Hand-over criterion, skip ahead
- [x] Notes

Measured 2026-12-04 (`npm run check:task -- T24 --slow`: 43 ordinary tests in 6 files and 2
slow tests, all passing):

- Equal masses, no spin: final spin 0.68646, radiated 4.827 percent, kick 0.
- GW150914 (35.6 + 30.6, no spin): remnant 63.04 solar masses, spin 0.6832, radiated 3.16;
  rings at 249.9 Hz in the detector for the discovery paper's 62 solar masses and 0.67.
  GW190521 (85 + 66, spins 0.69 and 0.73 near the plane): 143.5 solar masses, spin 0.70 to 0.78
  depending on the unmeasured angle between the spins.
- Kick: 175.2 km/s at mass ratio 0.362 without spin; 3,670 km/s for maximal opposite in-plane
  spins at the best phase and 0 a quarter of an orbit later; 4,915 km/s the formula's largest.
- Quadrupole: Peters' power and angular momentum loss to 1e-6, circular and eccentric (0.617).
- Hand-over (30 + 30 with T07's forces): at 8.16 M, `M Omega` 0.0324, rate 1.96e-5. Model:
  chirp to `M Omega` 0.1478 over 608 M, peak 15 M later, strain peak 13 M before that peak,
  5.2 orbits in the model. Energy as fractions of the total mass: fit 0.04827, inspiral 0.01640,
  model unscaled 0.03949, scale applied 0.876.
- Over mass ratios 1 to 100 and six spin set-ups: one peak and no NaN everywhere; energy
  matched everywhere up to mass ratio 3; the scale is held at 0.5 in 9 of the 18 cases at mass
  ratio 10 and more.
- `skipTo`: 3, 6 and 5 orbits asked, 3.00, 6.03 and 4.98 run; 300, 150 and 1,000 asked, 300.05,
  149.96 and 999.90 run. Peters' count from the same separations is about 20 percent higher.
- GW150914 through the chain: 0.141 s from 35 Hz to the peak (observed about 0.2 s).

## Revisions

### Departures from the Approach above, made while building (2026-12-04)

- **Hand-over.** The plan's speed test cannot fire with T07's present forces: an equal-mass
  pair under 1PN and 2.5PN never moves faster than 0.265 c (the speed peaks at 8.0 M), its
  orbital frequency peaks at `M Omega` 0.041, and the pair stalls near 4.5 M where the
  truncated 1PN force changes sign. The test is therefore on the post-Newtonian parameter
  `max(v/c, sqrt(M / r))`, which takes a circular pair over at 8.16 M.
- **Waveform.** McWilliams's model started at that hand-over (75 M before its peak) put
  the strain peak 24 M before the curvature peak and radiated seven times the target energy
  with its amplitude matched by continuity. So the model is used as its paper uses it, from the
  remnant's innermost-stable-orbit frequency, and a lowest-order chirp (`dOmega/dt ~
  Omega^(11/3)`, rate from the simulated orbit, quadrupole amplitude) bridges from hand-over to
  there. Baker et al.'s fallback form was not needed and not implemented.
- **Energy normalisation.** The amplitude is scaled gradually (a power of the frequency along
  the chirp, then a constant factor) and the factor is held between 0.5 and 1.5; outside that
  the result reports `matched: false` and the books do not close.

### Rev 2 (2026-12-04): after T07's Rev 2 (2PN, 3.5PN, tail; pairs reach contact)

Asked for by the orchestrator. `shouldHandOver` and `mergerWaveform` keep their signatures.

- [x] **Hand-over moved from 8.16 M to 12 M** (`HANDOVER_RADII = 12`, `HANDOVER_SPEED =
  sqrt(1/12) = 0.289`). T07 carries its 3.5PN and tail terms at full weight down to 12 M and
  fades them out by 8 M. Measured for 30 + 30: at 12 M the pair's rate, averaged over eight
  orbits, is 1.036 of Peters'; left to the simulation it is at 3.16 times Peters' by 8.16 M and
  touches 110 M (1.04 orbits) later at 0.81 c. Against the one observation at hand: GW150914
  took about 0.2 s from 35 Hz to its peak; the chain gives 0.160 s handed over at 12 M, and
  0.055 to 0.097 s handed over at 8.16 M (instantaneous or two-orbit rate).
- [x] **Matching.** The chirp's starting rate is Peters' rate at the hand-over frequency
  unless the caller passes an orbit-averaged one. The instantaneous rate read off a simulated
  state is not usable: in one run a reading over the last sixth of an orbit gave 2.0 of
  Peters' and a parabola through the last two orbits 0.51, because the simulated orbit is never
  exactly circular. The model's rate against an eight-orbit fit of the simulated orbit:
  4.086e-6 against 4.101e-6 (`M^2 dOmega/dt`, 30 + 30).
- [x] **Energy.** The radiated-before-hand-over term is still Newtonian plus `pairEnergy1pn`
  on the state (0.00870 of the total mass at 12 M); T07 exports no 2PN energy. A caller that
  kept count can pass `radiated`. Equal masses: unscaled model 0.05224, target 0.03957, scale
  0.842.
- [x] `skipTo` starts from T07's `pnCircularOmega` (its own 1PN root is gone).
- [x] Tests moved to the default law; `notes.ts` rewritten where it described the first
  version (the "15 percent", the stall, eight radii, five orbits, 0.14 s).

Measured after Rev 2 (`check:task -- T24 --slow` PASS, 43 + 2 tests): model for 30 + 30 lasts
2,032 M to the peak, of which the last 16 M are the paper's model; 11.4 modelled orbits; strain
peak 11 M before the curvature peak. GW150914 face-on: 5.97e-22 at hand-over, 1.77e-21 at the
peak. Grid: one peak and no NaN in all 36 cases, energy matched for all mass ratios up to 3,
scale held at 0.5 in 9 of the 18 cases at mass ratio 10 and more. At mass ratio 100 the model
owns the pair for about 40,000 M. `skipTo`: 3 / 6 / 5 orbits asked, 2.96 / 5.98 / 5.02 run;
300 / 150 / 1,000 asked, 299.96 / 149.99 / 1000.06 run (0.8 s for 1,000).

Open after Rev 2: the model, not the simulation, now carries the last dozen orbits of an
equal-mass pair, by Peters' lowest-order chirp, which is why 35 Hz to the peak comes to
Peters' 0.16 s; a higher-order chirp for that stretch would need the 3.5PN frequency
evolution from Blanchet's review, which was not read for this plan.

### Rev 3 (2026-12-05): head-on meetings (Codex review and T25)

- **Defect 1.** Two non-spinning holes meeting head-on got the quasi-circular spin 0.68646: the
  fit's orbital term is the angular momentum a circular inspiral has at plunge, whatever the pair
  had. With S1 = S2 = 0 and L = 0 the collision is axisymmetric, so the remnant has no spin (the
  argument is by symmetry; no numerical-relativity paper was opened for this revision).
- **Fix (our choice).** `finalSpin` takes the pair's real orbital angular momentum
  l = |r x v| / M and uses min(l_fit, l k), k = max(1, l_fit / sqrt(r / M)). Head-on: S1 + S2
  over M^2; small L: J / M^2 (none radiated); quasi-circular: unchanged. Continuous and monotone in
  L. A remnant without spin has chi exactly [0, 0, 0], and the ringdown uses the remnant's spin.
- **After.** Head-on, no spins: 0 (was 0.68646). Spin against impact parameter (equal masses,
  0.25 c, 20 M): 0, 0.0006, 0.0063, 0.0625, 0.1875, 0.375, 0.625, 0.6813, 0.6865 (fit).
- **Defect 2 (T25).** A head-on pair's `peakTime` was 2.372e8 M at any separation: the zero
  turn rate was held at 1e-3 of the ring frequency and fed Peters' rate.
- **Fix (our choice).** `plungeTime(total, pos, vel)`: when the Newtonian relative orbit's
  periapsis is inside 6 M (bound) or 4 M (unbound, closing), the time to that periapsis by
  Kepler's equation; Infinity otherwise. `mergerWaveform` then picks the starting rate so the peak
  lands there (bisection; signature unchanged). From rest at 24 M (M = 20): 130.594 M, equal to
  pi sqrt(r0^3 / 8M). Circular at 12 M: unchanged (Infinity, chirp).
- **Not changed, stated in the notes.** The radiated energy is still the quasi-circular fit
  (a head-on collision radiates far less); the head-on wave's shape is the model's stand-in.
- Tests: `tests/physics/merger/headon.test.ts`. T25's `merger.test.ts` "10 to 1" recomputes the
  remnant from unit basis vectors as pos and vel and now disagrees (reported, not T24's file).

## Decision log

- 2026-12-04. The wave comes from the simulated orbit by the quadrupole formula, and only the
  last moments from a model: whatever the visitor builds radiates, not only tidy circular
  pairs.
- 2026-12-04. A closed-form time-domain merger model rather than a frequency-domain
  phenomenological family: it joins a time-domain simulation directly and has few numbers to
  transcribe.
- 2026-12-04. Sources as read: Hofmann, Barausse and Rezzolla (arXiv:1605.01938, table 1 top
  block, equations 2 to 3 and 11 to 19); Barausse, Morozova and Rezzolla (arXiv:1206.3803,
  equations 12 and 16 to 18); Gerosa and Kesden (arXiv:1605.01067, equations 36 and 44 to 47);
  Gonzalez et al. (arXiv:gr-qc/0610154); Campanelli et al. (arXiv:gr-qc/0701164, equation 2);
  Berti, Cardoso and Will (arXiv:gr-qc/0512160, tables II, III, VIII, IX); McWilliams
  (arXiv:1810.00040, equations 5 to 10); Blanchet (arXiv:1310.1528v6, equations 2 and 4 to 6).
  Lousto and Zlochower's own papers were not read: their coefficients are as Gerosa and Kesden
  list them.
- 2026-12-04. Final spin uses the paper's six-coefficient fit (n_M = 1, n_J = 2), which the
  paper itself prefers against overfitting; `k00` is not tabulated and is fixed by its equation
  11 (it comes to -3.821, the paper says "about -3.82"). The angle correction of its equation
  18 (0.024) is applied to the spin fit only; the mass fit predates it and uses plain angles.
- 2026-12-04. The remnant's spin points along `L + S1 + S2` at hand-over with the Newtonian
  `L = mu r x v` (the paper's equation 19). The innermost-stable-orbit radius is T02's
  `iscoRadius`; only the paper's two closed forms at that radius are written here.
- 2026-12-04. `outsideCalibration` is set below mass ratio 1/4 (the range of Gonzalez et al.'s
  runs), above spin 0.95 (where Barausse et al. say their fit falls a point short), and for an
  unbound or head-on pair. The spin and mass papers state no range of their own; the
  thresholds are ours.
- 2026-12-04. Kick direction: the papers give its size and say only that `e1`, `e2` lie in the
  orbital plane. Here `e1` points from the heavier hole to the lighter at hand-over and Theta
  is the angle of the in-plane `Delta` from it, without the fits' constant offset. So the kick
  is repeatable for a scene, and no better than random in phase, as in nature.
- 2026-12-04. A remnant that spins against the orbit rings in the (2,-2,0) mode of the same
  table; added while fixing a case of the grid test (mass ratio 30, both spins against the
  orbit) in which the remnant does.
- 2026-12-04. The phase of the model is integrated numerically on a grid (Simpson, 64 points
  per damping time) and interpolated, not evaluated from the paper's equation 10: the closed
  form needs three cases and loses precision late. A test compares the two to 1e-6 rad.
- 2026-12-04. Energy already radiated at hand-over is the pair's binding energy as the dynamics
  count it (Newtonian plus T07's `pairEnergy1pn`): 0.0164 of the total mass for equal masses
  at 8.16 M, against 0.0127 for the Newtonian `mu (M Omega)^(2/3) / 2` at the same frequency.
  Kept, because it is what the simulation did; it is one reason the scale ends below one.
- 2026-12-04. The amplitude scaling is a power law along the chirp, not a smooth step: with a
  smooth step the amplitude rose, fell and rose again whenever the scale was under about 0.7.
- 2026-12-04. `skipTo` reads its answer off an integration with `standardForces()` looked at
  twelve times per orbit, started from the circular orbit of T07's own 1PN force; Peters only
  picks the starting separation (with 30 percent and three orbits to spare).
- 2026-12-05. Rev 3: the spin fit's orbital term is capped by the pair's real angular momentum, and a plunging pair's peak is the Kepler time to periapsis; both our choices, both in the notes.
