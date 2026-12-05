# Codex review 5, before release (2026-12-05)

A final independent review of the committed code by Codex (GPT-6.2-Astra), read-only, run by the orchestrator before the public release. Each finding was routed; the status of each is at the end.

**Hold the Pages release at `11cca991`.** The deployment workflow omits Ergosphere entirely. I also reproduced two high-severity runtime failures. A paused binary can keep showing only one hole, and changing the order of two holes can change whether a star disrupts.

I reviewed the 977 tracked files at the pinned commit, including `architecture.md`, `AGENTS.md`, the draft README, all four earlier reviews, and the last 20 Ergosphere commits. The source and numerical probes below used committed Git objects. No files were modified. Paths below are relative to `Ergosphere/` unless marked repository root.

## Release and runtime findings

| Severity | Location | Failure, verification, and fix |
|---|---|---|
| **High** | Repository root `challenges.json:3`, `tools/build-site.mjs:151`, `.github/workflows/pages.yml:26` | **Pages never builds Ergosphere.** I traced the workflow to the loop that builds and copies each manifest entry. There is no `ergosphere` entry, so a successful deployment from this commit can omit `_site/ergosphere/index.html`, the destination advertised at `README.md:8`. Add the manifest entry with directory `Ergosphere` and slug `ergosphere`, then assert that the advertised index exists in the upload artifact. |
| **High** | `src/render/pipeline/pipeline.ts:545`, `src/render/lens/layer.ts:128`, `src/render/pipeline/pipeline.ts:578` | **A paused binary can stay on the one-hole preview indefinitely.** I drove the committed pipeline and lens layer for 180 frames at 120 Hz with a stationary camera, two holes, and both shader programs ready from frame one. The fake graphics device recorded **33 one-hole draws and zero several-hole draws**. Accumulation finished before the 400 ms preparation delay expired. The pipeline then skipped the only call that polls readiness. If the switch happens partway through accumulation, the retained depth can still come from the preview. Continue drawing while preparation is pending and restart both colour accumulation and depth on the first full-scene frame. |
| **High** | `src/sim/systems/tde/system.ts:204`, `src/sim/systems/tde/system.ts:226` | **A comparable-mass hole can suppress a real disruption by another hole.** I ran the committed `SimCore` with one solar-mass star and holes of 5 and 1,000,000 solar masses. With the small hole first, its “untouched” watch occupied the star’s only watch slot and no disruption event fired. Swapping only the two array entries produced `resolve-star` from the massive hole at penetration factor **3.629**. Track encounters per star–perturber pair and choose deterministically if two eligible encounters compete. Add both body orders to the regression test. |
| **Medium** | `src/interact/tidal-start.ts:38`, `src/interact/predict.ts:250` | **The throw tool still applies tides that the simulation explicitly disables.** For a 20-solar-mass star beside a 10-solar-mass hole, the committed placement helper moved the start from **2.000 to 2.381 stellar radii** and warned that the star would come apart any closer. The worker excludes this mass ratio, and the predictor also computes a tidal marker without checking eligibility. Use the worker’s `tidalApplies` predicate for stellar placement and prediction. |
| **Medium** | `src/interact/ray/trace.ts:287`, `src/interact/ray/trace.ts:352`, `src/physics/kerr/trace.ts:170` | **“Trace a ray” reports sky through a planet in a scene without black holes.** I aimed the centre pixel along +z at a planet centred at z = 10 with radius 0.1. The first surface is at **9.9**. `tracePixel` returned `sky`. The flat-space trace takes zero integration steps, and body intersections are checked only inside those steps. Intersect the straight escape ray with the solids and select the nearest forward hit before assigning sky. This also covers bodies beyond the integrated portion of a bent ray. |
| **Medium** | `src/physics/radial/potential.ts:155`, `src/ui/orbit/model.ts:284` | **The orbit explorer labels an exact unstable circular orbit “plunging.”** For a Schwarzschild circular state at **5 M**, the committed panel model reported insufficient angular momentum for any barrier and an apoapsis of **10 M**. The radial potential has a double root at 5 M. Motion is allowed on either side, so the sign search steps past the circular solution. Detect a stationary double root at the current radius and use the curvature to distinguish stable from unstable circular orbits in the verdict. |
| **Medium** | `src/render/lens/lens.glsl.ts:675`, `:715`, `:1056` | **Gas brightness depends on how the marcher subdivides the same path.** I evaluated the shader’s weights for constant emissivity across one cell. One full-cell step contributes one cell of light. Split it into four quarter-cell steps and the same pixel contributes **four cells** at dither 0.125, or **zero** at 0.75. Every step reuses the pixel’s offset and pays a full sample spacing for a short interval. Weight each clipped interval by its actual length and place its sample inside that interval. The weight error is reproducible from the shader arithmetic. Its visible magnitude was not measured on a GPU. |
| **Low** | `src/state/warp-advice.ts:102`, `src/state/store.ts:223` | **An exact tenfold mass edit can miss the warp adjustment.** Editing a settled, non-spinning hole from 10 to 100 solar masses gave a computed time-scale ratio of `9.999999999999998`. After the settling interval the store still had warp `0.001` and no advice. Compare the threshold with a small relative tolerance and test actual mass edits at both tenfold boundaries. |
| **Low** | `src/ui/orbit/model.ts:321` | **Retrograde orbital periods display as “none.”** At **10 M**, the panel model gave an azimuthal frequency of `−0.0316228` and an orbital period of “none,” while its circular-orbit readout gave **198.69 M**. The formatter rejects a negative frequency before taking its absolute value. Accept a finite, nonzero azimuthal frequency and use its magnitude for the period. |

## Ten README claims checked

| README line | Claim | Result at `11cca991` |
|---|---|---|
| 30 | 27 known black holes | **Matches.** `KNOWN_HOLES` contains 27 entries. |
| 42 | 25,723 sky stars | **Matches.** The two committed catalogues decode to 8,874 and 16,849 records. |
| 51 | 11 throwable star types | **Matches.** `STAR_TYPES` contains 11 entries. |
| 55 | Five ship scenes | **Matches.** The ship scenario module exports five. |
| 80 | Eight disruption scenes | **Matches.** The gas scenario module exports eight. |
| 85 | Nine large moons | **Matches.** `MOONS` contains nine entries. |
| 96 | GW190412 was the pair “whose overtone was first heard” | **Low — correct the terminology.** `src/physics/merger/modes.ts:3` identifies the **(3,3) higher harmonic**. `src/physics/merger/notes.ts:142` says the model includes only the longest-lived tone of each harmonic. Describe GW190412 as revealing a higher harmonic and use the same terminology for the voices at `README.md:106`. |
| 112 | 17 main tour stops | **Matches.** `STOPS` contains 17. The four branches separately contain 5, 5, 4 and 5 stops. |
| 115 | 19 missions | **Matches.** The exported `MISSIONS` list contains 19. |
| 222–223 | The regular suite spans 260 files | **Low — stale count.** Applying the include and exclude patterns at `vitest.config.ts:13` to the committed inventory gives **262** files. Refresh the figures from a full release run or date them to the commit measured. I did not independently verify the adjacent 2,790-test total. |

## Privacy, licensing, and public assets

- **Medium — the published third-party notice omits the declared star-data exception.** `data-src/stars/SOURCE.md:23` specifies three credit locations. I found the ESA credit in the catalogue headers and the sky note. The third location, repository-root `THIRD-PARTY-NOTICES.md:3`, omits Ergosphere and Hipparcos, and `tools/build-site.mjs:176` copies that file into the public site. Add both catalogue filenames, ESA attribution, the CC BY-NC 3.0 IGO licence and the adaptations. Include Ergosphere in the existing Preact and Signals entry.
- **Low — the JPL provenance records disagree.** `architecture.md:340` calls the material a public-domain US government work. `data-src/SOURCES.md:216` records that JPL published the article with the author’s permission and that the source review could not confirm that licence status. The tracked extract identifies the numerical table used. Bring the architecture statement into line with that evidence. I found no second declared non-MIT runtime asset missing a notice, but the committed evidence does not establish public-domain status for the JPL source.
- I found **no private user paths, private-network endpoints, machine-specific hostnames, credentials or private keys** in the tracked-file scan. The four PNGs contained image chunks only. I also checked the two binary star assets, including the compressed catalogue.

## Checked and found correct

- **76 focused Vitest tests passed across six files** covering shader warming, embedding geometry, radial potentials and frequencies, exposure, and bloom. The display and true-colour meters select 16 and 4 stops respectively, and the display bloom ceiling scales with exposure.
- The packed lens preserves hit-distance bits through its integer target and unpack pass. In a numerical check of `lensShadowFront` for a unit-mass hole 100 M away, the on-axis front was **94.80385 M**, the limb was **100 M**, and an interior start returned the documented sentinel.
- The gas volume is disabled on the phone tier and on the packed several-hole path. The volume-weight probe returned **0, 0.5 and 1** for otherwise identical compact particles at those display-stretch fractions. The revised disruption camera distance follows the requested return time and the scene camera’s 0.8-radian field of view.
- A Roche-system simulation of Jupiter passing a 10-solar-mass hole produced one torn event at **0.987 tidal radii** on the deep pass and none on a pass with closest approach at three tidal radii. A throw two simulation seconds from closest approach at warp `0.001` correctly selected `0.1`, bringing the wall-clock wait from 2,000 seconds to 20.
- Inside the app, I traced the relative Vite base, manifest, icons, catalogue fetches, worker and audio worklet. Their paths support a subfolder deployment, and I found no production import of a development page. I also checked the committed phone-sheet sizing and layout code. Remaining verification limits are the full production build, a deployed Pages request, physical-phone interaction, and browser/GPU rendering and startup timing.
## Status (orchestrator, 2026-12-05)

| Finding | Status |
|---|---|
| Pages never builds Ergosphere (no manifest entry) | Expected before release: the manifest entry is added in the release commit |
| A paused pair stays on the one-hole preview | Fixed: T06 Rev 10, T04 Rev 10 (EOWC-FIX-20261205-240) |
| A comparable-mass hole suppressing another's disruption | Fixed: T22 Rev 8 (EOWC-FIX-20261205-238) |
| The throw tool applying disabled tides | Fixed: T20 Rev 7 (EOWC-FIX-20261205-239) |
| Trace a ray reporting sky through a planet | Fixed: T20 ray fix (-238) |
| Orbit explorer calling an unstable circular orbit plunging | Fixed: T35 Rev 2 (-238) |
| Gas brightness depending on the march's subdivision | Fixed: T04 Rev 10 (-240) |
| Exact tenfold mass edit missing the warp adjustment | Fixed: T13 Rev 7 (-238) |
| Retrograde periods shown as none | Fixed: T35 Rev 2 (-238) |
| README terminology for GW190412; stale test count | Fixed in the README (EOWC-DOC-20261205-237; counts refreshed at release) |
| Third-party notice missing the star-data carve-out | Fixed (-237) |
| JPL provenance statements disagreeing | Fixed in architecture.md (-237) |
