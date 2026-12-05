# Ergosphere: architecture

Ergosphere is a black-hole sandbox in the browser. A visitor opens a known black hole or builds
one, flies around it, and sees what a camera would see: the shadow, the photon ring, a disk that is
brighter on the side coming towards them. They throw stars, planets, gas and other black holes at
it and watch orbits bend, stars come apart and holes spiral together, with the gravitational wave
drawn, plotted and played. They can also ride a probe down a real geodesic and watch their clock
fall behind.

`§n` in plans and code comments means section n of this file. Where this file states a number
from the literature, the test that checks it is the authority, not this page (§12).

## 1. What the operator asked for

| Answer | Consequence |
|---|---|
| A sandbox of black holes "based on real physics", rich and detailed | Every method is named with its source (§5); every approximation is listed (§5.10) and shown to the visitor in a physics-notes panel |
| Desktop GPU first; phones get a reduced mode with touch | WebGL2 only. Quality tiers (§7) change resolution, step counts and particle counts, never the physics. Pointer events everywhere |
| Physically rendered | Per-pixel null geodesics in the Kerr metric, a Novikov-Thorne disk seen as a red- and blue-shifted blackbody, a real star catalogue, HDR and tone mapping (§5.2, §5.3, §7) |
| Free camera, a ship on a geodesic, throwing things in, an editor panel | One simulation with four ways in (§8). The ship is a body of the simulation; the free camera is an observer, not a body |
| Guided tour, missions, sound; no validation page | A tour and missions scripted over the same commands the UI uses (§8); sound from the computed waveform (§9); physics checked by unit tests against published values (§10) |
| Star eating by GPU fluid (SPH) | Self-gravitating SPH in fragment shaders, driven by exact Kerr gravity (§5.7) |
| Gravitational waves four ways | One wave-history contract feeds a rippling grid, a wavefront slice, a strain plot with spectrogram, and the audio; the lensed pair is the renderer's several-hole mode (§5.4, §5.6) |
| Known black holes with sourced values; a solar system to disturb | Data files where every value carries its source (§5.9) |
| Many agents in one tree for a week | Plans with disjoint paths against frozen contracts; features plug in by file name, not by editing a shared list (§3, §11) |

## 2. Stack

| Choice | Why |
|---|---|
| TypeScript 6, strict, `noUncheckedIndexedAccess` | The contracts are types; several agents write against them at once |
| Vite 8 | Static output with relative URLs (`base: './'`), worker bundling, `import.meta.glob` for the plug-in points |
| Raw WebGL2, no scene-graph library | The picture is a full-screen relativistic ray march plus GPGPU particle passes; both need exact control of float targets, multiple render targets and shader text. A scene graph draws straight-line perspective, which is the one thing this build may not assume. WebGL2 because the operator named Chrome, Edge and Firefox on desktop and phones as they are today; WebGPU stays an option for later behind the same layer interface |
| Shader source in `*.glsl.ts` template strings with named chunks | The same Kerr functions are needed by the lens pass, the particle passes and the overlays; one chunk, included by name. No plug-in, greppable by the GLSL gate, importable in Node tests |
| A Web Worker for the dynamics, in Float64 | Orbits span microseconds to years and metres to parsecs; that needs doubles and must not stall the frame |
| Preact 11 and `@preact/signals` | Many small numeric controls bound to one scene; signals redraw only what changed. About 5 kB, and already proven with this toolchain in this repository (its gotchas are in `AGENTS.md`). The only runtime dependencies |
| Canvas 2D for plots (strain, spectrogram, fallback rate) | Thousands of points redrawn each frame; no chart library needed |
| An AudioWorklet with our own DSP | The chirp is the computed strain, resampled; an oscillator node could not play it |
| vitest in Node, Playwright in GPU Chromium | Unit tests for every physics module against published values; the smoke test drives the built site under `/ergosphere/` |
| System fonts, no external requests | Nothing to license, nothing to fetch after the first load |

Node `>=24.14.1 <25`. Versions are pinned exactly in `package.json`; `AGENTS.md` lists them.

## 3. Layers

```
src/contracts        types, constants, units, the few pure helpers everyone must agree on    frozen
src/physics/kerr     Kerr-Schild metric, geodesic acceleration, radii, tetrads; the GLSL chunk     pure
src/physics/disk     Page-Thorne flux, temperature, blackbody colour table; the GLSL chunk         pure
src/physics/nbody    the integrator and the forces: Newtonian, post-Newtonian, Kerr geodesic       pure
src/physics/orbits   Kepler elements and state vectors, Peters' formulas                           pure
src/physics/merger   remnant fits, ringdown modes, the merger waveform, quadrupole strain          pure
src/physics/tidal    tidal radius, Hills mass, polytropes, fallback, the SPH kernel reference      pure
src/physics/probe    proper time, tidal tensor, local frames                                       pure
src/data             known black holes, the solar system, star types: values with sources          pure
src/sim/core         the worker: world state, stepping, time, capture and collision, snapshots     worker
src/sim/systems/*    plug-in systems of the worker: probe, tidal disruption, merger, wave history  worker
src/gfx              WebGL2 kit: context and capabilities, programs with chunks, targets, tiers
src/render/pipeline  the frame: stages, targets, adaptive resolution
src/render/*         one folder per layer: lens, sky, bodies, overlays, gas, gw, post
src/sph              the GPU fluid: particle textures and the passes that step them
src/camera           free camera, orbit camera; input mapping
src/ship             the ship: its view, its controls
src/state            the store (signals), scene edits, unit preferences, persistence, share links
src/ui/kit           controls; theme.css
src/ui/*             shell, catalog, editor, notes, probe, tde, gw, touch
src/interact         picking, placing and throwing bodies
src/audio            worklet, chirp, ambient sound
src/tour, src/missions   scripted content over the app's own commands
src/scenarios        ready-made scenes
src/registry         the plug-in points (globs), owned by T00
src/app              entry point and wiring
```

Rules, enforced by `eslint.config.js` and `scripts/check-glsl.mjs` where they can be:

- **Pure layers** (`contracts`, `physics`, `data`) import only each other. No DOM, no clock, no
  `Math.random`: a seeded generator is passed in. The same inputs give the same numbers in the
  worker, on the main thread and in Node. `sim` may read a clock (to keep to its time budget) but
  has no DOM.
- **`src/contracts` is frozen** once T00 is done. A change is a contract change request to the
  orchestrator, recorded in `plans/T00-foundation.md`.
- **One implementation of each formula.** The metric exists once in TypeScript (the Float64
  reference) and once in GLSL (the port), in the same folder under the same owner, with the same
  function names. The smoke test compares the two on the GPU (§10).
- **Features plug in by file name.** `src/registry` collects, with `import.meta.glob`:
  render layers (`src/render/*/layer.ts`), worker systems (`src/sim/systems/*/system.ts`), panels
  (`src/**/panel.tsx`), pointer tools (`src/interact/*/tool.ts`), camera rigs (`src/**/rig.ts`), scenarios
  (`src/**/scenarios.ts`) and physics notes (`src/**/notes.ts`). Each exports a list of
  definitions, each with an `id` and an `order`. A plan adds a feature by adding a file in a
  folder it owns; nobody edits a shared list, so plans do not collide.
- **The scene is plain immutable JSON** (`contracts/scene.ts`). The worker owns the live state;
  the UI edits by sending commands and reads snapshots. Nothing on the main thread integrates a
  massive body.

## 4. Data flow

```
 UI (Preact, signals) --edits--> state store --SimCommand--> worker: world (Float64)
                                                   |           integrator + forces + systems
 camera rigs <-- input                             |           events (capture, merger, disruption)
      |                                            v
      |                               SimSnapshot (per frame, transferable)
      v                                            |
 FrameContext = camera + snapshot + frame of reference + settings + quality tier
      |
      +--> render pipeline:  lens stage -> scene stage -> post stage -> overlay stage -> canvas
      +--> GPU fluid (src/sph): steps particle textures under the snapshot's gravity
      |        reports mass accreted, bound and unbound back to the worker (async readback)
      +--> wave history (from the worker) --> grid, slice, strain panel, audio worklet
```

**The frame is the clock.** Each animation frame the main thread asks the worker to advance to a
target simulation time (`advance`), the previous frame's time plus the frame's wall time
multiplied by the time warp. The worker integrates with adaptive steps until it gets there or its
budget of milliseconds runs out, and answers with a snapshot stamped with the time it reached.
When it falls short, or when the fluid's own time step is the limit, the UI shows the warp
actually achieved and which part is limiting it. The picture is drawn from the newest snapshot;
nothing extrapolates.

**Time warp** runs from about 1e-6 (a stellar-mass merger in slow motion) to about 1e9 (decades
per second). One simulation time coordinate serves everything: the time of a distant static clock
(§5.5). Proper times are extra state carried by the bodies that have a clock.

**The frame of reference for drawing.** The simulation stores absolute positions in Float64. The
GPU has Float32. So each frame the pipeline picks a `RenderFrame`: an origin (normally the focused
black hole or the barycentre of the holes on screen) and a length scale (that hole's mass, so the
horizon is of order 1). Everything sent to a shader is first subtracted and scaled in Float64 on
the CPU. No absolute simulation coordinate ever reaches GLSL.

## 5. Physics

### 5.1 Spacetime

One black hole is the Kerr solution in **Kerr-Schild Cartesian coordinates**:
`g = eta + 2 H l l`, with `H = M r^3 / (r^4 + a^2 z^2)`,
`l = (1, (r x + a y)/(r^2 + a^2), (r y - a x)/(r^2 + a^2), z/r)` and `r` the root of
`(x^2 + y^2)/(r^2 + a^2) + z^2/r^2 = 1` (Kerr 1963; Kerr and Schild 1965; the form in Misner,
Thorne and Wheeler 1973, and Visser 2007 for a review). Why these coordinates:

- They are regular on the horizon. A ray or a probe crosses it without a coordinate singularity,
  so the same code draws the view from inside.
- They are Cartesian. No pole on the spin axis, and a spin axis in any direction is a rotation.
- The inverse metric is as simple (`eta - 2 H l l`), so geodesics are Hamilton's equations of
  `Hm = (1/2) g^{mu nu} p_mu p_nu` with derivatives of `H` and `l` only. The same right-hand side
  serves photons (`Hm = 0`) in GLSL and bodies (`Hm = -1/2`) in TypeScript.

Radii used by overlays, the disk and the tests: horizon `r+ = M + sqrt(M^2 - a^2)`, ergosphere
`M + sqrt(M^2 - a^2 cos^2 theta)`, equatorial photon orbits and the innermost stable circular
orbit from Bardeen, Press and Teukolsky (1972). Spin is the dimensionless `chi = a/M`, capped at
0.998 in the UI (Thorne 1974).

### 5.2 The picture

For each pixel a photon is traced **backwards from the camera** through the metric by a
fourth-order Runge-Kutta step whose length scales with distance from the nearest horizon. Along
the way it can cross the disk's plane (§5.3), hit a body, enter a horizon (black), or leave for
the sky, where its final direction looks up the star map. This is the method of Luminet (1979)
for the Schwarzschild disk picture, and of James, von Tunzelmann, Franklin and Thorne (2015) for
Kerr and a moving camera; we trace single rays, not their ray bundles, and say so.

- **The camera is an observer with a four-velocity.** The free camera sits on the simulation's
  time slices (the unit normal of the Kerr-Schild time coordinate): far away that is a static
  observer, and unlike a static observer it exists inside the ergosphere and the horizon. The
  ship's camera has the ship's own four-velocity, so its view has the right aberration and
  Doppler shift. Either way the CPU builds an orthonormal tetrad in Float64 and the shader turns
  pixel directions into photon momenta with it.
- **The sky** is the Hipparcos Catalogue (ESA 1997), the 8,874 stars of V magnitude 6.5 or
  brighter, drawn once into an HDR cube map with each star's colour from its B-V index
  (Ballesteros 2012). Sampling a map through the lens conserves surface brightness, which is
  what lensing does; a magnified star becomes a brighter arc. The Yale Bright Star Catalogue
  was the first choice, but its archives give no permission to redistribute it (T05, observed
  2026-12-04). Hipparcos is CC BY-NC 3.0 IGO, "Credit: ESA": a data carve-out from this
  repository's MIT licence, named in its third-party notices. A Milky Way band is a build-out
  item.
- **A redshifted blackbody is a blackbody.** Along a ray `I_nu / nu^3` is conserved, so a
  surface at temperature `T` seen with redshift factor `g = E_observed / E_emitted` looks like a
  blackbody at `g T`. Colour and brightness come from one table of CIE 1931 XYZ against
  temperature (Planck's law integrated over the colour-matching functions). `g` contains the
  Doppler shift, the gravitational shift and the camera's own motion in one expression:
  `g = (p . u_camera) / (p . u_emitter)`.
- **Far away, no march.** A ray whose closest approach to every hole is beyond about 30 M is bent
  by the weak-field angle `4M/b` (plus the second-order term) and goes straight to the sky. Most
  pixels take this path. A hole smaller than a pixel is not marched at all.
- **Light travel time is ignored in the picture**: every ray sees the scene as it is now. Fast
  bodies are therefore drawn slightly out of place. Retarded time is used for the gravitational
  wave field, where it is the whole point (§5.6).

### 5.3 The disk

A geometrically thin, optically thick disk in the hole's equatorial plane from the innermost
stable circular orbit to an outer radius: **Novikov and Thorne (1973)** with the closed-form flux
of **Page and Thorne (1974)**, `F(r) = (3 M Mdot / 8 pi r^3) f(r, a)`. Temperature
`T = (F / sigma)^(1/4)`. The gas moves on circular geodesics, `Omega = sqrt(M) / (r^(3/2) + a sqrt(M))`,
so for one hole `g` needs only the ray's conserved energy and axial angular momentum. The
accretion rate is set in Eddington units; efficiency comes from the orbit's binding energy.
Emission is isotropic in the gas frame; nothing shines inside the innermost stable orbit; light
from the disk falling back on itself is ignored. The "disk accretion rate" in the editor changes
`Mdot`, and with it the temperature and brightness.

**Colour honesty.** A real disk around a stellar-mass hole peaks near ten million kelvin and one
around a quasar near a hundred thousand: to the eye both are the same blue-white, with brightness
the only gradient. The default view therefore maps the disk's peak temperature to a chosen
display temperature and keeps every ratio (including `g`) exact; a "true colour" switch removes
the mapping. The notes panel explains this. (James et al. 2015 went further for their film: an
artists' disk at about 4,500 K with the Doppler shifts left out. This build keeps the shifts.)

### 5.4 Several black holes at once

No exact metric of two black holes is known in closed form. The renderer uses a **superposed
Kerr-Schild** inverse metric, `g^{mu nu} = eta^{mu nu} - sum_i 2 H_i l_i^mu l_i^nu`, each term
in its own hole's rest position and spin frame, frozen at the current time. It is exact for one
hole, good when the holes are many gravitational radii apart, and only a picture in the last
orbits, where the true spacetime is known from numerical relativity alone (compare the
superposed metrics of Combi et al. 2021, and Bohn et al. 2015 for what a real merger looks
like). During the merger itself the two terms move together and hand over to one Kerr term with
the remnant's mass and spin (§5.6). The shader's uniform arrays hold up to four holes. The
visitor is told all of this where the pair is shown. The sum also stops being a Lorentzian
metric between close holes (for equal masses, at the midpoint, below about 8 M apart; T02
measured it): there `metricIsLorentzian` fails and observer frames fall back to the dominant
hole.

### 5.5 Motion

Everything that moves is integrated in the worker in **one coordinate time** by **IAS15**, the
15th-order adaptive Gauss-Radau integrator of Rein and Spiegel (2015) (after Everhart 1985). It
takes velocity-dependent forces, chooses its own step from microseconds to days, and keeps
energy to machine precision, which a sandbox with close encounters needs. It is written from the
paper; the reference implementation (REBOUND) is under the GPL and is not read or ported. If its
tests cannot be met, T07 may fall back to Dormand and Prince's 8(5,3) method and records that.

The acceleration on body `i` is a sum over bodies `j` of one of three laws:

1. **Newtonian**, always, unless replaced by 2 or 3.
2. **Kerr geodesic.** When `j` is a black hole, `i` is at least a thousand times lighter, and
   `i` is within about 1000 M of it: the exact coordinate acceleration of a geodesic of `j`'s Kerr
   metric in Kerr-Schild coordinates, `a^i = -Gamma^i_ab v^a v^b + Gamma^0_ab v^a v^b v^i`, in
   `j`'s rest frame. This is the test-body limit to all orders: perihelion advance, frame
   dragging, the innermost stable orbit and capture all come out of it. Probes are always
   "light".
3. **Post-Newtonian pairs.** When both are comparable and at least one is compact: the two-body
   relative acceleration at 1PN, 2PN and 2.5PN (radiation reaction) in harmonic coordinates
   (Blanchet 2014, Living Reviews; Kidder 1995 for the spin-orbit and spin-spin terms and the
   spin precession), applied pair by pair as collisional N-body codes do (Kupi, Amaro-Seoane and
   Spurzem 2006). The first version carries 1PN and 2.5PN; 2PN and spins are build-out.

Laws blend over a band of radius so nothing jumps. The joins are approximations (Kerr-Schild and
harmonic radii differ by about `M`; pairwise terms drop the three-body cross terms of the full
Einstein-Infeld-Hoffmann equations) and are listed in §5.10.

A body that crosses a horizon is absorbed: the hole gains its mass and angular momentum. Two
ordinary bodies that overlap merge inelastically. Two holes that close in hand over to the
merger model (§5.6); before that plan lands, they simply combine.

### 5.6 Mergers and gravitational waves

- **Inspiral** is the simulation itself: the 2.5PN term shrinks the orbit. Peters (1964) gives
  the decay and the time to merge, used by the tests and by a "skip to the last N orbits" control,
  since a real inspiral takes far longer than a visit.
- **The wave** from any set of bodies is the quadrupole formula,
  `h_ij^TT = (2G / c^4 D) P[ d^2 Q_ij / dt^2 ]` at retarded time (Einstein 1918; Peters and
  Mathews 1963). The worker keeps a history of the second derivative of the mass quadrupole of
  all massive bodies: the **wave history**, one contract that feeds all four displays and the
  sound. Any system radiates: an eccentric pair, a star whipping round a hole, three holes.
- **Merger and ringdown** of a pair of holes are not in the post-Newtonian equations. When the
  pair reaches the end of its stable orbits the merger system takes the two holes over and plays
  the closed-form "backwards one-body" waveform of McWilliams (2019) for the peak and ringdown,
  matched in phase and frequency to the inspiral; the ringdown frequency and damping time of
  the remnant come from the fits of Berti, Cardoso and Will (2006). If that model cannot be
  verified from the paper, T24 uses the "implicit rotating source" form of Baker et al. (2008)
  instead and records it.
- **The remnant**: final spin from Hofmann, Barausse and Rezzolla (2016), radiated energy from
  Barausse, Morozova and Rezzolla (2012), recoil from the fits of Gonzalez et al. (2007),
  Campanelli et al. (2007) and Lousto and Zlochower (2011, 2013) as assembled by Gerosa and
  Kesden (2016). The remnant gets that mass, spin and kick; planets left behind feel the mass
  that was radiated away.
- **Display** (§1): a grid of points displaced by the transverse strain at each point's retarded
  time, with the exaggeration factor printed beside it; a plane through the orbit coloured by
  the same field; a strain trace `h+`, `hx` and spectrogram for an observer at a chosen distance
  and inclination; and the lensed pair itself (§5.4).

### 5.7 Tidal disruption

A star is a point until it comes within a few tidal radii, `r_t = R* (M / m*)^(1/3)`, of
something heavy enough. Then it is **resolved**: replaced by particles laid down on a polytrope
(index 3/2 or 3 from its type; Lane-Emden solved numerically) moving with the star.

- **Fluid.** Smoothed-particle hydrodynamics (Monaghan 1992; Price 2012): cubic-spline kernel,
  adaptive smoothing length, ideal gas with `gamma = 5/3`, the standard artificial
  viscosity. By default the gas radiates away the heat of its shocks, the efficient-cooling limit
  of Bonnerot et al. (2016), so returning debris can settle into a ring near twice the
  pericentre; the visitor can choose the adiabatic case instead, in which it puffs up (Price et
  al. 2024). Self-gravity is the direct sum over all particles in the same pass. The sums run in
  **fragment shaders as all-pairs loops** over particle textures: 16,384 particles on a desktop
  GPU, 2,048 on a phone, shared between all the stars and clouds resolved at once. All-pairs was
  chosen over a neighbour grid for the first fluid because it needs no sorting, has no domain
  box (debris flies off to thousands of radii), gives exact self-gravity for free and is hard to
  get subtly wrong. A hashed-grid neighbour search to reach a hundred thousand particles is a
  build-out item behind the same interface.
- **Gravity of the hole** on each particle is the exact Kerr geodesic acceleration of §5.5, in
  the shader, with Newtonian fluid forces added: the approach of Tejeda, Gafton, Rosswog and
  Miller (2017). So the returning stream precesses, strikes itself and settles into a disk for
  the right reason.
- **Outcome.** Particles with negative orbital energy fall back, at a rate the panel plots
  against the `t^(-5/3)` law of Rees (1988) and Phinney (1989); the rest leave. Particles that
  cross the horizon are removed and their mass and angular momentum given to the hole.
- **Swallowed whole.** If the tidal radius is inside the horizon (Hills 1975; about 1e8 solar
  masses for a Sun-like star) the star is never resolved: it crosses the horizon intact and the
  app says why.
- Gas clouds thrown in are the same fluid with a different starting shape.

Particles are drawn as additive splats coloured by their temperature and Doppler factor. Near a
hole each splat is moved to where its first lensed image is, by the light-bending approximation
of Beloborodov (2002) (Schwarzschild, primary image, accurate to about a percent outside two
Schwarzschild radii). Since T04 Rev 7 and T23 Rev 6, within 30 M of the hole the gas is also deposited into a 64-cube emissivity grid that the ray march samples along each bent ray, so the stream shows its second image and a clean edge against the shadow; the gas emits but does not absorb.

### 5.8 The ship

The ship is a light body under law 2 with thrust added as a four-acceleration, so with engines
off it follows a timelike geodesic exactly. It carries its proper time `tau`, from
`dtau/dt = sqrt(-g_ab v^a v^b)`. The heads-up display shows `tau` against the distant clock,
their ratio, speed against the local slice observer, and the tidal stretch and squeeze from the
tidal tensor in the ship's frame (the Riemann tensor of Kerr projected on the ship's tetrad;
Marck 1983; for a radial fall into a non-spinning hole it reduces to `2M/r^3` and `M/r^3`).

Inside the horizon the picture is computed exactly as outside (§5.1). Rays that would trace back
to the past horizon are black. The distant clock is shown as no longer comparable: no signal
from the ship reaches it. The ride ends shortly before the singularity, where the tidal readout
has long since passed any structure's strength.

### 5.9 Data

- **Known black holes** (`src/data/blackholes.ts`): Sagittarius A*, M87*, Cygnus X-1, V404
  Cygni, GRS 1915+105, Gaia BH1, BH2 and BH3, TON 618, the pairs of GW150914 and GW190521, and
  more in build-out. Each mass, spin, distance and disk estimate carries its value, its
  uncertainty, a citation and a note when a quantity is not measured (spin often is not). The
  builder takes every value from the cited paper, not from this page or from memory.
- **The solar system** (`src/data/solarsystem.ts`): the eight planets and Pluto from the JPL
  "Approximate Positions of the Planets" Keplerian elements (Standish and Williams), masses from
  the IAU and JPL mass parameters; the larger moons from JPL Horizons. Only the numerical values are
  used, as cited facts: JPL publishes the table with its author's permission and states no licence (`data-src/SOURCES.md`).
- **Star types** for throwing: a small table of main-sequence, giant and white-dwarf types with
  mass, radius, temperature and polytropic index (Pecaut and Mamajek 2013 for the main sequence).

### 5.10 What is approximate

Every row appears in the notes panel in the visitor's words, attached to the feature it affects.

| Where | Approximation | Exact when |
|---|---|---|
| Picture of one hole | Single rays, Runge-Kutta steps, Float32 | Converges with step size; checked against the Float64 reference |
| Picture | Light travel time ignored; scene frozen per frame | Nothing moves fast |
| Sky | Stars are texels of a cube map, not points | A star is not near a caustic |
| Disk | Thin, steady, isotropic, dark inside the innermost orbit, no self-illumination; display temperature mapping | Sub-Eddington accretion; "true colour" on |
| Several holes | Superposed Kerr-Schild, frozen in time | Holes far apart and slow |
| Law joins | Kerr-Schild against harmonic coordinates; pairwise PN | One dominant hole, or weak fields |
| Close pairs | PN series near the last orbits | Separation of many `M` |
| Merger | Closed-form waveform; fitted remnant; picture of the last orbits is illustrative | Never exact: numerical relativity is the truth here |
| Fluid | Newtonian forces on exact geodesics; resolution of 16k particles shared between the stars being eaten; per-particle power-of-two time steps (the ring forms somewhat later in gas time than with one global step, cause not found); splats lensed by a first-image formula, and a 64-cube emission grid within 30 M traced along the bent rays (no absorption, cells about 1 M across); cooling either complete (default) or absent, nothing between | Gas far slower than light relative to itself |
| Fluid and bodies | Gas pulls on bodies only as one mass at its centre of mass; radiation exerts no force | Star intact or far away |
| Waves | Quadrupole only; no memory, no higher modes | Slow sources |
| Sound | Pitch shifted into hearing when the true frequency is not audible, by a factor shown | Stellar-mass mergers play at true pitch |

## 6. Units and precision

- **Sim units** (`src/contracts/units.ts`): `G = c = 1`, mass in solar masses, using the IAU
  nominal solar mass parameter. Length unit 1476.6 m, time unit 4.9255 microseconds. A mass in
  sim units is its own gravitational radius. One fixed unit for every scene, so scenes combine
  and saved scenes carry no unit field. Float64 covers a parsec to a millimetre this way.
- **SI and friends** appear only at the edges: the visitor picks display units per dimension
  (m, km, solar radii, au, light years, parsecs, gravitational radii of a chosen hole; seconds to
  years; kg, Earth, Jupiter and solar masses; km/s or fractions of c). Conversion is one table.
- **Render units**: the `RenderFrame` of §4. Float32 everywhere on the GPU, `highp` always.
- **Fluid units**: per pool, `G = 1`, the star's mass and radius 1, origin on the hole that is
  disrupting it; `c` in those units is a uniform.
- Angles in radians internally; spin as a dimensionless vector.

## 7. Rendering pipeline and budgets

Stages, each a list of layers from the registry, drawn in `order`:

1. **lens** (scaled resolution, RGBA16F): the ray march of §5.2 for sky, disk, horizons and up to
   eight nearby spheres; writes colour and the coordinate distance of the first opaque hit.
2. **scene** (full resolution, HDR): rasterized bodies, gas splats, trails, the wave grid and
   slice, tested against the lens distance.
3. **post**: bloom (a camera effect, switchable), exposure (automatic with manual trim),
   hue-preserving filmic tone curve, sRGB, dither.
4. **overlay** (after tone mapping, so colours are stable): horizon, ergosphere, photon orbit,
   innermost stable orbit, tidal radius, orbit paths, gizmos. Overlays are drawn at their
   coordinate positions, not lensed, and are labelled as diagrams.

| Tier | Chosen when | Lens scale | Max steps | Sky cube | Fluid particles | Target |
|---|---|---|---|---|---|---|
| ultra | visitor opts in | 1.0 | 400 | 2048 | 32,768 | 60 fps at 1440p on the development GPU |
| desktop | discrete GPU, float targets | 0.5 to 1.0 adaptive | 300 | 2048 | 8,192 (16,384 before 2026-12-05; see docs/performance.md) | 60 fps |
| laptop | integrated GPU | 0.35 to 0.75 adaptive | 200 | 1024 | 8,192 | 30 to 60 fps |
| phone | coarse pointer or small screen | 0.25 to 0.5 adaptive | 128 | 512 | 2,048 | 30 fps |

The adaptive controller watches frame time and moves the lens scale first, then the step cap.
While the camera moves the scale may drop; when it rests the picture refines. Other budgets:
the worker spends at most 8 ms of each frame; first load under 500 kB gzipped including the star
catalogue; shaders compile asynchronously behind a progress line; a draw call never runs longer
than about 50 ms (fluid passes are tiled) so the GPU watchdog is not provoked.

## 8. Interface

One canvas, panels docked around it, collapsing to tabs and a bottom bar below 900 px.

- **Catalog**: known black holes and scenarios, each with its sourced values.
- **Editor**: the bodies of the scene; every quantity numeric with a unit menu; add, copy,
  delete; disk settings; overlays; save, load and a share link (the scene, deflated, in the URL
  fragment; nothing is sent anywhere).
- **Time bar**: pause, step, warp, the warp achieved, simulation time and date.
- **Free camera**: orbit a body, fly anywhere; mouse, keyboard, touch (drag, pinch, two-finger).
- **Ship**: thrust controls, autopilot helpers (circularize, hold), the display of §5.8.
- **Throw tool**: pick a kind of body, press to place it on the working plane, drag to set its
  velocity with a predicted path, release.
- **Waves**: the strain panel and the switches of the grid and slice.
- **Notes**: what is being computed and what is approximate, per feature (§5.10), with sources.
- **Tour and missions**: the tour drives scenes and the camera with captions; missions watch the
  simulation for a goal (a slingshot gain, a disruption, a remnant spin).

Every control works by keyboard and has an accessible name; touch targets are at least 40 CSS
px; `prefers-reduced-motion` stops camera moves that the visitor did not make; captions carry
everything the sound does; overlay colours are distinguishable without colour vision.

## 9. Sound

Starts on the first gesture, mutable, off in the smoke test's software run.

- **The chirp** is the strain trace of §5.6 for the chosen observer, resampled in an
  AudioWorklet. A stellar-mass merger at warp 1 plays at its true pitch. When the true frequency
  times the warp is outside hearing, the worklet shifts it by a power of two and the panel shows
  the factor.
- **Ambient**: a synthesized bed driven by the scene (disk brightness, fluid accretion, ship
  speed), marked as illustration; space is silent, and the notes say so.

## 10. How it is verified

- **Unit tests, Node, Float64, against published values.** Examples the plans turn into tests:
  innermost stable orbit 6, 1 and 9 M and photon orbits 3, 1 and 4 M for spin 0 and 1; shadow
  radius `sqrt(27) M`; conserved energy, angular momentum and Carter constant along integrated
  geodesics; Page-Thorne flux peaking near 9.55 M for no spin and integrating to the binding
  energy (5.72 percent; 32 percent at spin 0.998); Mercury's 42.98 arcseconds per century; the
  Hulse-Taylor pulsar's period decay; Peters' merger time; ringdown of a 62 solar mass remnant
  near 250 Hz; equal-mass remnant spin 0.686; Lane-Emden radii 3.654 and 6.897; the Hills mass;
  clock rate `sqrt(1 - 3M/r)` on a circular orbit. Values here are the designer's memory of the
  literature; each test cites the page it took its number from.
- **GLSL against TypeScript.** A shader self-test renders a table of ray deflections, disk
  redshifts and geodesic accelerations into a float target; the smoke test reads it back and
  compares with the Float64 reference.
- **Smoke test** (`npm run smoke`, plan T17): the production build served under `/ergosphere/`
  in GPU Chromium at a desktop and a phone size. It boots, loads a known hole, and measures the
  shadow in the rendered image against `sqrt(27) M`; checks the disk's approaching side is the
  brighter one; runs the dynamic scenario and checks energy conservation and that the planets
  moved; edits a body through the editor; opens a share link; and raises no page error and no
  request outside the folder. Then it boots on the software renderer as a stand-in for a device
  with no usable GPU. Build-out plans add their own checks to it (a disruption, a merger with a
  chirp, the tour's every step). The page exposes one hook for this, `window.ergosphere`. Until
  T17 lands the script checks only the boot.
- **The repository gate** (`node tools/gate.mjs` at the repository root) at the first version
  and at release.

## 11. Tasks

Each path belongs to exactly one plan in `plans/` (`owns:` in its frontmatter;
`npm run plans:check` proves no overlap, `node scripts/check-task.mjs --order` prints the waves).
The **first version** is T00 to T18: one Kerr hole drawn physically, the known holes, the free
camera, the editor, and the solar-system and S-star scenes moving under real dynamics. T19 to
T31 are the requested features that follow, each leaving the build releasable;
`plans/BACKLOG.md` orders them and lists what comes after.

| Plan | Paths | Milestone |
|---|---|---|
| T00 foundation | `src/contracts/`, `src/registry/`, configs, checker scripts, these documents | first |
| T01 gfx kit | `src/gfx/` | first |
| T02 Kerr | `src/physics/kerr/` | first |
| T03 disk and colour | `src/physics/disk/` | first |
| T04 lens pass | `src/render/lens/` | first |
| T05 sky | `src/render/sky/`, star data | first |
| T06 pipeline and post | `src/render/pipeline/`, `src/render/post/` | first |
| T07 dynamics | `src/physics/nbody/`, `src/physics/orbits/` | first |
| T08 simulation worker | `src/sim/core/` | first |
| T09 data | `src/data/` | first |
| T10 scenarios | `src/scenarios/` | first |
| T11 camera | `src/camera/` | first |
| T12 UI kit | `src/ui/kit/` | first |
| T13 state | `src/state/` | first |
| T14 app shell | `src/app/`, `index.html`, `src/ui/shell/` | first |
| T15 editor | `src/ui/editor/` | first |
| T16 bodies and overlays | `src/render/bodies/`, `src/render/overlays/` | first |
| T17 smoke and capture | `scripts/smoke.mjs`, `scripts/serve.mjs`, `scripts/shot.mjs` | first |
| T18 catalog and notes | `src/ui/catalog/`, `src/ui/notes/` | first |
| T19 ship | `src/physics/probe/`, `src/sim/systems/probe/`, `src/ship/`, `src/ui/probe/` | build-out |
| T20 throw tool | `src/interact/` | build-out |
| T21 stellar and tidal physics | `src/physics/tidal/` | build-out |
| T22 GPU fluid | `src/sph/`, `src/sim/systems/tde/` | build-out |
| T23 gas rendering | `src/render/gas/`, `src/ui/tde/` | build-out |
| T24 merger physics | `src/physics/merger/` | build-out |
| T25 merger and wave systems | `src/sim/systems/merger/`, `src/sim/systems/gw/` | build-out |
| T26 wave visuals | `src/render/gw/` | build-out |
| T27 wave panel | `src/ui/gw/` | build-out |
| T28 sound | `src/audio/` | build-out |
| T29 tour | `src/tour/` | build-out |
| T30 missions | `src/missions/` | build-out |
| T31 phone and touch | `src/ui/touch/` | build-out |

Order for the first version (`node scripts/check-task.mjs --order` prints it from the plans):
T00; then T01, T02, T03, T09, T12, T13 together; then T04, T05, T06, T07, T11, T16, T18; then
T08, T10, T15; then T14; T17 with the first version. The longest chain is T00, T02, T07, T08,
T14, T17, so those are staffed first; T07's integrator and Newtonian force need nothing from
T02 and may be started beside it. Build-out plans T21 and T24 (pure physics) can start as soon
as T02 and T07 are in, in parallel with the first version's interface.

## 12. Sources

Named here; each implementing plan takes formulas and coefficients from the paper itself and
guards them with a test against a value the paper or a standard reference gives. This list was
written from the designer's memory: the plan that writes a feature's notes confirms the volume
and page of each reference it shows to a visitor, and corrects this list if one is wrong.

Baker, Boggs, Centrella, Kelly, McWilliams, van Meter 2008, Phys. Rev. D 78, 044046.
Ballesteros 2012, EPL 97, 34008. Barausse, Morozova, Rezzolla 2012, ApJ 758, 63.
Bardeen, Press, Teukolsky 1972, ApJ 178, 347. Beloborodov 2002, ApJ 566, L85.
Berti, Cardoso, Will 2006, Phys. Rev. D 73, 064030. Blanchet 2014, Living Rev. Relativ. 17, 2.
Bohn et al. 2015, Class. Quantum Grav. 32, 065002. Campanelli, Lousto, Zlochower, Merritt 2007,
ApJ 659, L5. Combi et al. 2021, Phys. Rev. D 104, 044041. Everhart 1985, in Dynamics of Comets.
Gerosa, Kesden 2016, Phys. Rev. D 93, 124066. Gonzalez, Sperhake, Bruegmann, Hannam, Husa 2007,
Phys. Rev. Lett. 98, 091101. Hills 1975, Nature 254, 295. Hoffleit, Warren 1991, Bright Star
Catalogue, 5th rev. ed. Hofmann, Barausse, Rezzolla 2016, ApJ 825, L19. James, von Tunzelmann,
Franklin, Thorne 2015, Class. Quantum Grav. 32, 065001. Kerr 1963, Phys. Rev. Lett. 11, 237.
Kidder 1995, Phys. Rev. D 52, 821. Kupi, Amaro-Seoane, Spurzem 2006, MNRAS 371, L45.
Lousto, Zlochower 2011, Phys. Rev. Lett. 107, 231102; 2013, Phys. Rev. D 87, 084027.
Luminet 1979, A&A 75, 228. Marck 1983, Proc. R. Soc. A 385, 431. McWilliams 2019, Phys. Rev.
Lett. 122, 191102. Misner, Thorne, Wheeler 1973, Gravitation. Monaghan 1992, ARA&A 30, 543.
Novikov, Thorne 1973, in Black Holes (Les Houches). Page, Thorne 1974, ApJ 191, 499.
Pecaut, Mamajek 2013, ApJS 208, 9. Peters 1964, Phys. Rev. 136, B1224. Peters, Mathews 1963,
Phys. Rev. 131, 435. Phinney 1989, IAU Symp. 136, 543. Price 2012, J. Comput. Phys. 231, 759.
Rees 1988, Nature 333, 523. Rein, Spiegel 2015, MNRAS 446, 1424. Standish, Williams, Approximate
Positions of the Planets, JPL Solar System Dynamics. Tejeda, Gafton, Rosswog, Miller 2017,
MNRAS 469, 4483. Thorne 1974, ApJ 191, 507. Visser 2007, arXiv:0706.0622.
