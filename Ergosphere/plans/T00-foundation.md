---
id: T00
title: Foundation, contracts and integration
status: in-progress
milestone: first-version
owner: orchestrator (contracts and registry written by the designer, Claude Fable 5.2)
owns:
  - src/contracts/
  - tests/contracts/
  - src/registry/
  - tests/registry/
  - tests/integration/
  - package.json
  - package-lock.json
  - tsconfig.json
  - vite.config.ts
  - vitest.config.ts
  - vitest.slow.config.ts
  - eslint.config.js
  - scripts/check-task.mjs
  - scripts/check-glsl.mjs
  - architecture.md
  - AGENTS.md
  - CLAUDE.md
  - README.md
  - plans/BACKLOG.md
  - docs/reviews/
  - docs/screenshots/
  - THIRD-PARTY.md
depends: []
updated: 2026-12-05
---

# T00 Foundation, contracts and integration

## Goal

Give every other task something fixed to build against: the toolchain, the frozen contracts in
`src/contracts`, the plug-in points in `src/registry`, the working guide and the plan set. Then
integrate: route defects, commit each unit, keep the build releasable.

## Approach

The scaffold exists (see Progress). What remains before wave 1 starts is the contracts and the
registry. Write them in this order; each file starts with a comment block saying what it fixes
and why. Types only, plus the few pure functions everyone must compute identically. Keep them
small: a contract nobody needs yet is a contract somebody will have to change.

### `src/contracts/units.ts` (written)

Sim units and the display-unit table (architecture §6).

### `src/contracts/math.ts`

`Vec3 = readonly [number, number, number]`, `Quat = readonly [x, y, z, w]`, `Mat3`. Pure
helpers: `add, sub, scale, dot, cross, norm, normalize, lerp, quatFromAxisAngle, quatRotate,
quatMul, basisFromAxis(z)` (a right-handed orthonormal basis whose third vector is `z`; every
module that rotates into a hole's spin frame must use this one so they agree on the other two
axes).

### `src/contracts/physics.ts`

- `SPIN_MAX = 0.998`, `MAX_HOLES = 4`, `MAX_SPHERES = 8`.
- Law selection (architecture §5.5): `LIGHT_RATIO = 1e-3`, `GEODESIC_RANGE_M = 1000`,
  `GEODESIC_BLEND_M = 2000` (law 2 has full weight inside the first, none outside the second),
  `PN_MIN_COMPACTNESS` (below it law 3 is skipped), and the pure function
  `lawWeights(massI, massJ, kindJ, distance): { newton, geodesic, pn }` with its tests. The
  worker, the fluid and the throw tool's predictor all call it.
- `HoleParams { mass: number; chi: Vec3; pos: Vec3; vel: Vec3 }`.
- `DiskSpec { mdot: number /* Eddington units */; outer: number /* in M */; displayKelvin: number | null /* null = true colour */ }`.

### `src/contracts/scene.ts`

Plain JSON, immutable, versioned (`v: 1`).

- `BodyKind = 'blackhole' | 'star' | 'planet' | 'probe' | 'cloud'`.
- `BodyCommon { id: string; name: string; mass: number; pos: Vec3; vel: Vec3; color?: string }`
  (sim units; velocity in units of c).
- `BlackHoleBody { kind: 'blackhole'; chi: Vec3; disk: DiskSpec | null }`
- `StarBody { kind: 'star'; radius: number; teff: number; polytrope: 1.5 | 3; type?: string }`
- `PlanetBody { kind: 'planet'; radius: number }`
- `ProbeBody { kind: 'probe'; tau: number; piloted: boolean }`
- `CloudBody { kind: 'cloud'; radius: number; temperature: number }`
- `Scene { v: 1; name: string; t: number; bodies: Body[]; focus: string | null; camera: CameraPose | null; view: ViewSettings; observer: GwObserver }`
- `ViewSettings`: overlay switches, `trueColour`, bloom, exposure trim, wave grid and slice
  switches and exaggeration.
- `validateScene(unknown): { scene: Scene; repairs: string[] }`: a share link is untrusted
  input. Clamp spin to `SPIN_MAX`, drop NaN, cap the body count (64 massive bodies), make ids
  unique.

### `src/contracts/sim.ts`

- `SimCommand`: `load {scene}`, `advance {until, budgetMs}`, `addBody`, `removeBody`,
  `editBody {id, patch}`, `thrust {id, accel: Vec3 /* ship frame */}`, `accrete {holeId, mass,
  angMom: Vec3}`, `report {system, payload}` (main-thread systems such as the fluid talking to
  their worker half), `exportScene`, `setOption`.
- `SimSnapshot { t; rev; n; state: Float64Array /* n x BODY_STRIDE */; meta?: BodyMeta[] /* only
  when rev changed */; events: SimEvent[]; warpAchieved; limiter: 'none' | 'cpu' | 'fluid' |
  'paused'; diag: { energy; angMom: Vec3; steps; dt }; extras: Record<string, unknown> }`.
  `BODY_STRIDE` and the named offsets (`POS, VEL, MASS, CHI, RADIUS, TAU`) are constants here.
- `SimEvent`: `capture`, `collision`, `merger-start`, `merger-peak`, `remnant`, `resolve-star`,
  `swallowed-whole`, `escape`, each with the ids and the time.
- `World` (what a system sees): the structure-of-arrays state, `t`, `holes()`, `addBody`,
  `removeBody`, `emit(event)`, `rng` (seeded).
- `SimSystemDef { id; order; create(world): SimSystem }`, `SimSystem { accel?(world, out);
  afterStep?(world, dt); onCommand?(cmd); onReport?(payload); snapshot?(extras); claim?(i):
  boolean }`. `claim` lets a system take a body out of the ordinary force law (the merger system
  does, for the two holes).

### `src/contracts/render.ts`

- `QualityTier = 'phone' | 'laptop' | 'desktop' | 'ultra'` and `TIER_BUDGET` with the table of
  architecture §7.
- `RenderFrame { origin: Vec3 /* sim, Float64 */; unit: number /* sim lengths per render unit */; holeId: string | null }`.
- `CameraState { pos: Vec3 /* sim */; u: [t, x, y, z] /* four-velocity */; tetrad: 4 x 4
  /* rows e0..e3 in Kerr-Schild components */; fovY: number; rig: string }` and
  `CameraPose` (the JSON form saved in a scene).
- `Stage = 'lens' | 'scene' | 'post' | 'overlay'`.
- `FrameContext { gfx; tier; budget; time; dt; camera; frame; snapshot; view: ViewSettings;
  targets: StageTargets; size }`.
- `RenderLayerDef { id; stage; order; create(gfx): RenderLayer }`,
  `RenderLayer { resize?(w, h); draw(ctx: FrameContext); dispose() }`.
- The names of the shared GLSL chunks and who owns each: `kerr` (T02), `lensmap` (T02), `disk`
  and `blackbody` (T03), `tonemap` (T06), `sphkernel` (T21).

### `src/contracts/camera.ts`, `gw.ts`, `sph.ts`, `ui.ts`, `notes.ts`, `scenario.ts`, `hook.ts`

- `CameraRigDef { id; create(services): CameraRig }`, `CameraRig { update(dt, input, snapshot): CameraState; pose(): CameraPose }`.
- `GwObserver { distance; inclination; azimuth }`; `GwHistory { dt; t0; count; q2: Float32Array
  /* count x 6: second time derivative of the trace-free quadrupole, xx xy xz yy yz zz */ }`;
  `strainAt(history, observer, t): { plus; cross }` (pure; the panel, the grid, the slice and
  the audio must agree).
- `SphPoolSpec`, `SphReport { poolId; accreted: { holeId; mass; angMom }[]; bound; unbound; com: Vec3; comVel: Vec3 }`.
- `PanelDef { id; title; order; dock: 'left' | 'right' | 'bottom' | 'modal'; component }`,
  `ToolDef`, and `AppServices` (what a panel or tool is handed: the snapshot signal, `send`,
  `edit(label, patch)` with undo, the unit preferences and one `format(value, dimension)`, the
  view settings, the camera, the selection).
- `PhysicsNote { id; feature; title; body; approximations: string[]; sources: Source[] }`.
- `ScenarioDef { id; title; blurb; group; needs: string[] /* system ids; hidden until present */; build(): Scene }`.
- `ErgosphereHook`: `ready`, `error`, `state()`, `load(id)`, `selfTest()`, `shadow()` and the
  few other read-outs the smoke test uses (architecture §10). T17 asks for additions here.

### `src/registry/`

One file per plug-in point (`layers.ts`, `systems.ts`, `panels.ts`, `tools.ts`, `scenarios.ts`,
`notes.ts`), each an `import.meta.glob(..., { eager: true })` over the pattern in architecture
§3, sorted by `order`, with a test that ids are unique. `systems.ts` must be importable in the
worker (no DOM imports reachable from it).

What a plug-in file exports, by name, always as a list so a folder can contribute several:
`layer.ts` exports `layers: RenderLayerDef[]`; `system.ts` exports `systems: SimSystemDef[]`;
`panel.tsx` exports `panels: PanelDef[]`; `tool.ts` exports `tools: ToolDef[]`; `scenarios.ts`
exports `scenarios: ScenarioDef[]`; `notes.ts` exports `notes: PhysicsNote[]`. A file that
matches a pattern but lacks the export is a registry error naming the file, not a silent skip.
Decide when writing the registry whether panels and tools load eagerly or on first use, and
record it; layers and systems are eager.

## As written (2026-12-04)

The contracts and the registry exist and are frozen from here. Where the files differ from the
sketch above, the files are right; the differences, each for a reason:

- `lawWeights(massI, kindI, massJ, kindJ, distance)` takes both kinds. With only `kindJ` it
  could not know that body J is itself on I's geodesics, and the post-Newtonian term would be
  counted on one side of such a pair. Post-Newtonian terms switch on by compactness
  (`PN_COMPACTNESS_OFF` to `_ON`), not by kind, so Mercury round the Sun and S2 beyond the
  geodesic range both precess.
- `SimSnapshot.meta` is always present on the main thread; the client keeps it between
  revisions. Every reader would otherwise need its own cache. Kinds live in `meta`.
- `BodyMeta.temperature` serves stars and clouds; `BodyMeta.ghost` marks a body resolved into
  fluid.
- `validateScene` never throws and returns `usable: false` with an empty scene for input that
  is not a scene.
- `CameraPose` has `offset` (the point looked at, relative to the target). `CameraState` has
  `moving`.
- `strainAt` takes the source's time and omits the light-travel delay; `sampleQ2` is exported
  for the readers that interpolate the history themselves. `GwHistory` is linear (oldest
  first) with an `origin`.
- `FrameContext` carries `sky`, `fluid`, `gw`, `lensSpheres` and `selection`, so the lens, gas
  and wave layers need nothing passed to them by name. `StageTargets` has `lens`, `scene` and
  `lensDistance`.
- `GfxCore` and `TargetCore` are the least a layer may assume; T01's types extend them.
  Contracts may not import `src/gfx`.
- `ui.ts` has `Readable<T>` in place of a signal type and a plain function in place of a
  component type, because contracts may not import Preact. `StoreServices` is what T13's store
  provides; `AppServices` adds `camera`, `openNote`, `caption` and `has`, which T14 supplies.
- `EditCommand` (`addBody`, `removeBody`, `editBody`) is the undoable subset of `SimCommand`.
- `SimSystem` hooks take the `World`; the hook is `claims`. Events add `probe-lost`,
  `system-disabled` and `refused`.
- `CameraRigDef.create()` takes no argument; rigs are found by a seventh glob, `src/**/rig.ts`
  exporting `rigs`, in `src/registry/tools.ts`. `InputFrame` is in the contract so the ship's
  rig reads the same input as the free camera.
- `ErgosphereHook` methods beyond `ready`, `error` and `state()` are optional so the scaffold
  conforms; `probe(name)` carries new read-outs without a contract change. The `Window`
  declaration lives in `hook.ts`; the placeholder `src/app/main.ts` was updated to use it.
- `createRng` (mulberry32), `smoothstep` and the `Mat3` helpers are in `math.ts`.
- `ScenarioDef` has `caption`, `order`, `warp` and `knownHole`; `PhysicsNote` has `order`.
- Registry lists load eagerly, panels and tools included: a list that is sometimes a promise
  would complicate every reader. A heavy panel defers its own weight.
- No barrel file: import from the contract file that defines the thing.

Not written, and not needed before wave 3: contracts for the tour and missions (T29 and T30
ask for them by change request when they start).

## Checks

- `npm run check`, `npm run build`, `npm run plans:check` pass.
- Contract tests: units against lookup values; `lawWeights` continuity across the band and its
  three limits; `validateScene` repairs a hostile scene and round-trips a good one; `strainAt`
  gives the textbook `h+ = (1 + cos^2 i)/2`, `hx = cos i` pattern for a circular binary;
  `basisFromAxis` is orthonormal and right-handed for any axis.
- Registry tests: every glob resolves; ids unique.

## Progress

- [x] Toolchain installed, pinned, building; `check`, `build`, `smoke` (boot only) pass
- [x] `architecture.md`, `AGENTS.md`, plans T00 to T31, `BACKLOG.md`
- [x] `scripts/check-task.mjs`, `scripts/check-glsl.mjs`
- [x] `src/contracts/units.ts` with tests
- [x] The remaining contracts above, with tests (2026-12-04; see "As written")
- [x] `src/registry/` with tests (2026-12-04)
- [ ] `THIRD-PARTY.md` (what the build ships that is not ours; feeds the repository's notices)
- [ ] Integration tests in `tests/integration/` as modules land (a scenario runs headless in Node: worker core + dynamics + data)
- [ ] README (at release)

## Contract change requests

Each request is recorded here with who asked, what changed and why.

- **CCR-1, 2026-12-04, from T13. Accepted.** `scene.ts` `capped()` could return a vector one
  rounding step above its limit, so `validateScene` on its own output reported the same repair
  again (T13 measured 10,797 of 40,000 random vectors). Now a vector within a relative 1e-9 of
  the limit passes, and a capped one is scaled to `max * (1 - 1e-14)`. Test added in
  `tests/contracts/scene.test.ts`. The 0.999 c speed cap itself is kept: a body saved while
  moving faster in coordinate terms (deep in a horizon's fall) is slowed on reload, which is
  recorded here as a known limit, not fixed.
- **CCR-2, 2026-12-04, from T15. Accepted.** `sim.ts` `BodyPatch` gains optional `polytrope`
  and `type`, so choosing a star type in the editor can update them. Additive: existing
  patches are unchanged. The worker (T08) applies them to star bodies and ignores them on
  other kinds.
- **CCR-3, 2026-12-04, from T15. Declined for now.** Scene name, rename, save, open and share in
  `AppServices`: the shell (T14) spreads the store into the services, so the editor
  feature-detects them; recorded in the backlog if a second consumer appears.
- **CCR-4, 2026-12-04, from T19. Accepted.** `SimSystem` gains optional `rates` (extra
  first-order state integrated on the integrator's own substeps), so the probe's proper time is
  integrated to the integrator's order instead of by quadrature in `afterStep`. Additive. T08
  Rev 2 concatenates the live systems' `rates` into the integrator's `extra`.
- **CCR-5, 2026-12-04, from T08. Accepted.** `SimEvent` gains `notice` for fallbacks and stuck
  steps, which went out as `refused`. Additive; T08 Rev 2 uses it.
- **CCR-6, 2026-12-04, from T07 Rev 2. Accepted.** `lawWeights`: a light body (below
  `LIGHT_RATIO` of a hole's mass) follows that hole's geodesics at every distance; the spatial
  blend between 1,000 and 2,000 M is gone. The blend drained orbits that crossed it (S14 lost
  0.32 percent of its semi-major axis per pass; with no band 3e-15). `GEODESIC_RANGE_M` and
  `GEODESIC_BLEND_M` remain as display and helper thresholds. Follow-ups: T07's S2 test of law 3
  must force law 3; T10's "Sun as a black hole" scene now differs from the star case by 3.4e-5
  in ten years and is being checked (T07 Rev 3); T22's GLSL mirrors the old blend and must
  follow.
- **CCR-7, 2026-12-04, from T20. Accepted.** `EditCommand` gains `batch` (several edits in
  order as one step: one undo entry, one snapshot revision), so a shower of thrown bodies undoes
  in one press. T08 applies each in order and settles once; T13 records one history entry.
- **CCR-8, 2026-12-04, from T29. Accepted.** `AppServices` gains optional `openPanel(id)` and
  `closePanel(id)`, so the tour and missions can open the waves panel or close themselves. The
  shell (T14) implements them. Also agreed: `has(id)` answers for render layer and tool ids as
  well as systems and panels, and the feature ids are `gas` (T23 layer), `gw.grid` and
  `gw.slice` (T26 layers), `waves` (T27 panel), `audio` (T28), `tde` (T22 system), `probe`
  (T19 system), `merger` and `gw` (T25 systems), `tour` and `missions` (T29, T30 panels).
- **CCR-9, 2026-12-05, from T28. Accepted.** `gw.ts` `sampleQ2` treats a time within a
  rounding step past either end of the history as the end, so asking for exactly
  `t0 + (count - 1) dt` no longer returns zeros (T28 heard it as a click every few frames).
- **CCR-10, 2026-12-05, from T33. Declined.** A `swarms` field on `Scene` would also need the
  worker's export and the store to carry it through undo, share links and saves; T33 keeps its
  belts and clusters keyed by a marker body, which already survives all three.
- **CCR-11, 2026-12-05, from T24/T25 (higher modes). Accepted.** `gw.ts`: `GW_STRIDE3 = 10` and
  optional `GwHistory.i3` (third derivative of the mass octupole) and `j2` (second derivative of
  the current quadrupole); `strainAt` adds their strain (Blanchet 2014 eq 178) only when both are
  present, so the (3,3) and (2,1) harmonics reach the panel and the sound. Applied by the
  requesting agent with tests; q2-only histories give exactly the old strain. The gw system
  attaches them only around a merger, to keep snapshots small.
- **CCR-12, 2026-12-05, from the performance measurement (`docs/performance.md`). Accepted.**
  `render.ts` `TIER_BUDGET.desktop.fluidParticles` 16,384 -> 8,192: at 16,384 a disruption
  played at about 1.3 percent of the asked warp; at 8,192 (as the laptop tier) it keeps up. The
  ultra tier keeps the pool cap of 16,384. The tidal notes and architecture section 7 follow.
- **CCR-13, 2026-12-05, from T34 (Roche disruption). Accepted.** `SimEvent` gains `torn` (t,
  bodyId, byId, mass) for a planet or moon torn apart inside its Roche limit. Additive.

## Rev 2 (2026-12-05): lazy plug-ins (backlog D6)

The first load was about 596 kB gzipped before the first picture (Fast 3G; 710 kB on a fast
line, where the faint stars also arrived first), against the 500 kB of architecture section 7,
with one 1,160 kB (415 kB gzipped) script. Panels and tools now load on first use; the main
thread no longer carries the worker's systems. Owner: the D6 loading unit (Claude Code agent),
with T14 Rev 5 and `vite.config.ts` authorised by the orchestrator for this unit.

- **Manifest** (`src/registry/manifest.ts`, `scan.ts`). `scan.ts` imports every panel, tool,
  system and note file eagerly, keyed by file. A plugin in `vite.config.ts` imports it in Node
  through Vite's `runnerImport` (stylesheets stubbed) and serves `manifestOf(scan)` as the module
  `virtual:ergosphere-registry`: per file, the ids, and for panels title, order, dock and icon,
  for tools title, order, icon and whether there is a palette. Nobody writes it by hand; adding a
  plug-in file is still all it takes. A file without its list or with a repeated id fails the
  build, naming the file. The dev server builds it again when a plug-in file is added, changed
  or removed. About 1.3 s of build time.
- **Lazy registry** (`lazy-core.ts`, pure; `lazy.ts`, the globs and the manifest). `has(id)` and
  the panel and tool lists answer from the manifest before any code loads; `loadPanel(id)` and
  `loadTool(id)` import the file once (again after a failure) and check that it still exports
  the id, naming the file if not.
- **The eager lists stay** (`panels.ts`, `tools.ts`, `systems.ts`, `notes.ts`) for the tests and
  for modules that need them whole; the app shell no longer imports them. `tools`, `panels`,
  `systems` and `notes` are marked `/* @__PURE__ */`.
- **Not lazy**: layers (the pipeline compiles them at boot), scenarios (the store, T13, imports
  them), rigs (the camera, T11, imports them from `tools.ts`).
- Checks: `tests/registry/lazy.test.ts` (the manifest equals the eager lists field by field;
  `has` answers before any load; a load gives the eager list's own object, once; stale entries
  and unknown ids are refused naming the file; a failed load is retried; the glob strings of
  `scan.ts`, `lazy.ts` and the eager lists are the same). `npm run check` PASS (209 files,
  2,402 tests). Measured: see T14 Rev 5.
- Open, for other owners: `src/camera/index.ts` imports `rigs` from `registry/tools.ts`, which
  keeps both tools' code in the first chunk (the lazy import cannot split it: Vite warns
  INEFFECTIVE_DYNAMIC_IMPORT). A rigs-only module, imported by the camera, would move it out.

## Decision log

- 2026-12-04. Raw WebGL2, no scene graph: the picture is a ray march and GPGPU passes; a scene
  graph's straight-line camera is the wrong model here.
- 2026-12-04. Kerr-Schild Cartesian coordinates for everything: regular at the horizon, no polar
  axis, one Hamiltonian for photons and bodies.
- 2026-12-04. One sim unit system with the Sun as the mass unit, not per-scene scaling: scenes
  combine, share links need no unit field, and Float64 has the range.
- 2026-12-04. Shader text in `*.glsl.ts` strings, not `.glsl` files: no plug-in, the chunk can be
  imported by a Node test, and the GLSL gate greps one extension.
- 2026-12-04. Plug-in points by glob rather than hand-kept lists: thirty plans in one tree must
  not all edit one file.
- 2026-12-04. The worker is the only owner of live state; the store keeps exported scenes for
  undo, reset and sharing. Two owners of a body's position would disagree within a frame.
- 2026-12-04. Preact with signals for the interface, as an earlier build of this repository
  proved with this exact toolchain.
- 2026-12-04. Kept the `DOM` lib alone in `tsconfig.json` (no `WebWorker`): worker files use
  `self.onmessage` and a cast to `Worker` for `postMessage`, which typecheck as they are, and the
  two libs declare conflicting globals.
- 2026-12-04. `npm run check` includes `plans:check` and the GLSL gate, so CI refuses a plan
  overlap or a mediump shader, not only a type error.
- 2026-12-05 (Rev 2). The manifest is built from the plug-in files at build time, not written by
  hand and checked by a test: in a tree where several agents add plug-ins at once a hand list
  goes stale, and `has` would answer wrongly until someone noticed.
- 2026-12-05 (Rev 2). Panels and tools load on first use, and none before the first picture
  (T14 Rev 5). This settles the Approach's open question: layers and systems eager, panels and
  tools lazy.
