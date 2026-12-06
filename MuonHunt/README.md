# Muon Hunt

**A browser game and laboratory about finding hidden chambers with cosmic-ray muons. Put a telescope under the stone, watch a picture form out of noise, mark where you think the room is, and dig to see if you were right.**

![A recording of the game's guided tour. From the title screen the pointer opens the Tour. The camera comes down from a starry dusk sky to a limestone block standing in the desert, and a telescope is set down in the trench under it. A week of counting fills a square radiograph from speckle until one cyan patch (+31 sigma) stands out. A line of sight is drawn up through the block, a marker is placed on it, and the stone opens on the hidden room.](docs/screenshots/muon-hunt.gif)

Live: **https://highsierralabs.github.io/End_of_week_challenge/muon-hunt/** | Validation: [validation.html](https://highsierralabs.github.io/End_of_week_challenge/muon-hunt/validation.html) | Sky: [sky.html](https://highsierralabs.github.io/End_of_week_challenge/muon-hunt/sky.html)

Muons are particles made when cosmic rays from space strike the top of the air. They rain down on everything, roughly
one a minute through each horizontal square centimeter (0.7 in the game's sky, which leaves out the slowest muons). Rock
stops some of them, and the more rock there is in a direction, the fewer get through. So a detector that records the
direction of each muon, set under or beside a structure, builds up a kind of X-ray of the rock overhead: directions with
more muons than solid stone would give point at a hollow, and directions with fewer point at something dense. This is
muography. In 2017 it found a large void in Khufu's Pyramid (Morishima et al., Nature 552, 386).

Muon Hunt lets you do that on simplified models. You choose where to stand a telescope, decide how long to count, read
the picture, put a marker where you think the hidden thing is, and dig. What you see comes from physics and statistics
that can be checked: the sky is a published fit to measured muon data, the rock is the Particle Data Group's range
table, every count is a seeded Poisson draw, and the validation page compares the model with published numbers, row by
row, including the rows where it does not agree.

It needs a browser with WebGL2 that can parse ES2022 class static blocks (about Safari 16.4, Firefox 93 or Chrome 94 or
newer; those version numbers are from memory and none of those versions was tried). It was run in Chromium, Firefox and
Playwright's WebKit, not in real Safari and not on a real phone. A phone starts on a lighter quality setting, and a slow
computer is stepped down by itself. Nothing leaves the device: the page loads only its own files, progress is saved in
the browser, and a shared lab or challenge travels inside its link.

## Screenshots

| The title screen | Level 1 after a week of counting |
|---|---|
| ![The title screen: Muon Hunt over a pyramid at dusk with muon streaks falling. Entries for the Campaign (11 expeditions in two chapters), the Daily hunt, the Lab and the Tour, and links to How it works, Sky and Validation.](docs/screenshots/title.jpg) | ![Level 1, The hidden room. On the left the field book, with the goal, the briefing, the telescope and the count buttons (7 detector-days used, par 3). In the middle a cyan streak, the 3D picture, runs up through the block along the telescope's line of sight. On the right the Excess radiograph with one cyan patch at +31.1 sigma, and a slider to replay earlier days.](docs/screenshots/level.jpg) |

| The result after the dig | The lab |
|---|---|
| ![The result card for level 1: Spot on, two stars, the marker 0 m from the middle of the room, 7 detector-days against a par of 3. The stone is open, and the radiograph shows a dashed outline of where the room really was with a cross for the marker.](docs/screenshots/result.jpg) | ![The lab on Khufu's Pyramid: two 2 m telescopes in the Queen's Chamber, one aimed north, after 40 days. The radiograph of the second shows a +57.2 sigma patch, and the 3D picture draws a streak toward it. The left panel lists the places where another telescope can be added.](docs/screenshots/lab.jpg) |

On a phone the panels become one bottom sheet with tabs (here level 1 at the start, in an emulated phone window):

![Level 1 in a narrow phone window: the block with its glowing pad rings and name tags above a bottom sheet with the tabs Book, Telescopes, Picture and Dig, showing the goal and the start of the briefing, with the count buttons and 0 detector-days used against a par of 3.](docs/screenshots/phone.jpg)

## What you can do

**The campaign.** Eleven expeditions in two chapters ("the basics", then "harder problems") on five sites: a test block,
a simplified Khufu's Pyramid, a cinder cone, a hill mine in Nevada and a sealed concrete vault. Each level teaches one
idea, gives hints one at a time (the last is nearly the answer) and ends with a result: the stone opens on the truth, with
your marker beside it where you gave one, how far off you were, and the detector-days you spent. An answer is a marker,
a pick from a few statements, or "nothing there". Par is in detector-days (telescopes times days).

| # | Expedition | Site | You answer with | What it teaches | Par |
|---|---|---|---|---|---|
| 1 | The hidden room | test block (invented) | a marker | Read the colors. One telescope gives a direction, and a known height supplies the rest | 3 |
| 2 | The big void | Khufu's Pyramid, simplified | a pick (a direction) | Direction from one telescope. Inspired by the 2017 discovery | 6 |
| 3 | How far up? | pyramid | a marker | Two telescopes: where their lines of sight cross is the object | 24 |
| 4 | The narrow passage | pyramid | a marker | A small target needs many muons; two spots nearly in one line fix direction, not depth. Inspired by the 2023 north-face corridor | 6 |
| 5 | The rumor | Nevada hill mine | "nothing there" | Air pressure moves the counts; correct for it. Chance blips are not rooms | 12 |
| 6 | The lost stope | mine | a marker | The sign tells a cavity from a body of ore. Which two spots share rock? | 12 |
| 7 | Is the pipe open? | cinder cone | a pick | Muography works sideways. The weaker signal takes longer to show | 12 |
| 8 | What is in the vault? | concrete vault | a marker | Looking inside a closed structure: a dense cask among decoys | 6 |
| 9 | The sealed door | pyramid | a marker | The opposite sign: the hidden thing is denser, and the marker must say so | 12 |
| 10 | How many rooms? | test block | a pick (one, two or three) | A patch is a direction, not a room. A room shows where lines from two telescopes cross | 12 |
| 11 | Thick rock, patient count | pyramid | a marker | The count rate sets the time. Bigger telescopes shorten the wait, nothing else does | 96 |

Levels 2 and 4 echo real finds and say so; every hidden room, in every level, is invented. Stars: one for a right
answer, two for right and precise, three for right, precise and at or under par. A wrong claim caps that level at two
stars from then on.

**The daily hunt.** One invented chamber high in the pyramid, placed from a hash of the visitor's local calendar date, so
everyone on the same local date gets the same one. Up to three standard telescopes, on the Queen's Chamber, Grand
Gallery or King's Chamber pad; find it in as few detector-days as you can (par 16).

**The lab.** Pick any of the five sites, hide up to six rooms or dense blocks (balls or boxes, by slider or *Surprise
me*), place up to four telescopes of any size on a pad or at a free spot, and try to find your own rooms. Real weather
can be switched on. A share link puts the whole lab in its address, with your things hidden, so a friend can hunt them.

**Challenge a friend.** In the lab, hide up to three things, name the puzzle (40 characters at most), check the preview
of what your friend will see, and press *Make the challenge link*. The link holds the whole puzzle: no server, no
account. The friend gets the site, a goal that says what kinds of things were hidden and not where, up to four
telescopes on any spot and one dig per attempt, and is told how far the marker was from the middle and how many
detector-days it took. A challenge never writes stars or progress to the saved campaign. The answer travels inside the
link, so a friend who decodes it can read it: this is a game between friends, not a lock. The maker refuses a puzzle that
cannot be solved (a thing buried under a later one, a thing as dense as the rock around it, or one outside every
telescope's view).

**The tour.** Eleven stops in about 90 seconds on the real first level, from rain from space to the dig, then a hand-over
to a fresh level. It drives the real game, so everything on screen is the real simulation, and every number in its
captions is checked by a test against the model. Skipping it at any stop saves nothing and returns you to where you were.

**The instruments.**

- **The radiograph.** Each telescope has a square picture of the sky above it. For a telescope looking straight up the
  top is north and the right side is west, as if you lay on your back with your head to the north (a tilted or sideways
  telescope states its own orientation). Four views: *Counted* (muons per direction), *Expected* (what the known
  structure should give), *Excess* (counted against expected, as a score in the units called sigma) and *Rock depth* (the
  thickness the counts imply). Cyan is more muons than expected, so something emptier; magenta is fewer, so something
  denser. Colors are never the only cue: more muons is also marked with a ring, fewer with a slash. Pointing at a square
  reads out its angle, counts, expected, sigma and rock thickness, with units.
- **The time machine.** A slider under the radiograph replays every telescope's picture as of day N, in any mode, with
  that day's patches. It appears once a telescope has two counted days.
- **Where it really was.** After the dig, each radiograph gets a dashed outline of every hidden body as that telescope
  sees it (long dashes for the thing to find) and a cross for your marker. Nothing about the hidden things is on the page
  before the dig.
- **Save picture.** Saves the radiograph as it is on screen (the day, the mode, the outlines after a dig) as a PNG with a
  header and legend.
- **The 3D picture.** *Rebuild* turns the counts of all telescopes into a glowing cloud in the scene: cyan where the rock
  seems emptier, magenta where it seems denser, with sight lines to each radiograph's strongest patches. One telescope
  gives a direction, so the cloud is honestly a streak along the line of sight. With two telescopes that see the same
  thing from different directions the streaks cross and the game marks a spot ("How it works" says exactly when).

**Like a web page.** Every screen has an address (`#campaign`, `#level=<id>`, `#daily`, `#lab/<site>`, a shared lab
`#lab=<data>`, a challenge `#challenge=<data>`), and Back and Forward walk title, campaign, level. A reload, Back and
Forward or a restored tab resume a run: only the inputs are kept (in the tab's session storage) and the deterministic
engine rebuilds the counts in about 0.1 s. A reload gives no days back and none free, so the detector-days spent cannot
be reset. Clicking a level, Try again and the tour start fresh.

**Sound, keys, touch.** Synthesized sound (soft ticks for muons, wind, a chime for a find, a thud for a dig; no sound
files; one click mutes and it is remembered), a reduced-motion mode, every action by keyboard with a visible focus ring,
phone layouts with bottom sheets and touch targets of 40 px or more (the tour's stop dots are 24 px), and a plain page
that says what to do if WebGL2 is missing.

**What a visitor learns.** A muon telescope sees directions, not distances: one view plus one outside fact (a height
from old drawings) places something, two views place it by themselves. Cyan and magenta each mean one thing, and a marker
has to say which kind of thing it marks. Small things take many muons, and the picture sharpens only as the square root
of the days (four times as long, twice as clear); a bigger telescope costs the same per day and counts more. Chance is
real: a radiograph has 576 to 1,600 bins and is looked at everywhere, so a blip of 4 sigma turns up by chance in a fifth
or so of empty runs (14 of 60 on the validation page), and the game says on screen that after you have searched for the
best place the number flatters you. Air pressure moves the count, so a whole picture can lean cyan or magenta without any
room in it. A patch is a direction, not a room: two rooms in a row make one patch.

## How it works

The physics is plain TypeScript with no DOM, in `src/physics/`, `src/geometry/` and `src/analysis/`, run in a Web Worker
so counting and the 3D picture stay off the page's thread. Units are meters, g/cm^3, g/cm^2, GeV, hPa and days.

**1. The sky.** D. Reyna's parameterization of surface muon data (hep-ph/0604145), for zenith angle theta:

```
I(p, theta) = cos^3(theta) * Iv(p cos(theta))
Iv(z) = c1 * z^-(c2 + c3 L + c4 L^2 + c5 L^3),   L = log10(z)
c1..c5 = 0.00253, 0.2455, 1.288, -0.2555, 0.0209     (c1 per cm^2 s sr GeV/c)
```

Reyna states it for p from 1 GeV/c up to 2000/cos(theta) GeV/c, and the telescope counts only muons above 1 GeV/c, "the
bottom of the spectrum fit". His surface data are at 0, 30, 60, 75, 80 and 89 degrees only (75 degree data from 1 GeV/c,
80 degree from 3, 89 degree from 100), so other angles rest on the cos^3(theta) scaling and are sparse at steep angles.
The game integrates to the horizon (nothing is counted at or below cos(theta) = 0.02, about 1 degree above it) and its
sums run above his upper limit, where the intensity is negligible (2.1e-6 of the straight-up total).

**2. Altitude.** The altitude law of T. Hebbeker and C. Timmermans (hep-ph/0102042), `I(h) = I(0) * exp(h / L(p))` with
`L(p) = 4900 m + 750 m * p / (GeV/c)`, which they give for the vertical flux of muons above about 10 GeV/c and below
about 1000 m. The game applies it at every angle, to all muons above 1 GeV/c, and above 1000 m, so for most of what is
counted it is an extrapolation, and the validation page says so. Altitudes: pyramid 60 m, test block 1539 m (the
observatory's), cone 1600 m, mine 1700 m, vault 300 m.

**3. Rock.** A material is one number, its density. Along a path its *opacity* is density times length, in g/cm^2,
computed exactly from where the ray enters and leaves each solid (boxes, pyramids, truncated cones, domes, ellipsoids and
cylinders; a later body overrides an earlier one, so a chamber is just air listed after the stone). The least muon energy
that gets through an opacity X is read from the PDG muon range table for standard rock (D. E. Groom, N. V. Mokhov and
S. I. Striganov, Atomic Data and Nuclear Data Tables 78 (2001) 183; 81 nodes, interpolated in log-log) and used for every
material, so composition differences are ignored. A 1 GeV/c muon just crosses 498 g/cm^2, which is 2.3 m of limestone:
thinner rock than that changes no count at all in the model, by design.

**4. The flux table.** Once per site the game integrates the sky above the momentum that survives each opacity and
tabulates it on a grid uniform in sqrt(cos theta) and ln opacity (ln F interpolated bilinearly), with its derivative with
respect to altitude, which the weather uses:

```
F(cos theta, X) = integral from p_min(X) up of  I(p, theta) * exp(h / L(p))  dp
p_min(X) = max(1 GeV/c, the momentum whose range in standard rock is X)
```

**5. The telescope.** Two square position-sensitive planes of side `s` a gap `g` apart, with an axis given by azimuth and
tilt. A direction is binned by (u, v), the tangents of its angles off the axis, over |u|, |v| <= s/g = 1.25 for all three
sizes (small 0.5 m, standard 1 m, large 2 m planes; 24, 32 and 40 bins a side). The acceptance of a bin is exact for two
parallel squares (each bin sampled 3 x 3):

```
G = (s - g|u|) (s - g|v|) du dv / (1 + u^2 + v^2)^2        (m^2 sr)
expected muons in a bin = F(cos theta of the bin, X along its line) * G * time * weather factor
```

**6. Counting.** A day draws, for every bin of every telescope, a Poisson number with that mean (exact inversion below a
mean of 10, Hormann's PTRS above it, a normal approximation from 1e9). Draws are seeded, one stream per telescope and
day, so a level plays the same way twice with the same actions, however the days are split into runs. The stream depends
on the telescope's name, place, aim and size and on the day it began counting.

**7. Weather.** A pressure change dP is treated as an altitude change dh = -dP * H / P with H = 8400 m and P the typical
pressure at the site's altitude; the altitude law sets how the rate follows. The pressure record is the observatory's
(next section). The counts always carry the weather; the "barometer correction" switch decides only whether the
expectation they are compared with does too. It is an approximation and not an atmosphere model: for the high-energy
muons that cross thick rock the literature expects temperature to matter more than pressure, and the model has none.

**8. The excess map.** Each bin is scored against the reference expectation, which holds the known structure only.
Counts are pooled over neighboring bins with Gaussian weights k (width one bin); the pooled count n = sum k N, mean
m = sum k mu and variance v = sum k^2 mu are rescaled so mean equals variance (as for a Poisson count), and the result is
the signed square root of the Poisson deviance:

```
z = sign(n - m) * sqrt( 2 [ n ln(n/m) - (n - m) ] )
```

For large counts this is (sum k (N - mu)) / sqrt(sum k^2 mu), the usual number of sigma. For small counts it behaves
better: one stray muon where 0.01 were expected is a 9.9 sigma event by the plain rule and 2.7 by the deviance (though 3
counts where 1e-8 were expected still score 10.5). A *peak* is the strongest connected region beyond a score of 4 of each
sign, at most three per telescope, drawn as a sight line.

**Scores called sigma.** The game's "sigma" is a likelihood (deviance) score, sign(LLR) * sqrt(2 |LLR|) for a fixed
candidate. For large counts it equals the usual Gaussian number of sigma. It is not a calibrated significance: for one
bin with a null mean of 1, a candidate mean of 2 and 4 counts it is 1.883, where the exact tail of the null gives about
2.07 sigma; and after searching for the best candidate the number flatters the data. The thresholds of 4 and 5 are
decision rules, chosen and checked with the nothing-hidden experiment on the validation page, not significance levels.

**9. Does a marker fit?** For a candidate ball (air if the marker says empty, ore if it says dense) the game compares two
hypotheses over all bins of all telescopes, each counted day with its own pressure shift:

```
ln L = sum over bins of [ N ln(mu1 / mu0) - (mu1 - mu0) ],     reported as sign * sqrt(2 |ln L|)
```

`mu0` is the expectation with only the known structure, `mu1` with the ball added. For a ball moved about until the number
is largest it overstates the case, and the game says so on screen. That is why the live number is kept for the result on
every level except level 5, where nothing is hidden and a hill-climb on it never reaches a number worth reading.

**10. The 3D picture.** Each bin's count is turned into the opacity it implies, and the difference from the reference
gives a linear system, `dX_i = sum_j L_ij d_rho_j`, over a voxel grid on the site's analysis box (voxels of 0.5 to 2 m).
It is solved by weighted SIRT (30 iterations, damping 0.3, smoothing 0.1), with bounds from what a voxel could physically
hold and rows weighted by how much a count can actually change with the thickness behind a line (rock thinner than 498
g/cm^2 cannot show a change, however many muons it carries). A voxel is drawn only to the degree that the counts, looked
at for that voxel alone, differ from no change: nothing below 4.5 sigma, in full from 6.5, and groups of fewer than six
voxels are dropped. Positive means emptier. This is the part that was rebuilt most after review.

**The rule that offers a spot.** A spot, a place to put a marker and not only a direction, is offered only when (1) the
counts prefer the best candidate ball (up to six candidates per sign, balls of 1, 2 and 3 voxels) by at least 5 sigma,
one more than the 4 of a signal because the best of a search is taken, and (2) at least two telescopes each see it alone
at 2 sigma or more, from directions at least 8 degrees apart. One telescope, or one that sees it with another that does
not, gives a direction, and the picture shows the streak. The picture is blurred and its densities are smaller than the
true difference (a limestone void of 2.2 g/cm^3 comes out at 0.2 to 0.3 along a long streak and 0.6 to 0.8 where two
views cross); a spot is a place to claim and not a size, and one viewpoint cannot fix depth (a streak about 60 m long in
the validation experiment).

**The app around the physics.**

- **Worker and fallbacks.** The engine runs in a module Web Worker; if it cannot start, a same-thread engine (fetched only
  then) takes over. No WebGL2, a scene that will not start, no Web Audio and a lost graphics context each have a path (a
  plain page, silence, the scene rebuilt), and the cross-browser run proves them.
- **Resume.** A run is rebuilt from its inputs. The engine draws a telescope's muons from the run's day number, so each
  telescope carries the day it began counting; with it, level 3 with two telescopes and 100 days rebuilds to the muon the
  same counts in 121 ms. A saved record with anything wrong in it is ignored whole, never mended.
- **Quality governor.** The scene watches its own frame times and steps through six levels (0 is the full picture; the
  steps lower bloom, drop multisampling, then lower the render scale, down to .55 with half the muon streaks). It steps
  down after two slow verdicts in a row (smoothed over 26 ms), tries a step back up after 10 s of healthy frames, and
  doubles its wait after a failed try so it does not cycle. `?quality=high` pins the full picture, `?quality=low` the
  cheapest, `auto` (the default) lets it decide, and a phone begins one level down. On the development GPU it stays at
  level 0, even with the page's CPU throttled six times.
- **Framebuffer probe.** Before building anything the scene asks the device for a framebuffer of the real format: half
  floats with 4, 2 or 0 samples, then 8 bits a channel, then the plain page. Tried in Chromium by making the browser report
  the buffers incomplete; not seen on a real device that lacks them.

## The weather and the observatory

The game's weather is real. It replays the daily mean station pressure of the RHACO citizen observatory, a hand-built
detector in northern Nevada at 1539 m, over 190 daily records from 2026-05-20 to 2026-11-26 (834.95 to 859.32 hPa, mean
848.78, standard deviation 3.63), as anomalies about their mean. The records cover 191 UTC dates: 2026-08-24 has no
record, and the replay, which indexes the records, steps from 23 to 25 August. Day `d` of an exposure uses entry
`(offset + d) mod 190`, with the offset taken from the level's seed, scaled by each site's own typical pressure, so the
pyramid's weather is a Nevada record and not Giza's.

The *game* uses only the pressure column. The *Sky page* also shows the observatory's daily counter rate with its error
and its coverage (the counter's accumulation time per UTC day as a share of the day, not a calibrated live fraction: 79
of the 190 values exceed 1, up to 1.003), and fits the rate against the pressure. The file is a subset (date, mean
pressure, rate with its error, coverage) of the daily aggregates already published with the Cascade build in this
repository, included at its operator's request. Because it ships the operator's data, the release was held for the
operator's review of that data before anything was pushed (architecture 10).

**The counter is not a muon telescope.** It is a 14 mm cube of CsI(Tl) (2.744 cm^3) in a lead castle whose overflow
channel counts any deposit above about 2.78 MeV: muons and other particles alike. The size is confirmed: the observatory's
operator confirmed it from the firmware, which names its dose-rate table `CsI_14x14x14` (section 3.7 of the observatory's
firmware record, RHACO-ANL-20260510-002). The observatory's own notes
([`../Cascade/docs/rhaco_findings.md`](../Cascade/docs/rhaco_findings.md)) infer, by two routes that disagree, that a
substantial share is not muons (at least a third, possibly two thirds); this README does not verify that. The Sky page
puts numbers beside it:

| Quantity | Value |
|---|---|
| Measured overflow rate, 180 days after the first settling week | 0.0698 +- 0.0001 counts/s |
| Muons alone through the 14 mm cube, the game's sky, a 2.78 MeV threshold (seeded Monte Carlo, 120,000 tracks) | 0.0407 +- 0.0001 counts/s (0.0338 to 0.0470 over the one-at-a-time variations tried) |
| Ratio, predicted over measured | 0.58 (0.48 to 0.67); the measured rate is 1.7 times the prediction (1.5 times the highest variation) |
| What the observatory's earlier notes and the Cascade build assumed: a 1 cm cube (1 cm^3), the same model | 0.0178 counts/s, ratio 0.26; not the crystal |
| The Cascade build's own independent muon estimate, made for a 1 cm cube | 0.0245 +- 0.0007 counts/s: 35 % of the measured rate; not comparable with the 14 mm number |

The variations are the cube's orientation (minus 0.1 % for either turn), the energy loss per centimeter (minus 9 % and
plus 6 % for minus and plus 20 %), sea level instead of the site's altitude (minus 17 %) and muons down to 0.3 GeV/c (plus
16 %); they span 0.0338 to 0.0470 counts/s, minus 17 % to plus 16 % of the baseline, and are sensitivities and not an
uncertainty, which is not quantified. The lead walls (30 mm; lid 40 mm) cost about 38 MeV (wall) or 51 MeV (lid) of a
1 GeV/c muon's 900 MeV at normal incidence, and at most about 88 MeV along the body diagonal of a cubic castle (an upper
bound; the castle's shape is unknown), so they are taken to stop none of the muons counted. The lead is modelled by its
thickness alone, so none of this depends on the crystal's size.

**What the new numbers support.** With the confirmed crystal, the measured rate is about 1.7 times the muon-only
estimate: taken at face value, muons alone supply about 58 % of the counts and something else about 42 %, a substantial
share but smaller than the 74 % that the earlier 1 cm assumption implied. That is conditional on this model, and no total
uncertainty is claimed for it. What the estimate leaves out and does not model: other cosmic-ray secondaries (the
observatory's notes list neutrons captured in the lead, which give gamma rays above the threshold), local radioactivity,
pulses that pile up, the castle's graded-Z walls (only a thickness of lead is modelled), neutron capture, and, for the
muons themselves, fluctuations of the deposit, slow muons and secondaries made in the lead. This README does not say how
much of the channel each of these supplies.

**The Cascade comparison.** The Cascade build's 0.0245 counts/s used a 1 cm cube, which the crystal is not, so it cannot
be set against the 14 mm number. On the same 1 cm cube the two skies give 0.0245 (Cascade) and 0.0178 (this build's
history row), 73 %: two separate models, partly different because the game's sky has no muons below 1 GeV/c. Cascade's
estimate was not redone for the 14 mm crystal, and its folder was not edited. The crystal size was earlier treated as
unresolved, with a request that the operator confirm it; that request is closed.

**How the measured barometric slope compares.** The Sky page fits the daily rate against the daily pressure the way the
observatory does (weights from counting statistics, days after settling with at least 90 % coverage):

| Estimate of the change per hPa of station pressure | % per hPa |
|---|---|
| The counter's rate, this page's reproduction (179 days; chi^2 per degree of freedom 1.26, error scaled by its square root) | -0.360 +- 0.031 |
| The same with five days of fewer than 1200 pressure samples left out (174 days), and the observatory's published fit (174 days) | -0.3634 +- 0.0315; -0.363 +- 0.032 |
| The game's model: the incident muon intensity above 1 GeV/c from the whole upper sky at 1539 m (no error attached) | -0.122 |
| The observatory's own muon-only simulation: the rate of the shielded crystal (an estimate; the error is its Monte Carlo error) | -0.188 +- 0.006 |

The two model slopes are different observables (the game's is the incident intensity; the observatory's is a shielded
crystal's rate with its directional area, a chord threshold and a lead cut), differing by a factor of 1.5. The counter's
slope is steeper than both (by 0.24 and 0.17 % per hPa; no significance is attached). That is consistent with a channel
that also counts things that are not muons, and it is not a measurement of the muon barometric coefficient. The fit
treats days as independent, but the standardized residuals of consecutive days correlate by +0.36, which generally makes
the true error larger. It reproduces the observatory's fit with a different selection and has not been reviewed by the
observatory.

In the game the weather matters most where there is little rock. Level 5 sits at the mine's drift with the barometer
correction off: on the level's own seed the pressure alone makes the picture lean by about 0.5 % over the first six days
(35 sigma over all bins, smoothed bins up to 10 sigma), a large fake signal with nothing hidden; switched on, nothing.

## How it was checked

At the time of writing (the counts of tests, checks and runs below move as the build does), `npm run check` runs the
typecheck, the lint, the plan-ownership check (12 plans) and then 1,430 tests in 72 files, in about two minutes. Tests
run in Node, in double precision, with a fake browser for the interface and fake engines where a test needs to hold a
call open or refuse it.

| Area | Test files | What they cover |
|---|---|---|
| physics, geometry | 5 | the sky and the range table against published numbers, the flux table against direct integrals, Poisson draws, ray opacity against hand calculations |
| analysis, engine | 8 | an injected void is recovered and nothing hidden gives nothing, counts independent of how days are split, the weather on and off, the worker |
| sites | 6 | every level and the daily hunt solved by a scripted analyst, the words against the data (every sentence that names a direction is checked), the live number against a hill-climb |
| game, ui | 22 | judging and stars, the store with a fake engine, saving, resume, share links, every screen rendered desktop and phone, the time machine |
| app, audio | 7 | the router with a fake browser, the engine fallback, the sound graph against a fake audio context |
| render | 5 | the quality governor (a borderline machine for ten minutes, a 30 Hz display), the framebuffer probe, pad picking, the claim drag |
| tour, challenge | 10 | the tour's script and its numbers, the link format with hostile input, the level a challenge plays as |
| pages | 5 | the validation checks, the crystal estimate, the sigma examples |

Physics tests assert a number from the literature and say where it is from: the vertical intensity above 1 GeV/c within
2 % of 70.2 m^-2 s^-1 sr^-1 (the rounded value of the design calculation; the PDG review gives about 70 and notes that
newer measurements favor a normalization lower by 10 to 15 %; the model gives 70.16), the Reyna spectrum within 30 % of
the Hebbeker and Timmermans values at 10, 100 and 1000 GeV/c, the range table exact at its nodes, the flux through a
horizontal square meter between 100 and 200 m^-2 s^-1 (118.2), and the 2017 pyramid count to within a factor of 2. Several
interface tests were checked by mutation: breaking detector-day accounting, cancel handling, the stale-answer guard or
the wrong-claim cap each fails a test.

**The validation page** computes 21 rows live in your browser, with the same code the game runs, each with a band (a
descriptive threshold used by the page, not a statistical test). On the build machine, 14 rows compare with published
values, benchmarks or an independent estimate: 7 agree, 5 come out at the same order of magnitude (a comparison that can
only claim a factor of 2), and 2 differ. Five are implementation checks (four lookups in the PDG range table the model
was built from, and one recomputation of Hebbeker and Timmermans' own altitude formula): they pass, which shows the code
does what it says and is not evidence about the muons. Two are reference-free. The main rows:

| Row | Published | Ours | Verdict |
|---|---|---|---|
| Vertical intensity above 1 GeV/c, sea level (m^-2 s^-1 sr^-1) | about 70 (PDG 2016; recent measurements favor 10 to 15 % lower) | 70.16 | agrees (5 % band) |
| Flux through a horizontal square meter (m^-2 s^-1) | 110, a derived benchmark: pi/2 x 70 | 118.2 | agrees (ratio 1.07, 10 % band) |
| The same against the rule of thumb of 1 per cm^2 per minute (no momentum cut given) | about 167 | 118.2 | **differs** (0.71): the rule has no stated 1 GeV/c cut |
| Spectrum at 10, 100, 1000 GeV/c (m^-2 sr^-1 s^-1 (GeV/c)^-1) | 1.19 +- 0.08; 2.59e-3 +- 0.19e-3; 1.52e-6 +- 0.26e-6 | 1.27; 2.95e-3; 1.91e-6 | agrees within 2 of their quoted errors (+1.0, +1.9, +1.5); all three lie above the compilation |
| Angular exponent n in cos^n at 3 GeV/c | 2 | 1.91 | agrees |
| Altitude factor at 1000 m for 10 GeV/c, straight up | 1.08 | 1.084 | implementation check |
| The same factor for every muon above 1 GeV/c | not published | 1.139 | reference-free (an extrapolation) |
| Range at 1, 10, 100, 1000 GeV (g/cm^2) | 553.4; 4920; 40840; 245300 | identical | implementation checks |
| Omitted nodes of the range table predicted from their neighbors | the PDG node itself | worst -0.42 % at 0.2 GeV | agrees; says nothing about between supplied nodes |
| Barometric slope at 1539 m (% per hPa): the game's incident intensity against the observatory's shielded-crystal simulation | -0.188 +- 0.006 | -0.122 | **differs** (0.65); different observables |
| 2017 pyramid, plain model, cone of tan 1.3 from the film's normal (the scan's acceptance read literally) | 4.4 million selected coincident tracks | 5.81 million | same order of magnitude (1.32) |
| Sensitivity cases: a square cut of 1.3; a cone of 1.0, the histogram cut; the game's pyramid with its rooms | 4.4 million | 6.23; 4.54; 6.79 million | same order of magnitude (1.41; 1.03; 1.54) |
| Share of muons reaching the film | about 1 % (no film-specific denominator) | 1.51 % | same order of magnitude (1.5) |

**The 2017 pyramid.** Morishima et al. (arXiv:1711.01576) recorded 4.4 million muon tracks in 98 days on nuclear emulsion
films of 0.45 m^2 at a niche beside the Queen's Chamber. The paper gives the scan acceptance as about |tan theta| <= 1.3,
a cone, so that is the primary row; the 4.4 million are "selected coincident tracks" from "a subset of the full data
set", and the count inside the tighter histogram cut of 1.0 is not given. All variants land between 1.03 and 1.54 times
4.4 million, so the page says "same order of magnitude" and nothing more, and lists why a count need not match: an
unknown subset; no detection efficiency in the model; a plain 230 m by 139 m pyramid with the film on the middle line 21
m up, not the real niche (the modeled rooms and passages add about 15 %); a spectrum 14 % above the Hebbeker and
Timmermans fit at 100 GeV/c and 25 % at 1 TeV/c; and no scattering, straggling, decay or background. It tests order of
magnitude and is not a calibration, so the 3 to 54 % is not a measure of the model's error.

**Two live experiments** on the validation page, through the engine in background workers (about 20 s for both; buttons
run more seeds). They are seeded, so the figures repeat:

| Hidden ball of air, radius 5 m, in a limestone pyramid with two known rooms; 2 m telescopes looking up, 60 days each | Emptier spot offered | Median distance from the true center (spot runs only) | Worst |
|---|---|---|---|
| 1 viewpoint | 0 of 10 runs: no spot; the bright voxels project over about 61 m of the line of sight to the ball | none | none |
| 2 viewpoints (sight lines cross a median 0.8 m from the center) | 10 of 10 | 2.3 m | 2.7 m |
| 3 viewpoints | 10 of 10 | 1.9 m | 2.3 m |

Ten recoveries out of ten have a nominal 95 % Wilson lower bound of about 72 %. **Nothing hidden**, 3 telescopes, 60 days,
60 seeds: a radiograph blip (a region of either sign with a score of 4 or more, in any of the three 1,600-bin
radiographs) in 14 runs (23 %; Wilson interval 14 to 35 %, nominal), a 3D spot in none (exact one-sided 95 % upper bound
1 - 0.05^(1/60) = 4.87 %), and the largest smoothed score in any bin 4.70. Chance blips at 4 are therefore normal, and
the 3D rule is built not to call them rooms. This is a big void (10 m across) in a model whose rock is known exactly: it
shows the method can work and not how well a real survey would.

**Solvability.** Every level and the daily hunt is solved by a scripted analyst (`tests/sites/analyst.ts`) that uses only
what the game shows (images, sight lines, the test number, the 3D spot), looks after 1, 2, 4, 8 days and acts when its
answer stops moving, and reads the secrets only to score. Counts depend on a telescope's name, so each level is solved
under every naming a player can get (A then B, B then A, a lone A or B; the daily under every pair of A, B, C and all
three) and on four seeds. Every naming must be right on every seed, the level's own seed within par, and at least two
seeds within par; par must be 1.3 to 2 times what the analyst needs on the real seed under the slowest naming. The daily
hunt was solved on ten dates a week apart: all ten within par for telescopes A and B, 8 to 10 for the other pairs (plan
T03). On level 5 with the barometer on, the best number in 60 hill-climbs was 2.9 sigma (11.3 with it off).

**The smoke test** (`npm run smoke`) drives the production build, served from `/muon-hunt/` as GitHub Pages serves it, in
headless Chromium on the GPU, one line a check. It boots with no page error, console error, failed request or request
outside the folder, on a non-software renderer. It plays level 1 as a visitor does (campaign, the pad ring, a week of
counting, the Excess picture's strongest region within 8 degrees of the room, the 3D picture a streak along the line to
the room, the marker, the dig) to a right answer with at least two stars and the stone opened; level 3 with two telescopes
to a spot near the chamber; the tour; a share link restored in a fresh browser; a challenge link made, opened in a fresh
browser, missed, retried and solved, with nothing saved, and tampered links turned away; the cold start; Back, deep links,
reloads and the daily hunt on the local date; sound; both pages; a missing WebGL2, a scene that will not start and a
blocked worker; and a phone-sized touch viewport with no sideways overflow. Its last run, on the release build, passed 171 checks
in about two minutes (a limit of 180 s is part of the test) with none failing.

**Cross-browser** (`node scripts/xbrowser.mjs`, plan T09). The production build was played in Chromium 156 (the control),
Firefox 157.0 and WebKit 27.2 (Playwright's build for Windows): 90, 90 and 88 checks passed, covering level 1 from the
title to the result (Save picture as a real download included), the camera, the tour, the lab and a share link in a fresh
context, routes, both pages, a phone-sized window by touch, and every failure path above. Screenshots of Firefox and WebKit
differ from Chromium's by a mean of 0.4 to 1.4 and 0.4 to 2.8 (of 255) on a coarse block average. Firefox is slower to
start (ready in 2.2 s against 1.2 s). That WebKit build has no Web Audio at all (the game goes on silently), shows a
canvas blank after its buffer is resized (reproduced with a 20-line page of its own, so not this game; the run holds it
at `?quality=high`) and paces frames at 25 to 29 ms. The run led to a few compatibility changes (Safari's trackpad pinch
events; iOS rules for 16 px text fields, double-tap zoom and selecting the share link); those follow known iOS behavior
and were not tried on an iPhone.

**Accessibility** (`node scripts/axe.mjs`, plan T05). axe-core 4.14.1 (a development dependency, never shipped) audits
every screen and state a visitor reaches (the title, both chapters, every step of a level, the result cards, the tour, the
lab and the challenge maker, a friend's challenge, the page with no WebGL2, both pages) at 1920 x 1080, 1366 x 768 and
390 x 844 by touch. Before the pass it found 766 nodes in violation in 157 runs (0 critical, 32 serious, 734 moderate; 691
were content outside any landmark and 30 the tour's 8 px dots); after the fixes, 0 in 155 runs. Because axe cannot see
through the 3D canvas, the script also measures contrast itself, line by line against the worst pixel behind the text
(last full run: 12,550 lines on 396 screens, worst body text 4.55:1, worst large text 5.34:1), and checks Tab order, a
focus ring of 3:1 or more, no keyboard trap, Escape, page titles, `prefers-reduced-motion`, `prefers-contrast: more`,
forced colors and a window zoomed to 200 % (118 further checks, all passing). The panels are 0.90 to 0.97 opaque, so no
scene behind them can take their text under 4.5:1 (arithmetic); the title's text, which has no panel, was measured at
three frames per window size and not at every camera position.

**Performance** was measured per change on one desktop GPU (an RTX 4070 SUPER in Chromium on Direct3D 11), against the
real scene, with the GPU waited on after each of 60 frames: about 3 ms a frame at 1920 x 1080 (3.35 ms in one sweep, 2.6
ms in a later comparison), 4.1 ms at 2560 x 1440, 2.1 ms on the low setting. The first visit on a fresh browser profile,
with an empty shader cache, has the scene ready in about 0.9 to 1.0 s (medians of five launches: 932, 939 and 959 ms in
three rounds), down from 3,668 ms by compiling the shader programs together, reading noise from a texture, baking the
dunes in two small passes and sharing one stone program; warm it is about 150 ms. The governor was measured on a software
renderer (SwiftShader, a CPU stand-in for a machine with no usable GPU):

| Software renderer, frame cost | Before the governor | After (it settles at level 5 about 9 s after load) |
|---|---|---|
| 1920 x 1080 | 1,339 ms on the title (0.7 to 0.9 frames a second) | 96 to 116 ms (8 to 10 a second) |
| 1366 x 768 | 756 to 816 ms | 63 to 89 ms |
| phone size, low build | 91 to 101 ms | 33 to 43 ms |

With real clicks at 1080p on that renderer, the campaign opened in 245 ms (it was 2.2 s), level 1 in 264 ms (4.0 s), and
a week of counting took 2.1 s (10.2 s). The price is a softer picture at the lowest levels (plain sand, stair-stepped
lines, blurred pad name tags); the top level is unchanged to the eye. These are costs on one GPU and one software
renderer and not times a phone would take.

**The build.** `npm run build` writes 14 files, 1,235,107 bytes in all: the game's script is 915 kB (264 kB gzipped,
mostly three.js), its styles 57 kB (13 kB gzipped), the worker 43 kB (13.5 kB gzipped), the Validation and Sky pages 14
and 52 kB of script. There is no separate image, font or sound file.

**Four independent Codex reviews** read the code and found real faults, each fixed with a regression test (confirmed
findings as counted by the reviews):

| Review | Confirmed | Examples |
|---|---|---|
| Science core (physics, geometry, analysis, engine) | 20 numbered fixes | the 3D picture was rebuilt (rows weighted by how much a count can change, a whole-box ray walk, an evidence gate, a spot only when two telescopes agree); the weather in the likelihood, rays lying in a face of a solid, duplicate telescopes, Poisson tails |
| Game, app and tour | 15 | a marker exactly on a limit counted as a miss by a rounding error; a lab edit during a dig made the old dig judge the new target; a second browser tab overwrote a better save; the engine fallback became a state machine; history entries carry their own path |
| Evidence pages (validation and Sky) | 21, plus 2 suspected | "sigma" is a likelihood score and not a calibrated significance; the 2017 count is "same order of magnitude" with the cone as the literal acceptance; the pressure slopes are different observables; the crystal size was treated as unresolved until the operator confirmed it (14 mm) |
| Scene, audio, challenge, interface | 13 | a device with no half-float framebuffer, graphics context restore, a claim drag that could jump; with the third QA pass, the time machine's memory kept per telescope, unsolvable and decoy challenges, a muted wind cleaned up |

**Four visitor-QA passes** by agents playing as first-time visitors in the production build, at desktop and phone sizes
(campaign play; the lab, phone, keyboard and robustness; chapter 2 and the new instruments; a final regression pass).
Each found real defects, all fixed. Among them: the live number led a tester 7.5 m off on level 4 (the level now keeps it
for the result); a hint on level 6 sent visitors to the two ends of the tunnel, which share no rock; the daily hunt said
"2026-12-06" at 21:44 Pacific on 5 December because its date was UTC (it is now the visitor's local date); on level 10 the
patch labels merged the three rooms' lobes and showed a chance patch (the rooms were moved apart); level 11's last hint
gave the wrong compass direction (a test now checks every such sentence against the data); a result card said "counts
say no" beside a right find; and a run of laptop-width layout problems, unnamed sliders and missing focus traps.

**Not verified.**

- **No real phone or tablet.** The phone layout, the lower quality setting and touch were checked in emulated viewports
  (390 x 844, 360 x 640, 844 x 390) with touch events, on a desktop GPU. Frame cost on a phone's GPU is unknown.
- **No real Safari, one GPU.** Chromium, Firefox and Playwright's Windows WebKit were run, all on one RTX 4070 SUPER. Not
  Safari on macOS or iOS (Metal, its audio rules, toolbars, touch details), not Firefox on another GPU or system. The
  software renderer is a stand-in for a weak machine, not a measurement of one.
- **Nobody listened to the sound.** Each sound was rendered offline through the real graph and checked for NaN and level
  (no sample above 0.48 of full scale), and the tick rate is capped at 15 a second, but how it sounds is untested.
- **No screen reader** was run. Names, roles, order and live regions are checked by axe and by reading the page; forced
  colors and more contrast are Chromium's emulation. Not tested: 400 % zoom, text spacing, and an alternative to dragging
  the marker in the 3D view other than its sliders.
- The physics is checked against a few published numbers and its own invariants (an injected void is recovered, nothing
  hidden is not invented), not against a full muon simulation or data from a real survey. The positions of the pyramid's
  chambers and passages were written from memory of published plans, rounded, and not checked against a source in this
  build. The observatory counter's crystal is a 14 mm cube, confirmed by its operator (above); the earlier Cascade estimate assumed 1 cm.

## Limits and what is not modelled

Muon Hunt is a teaching model of muography and not a survey tool.

- **The sites are simplified and invented.** The pyramid is a plain 230 m by 139 m limestone pyramid with its main known
  chambers and passages placed to within a few meters; the granite lining, roofs, shafts, the passages and chamber below
  ground and the stepped surface are left out. The test block, cone, mine and vault are made up, and so is every hidden
  room.
- **Straight lines only.** No multiple scattering (real muons are deflected, which blurs a radiograph most for slow muons
  behind thick rock), no range straggling (the mean range is a sharp cut), no muon decay in rock, no secondaries or
  electromagnetic background (every count is a muon), no detector efficiency, dead time, noise, alignment error or
  angular resolution beyond the bin size.
- **A fixed sky.** No geomagnetic or solar effects, no latitude, no atmospheric temperature effect, a flat ground, and
  pressure treated as an altitude change with one assumed scale height. Reyna's fit and the altitude law are used outside
  the ranges they are stated for (above).
- **One composition.** The standard-rock range table is used for every material from limestone to lead.
- **The 3D picture is blurred**, its densities are smaller than the truth, and its score of 5 is a likelihood score
  reached after a search (none in 60 empty runs, an exact 95 % upper bound of 4.87 %). It is drawn without a depth test,
  so it does not hide behind a nearer dune.
- **Illustrations.** The falling muon streaks are drawn to be seen and are not the counts. Telescopes are drawn larger
  than their true size when the camera is far. The camp beside the site is scenery for scale.
- **How a claim is judged.** A claim is judged by where its marker sits (and whether its kind, empty or dense, is right);
  the marker's radius is a drawing aid and is not scored, so a very large ball on the right spot still counts. The last
  hints of a level give coordinates and cost no stars. Each telescope's picture labels at most its three strongest
  patches, so a lab with five hidden rooms shows five patches but labels three. A resumed run comes back with its
  telescopes, days and spend, not with which radiograph tab or plate width was selected.
- **Not a lock.** The hidden rooms are in the page's code and a challenge's answer is in its link; the game assumes honest
  play.
- **Known and not fixed.** The tour's own telescopes and counts are saved like any run, so a Forward to level 1 after
  skipping the tour can bring back what the tour counted (ending the tour starts level 1 fresh). After a barometer
  switch, a rebuilt time machine holds pictures of earlier days under the setting the run ends with. A browser too old to
  parse the script would not start the game and would show the loading screen only (inferred, not tested).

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
node scripts/axe.mjs                  # the accessibility audit of the built site
node scripts/xbrowser.mjs --dist=dist # Chromium, Firefox and WebKit (npx playwright install firefox webkit first)
```

Add `?quality=high`, `?quality=low` or `?quality=auto` to the address to pin or free the picture quality.
`scripts/shot.mjs` takes named screenshots of the built game and `scripts/clip.mjs` records the lead clip (it needs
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
src/render/       the three.js scene and its frame-time governor            (T04)
src/game/ src/ui/ store, judging, saving, resume, sharing, the lab; the interface (T05)
src/audio/        synthesized sound                                         (T06)
src/app/          boot, wiring, router, fallback pages                      (T07)
src/pages/        the validation and Sky pages                              (T08)
src/tour/         the guided tour                                           (T10)
src/challenge/    challenge links and the level a challenge plays as        (T11)
scripts/          check-task, serve, smoke, xbrowser, axe, shot, clip, drive (T00, T05, T09)
tests/ dev/       unit tests by module; a dev page for the scene
```

Modules depend on `contracts` and, downward, in that order. `render`, `ui` and `audio` import neither physics nor each
other: they meet in `app`, through the `game` store. Pure layers (`physics`, `geometry`, `analysis`, `sites`, `data`) use
no DOM, no `Math.random` and no clock, so every number is reproducible from a seed.

[`architecture.md`](architecture.md) is the design (`architecture N` means its section N). The work was split into the
plans in [`plans/`](plans/), one file per task, each owning its own paths so that no path belongs to two plans (that is
what `npm run plans:check` enforces). Each plan records its progress, what it measured and every decision with its
reason: the numbers in this README come from there and from commands run for it. `src/contracts/` is frozen. The
repository's rules (change ids, a gate before every push) are in [docs/GOVERNANCE.md](../docs/GOVERNANCE.md), and every
change is listed in [docs/changes/LEDGER.md](../docs/changes/LEDGER.md).

## Credits and license

The code is under the repository's MIT license ([LICENSE](../LICENSE)). The build ships no image, font, sound file or
third-party asset: its pictures are drawn in shaders and on canvases and its sounds are synthesized. It ships three
libraries (three.js 0.187.0, Preact 11.2.0 and @preact/signals 2.11.4, all MIT) and two kinds of data, each as cited
facts or published numbers, which are not covered by the MIT license; see the repository's
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md). The development tools (Vite, Vitest, TypeScript, ESLint, Playwright,
axe-core) are not shipped.

- **The muon range table** (`src/data/range-table.ts`) is the Particle Data Group's table of muon stopping power and range
  in standard rock, taken unchanged: D. E. Groom, N. V. Mokhov and S. I. Striganov, Atomic Data and Nuclear Data Tables 78
  (2001) 183, doi:10.1006/adnd.2001.0861; https://pdg.lbl.gov/AtomicNuclearProperties/.
- **The station pressure and counter record** (`src/data/weather.json`) is a subset of the daily aggregates of the **RHACO
  citizen observatory**, northern Nevada, published with the Cascade build in this repository
  ([`../Cascade/docs/rhaco_snapshot.md`](../Cascade/docs/rhaco_snapshot.md)) and included at its operator's request.
  Credit: RHACO citizen observatory. The counter is a 14 mm cube (2.744 cm^3) of CsI(Tl), a size its operator confirmed, and its rate
  is not a muon count.

Sources of the physics:

- D. Reyna, "A Simple Parameterization of the Cosmic-Ray Muon Momentum Spectra at the Surface as a Function of Zenith
  Angle", arXiv:hep-ph/0604145 (2006). The sky.
- T. Hebbeker and C. Timmermans, "A Compilation of High Energy Atmospheric Muon Data at Sea Level", Astroparticle Physics
  18 (2002) 107, arXiv:hep-ph/0102042, doi:10.1016/S0927-6505(01)00180-3. The spectrum points and the altitude law.
- L. N. Bogdanova, M. G. Gavrilov, V. N. Kornoukhov and A. S. Starostin, "Cosmic muon flux at shallow depths
  underground", Physics of Atomic Nuclei 69 (2006) 1293, arXiv:nucl-ex/0601019, doi:10.1134/S1063778806080047. The
  vertical intensity of about 70 m^-2 s^-1 sr^-1 above 1 GeV and the cos^2 law, as the validation page uses them.
- K. Morishima et al., "Discovery of a big void in Khufu's Pyramid by observation of cosmic-ray muons", Nature 552, 386
  (2017), arXiv:1711.01576, doi:10.1038/nature24647. The 4.4 million tracks, the 98 days, the 0.45 m^2, the acceptance and
  the 1 % that reach the detector; level 2 echoes its void.
- S. Procureur et al., "Precise characterization of a corridor-shaped structure in Khufu's Pyramid by observation of
  cosmic-ray muons", Nature Communications 14, 1144 (2023), doi:10.1038/s41467-023-36351-0. Level 4 echoes its corridor,
  about 9 m long and 2 m by 2 m.
- Particle Data Group, Review of Particle Physics, Chin. Phys. C 40, 100001 (2016), section 29.3.1 (cosmic rays at the
  surface, muons): the 70, the one per cm^2 per minute and the cos^2 figures the validation page quotes.
- The Particle Data Group's Atomic and Nuclear Properties of Materials pages (2024): the minimum-ionization losses of CsI
  (1.243 MeV cm^2/g, 4.510 g/cm^3), lead and standard rock used in the Sky page's crystal estimate.

The Sky page's short history of muography lists eight dated steps, each with its source.

## How it was built

Claude Sonnet 5.5 in Claude Code designed it ([`architecture.md`](architecture.md), the frozen contracts, one plan per
task and the pinned toolchain) and directed the build. Subagents on the same model built the plans in one shared working
tree, each writing only inside the paths its plan owns, and played the four visitor-QA passes, with an orchestrating
session that routed defects between plans, recorded contract questions and committed. Codex ran the four independent
reviews. What each of those changed is in the plans and the ledger, which record the changes and their reasons and not
which agent wrote which line.

## Build cost

What the build took, from Claude Code's own records of the session: its usage meter, and the transcripts of the main
session and of every subagent, summed by [`tools/build-cost.mjs`](../tools/build-cost.mjs). The run started on
5 December 2026 at 18:10 Pacific. These figures stop on 6 December at 07:05 Pacific, when this section was written; the
release commit, the gate, the tag and the closing report came after it and are not counted.

| | |
|---|---|
| Elapsed, wall clock | 12 h 55 min |
| Model time, summed over all agents (many ran in parallel; each agent's first to last response) | 55 h 17 min |
| Model | Claude Sonnet 5.5 (`claude-sonnet-5-5`) for the main session and for every subagent. No model reached a limit of its own during the run |
| API responses | 4,456 |
| Output tokens | 6,373,505 |
| Input tokens: uncached / written to cache / read from cache | 9,140 / 27,264,952 / 1,783,348,913 |
| Cost at API prices, as metered by Claude Code | $315.61, |
| The account's weekly meter (all models) during the run | from 81% to 96% |
| Allowance given | all of what was left of the week: 19 points, less about two points held back for the release |

How to read these:

- **The dollar figure is an estimate, not a bill.** The run was on a subscription; $315.61, is what Claude Code's meter
  says the same calls would cost at API prices.
- **The weekly meter is the account's**, not the build's alone, so it is an upper bound on what this build used: the run
  began at 81% after an earlier build of the same week, and another session could have added to it.
- **Almost all input is cache reads.** Every API call re-reads its agent's conversation so far, so 4,456 calls read
  1.8 billion tokens from cache while writing 27 million new ones. A fresh subagent with a small context costs far less
  per call than a long-lived one; later units were given to fresh agents for that reason.
- **Not counted:** the five independent Codex reviews (Codex runs on its own account and meter; each was started by a
  small wrapper agent whose own rows are in the table), the machine's own work (the GPU, the test, smoke, axe and
  cross-browser runs, the browsers, ffmpeg), and the GitHub Actions run that deploys the site.
- **Why it stopped at 96% and not at the 98% the allowance allowed.** After the fifth Codex review and the final visitor
  pass reported nothing worse than minor items and their fixes had been checked, what was left was either a check no agent
  here can do (a real phone, real Safari or Firefox on other hardware, a real screen reader, listening to the sound) or a
  change to the core hours before release that risked more than it would add. The last two points were the release reserve.

The same hours by commit time (Pacific): the design at 18:33, the science core at 19:05, the game, scene, levels and
pages by 19:44, the whole app wired by 19:52 (the first version), the rebuilt 3D picture after the first Codex review at
20:41, the guided tour at 21:20, the smoke test at 21:40, the cold start cut to 0.9 s at 22:54, chapter 2 at 23:04,
challenges and the second review's fixes at 23:15, the time machine at 00:13, adaptive quality and the cross-browser
pass by 02:03, resume after reload at 02:46, the accessibility pass at 03:38 and the fifth review's fixes by 06:42.
42 commits in all before the release commit.

<details>
<summary>Per agent: 28 rows (the main session and 27 subagents)</summary>

| Agent | Model | API responses | Input (uncached) | Output | Cache writes | Cache reads | Span |
|---|---|---:|---:|---:|---:|---:|---:|
| Main session | `claude-sonnet-5-5` | 292 | 702 | 320,073 | 1,138,205 | 155,788,353 | 775 min |
| Subagent: visitor QA 5, release build | `claude-sonnet-5-5` | 190 | 382 | 180,816 | 432,577 | 49,937,105 | 74 min |
| Subagent: accessibility audit with axe | `claude-sonnet-5-5` | 243 | 490 | 245,610 | 600,604 | 108,489,804 | 80 min |
| Subagent: final polish round | `claude-sonnet-5-5` | 126 | 256 | 121,180 | 344,414 | 32,709,449 | 45 min |
| Subagent: resume a run after reload | `claude-sonnet-5-5` | 77 | 154 | 145,159 | 318,878 | 18,818,459 | 27 min |
| Subagent: validation and Sky pages | `claude-sonnet-5-5` | 319 | 652 | 529,371 | 2,985,871 | 161,534,871 | 293 min |
| Subagent: 3D scene and sound | `claude-sonnet-5-5` | 321 | 648 | 618,151 | 4,493,938 | 150,741,294 | 326 min |
| Subagent: physics and engine | `claude-sonnet-5-5` | 136 | 280 | 434,018 | 1,326,686 | 56,407,816 | 122 min |
| Subagent: visitor QA 4, regression | `claude-sonnet-5-5` | 322 | 646 | 178,934 | 1,559,843 | 111,942,662 | 45 min |
| Subagent: app shell and smoke test | `claude-sonnet-5-5` | 299 | 612 | 427,903 | 2,467,354 | 145,133,974 | 254 min |
| Subagent: fix resume and focus review items | `claude-sonnet-5-5` | 142 | 288 | 253,985 | 550,509 | 57,160,376 | 58 min |
| Subagent: Read RadiaCode 110 crystal spec | `claude-sonnet-5-5` | 3 | 6 | 1,611 | 15,513 | 19,303 | 0 min |
| Subagent: refresh the README | `claude-sonnet-5-5` | 80 | 160 | 120,937 | 364,600 | 18,203,766 | 17 min |
| Subagent: Codex review of game, app and tour code | `claude-sonnet-5-5` | 4 | 10 | 8,991 | 45,763 | 86,210 | 8 min |
| Subagent: visitor QA 3, new features | `claude-sonnet-5-5` | 156 | 312 | 125,551 | 310,553 | 28,567,016 | 35 min |
| Subagent: visitor QA, campaign play | `claude-sonnet-5-5` | 244 | 488 | 159,843 | 513,392 | 74,413,218 | 30 min |
| Subagent: adaptive quality and weak GPUs | `claude-sonnet-5-5` | 135 | 276 | 231,967 | 491,801 | 47,610,620 | 71 min |
| Subagent: Codex review of the evidence pages | `claude-sonnet-5-5` | 5 | 12 | 13,893 | 44,547 | 121,151 | 9 min |
| Subagent: Codex review of the muon physics core | `claude-sonnet-5-5` | 7 | 16 | 10,618 | 47,772 | 192,860 | 13 min |
| Subagent: fix governor and scene review items | `claude-sonnet-5-5` | 60 | 120 | 108,665 | 255,320 | 11,945,989 | 24 min |
| Subagent: sites and levels | `claude-sonnet-5-5` | 221 | 456 | 552,270 | 2,956,676 | 109,970,371 | 412 min |
| Subagent: Firefox and WebKit pass | `claude-sonnet-5-5` | 103 | 206 | 118,045 | 338,613 | 23,879,301 | 34 min |
| Subagent: game state and UI | `claude-sonnet-5-5` | 547 | 1,112 | 947,690 | 4,228,179 | 288,045,912 | 405 min |
| Subagent: visitor QA, lab and phone | `claude-sonnet-5-5` | 150 | 300 | 144,225 | 374,124 | 39,002,732 | 44 min |
| Subagent: Codex review of scene, audio, challenge, UI | `claude-sonnet-5-5` | 9 | 18 | 11,571 | 43,250 | 263,834 | 11 min |
| Subagent: Codex review of resume, governor, fallbacks | `claude-sonnet-5-5` | 7 | 14 | 10,892 | 41,549 | 187,554 | 8 min |
| Subagent: draft the README | `claude-sonnet-5-5` | 86 | 176 | 95,337 | 387,711 | 21,769,868 | 20 min |
| Subagent: guided tour | `claude-sonnet-5-5` | 172 | 348 | 256,199 | 586,710 | 70,405,045 | 77 min |

</details>
