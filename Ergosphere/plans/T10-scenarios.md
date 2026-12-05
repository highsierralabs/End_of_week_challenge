---
id: T10
title: Scenarios
status: done
milestone: first-version
owner: Claude Code (T10 builder)
owns:
  - src/scenarios/
  - tests/scenarios/
depends: [T00, T07, T09]
updated: 2026-12-05
---

# T10 Scenarios

## Goal

Ready-made scenes a visitor opens from the catalog: every known black hole as a scene, and the
dynamic set-pieces. In the first version: the known holes, the solar system with an intruder,
and the S stars. Each scenario is a pure function that builds a `Scene`.

## Approach

- `src/scenarios/scenarios.ts` exports `scenarios: ScenarioDef[]` (the registry globs
  `src/**/scenarios.ts`, so later plans ship their own scenarios from their own folders).
- **One scene per known hole** (generated from T09): the hole with its measured mass, its spin
  where measured (else a stated default of 0.5 with a note), a disk with the accretion rate T09
  gives or a stated assumption, the camera at a distance and inclination that shows it well
  (the measured inclination where known, as for M87*), and for the X-ray binaries the companion
  star on its orbit.
- **Build your own**: a blank scene with one hole of 10 solar masses and the editor open.
- **Solar system, undisturbed**: Sun and planets at a chosen date from `planetState`. The
  baseline to compare with.
- **The Sun becomes a black hole**: the same, with the Sun replaced by a hole of one solar
  mass. Nothing happens to the orbits, which is the lesson; the caption says so.
- **An intruder**: a 10 solar mass hole on a hyperbolic pass through the planetary system
  (closest approach inside Saturn's orbit, 30 km/s at infinity), timed so the encounter comes
  in the first minute at the default warp. The first version's showpiece of dynamics.
- **A hole in the Kuiper belt** (a slow, distant perturber) and **a hole replacing Jupiter**:
  variations.
- **S stars**: Sagittarius A* with S2 and the others from T09, warp set so S2's 16-year orbit
  takes about half a minute, the precession overlay on.
- **A precessing orbit close in**: a light body on an eccentric orbit with periapsis at 10 M
  around a spinning hole, showing the rosette and the frame-dragging of its plane.
- Helpers: `orbiting(body, around, { a, e, inclination, ... })`, `flyby(...)`, `atDate(...)`,
  built on T07's orbit functions; `defaultView(scene)` for sensible overlay and warp settings.
- Each scenario sets `needs` (system ids) so the catalog hides those whose systems are not
  built yet, and has a one-line caption and a longer blurb in the visitor's words.

## Interfaces

`src/scenarios/index.ts` re-exports everything below; the catalog reads the registry, not it.

- `scenarios.ts`: `scenarios` (19: the 11 known holes and 8 set pieces), `buildYourOwn()`,
  `OWN_HOLE_MASS`. Ids: `known-<hole id>` (group `known`, `knownHole` set), `build-your-own`,
  `solar-system`, `sun-black-hole`, `intruder`, `jupiter-black-hole`, `kuiper-black-hole`,
  `s-stars`, `precessing-orbit`. None has a `needs`.
- `known.ts`: `buildKnownHole(id): Scene`, `knownHoleScenarios()`, `stagingOf(hole)` (every
  choice made for a hole: spin and whether it is published, capped or a placeholder; disk and
  whether its rate is published; companion; viewing angle), and the constants
  `ILLUSTRATIVE_SPIN`, `ILLUSTRATIVE_MDOT`, `DISK_OUTER_M`, `DISPLAY_KELVIN`, `DEFAULT_VIEW_DEG`.
- `solar.ts`: `buildSolarSystem`, `buildSunAsHole`, `buildIntruder`, `buildJupiterAsHole`,
  `buildKuiperHole`, with `INTRUDER`, `JUPITER_HOLE`, `KUIPER_HOLE`, `OUTER_PLANETS`.
- `orbits.ts`: `buildSStars`, `sStarBody(star, holeMass, distancePc, year)`, `buildCloseOrbit`,
  `periapsisSpeed(rp, ra)`, `CLOSE_ORBIT`, `S_STAR_STAND_IN`.
- `helpers.ts`: `orbiting(body, around, spec)`, `flyby(body, around, spec)`,
  `atDate(julianDate, only?)`, `atRest(bodies)`, `centreOfMass(bodies)`, `sunBody()`,
  `planetBody(id, julianDate)`, `viewFrom({ target, distance, polar, azimuth?, fovY? })`,
  `defaultView(bodies, overlays?)`, `warpFor(simTime, wallSeconds)`, `sceneOf(...)`,
  `decimalYear(jd)`, the unit constants `AU`, `YEAR`, `DAY`, `KM_PER_S`, `DEG`, and `START_JD`.
- `notes.ts`: four notes (`scenes-known-holes`, `scenes-solar-system`, `scenes-s-stars`,
  `scenes-close-orbit`) listing every chosen number and every artefact.
- `tests/scenarios/run.ts`: runs a `Scene` headless on T07's integrator (test helper).

## Checks (tests under `tests/scenarios/`)

- Every scenario builds, passes `validateScene` with no repairs, and has unique ids.
- Headless (with `SimCore` when T08 is in): the undisturbed solar system keeps every planet's
  semi-major axis within 0.1 percent over ten years; with the Sun replaced by a hole the
  planets' paths differ from the undisturbed run by less than 1e-6 relative; the intruder
  changes at least one planet's orbital energy by more than 10 percent and ejects or captures
  none of them unphysically (energy of the whole system conserved to 1e-8); S2's periapsis
  advances by the expected angle after one orbit.
- Every known hole's scene uses exactly the mass T09 gives.

## Progress

- [x] Helpers
- [x] Known-hole scenes
- [x] Solar-system set
- [x] S stars and the close precessing orbit
- [x] Captions and blurbs
- [x] Headless checks

Measured on 2026-12-04 with T07's integrator and `standardForces()` (the tests print or assert
these; `npm run check:task -- T10 --slow` passed: 56 ordinary tests in 6 files, 6 slow tests):

| Check | Result |
|---|---|
| All 19 scenarios through `validateScene` | no repairs, scene returned unchanged; share links 237 to 1,781 characters |
| Known holes | each mass is `inSimUnits(hole.mass)` exactly; the 7 holes without a measured spin carry 0.5 and say so in caption and blurb |
| Companions (Cygnus X-1, Gaia BH1, BH2, BH3), 3 orbits | energy to 5e-13 or better; back at the start within 2.3e-4 of the separation (Cygnus X-1) and 3e-6 or better (the Gaia pairs); periods 5.600 d, 186.28 d, 1,275.3 d, 4,253.1 d against 5.6, 185.59, 1,276.7, 4,253.1 tabulated |
| Solar system, 10 years | largest departure of a semi-major axis (Jacobi) 2.6e-4, Saturn's; energy 2e-12. Over 100 years 1.2e-3 (Saturn), energy 7e-13 |
| Sun replaced by a hole, 10 years | largest relative difference in any position: exactly 0 |
| Intruder, 12 years | passes the Sun at 8.00 au after 6.00 years; nearest to a planet 2.0 au; energy 2.6e-12; Mercury to Mars stay the Sun's (Mars 24 percent more tightly bound), Jupiter to Pluto are lost. Over 100 years energy 4.5e-10 |
| Hole in Jupiter's place | Sun and hole 4.951 to 5.454 au apart, period 8.4 years; 100 years: energy 1e-11, Mercury, Venus and Earth still bound (Earth 1.016 au, e 0.031) |
| Hole in the Kuiper belt | 200 years: Neptune's eccentricity 0.009 to 0.146. 2,000 years: energy 2e-10, Jupiter's and Saturn's semi-major axes 5.20 to 5.20 and 9.54 to 9.55 au, Pluto's 39.7 to 26.0 au |
| S2, one orbit | period 16.045 years, closest approach 2034.43 at 2,816 M; orbit turned 12.20 arcminutes, formula 12.20 |
| S stars, 100 years | seven stars keep their semi-major axes to 1.3e-4; S14 loses 0.64 percent (see the decision log) |
| Close orbit, spin 0, flat | turns at 10.00000 M and 40.00000 M: `periapsisSpeed` agrees with T07's geodesic law |
| Close orbit as shipped | 10.000 M to 37.84 M, a loop every 829.6 M (68.1 minutes), closest point advances 66.9 degrees a loop, plane dragged 10.9 degrees a loop, tilt 30.0 to 31.3 degrees; over 300 loops the farthest point comes in by 9.0e-5 M a loop |

## Revisions

### Rev 2 (2026-12-04): after the contract change CCR-6

Asked for by the orchestrator. Since CCR-6 a body lighter than `LIGHT_RATIO` of a hole moves on
that hole's geodesics at every distance, in the hole's Kerr-Schild coordinates, whose radius is
one gravitational radius more than the radius orbit elements and the post-Newtonian law mean.

- [x] `helpers.ts`: `inHoleCoordinates(body, hole)` rewrites a light body's state relative to a
  hole with T07's `harmonicToKerrSchild` (mass of both); a body too heavy for the geodesic law
  is returned unchanged. Exported from `index.ts`.
- [x] `buildSunAsHole`: every planet goes through it (each is below a thousandth of the Sun).
- [x] `sStarBody`: every S star goes through it, before the sky axes are swapped.
- [x] The S-star scene's hole has no spin (it had the 0.5 placeholder). On geodesics the spin
  is felt: 0.5 along the line of sight changed S2's turning from 1.0003 to 0.9938 of the
  formula. The blurb and the note say the spin is not measured and is left at zero.
- [x] Notes and tests: the two artefacts the first version reported are gone and the notes no
  longer list them; tests read stored states back with `kerrSchildToHarmonic` where they
  compare with a table or with the undisturbed scene.

Not converted, on purpose: the intruder, the hole in Jupiter's place and the Kuiper-belt hole.
Their planets are on orbits round the Sun, which is a star; relative to the added hole they are
on no prescribed orbit, so there is nothing for a 1.5 km (or 15 km) shift to be faithful to.
The known holes' companions and the close orbit are unaffected (too heavy for the geodesic law;
already placed in Kerr-Schild coordinates).

Measured on 2026-12-04 (`npm run check:task -- T10 --slow`: PASS, 57 ordinary tests in 6
files, 6 slow tests; share links round-trip for all 19, 237 to 1,781 characters):

| Check | First version | Rev 2 |
|---|---|---|
| Sun as a hole against the Sun, 10 years, largest relative difference in a position | 0 (before CCR-6); 3.4e-5 after it, unconverted | 2.6e-8 as stored (the 1.5 km between the coordinates), 9.8e-11 read back into the same coordinates |
| S2, one orbit | 12.20 arcminutes, formula 12.20 | 12.20 with no spin (1.0003 of the formula); 12.13 with the 0.5 placeholder |
| S stars, 100 years, change of semi-major axis | S14 -0.64 percent, the others up to 1.3e-4 | S14 -5e-6, largest 9.5e-5 (S29); energy 6.8e-10 |
| Close orbit, 300 loops, farthest point | comes in 9.0e-5 M a loop | 37.8407 M first and last, 1e-9 M a loop |
| Intruder, Jupiter's place, Kuiper belt | as in the table above | unchanged to the digits printed (energy 2.8e-12, 3.5e-12, 1.6e-10) |

### Rev 3 (2026-12-05): the new known holes, the disruption events, the display temperature

- [x] `known.ts`: a scene for each of T09 Rev 3's thirteen holes (32 scenarios now, 24 known).
  LMC X-3 and M33 X-7 show their companion stars (LMC X-3's orbit a circle, said in the blurb);
  A0620-00's is not shown (no radius read). OJ 287 shows the second hole of Dey et al.'s model on
  its orbit at the source period (12.062 / 1.306 = 9.24 years), spin 0, no disk of its own.
- [x] ASASSN-14li and AT2018hyz are scenes with the star on the fitted orbit: it falls from far
  away (energy at infinity 0, as the fits assume), placed by T22's `parabolicApproach` on the
  hole's own geodesics to pass at its tidal radius over the fitted beta, starting at 3.3 tidal
  radii (outside the disruption system's watch radius of 3, as T23's scenes do), in the hole's
  equator. `needs: ['tde']`; the catalog opens the plain hole without the fluid. Camera at 80
  tidal radii, 17 degrees off the axis, no orbit paths: T23's choices for its beta = 1 scene.
  Nothing of T23's was edited; nothing was needed from it.
- [x] `DISPLAY_KELVIN.supermassive` 5,500 to 8,000 K (see the decision log).
- [x] Texts: "At least about" for a lower-limit mass; a disk text for dormant holes, for holes
  with no gas on record and for the disruption scenes; the companion text for a second hole;
  `massText` groups thousands ("8,200"). `Staging` gained `disrupted`, `tidalRadius`,
  `periapsis` and `cameraDistance`; its `companion` may be a `BlackHoleBody`.
- [x] `notes.ts` (scenes-known-holes): every new hole, the display mapping, the disruption scenes.
- [x] Tests: every known-hole scene validates with no repairs and round-trips a share link
  (`encodeShare` and `decodeShare`, no repairs, the same scene back; the longest link 444
  characters); OJ 287 and the disruption scenes have tests of their own.

Measured on 2026-12-05 (`npm run check:task -- T10 --slow`: PASS, 62 ordinary tests in 6 files,
6 slow tests):

| Check | Result |
|---|---|
| LMC X-3, M33 X-7 companions | period in the scene 1.692 and 3.457 days against 1.7048089 and 3.45301 tabulated (-0.76 and +0.10 percent: the table's size, masses and period agree to that); 3 orbits: energy 2.1e-13 and 6.5e-13, back at the start within 1.8e-4 and 2.8e-4 |
| OJ 287 | semi-major axis 64.3 M of the larger hole, the ellipse's turning points 22.0 and 106.5 M; one turn under the simulation's laws: 19.8 to 106.5 M, bound and finite |
| ASASSN-14li | tidal radius 4.04 M (with the assumed 0.217 solar radii), closest approach found 4.49 M as wanted (beta 0.90), start 13.3 M out, warp 1e5 |
| AT2018hyz | tidal radius 4.60 M, closest approach 7.55 M as wanted (beta 0.61), start 15.2 M out, warp 1e5 |
| The real app (production build, GPU Chromium, `scripts/shot.mjs` on port 5307) | all 13 new scenes opened through the hook; screenshots in `shots/c1/` (not tracked), including Sagittarius A* before and after the display change, OJ 287 with its orbit drawn, NGC 4258 edge on, and the catalog with the size strip. One page error, once, on the first ASASSN-14li run ("Render layer gas was switched off: Cannot access '_' before initialization"); not seen in two more runs of the disruption scenes, nor in T23's own; the gas layer was being changed by another agent at the time |

### Rev 4 (2026-12-05): visitor QA, holes with no disk, Build your own, Sagittarius A*

- [x] `sky.ts` (new): eight rich star fields (Sagittarius, Carina, Cygnus, Scutum, Centaurus,
  Perseus, Orion, Auriga) as unit vectors in the scene's axes, and Sagittarius A*'s place on
  the sky; `aimThroughField(polar)` picks the azimuth that looks through the richest field
  within 15 degrees of what the polar angle can reach; `lookingAlong(dir)`.
  `tests/scenarios/sky.test.ts` recomputes every vector with T05's `raDecToDir` and
  `SKY_TO_SIM`.
- [x] Known holes with no disk look through a field (the published angle from the axis is
  kept; only the azimuth, which is not in the data, is chosen): Gaia BH1 Perseus, BH2 Carina,
  BH3 Scutum, the remnants and the rest Sagittarius. A companion's orbit turns with the view.
  The blurb says which field and that it is a choice.
- [x] Sagittarius A*: no disk (`FAINT_FLOW`): fed at about a millionth of the 0.1 Eddington the
  drawn disks get, a thin disk would be invisible, and its real gas is a faint thick flow.
  Seen from the Earth's direction (the star clouds of Sagittarius behind it as on our sky), its
  spin axis 30 degrees from that line of sight (the old chosen angle). M87* keeps its disk at
  the published 17 degrees, so the two no longer look alike.
- [x] Build your own: a thin disk (`OWN_DISK`: 0.1 Eddington, 40 M, 9,000 K, the known holes'
  illustration), the camera 120 M out, 75 degrees off the axis, through Sagittarius.
- [x] GW150914's remnant blurb points to the scene of its last orbits.
- [x] Tests and the notes say all of this.

Measured on 2026-12-05 (production build, GPU Chromium, picture only, mean of 255 / local maxima
above 40): Build your own 0.36 / 1,131 to 12.35 / 15,884 at 1440x900 and 0.64 to 7.79 at
412x915; Sagittarius A* 25.3 (beige disk) to 1.34 / 4,098 (shadow on the Sagittarius field);
Gaia BH1 0.38 / 1,269 to 1.62 / 4,740 (with T05 Rev 2 and T06 Rev 5). Screenshots in
`shots/qa1/before`, `shots/qa1/after`, `-phone` (not tracked).

Not done here: the catalog's GW150914 card still opens this remnant scene. `openHole` (T18,
`src/ui/catalog/open.ts`, `scenarioForHole`) takes only the 'known' group; the change asked of
T18 is in the report.

### Rev 5 (2026-12-05): other planetary systems, the larger moons, three more mergers

Backlog C5 and the rest of C1, on T09 Rev 4's data. 42 scenarios now (27 known holes, 15 set pieces).

- [x] `planetary.ts` (new): `trappistBodies`, `buildTrappist`, `buildTrappistHole`, `wasp12Bodies`,
  `buildWasp12`, `kepler16Bodies`, `buildKepler16`, `buildKepler16Hole`, `TRAPPIST_HOLE`,
  `KEPLER16_HOLE`. Scenarios `trappist-1`, `trappist-1-black-hole`, `wasp-12`, `kepler-16`,
  `kepler-16-black-hole`, group `orbits`, orders 300 to 340.
- [x] `moons.ts` (new): `solarSystemWithMoons`, `buildSolarSystemMoons`, `buildJupiterMoonsHole`,
  `JUPITER_MOON_HOLE`, `GALILEAN`. Scenarios `solar-system-moons` and `jupiter-moons-black-hole`,
  group `solar-system`, orders 150 and 160. The undisturbed `solar-system` scene is unchanged.
- [x] Known holes: GW190412, GW200105 and GW200115 get remnant scenes through `knownHoleScenarios`
  with no change to `known.ts`; the note names every merger from the table and says the two
  neutron stars are not shown.
- [x] `notes.ts`: `scenes-planetary-systems` (order 73); the solar-system note covers the moon scenes.
- [x] Tests: `tests/scenarios/planetary.test.ts` (placing against the papers, share links, the
  texts' numbers) and `planetary.slow.test.ts` (each scene for as long as it is watched).

Measured on 2026-12-05 (`npm run check:task -- T10 --slow`: PASS, 76 ordinary tests in 8 files, 13
slow tests in 2):

| Check | Result |
|---|---|
| All 7 new scenes | validate with no repairs; share links round-trip unchanged, up to 2,938 characters; 2 to 20 bodies (limit 64) |
| TRAPPIST-1 placing | every Jacobi period equals Agol et al.'s to 1e-10; propagated back to its transit time each planet stands at 90.000000 degrees (+y, the Earth's side) |
| TRAPPIST-1, a year | 11,150 steps, energy 3.9e-12, largest change of a semi-major axis about the star 8.2e-4, nearest pair 19 radii apart |
| TRAPPIST-1 and the hole, 60 days | b to f stay with the star, g and h end unbound; energy 4.4e-13; nearest two bodies 6.4 times their radii |
| WASP-12 b, a year | a = 0.023402 au throughout; energy 9e-15 |
| Kepler-16 placing | stars' orbit in the x-y plane, e 0.15944, a 0.22431 au; planet's orbit 0.3079 degrees from it, as i1, i2 and the nodes give |
| Kepler-16, 10 years | planet's semi-major axis about the pair 0.721 au (osculating; 0.7048 published), energy 4.5e-11 |
| Kepler-16 and the hole, 2 years | stars still bound; the planet ends bound to the hole; energy 2.1e-9 |
| Moons, a year | all nine moons kept; 34,384 steps at 0.26 ms; at warp 1e7 this would need about 2.8 s of worker time a wall second, which is why the moons are not in the 1e7 scenes |
| Jupiter's moons and the hole, 60 days | Io stays, Europa, Ganymede and Callisto end unbound from Jupiter, none taken by the hole; Jupiter still the Sun's; energy 3.3e-10 |
| The real app (production build in `shots/c5/dist`, GPU Chromium, port 5320) | all 7 opened through the hook; screenshots in `shots/c5/` (not tracked). The moon scene showed "Reaching about 10 hours per second" once, while the slow tests ran on the same machine; run again alone it kept 14 hours a second |

### Rev 6 (2026-12-05): visitor QA 2, companion stars in the picture, disk colours by spin

- [x] Companion stars (`stagingOf`, known.ts). Cygnus X-1's supergiant was never in the opening
  picture: seen from the published 27.51 degrees, a star in the plane of the equator is at least
  62.5 degrees off the line of sight (90 less the angle), and the picture is 46 degrees tall. Now a
  companion star starts on the far side of the hole `starSeparation` degrees off the line of sight:
  its near limb `COMPANION_GAP_DEG` (8) clear of the hole, a small star no nearer than
  `COMPANION_MIN_DEG` (15). Where the published angle allows that (LMC X-3, 69.24; M33 X-7, 65) the
  view keeps it and the star's place round the orbit is chosen; where it does not (Cygnus X-1 and
  the three Gaia holes) the view is tilted towards the orbit's plane (Cygnus X-1 57.3 degrees, Gaia
  BH1 and BH3 105, Gaia BH2 75), and the blurb gives the published angle. The star still starts at
  its farthest point. `Staging` gains `seenDeg` and `starSeparation`; OJ 287's second hole is placed
  as before. The Gaia holes' rich star fields follow the new angles (Scutum, Sagittarius, Scutum).
- [x] Disk colours (`LIGHT_KELVIN`, `LIGHT_SHARE`, `displayKelvinFor`; `DISPLAY_KELVIN` is gone).
  A disk is drawn so that the ring inside which three quarters of its light comes out (T03's
  temperature, light as T^4 times 2 pi r dr) is at 5,600 K round a supermassive hole and 6,000 K round
  a smaller one; the hottest ring follows from the spin. Hottest ring drawn at: 9,100 K (stellar,
  spin 0), 9,400 (0.12), 10,400 (0.5), 12,700 (0.9), 14,200 (0.98), 15,400 (0.998); supermassive
  spin 0.5, 9,700. `OWN_DISK` is 9,100 K. The note `scenes-known-holes` says so.
- [x] Looked at in the app (production build, GPU Chromium 1440 by 900, port 5336;
  `shots/qa2fix/`, not tracked). Before: TON 618 at 8,000 K and M87* sepia; Cygnus X-1 at 9,000 K
  deep brown outside a cream core. Swept by editing `displayKelvin` live: TON 618 8,000 to 16,000,
  M87* 8,000 to 12,000, Cygnus X-1 9,000 to 28,000. Spin 0.5 read as a white core and a warm disk
  at about 9,500 to 10,000 K (12,000 and up went grey and blue); spin 0.998 at about 14,000 to
  16,000 (22,000 and up blue). After: TON 618, M87*, LMC X-3, M33 X-7 and Cygnus X-1 (star out of
  view) white inside, warm outside. The lens pass's tone mapping desaturates: an outer edge at
  3,100 K reads as tan, not orange, at any of these values.
- [ ] Not reached: with a companion star in the picture the disk is nearly black (Cygnus X-1, LMC
  X-3, M33 X-7; seen with the view paused). Any part of a star's surface in view, even a corner,
  closes the automatic exposure by several stops (T06 `exposure.ts` meters against the brightest
  patch; T04 draws a star's surface far brighter than a display-colour disk), and an exposure trim
  of 2.5 stops did not bring the disk back. Reported to the orchestrator; it is not a scene choice.
  As the star moves on (about a minute a turn) the disk comes back.
- [x] Tests (`tests/scenarios/known.test.ts`): the star's centre at `starSeparation`, its limb
  clear of the hole and inside the picture's height, for all six stars; which views keep the
  published angle; the three-quarter-light ring drawn at `LIGHT_KELVIN` within 1.2 percent for six
  spins; the quoted values. `notes.test.ts` and `scenarios.test.ts` follow the new texts.
- [x] `npm run check:task -- T10 --slow`: PASS (78 tests in 8 files, 13 slow tests in 2 files).

### Rev 7 (2026-12-05): the known disruption events framed as T23's scenes (with T23 Rev 8)

- [x] `known.ts`: the camera of ASASSN-14li and AT2018hyz stood 80 tidal radii out (T23's old
  choice), from which T23 measured the stream leaving the picture within three days. Now T23's
  `debrisViewDistance(M, star, TDE_VIEW_RETURNS)` (imported from `src/render/gas/scenarios.ts`;
  `TDE_VIEW_RETURNS` = 1.5 replaces `TDE_VIEW_TIDAL_RADII`), and the camera looks past the hole by
  T23's `DEBRIS_VIEW_LEAD` of the half height (`Staging.cameraOffset`, passed as the pose's offset).
- [x] The direction is not T23's Newtonian `debrisDirection`: both events pass within about ten
  gravitational radii (periapsis about 4.5 and 7.5 M), where the orbit turns far past Newton's, and
  with it AT2018hyz's gas left the picture on the right while the view looked down. New
  `outgoingDirection(hole, star, periapsis)`: the star's geodesic (T02's `geodesicAccelInto`, RK4 as
  T22's `geodesicPeriapsis`) followed through the closest approach out to 200 of them; null for a
  plunge (no lead). Blurb: "It looks a little past the hole, the way the stream goes."
- [x] Tests (`known.test.ts`): the camera distance is 2a / tan(0.4) of debris returning after 1.5
  most-bound return times; the offset is half the half height along `outgoingDirection`; a share
  link still round-trips (a negative zero in the offset broke it once: `+ 0`); `outgoingDirection`
  sweeps 281.84 degrees from the start at 1000 M against Newton's 281.4 plus the advance 6 pi M / p
  = 0.54 (Weinberg 1972, eq. 8.6.11), 366.4 at 8 M; a plunge gives null.
- [x] In the app (production build `shots/small3/dist` on port 5341, GPU Chromium 1440 by 900, the
  Disruption panel open, `shots/small3/run.mjs tde`, stopped afterwards), share of live gas
  particles in view (`gasStats.particles.inView`) at 5, 15, 30, 45, 60, 75, 90 s:
  - ASASSN-14li, T23's distance with its Newtonian lead: 1, 0.60, 0.44, 0.37, 0.34, 0.32, 0.31 (the
    stream ran off the top by 15 s; the view had been led the other way). With the geodesic lead: 1.0
    at every time; the stream crosses most of the picture's height (`li2-60.png`).
  - AT2018hyz, Newtonian lead: 1, 1, 0.46, 0.44, 0.42, 0.36, 0.32. Geodesic lead: 1, 1, 0.97, 0.48,
    0.45, 0.41, 0.34: a partial pass, 82 percent stays a star, and the survivor with its leaving tail
    goes off to the right after about 30 s, as it should.
  - The old 80 tidal radii was not run here; T23 Rev 8 measured it for its own beta = 1 scene.
- [ ] Not this plan's: in AT2018hyz the gas that stays in view is not drawn after about 30 s, before
  and after this change (the gas key's lit cells `cellsLit` fall to 0 and the key stops at 3.3e-11).
  Reported for T23.
- [x] `npm run check:task -- T10 --slow`: see the end of this revision.

### Rev 8 (2026-12-05): visitor QA 3, the whole companion star in the picture

- [x] Rev 6 put the star's near limb 8 degrees from the hole, but Cygnus X-1's supergiant seen from
  beside the hole is about 25 degrees in radius (22.3 solar radii at 53.4): wider than the 46 degree
  picture is tall, so only an edge showed, washing out the wordmark, and at one turn a minute it had
  left the picture within ten seconds. Now, where the star with its margin does not fit beside a hole
  in the middle, the picture is widened and the hole set below its middle: the star's top limb
  `COMPANION_EDGE_TOP_DEG` (7) under the top edge, the disk (`COMPANION_HOLE_HALF_DEG`, 10)
  `COMPANION_EDGE_BOTTOM_DEG` (12) above the bottom edge, the camera's `offset` lifting the view
  towards the star (`Staging.starFromMiddle`, `fovY`, `holeSeenDeg`). Cygnus X-1: 86 degrees tall,
  star 11.5 degrees above the middle, hole 21 below. LMC X-3: 75. M33 X-7: 100 (`COMPANION_FOV_MAX_DEG`,
  the camera's limit). The Gaia holes' small stars fit as before (0.8 radians).
- [x] A star companion turns once in about `COMPANION_TURN_S` (300) seconds at the scene's warp, not
  60, so it stays in the picture; a second hole (OJ 287) keeps a minute.
- [x] The view text gives the angle the hole is seen from (`holeSeenDeg`, Cygnus X-1 57.3 degrees)
  and says the picture is wider and why.
- [x] Looked at in the production build (port 5346, `shots/qa3fix/`, not tracked): Cygnus X-1, LMC
  X-3 and M33 X-7 at 1440 by 900 show the whole star above the disk at 2 and 10 s; Cygnus X-1 on a
  phone held sideways (915 by 412) shows both, the disk touching the time bar; held upright (412 by
  915) the shell's pull-back brings the hole up in front of the star's lower edge and the star is
  wider than the picture. Gaia BH1 and BH2: the small star was not to be seen in the opening picture
  in either build (not changed; reported).


### Rev 9 (2026-12-05): the Gaia companion stars in the picture (release polish)

Visitor QA (two passes) found no companion star in the Gaia BH1 and BH2 scenes. Measured in the
built app: the star was drawn, but off the picture (BH1 at 535 pixels above the middle of a 900-pixel
picture, BH2 below it), because the hole's bending of its light was left out of the framing. Seen
from 40 M, a star aimed 15 degrees off the hole along straight lines shows about 29 degrees off:
the Einstein ring of a source far behind the hole is about 20.7 degrees out from there, and no first
image lies inside it. (`COMPANION_MIN_DEG`'s comment assumed 15 degrees was clear of it.)

- `imageDegFromHole` (T02's exact `lensmapApparent`, turned by T16's `toCoordinateAngle` as the
  bodies layer draws it) and its inverse `sourceDegFor`. A small star, placed by the least
  separation and not by its size, now shows `COMPANION_RING_GAP_DEG` (4) outside the ring: about
  24.7 degrees from the hole, its straight-line direction about 8 degrees off. The hole stays in
  the middle and the picture widens to hold the star (about 64 degrees top to bottom).
- Such a star is put above the hole (the view from the north side of the equator, 82 degrees from
  the axis): from the south side Gaia BH1 and BH3 showed theirs at the bottom of the picture,
  behind a phone's time bar.
- `Staging.starSourceDeg`; the scene's text says the star shows about 25 degrees from the hole
  although along a straight line it is about 8 degrees off. The big stars (Cygnus X-1, LMC X-3,
  M33 X-7) are unchanged.
- Checked in the built app (GPU Chromium, 1440 by 900 and 915 by 412): all three Gaia
  companions on screen, drawn as points in their own colour with their labels (shots
  `shots/polish2/after-*gaia*`). `npm run check:task -- T10`: PASS (8 files, 80 tests).

## Decision log

- 2026-12-05 (Rev 7). The view's lead follows the star's geodesic, not T23's Newtonian asymptote: the two known events pass at 4.5 and 7.5 M, where the geodesic turns tens to hundreds of degrees further; the distance is T23's rule unchanged.
- 2026-12-05 (Rev 7). 1.5 return times for both events (T23 used 1 for its partial pass): the scenes run three return times in two minutes, so 1.5 is the first minute's debris, and the gas holds time back in practice (17 days after 60 s in ASASSN-14li), so the stream never outgrows it.

- 2026-12-05 (Rev 5). The new systems are in the `orbits` group, not a new one: the scenario
  contract lists its sections and the tests hold scenes to that list. A heading "Other planetary
  systems" would need T18 (and the contract's comment) to add a group.
- 2026-12-05 (Rev 5). Each system starts at its paper's epoch (TRAPPIST-1 August 2015, WASP-12
  September 2012, Kepler-16 January 2010), not at the solar system's 4 December 2026: the fits are
  osculating elements at those dates and propagating them a decade by Kepler would lose the planets'
  mutual tugs. The texts give the dates.
- 2026-12-05 (Rev 5). TRAPPIST-1: orbits in the x-y plane (the fit is plane-parallel), the Earth
  along +y, each planet's phase from its transit time (argument of latitude 90 degrees at
  mid-transit). That w is measured from the sky node was not checked in the paper; with e below
  0.01 it moves a planet by under a degree. WASP-12 b likewise starts in transit, on a circle.
- 2026-12-05 (Rev 5). Kepler-16 is placed in the paper's sky frame with its Jacobi elements and
  then turned so the stars' orbit is the x-y plane; the 0.31 degree tilt of the planet's orbit stays.
- 2026-12-05 (Rev 5). Every period is the paper's and the semi-major axes follow from the masses
  in the scene; T09's test shows they meet the published ones within their uncertainties.
- 2026-12-05 (Rev 5). The passing holes were chosen by a scan (TRAPPIST-1: periapsis 0.25 to 0.5
  au, four directions; Kepler-16: 1.2 to 2 au, three), keeping a pass where no two bodies came
  within a few times their radii (a touch would be a merger in the worker, which the headless run
  does not model) and the outcome is worth watching: TRAPPIST-1 10 solar masses, 0.3 au, 30 km/s,
  argument 300 degrees; Kepler-16 5 solar masses, 1.5 au, 20 km/s, argument 0. Other directions
  in the scan kept all planets, flung some, or brought planets within a radius of each other.
  The blurbs say the outcome is this build's test and may differ.
- 2026-12-05 (Rev 5). No hole passes WASP-12: the planet is held so tightly that a hole would have
  to come within about eight stellar radii (a rough Hill estimate, 0.0234 au over the cube root of
  1.43 / 30) to matter. The blurb says so as a rough estimate.
- 2026-12-05 (Rev 5). Moons are their own two scenes at warp 5e4, not part of the baseline at 1e7:
  measured above, following Io at 1e7 would need about three seconds of worker time per second.
  The Jupiter-mass hole (1e-3 solar masses, 6 km/s, 0.006 au, 10 degrees tilt) is not a real object.

- 2026-12-05 (Rev 4). A disk-less hole's camera keeps its published (or default) angle from the
  spin axis and turns about the axis to a rich field: the azimuth is the one free choice, so
  nothing measured is changed. Disk scenes keep their -y view.
- 2026-12-05 (Rev 4). Sagittarius A* has no disk rather than a faint one: the renderer draws
  only thin disks, whose light scales with the feeding rate; at about 1e-7 Eddington
  (Marrone et al. 2007, quoted from memory) it would be a millionth as bright. The EHT ring is
  radio light of a thick flow this build does not model; the blurb says so.
- 2026-12-05 (Rev 4). Sagittarius A*'s place (Reid and Brunthaler 2004) is quoted from memory,
  unverified; a degree off would not change the picture.
- 2026-12-05 (Rev 3). Display temperature of supermassive disks 8,000 K (was 5,500). The drawn
  temperature across a 40 M thin disk at spin 0.5 falls to 0.62 of the peak at 20 M and 0.39 at
  the edge (measured with T03's `displayTemperature`), so 5,500 K put the outer half at 2,200 to
  3,400 K, which T04 Rev 2 saw as brown at the lens pass's exposure. 8,000 K puts it at about
  3,100 to 5,000 K, orange to pale yellow, and keeps the supermassive disks a little warmer in
  colour than the stellar ones' 9,000 K, which is the true ordering. It is a display mapping:
  true colour is the physical temperature and is unchanged. Seen in the app on Sagittarius A*,
  TON 618 and OJ 287 (cream-white inside, tan at the rim) while another agent was changing the
  disk's pattern, so the final look should be checked once that work lands.
- 2026-12-05 (Rev 3). The tour's own disk (`src/tour/scenes.ts`, `TOUR_DISK`, T29) still says
  5,500 K; reported, not changed.
- 2026-12-05 (Rev 3). A disruption scene's hole gets the placeholder spin 0.5 like every hole
  with no measured spin, and the star's orbit lies in its equator going round with the spin. At
  ASASSN-14li's depth (4.5 M) the spin matters: against the spin, or with none, a parabolic orbit
  this deep is near capture. The blurb states both choices.
- 2026-12-05 (Rev 3). OJ 287's second hole is too heavy for the geodesic law (mass ratio 0.008,
  above `LIGHT_RATIO`), so it is placed from Kepler elements and not converted to the larger
  hole's coordinates (as for the other companions); the pair then runs on the post-Newtonian
  law, which pulls its closest approach in from 22.0 to 19.8 M in the first turn.
- 2026-12-05 (Rev 3). Where only a least mass is known (Omega Centauri) the scene uses it and
  the caption says "At least about"; the hole drawn is the lightest the measurement allows.

- 2026-12-04 (Rev 2). Coordinates are converted where a scene puts a light body on an orbit
  round a hole from elements or a planet table (Sun as a hole, S stars), and nowhere else; see
  Rev 2 for the scenes left alone and why.
- 2026-12-04 (Rev 2). The S-star scene's hole has spin 0, not the placeholder: a made-up spin
  would add a made-up half percent to the one effect the scene is about. The known-hole scene
  of Sagittarius A* keeps its labelled 0.5, where the spin shapes only the picture.
- 2026-12-04. Scenarios are functions, not stored JSON: they stay in step with the data and
  the orbit helpers, and a date or a mass can be a parameter.
- 2026-12-04. The start date is fixed at Julian date 2461379.0 (4 December 2026, 12:00) for the
  solar-system scenes and the S stars: a scenario may not read a clock, and a share link must
  open the same tomorrow. `Scene.t` is 0: the contract has no epoch from which a date could be
  shown, so the date is in the texts only.
- 2026-12-04. A hole with no measured spin gets 0.5 (`ILLUSTRATIVE_SPIN`), stated as a
  placeholder in the caption, the blurb and the note; tests assert the wording for all seven.
  Cygnus X-1's lower limit, 0.9985, is held at the contract's 0.998 and the blurb says so.
- 2026-12-04. The spin axis of every known hole is the scene's +z: no direction is in the data.
  A published inclination (of the orbit or the jet) is used as the camera's angle from that
  axis, which assumes the spin is lined up with it; the blurb says so. Sagittarius A* has no
  published angle and starts at 30 degrees, inside the 50 the EHT image disfavours going beyond
  (T09's note); the others without one start at 70.
- 2026-12-04. Disks: only TON 618 has an accretion rate in the data (0.14). Sagittarius A*,
  M87*, Cygnus X-1, V404 Cygni and GRS 1915+105 get an illustrative thin disk at 0.1 Eddington;
  the Gaia holes (dormant, T09) and the two merger remnants get none. Every disk's outer edge
  (40 M) and display temperature (5,500 K supermassive, 9,000 K stellar) are choices.
- 2026-12-04. A companion is placed only where T09 gives its mass, radius, temperature and an
  orbit (semi-major axis, else the period through Kepler's third law): Cygnus X-1 and the three
  Gaia holes. V404 Cygni (mass only) and GRS 1915+105 (period only) are shown without their
  companions and say so, instead of this plan inventing the missing values. Orbits lie in the
  hole's equatorial plane, an assumption the text states.
- 2026-12-04. The merger events are scenes of the remnant (T09's `mass` and `spin` for them).
  The inspiral scenes belong to T25 (`src/sim/systems/merger/scenarios.ts`), which should carry
  T07's findings that 1PN with 2.5PN runs about 15 percent fast when close, and that
  GW150914's 0.2 s is from 35 Hz, about 900 km.
- 2026-12-04. Known-hole scenario ids are `known-<hole id>` so that T25's `gw150914` cannot
  collide; the catalog finds them by `group` and `knownHole`.
- 2026-12-04. The 0.1 percent check is made on each planet's orbit about the centre of mass of
  the Sun and the planets inside it (Jacobi coordinates). About the Sun alone the outer
  planets' semi-major axes appear to change by 0.6 to 1 percent in ten years (measured), which
  is the Sun's own motion round the barycentre.
- 2026-12-04. Intruder: closest approach 8 au, six years after the start, path tilted 30
  degrees (node 240, argument 60 degrees), warp 5e6 so the pass comes at about 38 seconds. The
  solar system stays at rest about its own centre of mass and the intruder moves, so the
  scene's total momentum is not zero.
- 2026-12-04. "A hole replacing Jupiter" is a hole of one solar mass, not of Jupiter's: a second
  "nothing happens" scene would repeat the Sun's. It is put on Jupiter's ellipse with the speed
  that ellipse needs for two solar masses; at Jupiter's own speed it would fall to 1.7 au.
- 2026-12-04. The Kuiper-belt hole is 0.1 solar masses on a 48 to 72 au orbit, and the four
  inner planets are left out of that scene so centuries pass in seconds at warp 5e8.
- 2026-12-04. S stars: the scene's x-y plane is the plane of the sky, +x east, +y north, +z
  away from us, camera on our side. Orbit tables use (north, east, away), a left-handed set, so
  the first two components are swapped. That the ascending node is where a star recedes (the
  usual convention) was not checked in the papers; it decides only which half of each orbit is
  nearer us, not the picture from our side.
- 2026-12-04. The S stars' masses, radii and temperatures are not in T09's data; all eight are
  drawn as T09's `b-dwarf` type and the text says so.
- 2026-12-04. The plan's "precession overlay" does not exist in `OverlaySettings`; the S-star
  scene shows orbit paths (the Newtonian forecast) and trails (the true path) instead. "The
  editor open" is not something a `Scene` can say; T18's "Build your own" button does it.
- 2026-12-04. Close orbit: a white dwarf (T09's type) round a made-up hole of a million solar
  masses with spin 0.9, started at a turning point on the equator at Kerr-Schild radius 10 M
  with the speed that gives turning points at 10 M and 40 M without spin (`periapsisSpeed`,
  from the Schwarzschild radial equation, written from memory of Misner, Thorne and Wheeler
  section 25.5 and confirmed against T07's geodesic law to seven digits). With spin and a 30
  degree tilt the farthest point is 37.84 M.
- 2026-12-04. `viewFrom` builds a `CameraPose` for the orbit rig. Its convention (orientation
  takes camera x right, y up, z back to scene axes; camera at target plus offset plus distance
  times back) is not stated in the frozen contract; T11's `src/camera/pose.ts`, written in
  parallel, uses the same one, and a scratch comparison of 625 directions against its
  `poseLookingAt` agreed to 4e-16. A later revision could call T11's function instead.
- 2026-12-04. `defaultView` takes the bodies and optional overlay switches; the warp is the
  separate `warpFor`, which rounds to the time bar's 1, 2, 5 ladder.
- 2026-12-04. The headless checks use T07's integrator through `tests/scenarios/run.ts`, not
  `SimCore`: T08 was in progress. Nothing there captures or merges, so each run also asserts
  that no two bodies came near enough for that to matter.
- 2026-12-04. Found while testing, not fixed here (both are at the join of the laws of motion):
  S14 passes 1,335 M from the hole, inside the 1,000 to 2,000 M blend band, and loses about
  0.3 percent of its semi-major axis at each pass; the close orbit's farthest point comes in by
  9e-5 M a loop, which vanishes when the dwarf's mass is made a million times smaller, so it is
  the Newtonian pull of the dwarf on the hole meeting the geodesic law. Both are stated in the
  notes as artefacts.
- 2026-12-05 (Rev 6). A disk's display temperature is tied to where its light comes out, not to its hottest ring: how far the temperature falls across a disk depends on the spin (edge 0.39 of the peak at 0.5, 0.13 at 0.998), so one peak temperature made one spin's disk sepia and another's brown. The values were chosen by looking at the app, then written as a rule.
- 2026-12-05 (Rev 6). A companion star is framed by tilting the view only where the published angle cannot show it, and the text then gives the published angle; its place round its orbit is free, since no phase is in the data.
- 2026-12-05 (Rev 8). A big companion star is framed by a wider picture and a camera lifted towards it, not by a farther camera: seen from near the hole its size is fixed by the orbit, and from far enough to shrink it the disk is a dot. A star turns in five minutes so it stays in view.
- 2026-12-05 (Rev 9). A small companion star is framed by where its first image shows, from T02's exact map, not by its straight-line direction; the picture widens to hold it rather than the camera standing farther off, which would shrink the hole's shadow to a few pixels.
