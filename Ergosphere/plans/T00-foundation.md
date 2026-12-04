---
id: T00
title: Foundation, contracts and integration
status: in-progress
milestone: first-version
owner: designer (Claude Fable 5.2), then the orchestrator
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
updated: 2026-12-04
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
- [ ] The remaining contracts above, with tests
- [ ] `src/registry/` with tests
- [ ] `THIRD-PARTY.md` (what the build ships that is not ours; feeds the repository's notices)
- [ ] Integration tests in `tests/integration/` as modules land (a scenario runs headless in Node: worker core + dynamics + data)
- [ ] README (at release)

## Contract change requests

Each request is recorded here with who asked, what changed and why.

(none yet)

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
- 2026-12-04. `npm run check` includes `plans:check` and the GLSL gate, so CI refuses a plan
  overlap or a mediump shader, not only a type error.
