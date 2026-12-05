# Codex review 1 (2026-12-05)

An independent review of the committed code by Codex (GPT-6.2-Astra), read-only, run by the orchestrator. Each finding was routed to its owning plan; the status of each is at the end.

I found **four high-severity and seven medium-severity defects** in the requested scope. The most consequential is in horizon capture. A scene accepted by the validator can turn a one-solar-mass hole into a `2.96 × 10^143`-solar-mass hole in one step.

I reviewed committed source through `2d9b6eb`, including the in-scope changes committed while the review was underway. The numerical reproductions used code verified against its Git blobs. I made no file changes. I did not run the full test suite or a browser/GPU session. The two rendering findings below are identified as source traces.

## High severity

1. **Horizon capture can corrupt the hole’s mass and reverses the effect of negative-energy infall.** `momentumFromVelocity` floors an invalid timelike normalization at `1e-300`. `swallow` then accepts the resulting enormous energy because it is finite and positive. Conversely, it replaces a physically valid negative Killing energy with the body’s positive rest mass. **Reproduced in `SimCore`** with a unit Schwarzschild hole and a `10^-6`-mass planet at `(1.99, 0, 0)` with coordinate velocity `(-0.3, 0.9, 0)`. The validator accepted the scene, and one step raised the hole’s mass to `2.9648 × 10^143`. A separate timelike Kerr capture with specific energy `−0.34060` added `10^-6` instead of subtracting `3.406 × 10^-7`. **Fix:** check that the local velocity is future-directed and timelike before converting it to momentum. Reject or repair invalid capture states and apply the signed conserved energy for valid ones. [absorb.ts:131](../../src/sim/core/absorb.ts:131) · [geodesic.ts:230](../../src/physics/kerr/geodesic.ts:230)

2. **A large simulation step can erase the merger ringdown from the gravitational-wave history.** When a step ends past the model’s expiry, the merger system removes the model before the GW system samples the interval the step just crossed. **Reproduced with both systems active** in the same equal-mass binary. At simulation time `4066.512889`, small advances gave a quadrupole component `Q̈xx = −0.177749455`, matching the analytic model’s `−0.177749461`. A single advance across the end of ringdown gave exactly zero at that same sample. **Fix:** retain the model until the GW sampler has consumed its final overlapping interval, or split the step at model expiry and sample before removal. [merger/engine.ts:541](../../src/sim/systems/merger/engine.ts:541) · [gw/engine.ts:294](../../src/sim/systems/gw/engine.ts:294)

3. **Giving a probe mass makes it pull on other bodies.** The editor permits probe masses up to one solar mass and explicitly says a probe pulls on nothing. The Newtonian pair loop uses its mass as a gravitational source. The GW calculation also includes it in the source mass sums. **Reproduced with the standard forces:** a unit-mass probe placed `10^6` simulation units from a stationary unit-mass planet accelerated the planet toward it at `9.99991 × 10^-13`. Changing a probe setting can therefore change the orbit being observed. **Fix:** give probes zero active gravitational mass in force and GW source calculations while preserving their response to the surrounding field. [newton.ts:78](../../src/physics/nbody/newton.ts:78) · [gw/engine.ts:105](../../src/sim/systems/gw/engine.ts:105) · [Inspector.tsx:536](../../src/ui/editor/Inspector.tsx:536)

4. **The WebGL fallback gives empty sky an opaque depth one render unit from the camera.** On a device without renderable float targets, the distance attachment becomes normalized `R8`. The distance shader writes the sky sentinel `1e30`, which that attachment stores as `1`. Composition then interprets `1` as a real hit distance. A planet or trail farther away fails its depth test even against empty sky. **Verified by tracing** format negotiation, the distance write, and the composition shader. **Fix:** use an encoding the fallback target can represent. Writing zero for unavailable depth would work with the existing `lensDistanceSafe(0)` sky handling, provided all distance consumers use the same decoding. [formats.ts:49](../../src/gfx/formats.ts:49) · [pipeline.glsl.ts:83](../../src/render/pipeline/pipeline.glsl.ts:83) · [pipeline.glsl.ts:105](../../src/render/pipeline/pipeline.glsl.ts:105)

## Medium severity

5. **Saving and reloading during a merger changes its outcome in time.** `exportScene()` records bodies and simulation time but omits the active merger model, its start time, and its stage. Loading reconstructs the systems from the bodies. Undo and redo use the same scene representation. **Reproduced** by exporting an equal-mass binary two simulation units before its scheduled peak. Reloading moved the peak from `4063.9153` to `4067.7246`. A save during ringdown contains only the remnant, leaving no pair from which to reconstruct the outgoing waveform. **Fix:** add a versioned, optional merger checkpoint to scene export and restore, including the inputs and timing needed to resume an active waveform. [core.ts:343](../../src/sim/core/core.ts:343) · [core.ts:778](../../src/sim/core/core.ts:778) · [history.ts:169](../../src/state/history.ts:169)

6. **The Kerr shadow readout becomes hundreds of gravitational radii wide near the spin axis.** `shadowCurve` always emits the equatorial photon-orbit endpoints, even when their squared vertical screen coordinate is negative at the observer’s inclination. Their horizontal coordinates then grow as `1/sin(i)`. **Computed with the committed function:** for `M = 1` and `χ = 0.9`, the on-axis width is `9.832 M`. At just one degree off-axis, the 65-sample call returns only three points spanning `554.46 M`. The editor derives its width from these points. **Fix:** solve for the two endpoints where the squared vertical coordinate is zero at the chosen inclination, sample between them, and use the polar limit near the axis. [radii.ts:219](../../src/physics/kerr/radii.ts:219) · [derived.ts:118](../../src/ui/editor/derived.ts:118)

7. **A perfectly head-on collision of two nonspinning holes produces a rapidly spinning remnant.** The quasi-circular fit supplies a nonzero spin magnitude even when both input spins and the orbital angular momentum are exactly zero. The direction then comes from a fallback axis. **Computed:** two equal, nonspinning holes with relative position `(20, 0, 0)` and velocity `(−0.1, 0, 0)` produce `χ = (0, 0, 0.68646)`. The code flags the fit as outside calibration but still installs the spin on the remnant. A symmetric head-on collision cannot select that spin axis. **Fix:** handle the zero-spin, zero-orbital-angular-momentum limit explicitly and pass the symmetry-consistent spin to the ringdown model. [remnant.ts:201](../../src/physics/merger/remnant.ts:201) · [remnant.ts:207](../../src/physics/merger/remnant.ts:207)

8. **Loading a scene can pause simulation advances for three seconds.** The app counts each expected worker reply, but each animation frame can see only the latest snapshot and decrements the counter once. If an outstanding advance and a new load both reply between frames, the loop waits for a reply that already arrived. **Reproduced** by delivering the two replies between frames. The new scene rendered, but the loop sent no advance for 180 frames at 60 Hz. **Fix:** acknowledge each reply when the worker client receives it, using a response counter or command sequence number. Rendering can still use the latest snapshot. [loop.ts:101](../../src/app/loop.ts:101) · [boot.ts:232](../../src/app/boot.ts:232)

9. **Moving a black hole while paused leaves the probe HUD reporting the old radius.** The readout cache key contains the probe’s absolute position and velocity, the hole index, mass, and spin magnitude. It omits the hole’s position, velocity, and spin direction, although the cached values depend on the relative state. **Reproduced in `SimCore`:** with a probe at `x = 20`, moving a unit Schwarzschild hole from `x = 0` to `x = 10` updated the clock rate to `√0.8` but left the displayed radius at `20 M`. The correct radius is `10 M`. **Fix:** invalidate the readout on relevant world edits or key it on the relative state, frame, and tidal contributors used to compute it. [probe/system.ts:402](../../src/sim/systems/probe/system.ts:402)

10. **The aiming UI can label an escaping radial launch as captured.** `captureAim` decides the outcome from angular-momentum magnitude alone. An outward unbound orbit can have zero angular momentum and no future horizon crossing. **Reproduced** at `r = 100 M` around a Schwarzschild hole with outward radial velocity `0.3`. The code computed `E = 1.04054`, `L = 0`, and `captured = true`. The orbit solver classified it as unbound. The UI uses the incorrect result while a trajectory prediction is unavailable. **Fix:** include radial direction and the existence of a future turning point in the outcome decision. [capture.ts:119](../../src/interact/capture.ts:119) · [aim.ts:154](../../src/interact/aim.ts:154)

11. **Failure of the final post-processing pass suppresses the renderer’s fallback.** The pipeline decides whether to present its fallback by counting successful post-layer calls. Exposure can return successfully without drawing anything, and bloom writes to intermediate targets. If `post.output` fails to initialize or draw, those other layers still suppress the fallback, leaving a blank or stale scene. **Verified by tracing** `drawStage`, the three registered post layers, and the fallback condition. **Fix:** track whether a layer successfully presented to the requested output target and run the fallback whenever presentation failed. [pipeline.ts:507](../../src/render/pipeline/pipeline.ts:507) · [post/layer.ts:207](../../src/render/post/layer.ts:207)

<details>
<summary>Published-formula comparison record</summary>

```json
{
  "literature_grounding": {
    "claim": "The implemented PN terms and the four stored QNM fits reproduce the cited coefficients.",
    "mode": "correctness",
    "date_utc": "2026-12-05",
    "tools": ["arXiv HTML and PDF via web"],
    "queries": ["(358b)", "(359b)", "(359e)", "(371)", "1.5251"],
    "sources": [
      {"id": "arXiv:1310.1528v5", "title": "Post-Newtonian Theory for Gravitational Waves", "authors_year": "Blanchet, 2024", "venue": "Living Reviews in Relativity", "url": "https://arxiv.org/html/1310.1528v5"},
      {"id": "arXiv:gr-qc/0512160", "title": "Gravitational-wave spectroscopy of massive black holes with the space interferometer LISA", "authors_year": "Berti, Cardoso and Will, 2006", "venue": "Physical Review D", "url": "https://arxiv.org/pdf/gr-qc/0512160"}
    ],
    "compared": "Instantaneous radial and velocity terms at 1PN, 2PN, 2.5PN and 3.5PN, the leading circular tail factor, and the frequency and quality-factor coefficients for the four implemented QNM modes.",
    "outcome": "confirmed",
    "detail": "The compared signs and coefficients agree, including all 24 QNM coefficients.",
    "residual_gaps": "The circular tail comparison does not validate eccentric hereditary radiation reaction or the application's force taper.",
    "principle": "candidate principle (parked, RHACO-DLB-20260626-003) — Grounding Against the Literature"
  }
}
```

</details>

## Checks that passed

- **Kerr metric and tetrads.** Across nine single-hole cases including the spin axis and `χ = 0.998`, the metric times its inverse agreed with the identity within `2.3 × 10^-16`. The tetrad inner products agreed with the Minkowski metric within `6.7 × 10^-16`.
- **Dynamics, disk, and tidal limits.** IAS15 advanced a harmonic oscillator through ten periods with final component error below `2.6 × 10^-14`. The Schwarzschild disk returned zero flux at the ISCO, efficiency `0.05719096`, and face-on redshift factor `0.8660254` at `12 M`. The solar-star fallback-time calculation gave `40.95` days for a `10^6`-solar-mass hole.
- **Published coefficients.** The implemented 1PN, 2PN, 2.5PN, and 3.5PN terms and the leading circular tail factor matched the cited equations. All 24 frequency and quality-factor coefficients for the four implemented quasinormal modes matched the published tables. [Blanchet, equations 357–359 and circular-orbit results](https://arxiv.org/html/1310.1528v5) · [Berti, Cardoso and Will, Tables VIII–IX](https://arxiv.org/pdf/gr-qc/0512160#page=41)
- **Share links and privacy.** The share decoder limits encoded input to 200,000 characters and inflated output to 2,000,000 bytes before scene validation. I found no in-scope path from a shared label to a raw HTML insertion sink. The committed-file scan found no matches for the checked absolute user-home paths, desktop/laptop hostname patterns, or private-key headers.
## Status (orchestrator, 2026-12-05)

| # | Finding | Status |
|---|---|---|
| 1 | Horizon capture corrupts the hole's mass | Fixed: T02 Rev 2, T08 Rev 4 (EOWC-FIX-20261205-175, -176) |
| 2 | Large step erases the ringdown | Fixed: T25 Rev 2 (EOWC-FIX-20261205-173) |
| 3 | A probe with mass pulls on bodies | Fixed: T07 Rev 5, T25 Rev 2 (-173, -176) |
| 4 | Fallback depth encoding | Fixed: T06 Rev 3, T01 Rev 2 (-174) |
| 5 | Save and reload mid-merger changes its timing | Documented as an approximation in the merger notes (T25 Rev 2) |
| 6 | Shadow width near the spin axis | Fixed: T02 Rev 2 (-175) |
| 7 | Head-on merger leaves a spinning remnant | Fixed: T24 Rev 3 (-176) |
| 8 | Loop stall after a load | Routed to T14 (shell integration) |
| 9 | Probe read-out after moving the hole | Fixed: T19 Rev 2 (-176) |
| 10 | Outward throw labelled captured | Fixed: T20 Rev 2 (-176) |
| 11 | Post fallback suppressed | Fixed: T06 Rev 3 (-174) |
