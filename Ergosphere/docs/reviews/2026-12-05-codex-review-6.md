# Codex review 6, the last changes before release (2026-12-05)

A check by Codex (GPT-6.2-Astra), read-only, of the commits after review 5 (EOWC-...-242 to -248): the gas accumulation scale, the final QA fixes, the lens restructuring for load time, and the README and manifest entry. The status of each finding is at the end.

I’d fix the contradictory stellar outcomes before publishing. I reviewed commits **-242 through -248** at `c6873de`, excluding uncommitted edits. **All 2,857 ordinary tests passed across 264 files.** Paths below are relative to `Ergosphere/` unless marked otherwise.

| Severity | Location | Visitor impact and suggested fix |
|---|---|---|
| **High** | [src/sim/systems/tde/system.ts:288](../../src/sim/systems/tde/system.ts:288), line 300 | **Two holes can claim the same star in the same step.** I reproduced `swallowed-whole` for hole B and `resolve-star` for hole A, both at `t=1`. A visitor can see debris from a star the simulation just declared swallowed whole. Collect candidate encounters first, choose one deterministically, then emit its event and change the star’s state. |
| **Medium** | [src/missions/goals.ts:255](../../src/missions/goals.ts:255), line 270 | **“Swallowed whole” gives a false loss explanation.** At the mission’s default million-solar-mass setting, the worker emitted `swallowed-whole`, then `capture`. The mission reported “The star was torn apart completely.” Preserve the Hills-mass objective by distinguishing a direct plunge from an above-Hills-mass capture in the verdict and feedback. |
| **Medium** | [src/render/pipeline/pipeline.ts:551](../../src/render/pipeline/pipeline.ts:551), `src/render/lens/layer.ts:107` | **A paused one-hole scene can keep the coarse photon ring indefinitely.** In a 180-frame phone-tier probe, the ring program became ready at frame 60. The pipeline made 33 preview draws and zero ring-program draws because accumulation had already finished. Poll readiness independently of lens draws and restart accumulation when the ring program takes over. |
| **Medium** | [src/render/gas/gas.glsl.ts:381](../../src/render/gas/gas.glsl.ts:381), `src/render/gas/layer.ts:308` | **Faint debris can stay invisible after a sudden brightness drop.** At the starting scale of 2,048, a contribution of `1e-12` rounds to zero in binary16. If every contribution vanishes, the key pass retains its previous value and the asynchronous reader has no signal to raise the scale. Add a bounded upward scale probe when fluid exists but the meter finds no lit cells. |
| **Medium** | [src/render/gas/layer.ts:139](../../src/render/gas/layer.ts:139), lines 356 and 375 | **Lensed gas can dim for a frame when another star arrives.** The deposit uses the old scale before the splats select the lower scale for a partly intact star. Their later ratio corrects representable values, but light already clipped in the half-float atlas or gas output is lost. Choose the scale from the packed pools before either pass and reuse it for both. |
| **Medium** | [src/render/gw/gw.glsl.ts:338](../../src/render/gw/gw.glsl.ts:338), `src/render/gw/layer.ts:139` | **Tiled photos can fade the wave slice against the wrong surface.** Fragment coordinates and the depth texture are tile-local, while `u_viewport` holds the whole photo size. Fetch depth directly at `ivec2(gl_FragCoord.xy)` so the fade follows the shadow across tiles. |
| **Low** | [src/render/lens/lens.glsl.ts:154](../../src/render/lens/lens.glsl.ts:154), `dev/lens.ts:470` | The packed path clamps signed debug directions and unpacks alpha as `1`. The GPU comparison consequently classifies every ray as captured, invalidating its sky-direction and shadow checks. Use the direct float-output variant for the direction probe. |
| **Low** | `README.md:17`, `:282`, `:283`, `:289`, repository-root `challenges.json:187` | The latest recorded smoke run passed **143** checks. The tree contains **five** reviews and records a **third** visitor QA pass. Refresh those counts. Describe rays per **lens pixel** because the pipeline can upscale the lens image for display. |

**Ten README claims matched** the code, data, or test run: 27 known holes, 25,723 sky stars, 11 throwable star types, five ship scenes, eight disruption scenes, nine moons, 17 main tour stops, 19 missions, 2,857 tests and 264 test files. The picture captions match the assets and renderer, including the ship’s **90.14% / 6.75 days** and the ray’s **1.98 turns / order 3**. The Pages manifest validator accepted the directory, slug and media paths.

I found no further defect in ordinary packed colour, depth or sky output, linking before use, immediate gas-scene fallback to splats, phone-tier volume exclusion, fed-disk decay, or new and legacy share links. A mock resize and context restore during a pending binary build recovered and drew both holes. I did not run a fresh browser/GPU smoke test or deploy Pages.
## Status (orchestrator, 2026-12-05)

| Finding | Status |
|---|---|
| Two holes claiming one star in the same step | Fixed: T22 Rev 10 (EOWC-FIX-20261205-249) |
| A mission's verdict after a swallow | Fixed: T30 Rev 7 (-249) |
| A paused scene keeping the coarse photon ring | Fixed: T04, T06 (-250) |
| Faint debris invisible after a sudden drop | Fixed: T23 Rev 10, upward probe (-249) |
| Lensed gas dimming for a frame when a star arrives | Fixed: T23 Rev 10, one scale a frame (-249) |
| Wave slice fading against the wrong depth in tiled photos | Fixed: T26, and the same in T16's trails (-250) |
| Developer page direction probe through the packed output | Open: affects only the developer page `dev/lens.html` |
| README counts and "every pixel" wording | Fixed in the release commit |
