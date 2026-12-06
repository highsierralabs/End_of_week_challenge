# Muon Hunt

**A browser game and laboratory about finding hidden chambers with cosmic-ray muons. Put a telescope under the stone, watch a picture form out of noise, mark where you think the room is, and dig to see if you were right.**

![The camera comes down from a starry dusk sky to a limestone block standing in the desert. A muon telescope is set down in the trench under the block, and a square picture of the sky fills in from speckle until one cyan patch stands out. A line of sight is drawn, a marker is placed on it, and the stone opens on the hidden room.](docs/screenshots/muon-hunt.gif)

Live: **https://highsierralabs.github.io/End_of_week_challenge/muon-hunt/** · Validation: [validation.html](https://highsierralabs.github.io/End_of_week_challenge/muon-hunt/validation.html) · Sky: [sky.html](https://highsierralabs.github.io/End_of_week_challenge/muon-hunt/sky.html)

Muons are particles made when cosmic rays from space strike the top of the air. They rain down on everything, roughly
one a minute through each square centimeter. Rock stops some of them, and the more rock there is in a direction, the
fewer get through. So if a detector that records the direction of each muon sits under or beside a structure, the
picture it builds up is a kind of X-ray of the rock overhead: directions with more muons than solid stone would give
point at a hollow, and directions with fewer point at something dense. This is muography. In 2017 it found a large void
in Khufu's Pyramid (Morishima et al., Nature 552, 386).

Muon Hunt lets you do that on simplified models. You choose where to stand a telescope, decide how long to count, read
the picture, put a marker where you think the hidden thing is, and dig. The game is built so that what you see comes
from physics and statistics that can be checked: the sky is a published fit to measured muon data, the rock is the
Particle Data Group's range table, every count is a seeded Poisson draw, and the validation page compares the model with
published numbers, row by row, including the rows where it does not agree.

It needs a browser with WebGL2, and it was tested only in Chromium. A phone gets a lighter quality setting. Nothing
leaves the device: the page loads only its own files, progress is saved in the browser, and a shared lab or challenge
travels inside its link.

## What you can do

**The campaign.** Eleven expeditions in two chapters, on five sites (a test block, a simplified Khufu's Pyramid, a
cinder cone, a hill mine in Nevada and a sealed concrete vault). Each level teaches one idea, gives hints one at a time
(the last is nearly the answer) and ends with a result: the stone opens on the truth, with your marker beside it, how
far off you were, and the detector-days you spent. A level's answer is a marker, a pick from a few statements, or
"nothing there". Par is counted in detector-days (telescopes times days).

| # | Level | Site | You answer with | What it teaches | Par |
|---|---|---|---|---|---|
| 1 | The test block | test block (invented) | a marker | Read the colors. One telescope gives a direction, and a known height supplies the rest | 3 |
| 2 | The big void | Khufu's Pyramid, simplified | a direction | Direction from one telescope. Inspired by the 2017 discovery | 12 |
| 3 | How far up? | pyramid | a marker | Two telescopes: where their lines of sight cross is the object | 24 |
| 4 | The narrow passage | pyramid | a marker | A small target needs many muons. Two spots nearly in one line fix direction, not depth. Inspired by the 2023 north-face corridor | 6 |
| 5 | The rumor | Nevada hill mine | "nothing there" | Air pressure moves the counts; correct for it. Chance blips are not rooms. "Nothing" is a result | 12 |
| 6 | The lost stope | mine | a marker | The sign tells a cavity from a body of ore. Which two spots share rock? | 12 |
| 7 | Is the pipe open? | cinder cone | a pick | Muography works sideways. The weaker signal takes longer to show | 12 |
| 8 | The sealed vault | concrete vault | a marker | Looking inside a closed structure. A dense cask among decoys | 6 |
| 9 | The sealed door | pyramid | a marker | The opposite sign: the hidden thing is denser, and the marker must say so | 12 |
| 10 | How many rooms? | test block | a pick | A patch is a direction, not a room. One telescope gives a minimum count | 24 |
| 11 | Thick rock, patient count | pyramid | a marker | The count rate sets the time. Bigger telescopes shorten the wait, nothing else does | 96 |

Levels 1 to 8 are the first chapter and 9 to 11 the second. Levels 2 and 4 echo real finds and say so. Every hidden room,
in every level, is invented for the game. Stars: one for a right answer, two for a right and precise one, three for
right, precise and at or under par. A wrong claim caps that level at two stars from then on.

**The daily hunt.** One invented chamber high in the pyramid, placed from a hash of your local date, so everyone who
plays on the same date gets the same one. Up to three standard telescopes; the aim is to find it in as few
detector-days as you can.

**The lab.** Pick any of the five sites, hide up to six rooms or dense blocks (balls or boxes, with sliders for position
and size, or *Surprise me*), place up to four telescopes of any size anywhere around the site, and try to find your own
rooms. Real weather can be switched on. A share link puts the whole lab in its address, with your things hidden, so a
friend can hunt them.

**Challenge a friend.** In the lab, hide up to three things, name the puzzle (40 characters at most), look at the
preview of what your friend will see, and press *Make the challenge link*. The link holds the whole puzzle: no server,
no account. Your friend gets the site, a goal that says what kinds of things were hidden and not where, up to four
telescopes on any spot, and one answer. They are told how far their marker was from the middle and how many
detector-days they spent. A challenge never writes stars or progress to the saved campaign. The answer travels inside
the link, so a friend who decodes it can read it: this is a game between friends and not a lock.

**The tour.** Eleven stops in about 90 seconds on the real first level: rain from space, the rate, rock stopping some,
the block, a telescope, a day of counting, a week, what cyan means, a line of sight, the marker and the dig. It drives
the real game, so everything on screen is the real simulation, and every number in its captions is checked by a test
against the model. Skipping it at any stop saves nothing and returns you to where you started.

**The radiograph.** Each telescope has a square picture of the sky above it: the top is north and the right side is
west, as if you lay on your back with your head to the north. Four views of it: *Counted* (muons per direction),
*Expected* (what the known structure should give), *Excess* (counted against expected, as a score in the units called
sigma, which is the size of ordinary chance for large counts) and *Rock depth* (the thickness the counts imply). Cyan is more muons than expected, so something emptier;
magenta is fewer, so something denser. Colors are never the only cue: more muons is also marked with a ring, fewer with a
slash. Pointing at a square reads out its angle off the axis, counts, expected, sigma and rock thickness, with units.

**The 3D picture.** *Build 3D picture* turns the counts of all telescopes into a glowing cloud in the scene: cyan where
the rock seems emptier than expected, magenta where it seems denser. Sight lines show where each radiograph's strongest
patch points. One telescope gives a direction, and the cloud is honestly a streak along the line of sight with no
depth. With two telescopes that see the same thing from different directions, the streaks cross and the game marks a
spot. Section "How it works" says exactly when.

**What a visitor learns.**

- A muon telescope sees directions, not distances. One view plus one outside fact (a height from old drawings) places
  something; two views place it by themselves.
- What the two colors mean, and that a marker has to say which kind of thing it marks.
- Small things take many muons, and the picture sharpens only as the square root of the days: four times as long, twice
  as clear. A bigger telescope costs the same per day and counts more.
- Chance is real. A radiograph has a thousand-odd bins and is looked at everywhere, so a blip with a score of 4 turns up by
  chance in a fifth or so of empty runs (14 of 60 on the validation page, counting a region of either sign in any of the
  three radiographs once per run). "After you have searched for the best place, this number flatters you" is said on
  screen. The scores are called sigma in the game; what that means is under "Scores called sigma" below.
- Air pressure moves the count, so a whole picture can lean cyan or magenta without any room in it.
- A patch is a direction, not a room: two rooms in a row make one patch.

It also has synthesized sound (soft ticks for muons, wind, a chime for a find, a thud for a dig; no sound files, muted
with one click and remembered), keyboard control of every action with visible focus, a reduced-motion mode, phone
layouts with bottom sheets and touch targets of 40 px or more, browser Back and addresses for every screen (`#campaign`,
`#level=<id>`, `#daily`, `#lab/<site>`), and a plain page that says what to do if WebGL2 is missing.

## How it works

All of this is plain TypeScript with no DOM, in `src/physics/`, `src/geometry/` and `src/analysis/`, run in a Web Worker
so counting and the 3D picture stay off the page's thread. Units are meters, g/cm^3, g/cm^2, GeV, hPa and days.

**1. The sky.** How many muons come from each direction, and with what momentum. The game uses D. Reyna's
parameterization of surface muon data (hep-ph/0604145), which says that for zenith angle theta:

```
I(p, theta) = cos^3(theta) * Iv(p cos(theta))
Iv(z) = c1 * z^-(c2 + c3 L + c4 L^2 + c5 L^3),   L = log10(z)
c1..c5 = 0.00253, 0.2455, 1.288, -0.2555, 0.0209     (c1 per cm^2 s sr GeV/c)
```

Reyna states it for momentum p from 1 GeV/c up to 2000/cos(theta) GeV/c (2000 straight up, 2828 at 45 degrees, 4000 at 60),
and the telescope counts only muons above 1 GeV/c, "the bottom of the spectrum fit". The surface data behind the fit are
at 0, 30, 60, 75, 80 and 89 degrees only (his table 1: 75 degree data from 1 GeV/c, 80 degree data from 3 GeV/c, 89 degree
data from 100 GeV/c), so other angles rest on his cos^3(theta) scaling and the data are sparse at steep angles. The game
integrates to the horizon (nothing is counted at or below cos(theta) = 0.02, about 1 degree above it), and its sums run
above his upper limit, where the intensity is negligible (2.1e-6 of the straight-up total lies above 2000 GeV/c).

**2. Altitude.** Higher sites have less air overhead and see more muons. The game uses the altitude law of T. Hebbeker
and C. Timmermans (hep-ph/0102042):

```
I(h) = I(0) * exp(h / L(p)),    L(p) = 4900 m + 750 m * p / (GeV/c)
```

They give it for the vertical flux of muons above about 10 GeV/c and below about 1000 m (with a stated parameterization
error of 0.003). The game applies it at every zenith angle, to all muons above 1 GeV/c, and at sites higher than 1000 m, so
it is an extrapolation for most of what is counted, and the validation page says so. Each site has an
altitude: the pyramid 60 m, the test block 1539 m (the observatory's), the cone 1600 m, the mine 1700 m, the vault 300 m.

**3. Rock.** A material is one number, its density. Along a path its *opacity* is density times length, in g/cm^2,
computed exactly from where the ray enters and leaves each solid (sites are boxes, pyramids, truncated cones, domes,
ellipsoids and cylinders, and a later body overrides an earlier one, so a chamber is just air listed after the stone).
The least muon energy that gets through an opacity X is read from the PDG muon range table for standard rock
(D. E. Groom, N. V. Mokhov and S. I. Striganov, Atomic Data and Nuclear Data Tables 78 (2001) 183; 81 nodes,
interpolated in log-log) and used for every material, so composition differences are ignored. A 1 GeV/c muon just
crosses 498 g/cm^2, which is 2.3 m of limestone: thinner rock than that changes no count at all in the model, by design.

**4. The flux table.** Once per site the game integrates the sky above the momentum that survives each opacity and
tabulates the result on a grid uniform in sqrt(cos theta) and in ln opacity (ln F is interpolated bilinearly):

```
F(cos theta, X) = integral from p_min(X) up of  I(p, theta) * exp(h / L(p))  dp
p_min(X) = max(1 GeV/c, the momentum whose range in standard rock is X)
```

with its derivative with respect to altitude, which the weather uses.

**5. The telescope.** Two square position-sensitive planes of side `s` a gap `g` apart, with an axis given by azimuth and
tilt. A direction is binned by (u, v), the tangents of its angles off the axis, over |u|, |v| <= s/g = 1.25 for all
three sizes (small 0.5 m, standard 1 m, large 2 m planes; 24, 32 and 40 bins a side). The acceptance of a bin is exact
for two parallel squares:

```
G = (s - g|u|) (s - g|v|) du dv / (1 + u^2 + v^2)^2        (m^2 sr; each bin is sampled 3 x 3)
expected muons in a bin = F(cos theta of the bin, X along its line) * G * time * weather factor
```

**6. Counting.** A day of exposure draws, for every bin of every telescope, a Poisson number with that mean (exact
inversion below a mean of 10, Hormann's PTRS above it, a normal approximation from 1e9). Draws are seeded, one stream per
telescope and day, so a level plays the same way twice with the same actions, however the days are split into runs.

**7. Weather.** A pressure change dP is treated as an altitude change dh = -dP * H / P with H = 8400 m, P the typical
pressure at the site's altitude, and the altitude law above sets how the rate follows. The pressure record is the
observatory's (next section). The counts always carry the weather; the "barometer correction" switch decides only whether
the expectation they are compared with does too. This is an approximation and not an atmosphere model; for the
high-energy muons that cross thick rock the literature expects temperature to matter more than pressure, and the model
has no temperature effect.

**8. The excess map.** Each bin is scored against the reference expectation, which holds the known structure only. Counts
are pooled over neighboring bins with Gaussian weights k (width one bin), the pooled count n = sum k N, mean
m = sum k mu and variance v = sum k^2 mu are rescaled so mean equals variance (as for a Poisson count), and the result
is the signed square root of the Poisson deviance:

```
z = sign(n - m) * sqrt( 2 [ n ln(n/m) - (n - m) ] )
```

For large counts this is (sum k (N - mu)) / sqrt(sum k^2 mu), the usual number of sigma. For small counts the plain rule
calls one stray muon where 0.01 were expected a 9.9 sigma event and the deviance scores it 2.7; but a deviance can still be
large for very small expected counts (3 counts where 1e-8 were expected score 10.5). (The design first named the plain
(N - mu)/sqrt(mu); the deviance replaced it during the build.) A *peak* is the strongest connected region beyond a score of
4 of each sign, at most three per telescope, drawn as a sight line.

**Scores called sigma.** The game's "sigma" is a likelihood (deviance) score: for a fixed candidate it is
sign(LLR) * sqrt(2 |LLR|). For large counts it equals the usual Gaussian number of sigma. It is not a calibrated
significance. For one bin with a null mean of 1, a candidate mean of 2 and 4 counts it is 1.883, where the exact tail of the
null gives about 2.07 sigma; and after searching for the best candidate the number flatters the data. The thresholds of 4
and 5 are decision rules, chosen and checked with the nothing-hidden experiment on the validation page, not significance
levels.

**9. Does a marker fit?** For a candidate ball (air if the marker says empty, ore if it says dense) the game compares two
hypotheses over all bins of all telescopes, each counted day with its own pressure shift:

```
ln L = sum over bins of [ N ln(mu1 / mu0) - (mu1 - mu0) ],     reported as sign * sqrt(2 |ln L|)
```

`mu0` is the expectation with only the known structure, `mu1` with the ball added. For a ball fixed beforehand and large
counts this equals the usual number of sigma; for small counts it is a likelihood score (see "Scores called sigma"). For a
ball moved about until the number is largest it overstates the case, and the game says so
on screen. That is why the live number is kept for the result on every level except level 5, where nothing is hidden and
a hill-climb on it never reaches a number worth reading; a test climbs it the way a visitor would.

**10. The 3D picture.** Each bin's count is turned into the opacity it implies, and the difference from the reference
gives a linear system, `dX_i = sum_j L_ij d_rho_j`, over a voxel grid on the site's analysis box (voxels of 0.5 to 2 m).
It is solved by weighted SIRT (30 iterations, damping 0.3, smoothing 0.1), with bounds from what a voxel could physically
hold, and rows weighted by how much a count can actually change with the thickness behind a line (rock thinner than
498 g/cm^2 cannot show a change, however many muons it carries). A voxel is drawn only to the degree that the counts,
looked at for that voxel alone, differ from no change: nothing below 4.5 sigma, in full from 6.5, and groups of fewer
than six voxels are dropped. Positive means emptier. This is the part of the game that was rebuilt most after review
(see "How it was checked").

**The rule that offers a spot.** A spot, a place to put a marker and not only a direction, is offered only when:

1. the counts prefer the best candidate ball (up to six candidates per sign, balls of 1, 2 and 3 voxels) by at least
   5 sigma, one more than the 4 sigma of a signal because the best of a search is taken; and
2. at least two telescopes each see it alone at 2 sigma or more, from directions at least 8 degrees apart.

One telescope, or one that sees it with another that does not, gives a direction, and the picture shows the streak. A
shape test ("length over width") was tried first and dropped: one-view streaks measured 6 to 9 and two-view blobs 3.5 to
5.8, too close to build a rule on.

**The 3D picture's honest limits.** It is blurred. Its density values are smaller than the true difference (a limestone
void of 2.2 g/cm^3 comes out at 0.2 to 0.3 along a long streak and 0.6 to 0.8 where two views cross). A spot is a place
to claim and not a size. One viewpoint cannot fix depth, and the picture shows that as a streak (about 60 m long in the
validation experiment) instead of pretending otherwise.

## The weather and the observatory

The game's weather is real. It replays the daily mean station pressure of the RHACO citizen observatory, a hand-built
detector in northern Nevada at 1539 m above sea level, over the 190 daily records from 2026-05-20 to 2026-11-26 (pressure
from 834.95 to 859.32 hPa, mean 848.78, standard deviation 3.63 hPa), as anomalies about their mean. The records cover 191
UTC dates: 2026-08-24 has no record in either series. Day `d` of an exposure uses entry `(offset + d) mod 190`, with the
offset taken from the level's seed; it indexes the records, so the replay steps from 23 to 25 August with no day for 24
August. Every site replays the same record,
scaled by its own typical pressure, so the pyramid's weather is a Nevada record and not Giza's.

**What is used, and what is not.** The *game* uses only the pressure column. The *Sky page* also shows the observatory's
daily counter rate with its error and its coverage (the counter's accumulation time per UTC day as a share of the day, not a
calibrated live fraction: 79 of the 190 values exceed 1, up to 1.003), because the record ships with them, and fits the
rate against the pressure. The file is a subset (date, mean pressure, rate with its error, coverage) of the daily aggregates the
observatory has already published with the Cascade build in this repository, included at its operator's request.

**The counter is not a muon telescope.** The observatory documents it as a 1 cm^3 CsI(Tl) crystal in a lead castle whose
overflow channel counts any deposit above about 2.78 MeV. That is not a muon count: it takes muons and other particles
alike. **The crystal's size is unresolved.** The observatory's published notes, and Cascade, say 1 cm^3, and that is the
size used below; secondary sources suggest the manufacturer's crystal may be larger (a 14 x 14 x 14 mm cube is 2.74 cm^3),
which could not be confirmed. The installed crystal's size must be checked against the observatory's installation record,
and the conclusion below depends on it. The observatory's own
notes (`../Cascade/docs/rhaco_findings.md`) infer, by two independent routes that disagree with each other, that a
substantial share of that channel is not muons (at least a third, possibly two thirds); this README does not verify that.
What the Sky page does is put numbers beside it:

| Quantity | Value |
|---|---|
| Measured overflow rate, 180 days after the first settling week | 0.0698 +- 0.0001 counts/s |
| Muons alone through the documented 1 cm cube of CsI, the game's sky, a 2.78 MeV threshold (seeded Monte Carlo, 120,000 tracks) | 0.0178 counts/s (0.0148 to 0.0206 across the one-at-a-time variations tried) |
| Ratio, predicted over measured | 0.26 (0.21 to 0.30 over the variations); the measured rate is 3.9 times the prediction |
| Sensitivity row: a 14 mm cube (2.74 cm^3), size unresolved | 0.0407 counts/s, ratio 0.58 |
| The observatory's own independent muon estimate, 1 cm^3 | 0.0245 +- 0.0007 counts/s: 35 % of the measured rate; 2.85 times lower than measured |

At the documented 1 cm^3 muons alone fall short of the measured rate by a factor of 3.9 (this page) or 2.85 (Cascade), by
two separate models; with a 14 mm cube the shortfall would be 1.7. Cascade's 0.0245 lies outside the span of the page's
one-at-a-time variations, and the page's number is 73 % of it. The variations are orientation of the cube (0.0 and 0.1 %),
the energy loss per centimeter (minus 14 % and plus 9 % for minus and plus 20 %), sea level instead of the site's altitude
(minus 17 %) and muons down to 0.3 GeV/c (plus 16 %, with Reyna's fit stretched below its range); the energy-loss change is
a sensitivity and not an uncertainty, and the total uncertainty is not quantified. The lead walls (30 mm; lid 40 mm) cost
about 38 MeV (wall) or 51 MeV (lid) of a 1 GeV/c muon's 900 MeV for a normal crossing, and at most about 88 MeV along the body diagonal of a
cubic castle with 4 cm walls (an upper bound, the castle's shape being unknown), so they are taken to stop none of the
muons counted. This README does not say how much of the channel is muons: that depends on the crystal's size.

**How the measured barometric slope compares.** The Sky page fits the daily rate against the daily pressure the way the
observatory does (weights from counting statistics, days after settling with at least 90 % coverage):

| Estimate of the change per hPa of station pressure | % per hPa |
|---|---|
| The counter's rate, this page's reproduction (179 days, chi^2 per degree of freedom 1.26; formal error 0.028, scaled by its square root 0.031) | -0.360 +- 0.031 |
| The same selection with five days of fewer than 1200 pressure samples left out (2026-07-31, 08-27, 08-28, 08-29, 08-31; 174 days) | -0.3634 +- 0.0315 |
| The counter's rate, the observatory's published fit (174 days) | -0.363 +- 0.032 |
| The game's model: the incident muon intensity above 1 GeV/c from the whole upper sky at 1539 m (no error attached) | -0.122 |
| The observatory's own muon-only simulation: the rate of the shielded crystal (an estimate, not a measurement; the error is its Monte Carlo error) | -0.188 +- 0.006 |

The two model slopes are different observables: the game's is the integrated incident intensity, the observatory's is a
shielded crystal's rate with its directional area, a chord threshold and a lead cut. The counter's slope is steeper than
both (by 0.24 and 0.17 % per hPa); no significance is attached to those differences. That is consistent with a channel that
also counts things that are not muons. It is not a measurement of the muon barometric coefficient, and the page says so.
The game's slope and the observatory's simulation differ by a factor of 1.5 (ratio 0.65); the validation page lists that as a
difference, says they are not like for like, and does not say which is nearer the truth. Hebbeker and Timmermans expect no
significant correlation between ground pressure and the flux of muons above 10 GeV/c. The errors of the fit are the counting
error and that error scaled by the square root of chi^2 per degree of freedom; both treat the days as independent, and the
standardized residuals of consecutive days correlate by +0.36 (177 pairs), which generally makes the true error larger.
The fit is a reproduction of the observatory's with a different selection: the settling flag covers 20 to 29 May inclusive
(including days before the 22 May accumulator reset), and this page takes the rate at the mean pressure, in the slope's
denominator, as fixed where the published fit propagates its uncertainty and covariance and floors its error multiplier at
one. It is not the observatory's analysis and has not been reviewed by it.

In the game the weather matters most where there is little rock. Level 5 sits at the mine's drift with the barometer
correction off: on the level's own seed the pressure alone makes the picture lean by about 0.5 % over the first six days
(35 sigma over all bins, smoothed bins up to 10 sigma), a large fake signal with nothing hidden; switched on, nothing.

## How it was checked

At the time of writing (the counts of levels, tests and checks below move as the build does): `npm run check` runs the
typecheck, the lint, the plan-ownership check and then 941 tests in 49 files (about 75 s). Tests run in Node, in double
precision, with a fake browser for the interface and fake engines where a test needs to hold a call open or refuse it.

| Area | Tests | What they cover |
|---|---|---|
| physics, geometry | 55 | the sky and the range table against published numbers, the flux table against direct integrals, Poisson draws, ray opacity against hand calculations through every solid |
| analysis, engine | 72 | an injected void is recovered and nothing hidden gives nothing, counts independent of how days are split, the weather on and off, the worker client |
| sites | 160 | every level and the daily hunt solved by a scripted analyst, the words against the data, the live number against a hill-climb |
| game, ui, app | 383 | judging and stars, the store with a fake engine, saving, share links, every screen rendered desktop and phone, the router with a fake browser |
| tour, challenge | 200 | the script and its numbers, the player against the real store, the link format with hostile input, the level a challenge plays as |
| pages, audio | 71 | the validation checks and the crystal estimate, the sound graph against a fake audio context |

Physics tests assert a number from the literature and say where it is from: the vertical intensity above 1 GeV/c within
2 % of 70.2 m^-2 s^-1 sr^-1, which is the rounded value of the design calculation and not a literature figure (the PDG review
gives about 70 and notes that newer measurements favor a normalization lower by 10 to 15 %; the model gives 70.16), the Reyna spectrum within 30 % of the Hebbeker and Timmermans values
at 10, 100 and 1000 GeV/c, the range table exact at its nodes, the flux through a horizontal square meter between 100 and
200 m^-2 s^-1 (118.2), and the 2017 pyramid count to within a factor of 2. Several of the interface tests were checked by
mutation: breaking detector-day accounting, cancel handling, the stale-answer guard or the wrong-claim cap each fails a
test.

**The validation page** computes 21 rows live in your browser, with the same code the game runs, and gives each a band (a
descriptive threshold used by the page, not a statistical test). On the build machine, 14 rows compare with published values,
benchmarks or an independent estimate: 7 agree, 5 come out at the same order of magnitude (a comparison that can only claim
a factor of 2), and 2 differ. Five are implementation checks (four lookups of values in the PDG range table the model was
built from, and one recomputation of Hebbeker and Timmermans' own altitude formula): they pass, which shows the code does
what it says and is not evidence about the muons. Two are reference-free (the rock a 1 GeV/c muon crosses, and the altitude
factor for all muons above 1 GeV/c). The main rows:

| Row | Published | Ours | Verdict |
|---|---|---|---|
| Vertical intensity above 1 GeV/c, sea level (m^-2 s^-1 sr^-1) | about 70 (PDG 2016; recent measurements favor 10 to 15 % lower) | 70.16 | agrees (5 % band) |
| Flux through a horizontal square meter (m^-2 s^-1) | 110, a derived benchmark: pi/2 x 70 | 118.2 | agrees (ratio 1.07, 10 % band) |
| The same against the rule of thumb of 1 per cm^2 per minute (no momentum cut given) | about 167 | 118.2 | **differs** (0.71): the rule has no stated 1 GeV/c cut |
| Spectrum at 10 GeV/c, 100, 1000 (m^-2 sr^-1 s^-1 (GeV/c)^-1) | 1.19 +- 0.08; 2.59e-3 +- 0.19e-3; 1.52e-6 +- 0.26e-6 | 1.27; 2.95e-3; 1.91e-6 | agrees within 2 of their quoted errors (+1.0, +1.9, +1.5); all three lie above the compilation |
| Angular exponent n in cos^n at 3 GeV/c | 2 | 1.91 | agrees |
| Altitude factor at 1000 m for 10 GeV/c, straight up | 1.08 | 1.084 | implementation check: the formula was coded as written |
| The same factor for every muon above 1 GeV/c, straight up | not published | 1.139 | reference-free (an extrapolation) |
| Range at 1, 10, 100, 1000 GeV (g/cm^2) | 553.4; 4920; 40840; 245300 | identical | implementation checks (lookups in the table the model was built from) |
| Omitted nodes of the range table predicted from their neighbors | the PDG node itself | worst -0.42 % at 0.2 GeV | agrees; it measures omitted nodes and is not a bound between supplied nodes |
| Barometric slope at 1539 m (% per hPa): the game's incident muon intensity against the observatory's shielded-crystal simulation | -0.188 +- 0.006 (Monte Carlo error) | -0.122 | **differs** (0.65); different observables |
| 2017 pyramid, plain model, cone of tan 1.3 from the film's normal (the scan's acceptance read literally) | 4.4 million selected coincident tracks | 5.81 million | same order of magnitude (1.32) |
| sensitivity cases: a square cut of 1.3 (corners reach tan 1.84); a cone of 1.0, the histogram cut; the game's pyramid with its rooms | 4.4 million | 6.23; 4.54; 6.79 million | same order of magnitude (1.41; 1.03; 1.54) |
| Share of muons reaching the film | about 1 % (no film-specific denominator) | 1.51 % | same order of magnitude (1.5) |

**The 2017 pyramid.** Morishima et al. (arXiv:1711.01576) recorded 4.4 million muon tracks in 98 days on nuclear emulsion
films of 0.45 m^2 effective area at a niche beside the Queen's Chamber. The paper measures theta from the film's
perpendicular and gives the scan acceptance as about |tan theta| <= 1.3, which is a cone; that is the page's primary row,
and the square cut of the page's first reading (whose corners reach tan 1.84) is a sensitivity case. The 4.4 million are the
"selected coincident tracks" from "a subset of the full data set"; the tighter histogram cut of 1.0 is applied after that
count, and the count inside it is not given (if the 4.4 million did lie inside it the ratio would be 1.03). All variants
land between 1.03 and 1.54 times 4.4 million, so the page says "same order of magnitude" and nothing more. The page lists
why a count need not match: the paper used "a subset of the full data set ... to avoid decreasing the resolution because of
imaging parallax", so 4.4 million is not everything the films recorded, and how the subset was chosen is unknown to us; the
model has no detection efficiency, so every muon crossing the film counts; the geometry is a plain 230 m by 139 m pyramid of
2.2 g/cm^3 limestone with the film on the middle line 21 m up, which is not the real niche (moving the film to the game's
Queen's Chamber pad changes the plain count by about 1 %, and the modeled rooms and passages, collectively, add about 15 %
more; the King's Chamber and its relieving chambers do not lie on the vertical above the pad); the model's spectrum is 14 %
above the Hebbeker and Timmermans fit at 100 GeV/c and 25 % at 1 TeV/c, and the muons that cross about 100 m of limestone
are tens to hundreds of GeV/c; and multiple scattering, straggling, decay and background are absent. This is a test of order
of magnitude and not a calibration, so the 3 to 54 % is not a measure of the model's error. The paper's "about 1 %" of muons
reaching the detectors has no film-specific denominator; the page's share is the count with the pyramid over the count the
same film would make in the same cone, area and days with none.

**Two live experiments** on the validation page, run through the engine in background workers (about 20 s for both on the
build machine; buttons run more seeds). They are seeded, so the figures repeat:

| Hidden ball of air, radius 5 m, in a limestone pyramid with two known rooms; 2 m telescopes looking up, 60 days each | Emptier spot offered | Median distance from the true center (spot runs only) | Worst |
|---|---|---|---|
| 1 viewpoint | 0 of 10 runs: no spot; the bright voxels (above half the strongest) project over about 61 m of the line of sight to the ball (a projected extent that counts every bright voxel, connected or not), the strongest 1.8 m off the line | none | none |
| 2 viewpoints (sight lines' crossing point a median 0.8 m from the center) | 10 of 10 | 2.3 m | 2.7 m |
| 3 viewpoints | 10 of 10 | 1.9 m | 2.3 m |

The distances are over the runs that offered an emptier spot; dense spots and empty reconstructions are counted separately
on the page. Ten recoveries out of ten have a nominal 95 % Wilson lower bound of about 72 % on the share of recoveries.

Nothing hidden, 3 telescopes, 60 days, 60 seeds: a radiograph blip (a region of either sign with a score of 4 or more, in any
of the three 1,600-bin radiographs, once per run) in 14 runs (23 %; Wilson interval 14 to 35 %, nominal, for a number of
runs fixed in advance), a 3D spot in none (exact one-sided 95 % upper bound 1 - 0.05^(1/60) = 4.87 %; adding seeds again
and again has no such guarantee), and the largest smoothed score in any bin 4.70. Chance blips at a score of 4 are
therefore normal, and the 3D rule is built not to call them rooms. A bound of 4.87 % is the most 60 seeds can say; the
page's buttons narrow it. This is a big void (10 m across) in a model whose rock is known exactly, so it shows the method
can work and not how well a real survey would.

**Solvability.** Every level and the daily hunt is solved by a scripted analyst (`tests/sites/analyst.ts`) that uses only
what the game shows (images, sight lines, the test number, the 3D spot), looks after 1, 2, 4, 8 days and acts when its
answer stops moving, and never reads the secrets except to score. The levels' seeds are their own and three more, so a
lucky draw cannot carry a level. On each level's own seed the analyst needed (days; detector-days): level 1 2 d, 2;
level 2 8 d, 8; level 3 8 d, 16; level 4 2 d, 4; level 5 6 days of survey and finds nothing with the barometer on; level 6
4 d, 8; level 7 4 d, 8; level 8 2 d, 4; level 9 8 d, 8; level 10 8 d, 16; level 11 32 d, 64. Par is set from these (about
1.5 times). All four seeds of each level are answered correctly, and at least two of the four within par. The daily hunt,
on ten dates a week apart, took the analyst 2 to 8 days (4 to 16 detector-days) and all ten were solved, seven within
par. On level 5 with the barometer on, the best number in 60 hill-climbs was 2.9 sigma (11.3 with it off).

**The smoke test** (`npm run smoke`) drives the production build, copied and served from `/muon-hunt/` exactly as GitHub
Pages serves it, in headless Chromium on the GPU, and prints one line a check. It boots with no page error, console error or
failed request, and with no request outside the folder, and checks the renderer is not a software one. It plays the first
level the way a visitor does, clicking (campaign, level 1, the pad ring in the 3D view, a week of counting, the Excess
picture's strongest region within 8 degrees of the room, the 3D picture a streak along the line to the room, the marker,
the dig) to a right answer with at least two stars and the stone opened; level 3 with two telescopes to a spot near the
chamber; the guided tour, its Escape and its last button; a share link restored in a fresh browser; a challenge link made,
opened in a fresh browser, missed, tried again, solved, with nothing saved, and tampered links turned away; the cold start;
browser Back, deep links, reloads and the daily hunt on the visitor's local date; the camera back at its opening view after
*Try again*; focus; sound (no audio context before the first click, one click mutes, the mute survives a reload); both
pages; a missing WebGL2, a scene that will not start and a blocked worker (each with a plain page or fallback); and a
phone-sized touch viewport with no sideways overflow. Its last recorded passing run, before the challenge section was
added, had 115 checks in 76 seconds, with the same counts every run (2,749,299 muons and +30.7 sigma on level 1 after a
week).

**Two independent Codex reviews** read the code and found real faults. The first, of the science core (physics, geometry,
analysis, engine), is why the 3D picture was rebuilt (the rows weighted by how much a count can change, a whole-box ray
walk, the evidence gate, a spot only when two telescopes agree) and led to 20 further fixes recorded in the change ledger,
among them the weather in the likelihood, rays lying in a face of a solid, duplicate telescopes, worker errors and Poisson
tails; the levels, pars and validation page were measured again afterwards. The second, of the store, judging, saving
and sharing code, numbered its faults 1 to 13: eleven are written up in plan T05 with their fixes and a regression test
each in `tests/game/review.test.ts` (a marker exactly on a limit counted as a miss by a rounding error; a lab edit during a
dig made the old dig judge the new target; a second browser tab overwrote a better save; a refused telescope update left
the store and the engine disagreeing; and others), and the tour's fixes from the same review are in plan T10. One fault
from that review is still open and recorded as such: in the lab, with the hidden things shown in the 3D view, the marker
cannot be dragged there. The ledger is [docs/changes/LEDGER.md](../docs/changes/LEDGER.md).

**Two visitor QA passes** by agents playing as first-time visitors in the production build, in a browser, on desktop and
phone sizes. They found, for example, that on level 4 the live number had led a tester 7.5 m off, to a ridge of balls near
the face (the level now keeps the number for the result, and its text says that two spots in one line cannot fix depth);
that a hint on level 6 sent visitors to the two ends of the tunnel, which share no rock; that the daily hunt said
"2026-12-06" at 21:44 Pacific on 5 December because its date was UTC (it is now the visitor's local date); and a run of
interface problems on laptop and narrow windows, unnamed sliders, missing focus traps and over-chatty live regions.

**Performance** was measured per change on one desktop GPU (an RTX 4070 Super in Chromium on Direct3D 11), against the
real scene: with the GPU waited on after each of 60 frames (the pyramid, two telescopes, sight lines, the 3D picture and
muons falling) a frame costs 3.6 ms at 1920 x 1080 and 4.1 ms at 2560 x 1440, and 2.7 ms at `quality: 'low'`; in the whole app
5.2 ms at 1080p. The first visit on a fresh browser profile, with an empty shader cache, had the scene ready in a median
939 ms (five launches, 904 to 971 ms), down from 3,668 ms by compiling the shader programs together, reading noise from a
texture, baking the dunes in two small passes and sharing one stone program; warm it is about 150 ms. Entering a site
costs the scene 1 to 25 ms. These are costs on this GPU, measured on the scene itself, and not times a phone would take.
The smoke test requires only that a cold start is ready within 8 seconds and a frame under 60 ms.

**The build.** `npm run build` writes 14 files, 1.16 MB in all: the game's script is 872 kB (248 kB gzipped, most of it
three.js), its styles 50 kB (11 kB gzipped), the worker 43 kB (13.5 kB gzipped), and the Validation and Sky pages 12 and
42 kB of script with 25 kB shared; there is no separate image, font or sound file.

**Not verified.**

- **No real phone or tablet.** The phone layout, the lower quality setting and touch were checked in emulated viewports
  (390 x 844, 360 x 640, 844 x 390) on a desktop GPU. Frame cost on a phone's GPU is unknown.
- **Chromium only.** Not Safari, not Firefox; no other GPU.
- **Nobody listened to the sound.** Each sound was rendered offline through the real graph and checked for NaN and level
  (no sample above 0.48 of full scale), and the tick rate is capped at 15 a second, but how it sounds is untested.
- **No screen reader** run is recorded. Keyboard operation, names, focus traps and a calm live region were built and
  tested in a fake browser and in Chromium.
- The physics is checked against a few published numbers and against its own invariants (an injected void is recovered,
  nothing hidden is not invented), not against a full muon simulation or against data from a real survey.
- The positions of the pyramid's chambers and passages were written from memory of published plans, rounded, and have not
  been checked against a source in this build.
- The challenge-link section of the smoke test has been added but no passing run of it is recorded here yet.

## Limits and what is not modelled

Muon Hunt is a teaching model of muography and not a survey tool.

- **The sites are simplified and invented.** The pyramid is a plain 230 m by 139 m limestone pyramid with its main known
  chambers and passages placed to within a few meters; the granite lining, roofs, shafts, the passages and chamber below
  ground and the stepped outer surface are left out. The test block, cone, mine and vault are made up, and so is every
  hidden room.
- **Straight lines only.** No multiple scattering (real muons are deflected, which blurs a radiograph most for slow muons
  behind thick rock), no range straggling (the model uses the mean range as a sharp cut), no muon decay in rock, no
  secondaries or electromagnetic background (every count in the model is a muon), no detector efficiency, dead time,
  noise, alignment error or angular resolution beyond the bin size.
- **A fixed sky.** No geomagnetic or solar effects, no latitude, no atmospheric temperature effect, a flat ground, and
  pressure treated as an altitude change with one assumed scale height. Reyna's fit is stated for 1 GeV/c up to
  2000/cos(theta) GeV/c, with sparse data at steep angles, and the altitude law, given for the vertical flux above about
  10 GeV/c and below about 1000 m, is applied at every angle and outside that range, as above.
- **One composition.** The standard-rock range table is used for every material from limestone to lead.
- **The 3D picture is blurred** and its densities are smaller than the truth; its score of 5 is a likelihood score reached
  after a search, not a calibrated significance, so it flatters the data (the nothing-hidden test says how often chance gets
  there: none in 60 runs, an exact 95 % upper bound of 4.87 %).
- **Illustrations.** The falling muon streaks are drawn to be seen and are not the counts. Telescopes are drawn larger
  than their true size when the camera is far. The camp beside the site is scenery for scale. The 3D picture does not hide
  behind a nearer dune.
- **Not a lock.** The hidden rooms are in the page's code and a challenge's answer is in its link; the game assumes honest
  play.
- **Tested only in Chromium on one GPU**, not on a real phone or in Safari, and the sound was never listened to (above).

## Run it locally

Node 24 (`>=24.14.1 <25`). A browser with WebGL2.

```bash
npm ci
npm run dev          # http://127.0.0.1:5270/   (MUONHUNT_PORT changes the port; dev/scene.html is a dev page for the scene)
npm run check        # typecheck, lint, plan ownership, unit tests
npm run check:task -- T01   # the same, reported for one plan's own paths
npm run build        # production site in dist/ (the game, validation.html, sky.html)
npm run preview      # vite preview on port 5271
npm run smoke        # the built site in GPU Chromium, from a subfolder (build first)
node scripts/serve.mjs --port 5272    # the built site under /muon-hunt/ as Pages serves it
```

`scripts/shot.mjs` takes named screenshots of the built game and `scripts/clip.mjs` records the lead clip above (it needs
ffmpeg). [`AGENTS.md`](AGENTS.md) says how to work on the build: the pinned versions, the rules for several agents in one
tree and the gotchas found on the way.

## How the code is organized

```
src/contracts/    frozen types and constants every module shares            (plan T00)
src/data/         the PDG range table and the observatory's daily record    (T00)
src/physics/      sky, range table, flux table, weather, random numbers     (T01)
src/geometry/     solids, ray intervals, opacity, detector frames           (T01)
src/analysis/     statistics, peaks, hypothesis test, SIRT, triangulation   (T02)
src/engine/       the exposure engine, its worker and client                (T02)
src/sites/        sites, the eleven levels, the daily hunt                  (T03)
src/render/       the three.js scene                                        (T04)
src/game/ src/ui/ store, judging, saving, sharing, the lab; the interface   (T05)
src/audio/        synthesized sound                                         (T06)
src/app/          boot, wiring, router, fallback pages                      (T07)
src/pages/        the validation and Sky pages                              (T08)
src/tour/         the guided tour                                           (T10)
src/challenge/    challenge links and the level a challenge plays as        (T11)
scripts/          check-task, serve, smoke, shot, clip, drive               (T00, T09)
tests/ dev/       unit tests by module; a dev page for the scene
```

Modules depend on `contracts` and, downward, in that order: analysis uses physics and geometry, the engine uses analysis.
`render`, `ui` and `audio` import neither physics nor each other: they meet in `app`, through the `game` store. Pure layers
(`physics`, `geometry`, `analysis`, `sites`, `data`) use no DOM, no `Math.random` and no clock, so every number is
reproducible from a seed.

[`architecture.md`](architecture.md) is the design (`architecture N` means its section N). The work was split into the plans in
[`plans/`](plans/), one file per task, each owning its own paths (`owns:` in its frontmatter) so that no path belongs to two
plans, which `npm run plans:check` enforces. Each plan records its progress, what it measured and every decision with its
reason: the numbers in this README come from there and from commands run for it. `src/contracts/` is frozen. The repository's
rules (change ids, a ledger, a gate before every push) are in [docs/GOVERNANCE.md](../docs/GOVERNANCE.md).

## Credits and license

The code is under the repository's MIT license ([LICENSE](../LICENSE)). The build ships no image, font, sound file or
third-party asset: its pictures are drawn in shaders and on canvases and its sounds are synthesized. It ships three libraries
(three.js 0.187.0, Preact 11.2.0 and @preact/signals 2.11.4, all MIT) and two kinds of data, each as cited facts or published
numbers, which are not covered by the MIT license; see the repository's [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).

- **The muon range table** (`src/data/range-table.ts`) is the Particle Data Group's table of muon stopping power and range
  in standard rock, taken unchanged: D. E. Groom, N. V. Mokhov and S. I. Striganov, Atomic Data and Nuclear Data Tables 78
  (2001) 183, doi:10.1006/adnd.2001.0861; https://pdg.lbl.gov/AtomicNuclearProperties/.
- **The station pressure and counter record** (`src/data/weather.json`) is a subset of the daily aggregates of the **RHACO
  citizen observatory**, northern Nevada, published with the Cascade build in this repository
  ([`../Cascade/docs/rhaco_snapshot.md`](../Cascade/docs/rhaco_snapshot.md)) and included at its operator's request. Credit:
  RHACO citizen observatory. The counter is documented as a 1 cm^3 crystal (its size is unresolved) and its rate is not a
  muon count.

Sources of the physics:

- D. Reyna, "A Simple Parameterization of the Cosmic-Ray Muon Momentum Spectra at the Surface as a Function of Zenith
  Angle", arXiv:hep-ph/0604145 (2006). The sky.
- T. Hebbeker and C. Timmermans, "A Compilation of High Energy Atmospheric Muon Data at Sea Level", Astroparticle Physics 18
  (2002) 107, arXiv:hep-ph/0102042, doi:10.1016/S0927-6505(01)00180-3. The spectrum points and the altitude law.
- L. N. Bogdanova, M. G. Gavrilov, V. N. Kornoukhov and A. S. Starostin, "Cosmic muon flux at shallow depths underground",
  Physics of Atomic Nuclei 69 (2006) 1293, arXiv:nucl-ex/0601019, doi:10.1134/S1063778806080047. The vertical intensity of
  about 70 m^-2 s^-1 sr^-1 above 1 GeV and the cos^2 law, as the validation page uses them.
- K. Morishima et al., "Discovery of a big void in Khufu's Pyramid by observation of cosmic-ray muons", Nature 552, 386
  (2017), arXiv:1711.01576, doi:10.1038/nature24647. The 4.4 million tracks, the 98 days, the 0.45 m^2, the acceptance and
  the 1 % that reach the detector; level 2 echoes its void.
- S. Procureur et al., "Precise characterization of a corridor-shaped structure in Khufu's Pyramid by observation of
  cosmic-ray muons", Nature Communications 14, 1144 (2023), doi:10.1038/s41467-023-36351-0. Level 4 echoes its corridor,
  about 9 m long and 2 m by 2 m.
- Particle Data Group, Review of Particle Physics, Chin. Phys. C 40, 100001 (2016), section 29.3.1 (cosmic rays at the
  surface, muons): about 70 m^-2 s^-1 sr^-1 above 1 GeV/c, with recent measurements favoring a normalization lower by 10 to
  15 %; one per cm^2 per minute for horizontal detectors, with no momentum cut given; cos^2(theta) as characteristic of
  muons near 3 GeV. Read for the validation page.
- The Particle Data Group's Atomic and Nuclear Properties of Materials pages (2024), for the minimum-ionization losses of CsI
  (1.243 MeV cm^2/g, 4.510 g/cm^3), lead and standard rock used in the Sky page's crystal estimate.

The Sky page's short history of muography lists eight dated steps, each with its source.

## How it was built

Claude Sonnet 5.5 wrote the design ([`architecture.md`](architecture.md), the frozen contracts, one plan per task and the
pinned toolchain) and directed the build. Agents then built the plans in one shared working tree, each writing only inside
the paths its plan owns, with an orchestrating session that routed defects between plans, recorded contract questions and
committed. Codex reviewed the science core and then the store, judging, saving and sharing code, and agents played the
game as first-time visitors twice; what each of those changed is in the plans and the ledger. Which model wrote each
individual plan's code is not recorded in the plans.
