# Muon Hunt: architecture

Design written by Claude Sonnet 5.5, which designs and directs this build.
Slug `muon-hunt`, folder `MuonHunt/`. Section numbers are cited as "architecture 3" and so on.

## 1. What it is

Cosmic-ray muons rain down on everything. Rock absorbs some of them, and the more rock in a
direction, the fewer get through. Put a detector that records the direction of each muon below or
beside a structure, wait, and the picture that builds up is a radiograph: directions with more
muons than a solid structure would give point at a cavity; directions with fewer point at something
dense. This is muography, and it found a large void in Khufu's Pyramid in 2017.

Muon Hunt is a browser game and laboratory built on it. The visitor:

1. picks a site, shown as a lit 3D cutaway at dusk;
2. places muon telescopes on allowed spots and lets them count, watching the radiograph form out of
   noise day by day;
3. reads it, adds a second viewpoint to triangulate, and watches a 3D reconstruction sharpen;
4. stakes a claim ("there is a chamber here, this big") and digs to find out.

A campaign teaches the method one idea at a time; a lab lets the visitor hide their own rooms and
try to find them; a daily hunt gives everyone the same random chamber; a validation page checks the
physics against published numbers; a Sky page shows the model sky and a real station's weather.

What it is not: a survey tool. The sites are simplified models with approximate geometry, and the
hidden rooms of the game are invented except where a level says which real discovery inspired it.

## 2. The visitor's experience

Desktop first (mouse, large screen); the phone layout must work by touch.

- **Title**: the pyramid at dusk with muons falling, and Campaign, Lab, Daily hunt, Tour, Sky,
  Validation.
- **Level screen**: full-window 3D scene.
  - Left, the **field book**: briefing, goal, hints revealed one at a time, the detector tray
    (add, move between pads, size, facing, remove), the exposure controls (1 day, 1 week, 1 month,
    run), and detector-days spent against par.
  - Right, the **instruments**: one radiograph per detector with modes (muons counted, expected for
    the known structure, excess in sigma, rock thickness inferred), a legend, a cursor readout, and
    the 3D picture controls (threshold, slice, sight lines).
  - Bottom, the **claim bar**: mark a chamber (a 3D marker moved by dragging and by sliders), a
    confidence meter where the level allows it, and **Dig**.
- **Result**: the stone opens on the truth, marker and truth side by side, stars, distance error,
  detector-days; next level or retry.

Colour carries one meaning everywhere: **cyan = more muons than expected (emptier)**, **magenta =
fewer (denser)**. Radiographs also mark sign by hatch/shape for colour-blind visitors.

## 3. Physics

All of it in `src/physics/` and `src/geometry/`, pure TypeScript with no DOM, unit-tested.

### 3.1 The sky

- Sea-level spectrum and zenith dependence: D. Reyna, hep-ph/0604145:
  `I(p, theta) = cos^3(theta) * Iv(p cos(theta))`,
  `Iv(z) = c1 * z^-(c2 + c3 L + c4 L^2 + c5 L^3)`, `L = log10(z)`, units cm^-2 s^-1 sr^-1 (GeV/c)^-1,
  c1..c5 = 0.00253, 0.2455, 1.288, -0.2555, 0.0209. Stated valid for p > 1 GeV/c.
  Check done while designing: the vertical integral above 1 GeV/c is 70.2 m^-2 s^-1 sr^-1 (the
  textbook figure is about 70).
- Altitude and pressure: `I(h) = I(0) * exp(h / L(p))`, `L = 4900 m + 750 m * p/GeV` (Hebbeker and
  Timmermans, hep-ph/0102042; stated for p > 10 GeV and h < 1000 m, so used here as an
  extrapolation below 10 GeV and above 1000 m, and said so on the validation page). A pressure
  change dP is treated as an altitude change `dh = -dP * H / P`, H = 8400 m scale height.

### 3.2 Rock

- A material has one number, its density. Its **opacity** along a path is density x length,
  g/cm^2.
- The least energy that gets through an opacity is read from the PDG muon range table for standard
  rock (CSDA range; Groom, Mokhov and Striganov 2001), interpolated in log-log, and used for every
  material (composition differences ignored).
- Detector threshold: momentum at least 1 GeV/c, the bottom of the spectrum fit.
- Not modelled, and said so: multiple scattering, range straggling, muon decay inside rock,
  secondary and electromagnetic background, detector inefficiency.

### 3.3 Detector (a muon telescope)

Two square position-sensitive planes of side `sizeM`, `gapM` apart, with an axis given by azimuth
and tilt. A direction is binned by `(u, v)`, the tangents of its angles off the axis, over
`|u|, |v| <= sizeM / gapM`. The acceptance of a bin is
`G = (size - gap|u|) (size - gap|v|) du dv / (1 + u^2 + v^2)^2` (m^2 sr), exact for two parallel
squares. The expected count in a bin is `F(cos zenith, opacity) * G * exposure time`, where F is the
flux table below. Rays at or below the horizon get zero.

### 3.4 The flux table

`F(c, X)` = integral over momentum from the least that survives X (and at least the threshold) of
`I(p, theta)` at the site's altitude, tabulated once per site on a grid of cos(zenith) and log X,
with its derivative with respect to altitude for the weather correction. Interpolated bilinearly.

### 3.5 Counting

A day of exposure draws, for every bin of every detector, a Poisson number with mean
`rate x 86400 s x weather factor of that day`. Seeded, so a level plays the same way twice with
the same actions.

### 3.6 Weather

Daily mean station pressure from the RHACO citizen observatory's published daily aggregates
(2026-05-20 to 2026-11-26), replayed as anomalies about their mean. The visitor's reference
expectation either applies the same correction (barometer on) or none (off).

## 4. Analysis

`src/analysis/`, pure, tested by injecting a known void and recovering it.

- **Excess map**: the signed square root of the Poisson deviance of each bin's counts `N` against
  the reference expectation `mu` (the *known* structure only). It equals `(N - mu) / sqrt(mu)` when
  counts are large and behaves better than it for small counts. It is a likelihood score, not a
  calibrated significance: for tiny expected means it can still give a large number from a few
  counts, and a number taken at the best place found after a search is flattered by the search.
  The thresholds the game uses (4 for a blip, 5 for a 3D spot) are decision rules whose
  false-alarm rates are measured by the validation page's null experiment, not Gaussian tail
  probabilities. A smoothed version pools neighbouring bins with the variance propagated
  correctly. (Changed from the plain `(N - mu) / sqrt(mu)` this document first named, by plan
  T02; the two differ by tens of percent only for impossible inputs such as zero counts where
  thousands are expected.)
- **Peaks**: the strongest connected excess and deficit regions of each image, as a sight line
  (origin, direction) with its significance. Lines from several detectors drawn in 3D cross at the
  object: triangulation.
- **Hypothesis test**: for a candidate body, `2 sum [N ln(mu1/mu0) - (mu1 - mu0)]` over all bins,
  reported as a signed square root ("sigma"). Said on screen: after you have searched for the best
  place, this number flatters you.
- **3D picture**: invert each bin's count to the opacity it implies, take the difference from the
  reference, and solve `dX_i = sum_j L_ij d_rho_j` on a voxel grid over the site's analysis box
  with weighted SIRT, bounds on d_rho, and light smoothing. Positive d_rho means emptier. A single
  viewpoint cannot fix depth, and the picture shows that honestly as a streak.

## 5. Sites and levels

Sites are analytic solids (box, square pyramid, truncated cone, dome, ellipsoid, cylinder) with a
density each. Later bodies override earlier ones where they overlap, so a chamber is just an air
body listed after the stone. Ray opacity is computed exactly from the interval boundaries.
Axes: x east, y up, z south, metres, origin at ground level under the middle.

| Site | Model | What it teaches |
|---|---|---|
| The test block | a limestone block with a room, a pit below it | radiograph, excess, claim |
| Khufu's Pyramid | simplified: 230 m base, 139 m high, limestone 2.2, the King's and Queen's chambers, Grand Gallery and passages as known voids | direction, then depth by triangulation, small targets, saying "nothing there" |
| A cinder cone | truncated cone with a central pipe | looking sideways; sign tells open pipe from plug |
| A Nevada hill mine | dome of rock at about 1700 m altitude, a drift, old workings | telling a cavity from an ore body |
| The sealed vault | thick concrete bunker with bays, one holding a dense cask | muography as inspection |

Campaign, in order: 1 The test block. 2 The big void (direction; inspired by the 2017 discovery).
3 How far up? (two viewpoints). 4 The narrow passage (inspired by the North Face Corridor, about
9 m long and 2 m square, confirmed in 2023). 5 The rumour (there is nothing; correct for the
weather and say so). 6 The lost stope. 7 Is the pipe open? 8 The sealed vault. Daily hunt: a
chamber placed by a seed from the date.

Every level states its allowed pads, number and sizes of detectors, and a par in detector-days, and
must be **proved solvable by a test**: a scripted analyst (the analysis code itself) finds the
target within par from the allowed pads, and in level 5 finds nothing above threshold.

Scoring: a claim is right when its centre lies within the level's tolerance of the target (or
inside it). Stars: one for right, two for right and precise, three for right, precise and at or
under par. A wrong claim costs a star ceiling, not the game.

## 6. Look and sound

**Desert expedition at dusk.** Sky gradient from indigo through plum to ember at a low western
sun, first stars overhead; dunes with long shadows; sandstone with visible courses; interiors as a
translucent "ghost" of the structure so chambers, detectors, muon streaks and the glowing
reconstruction are all visible at once. Bloom on the glows, filmic tone mapping. Panels are dark
smoked glass with brass rules and ivory type; system fonts only.

Muons fall as thin streaks with a cos^2-like spread of angles; those that reach a detector flash it.
Sound is synthesized (Web Audio): soft ticks for muons at a capped rate, wind, a chime for a find,
a low thud for digging. Sound starts on the first gesture and mutes with one click, remembered.

## 7. Technology

| Choice | Reason |
|---|---|
| TypeScript 6.0.3, Vite 8.3.5, Vitest 5.1.0, ESLint 10.16.0 with typescript-eslint 8.74.0, Playwright 1.64.1 | the repository's established, pinned toolchain; CI already runs it |
| three 0.187.0 (WebGL2) | a scene graph, instancing, 3D textures and post-processing for the diorama without writing an engine |
| Preact 11.2.0 with @preact/signals 2.11.4 | small, reactive panels; signals keep 60 fps scene updates out of React-style re-render |
| A module Web Worker | exposure and reconstruction stay off the main thread |
| No runtime assets, no fonts, no CDN | works from a subfolder, small, no licence surprises |

Physics is plain TypeScript, not GPU: the images are a few thousand bins and the reconstruction a
few hundred thousand matrix entries, which a worker does in well under a second.

## 8. Module map

```
src/contracts/    frozen types and constants every module shares (plan T00)
src/physics/      sky, range table, flux table, weather, random numbers (T01)
src/geometry/     solids, ray intervals, opacity (T01)
src/analysis/     radiograph statistics, peaks, hypothesis test, SIRT, triangulation (T02)
src/engine/       the exposure engine, its worker and the client (T02)
src/sites/        site and level definitions, daily hunt, scripted analyst tests (T03)
src/render/       the three.js scene, a SceneApi implementation (T04)
src/game/         state store, level flow, scoring, saving, share links (T05)
src/ui/           Preact components and the radiograph canvases (T05)
src/audio/        synthesized sound (T06)
src/app/          boot and wiring (T07)
src/pages/        the validation and Sky pages (T08)
src/data/         the PDG range table and the weather record (T00)
```

Modules depend on `contracts` and, downward, as the list is ordered (analysis uses physics and
geometry; engine uses analysis). `render`, `ui` and `audio` do not import physics or each other;
they meet in `app` and through the `game` store.

## 9. Verification

- Unit tests: physics against published numbers (vertical intensity, total flux, range table,
  altitude factor, the 2017 pyramid muon count to order of magnitude); ray opacity against hand
  calculations; analysis recovering an injected void and not inventing one; every level solvable.
- `validation.html` shows the same comparisons, computed live in the visitor's browser.
- A smoke test of the production build, served from `/muon-hunt/`, in GPU Chromium: boot, no errors
  and no request outside the folder, run level 1 to a correct claim, radiograph and 3D picture not
  blank, frame time, a phone-size viewport without sideways overflow.

## 10. Publishing

The build ships daily aggregates from the operator's observatory (RHACO), a subset of what Cascade
already publishes. Because it ships the operator's data, the release is **held for the operator's
review** and not pushed by the run.
