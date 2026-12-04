---
id: T16
title: Bodies, trails and science overlays
status: done
milestone: first-version
owner: T16 builder (Claude Code subagent)
owns:
  - src/render/bodies/
  - src/render/overlays/
  - tests/render/bodies/
  - tests/render/overlays/
  - dev/bodies.html
  - dev/bodies.ts
depends: [T00, T01, T02, T03]
updated: 2026-12-04
---

# T16 Bodies, trails and science overlays

## Goal

Everything drawn that is not the ray march: stars and planets as rasterized bodies, their
trails, and the diagram overlays the operator asked to toggle (horizon, ergosphere, innermost
stable orbit, photon sphere), plus orbit paths, the tidal radius, labels' anchor points and a
reference grid.

## Approach

- **Bodies** (`src/render/bodies/layer.ts`, stage `scene`):
  - Sphere impostors (a camera-facing quad per body, the sphere shaded in the fragment shader)
    so a planet is round at any zoom and costs four vertices.
  - *Stars*: blackbody colour at their temperature (T03's table), limb darkening, radiance on
    the scene's HDR scale so bloom treats them as the light sources they are. When a star is
    smaller than a pixel it is drawn as a point with the same total flux, so a star never
    disappears when you zoom out.
  - *Planets*: lit by the nearest star; a simple banded or mottled procedural surface keyed by
    the planet's id so each is recognisable; unlit side dark. A minimum drawn size with a
    marker ring when sub-pixel.
  - *Probes*: a small marker with a velocity tick.
  - *Division of labour with the lens pass*: the pipeline gives the lens pass the (up to
    `MAX_SPHERES`) bodies nearest a hole within the lens zone; those are drawn there, exactly
    lensed, and skipped here. The rest are drawn here with the first-image displacement of
    T02's `lensmap` chunk when within its range, and tested against the lens distance.
- **Trails** (`src/render/bodies/trails.ts`): polylines from the worker's decimated history
  (`extras.trails`), camera-relative, fading with age, in each body's colour. Screen-space
  width; drawn in the scene stage but at low radiance so they do not bloom.
- **Overlays** (`src/render/overlays/layer.ts`, stage `overlay`), each switchable from
  `ViewSettings`, colours and dash patterns from the kit's overlay palette:
  - *Horizon*: the surface `r = r+` in Kerr-Schild coordinates (an oblate shape for a spinning
    hole), wireframe.
  - *Ergosphere*: its surface, translucent, touching the horizon at the poles.
  - *Photon orbit(s)* and *innermost stable orbit*: equatorial rings, prograde and retrograde.
  - *Tidal radius* of the selected star about each hole: a ring; red when it is inside the
    horizon.
  - *Orbit path*: the osculating conic of the selected body about its primary (from T07's
    elements), and a short forward prediction for anything not on a closed orbit.
  - *Spin axis* arrow and equatorial grid plane with a distance scale in the chosen unit.
  - *Selection ring and label anchors* (the shell draws the text).
  - Overlays sit at coordinate positions and are **not lensed**; a small "diagram" tag appears
    whenever any is on, linking to the note that explains the difference.
- All positions go through the frame's `RenderFrame` in Float64 before upload.
- **Notes**: what each overlay marks.

## Interfaces

`layer.ts` in each folder; `overlayGeometry.ts` pure builders (surfaces and rings as typed
arrays from a `HoleParams`), also used by tests.

As built (2026-12-04). Import from the file that holds the thing.

- `src/render/bodies/layer.ts`: `layers` = `bodies` (scene stage, order 10) and `bodies.trails`
  (scene stage, order 20). Both test against the pipeline's depth buffer and write
  `sceneDepth(distance)`; the bodies write depth, the trails do not.
- `src/render/overlays/layer.ts`: `layers` = `overlays` (overlay stage, order 10). For the
  shell: `diagramOverlaysOn(view)` (when to show the "diagram" tag), `DIAGRAM_NOTE_ID` (the note
  the tag links to), `overlayOptions.gridUnit` (sim lengths in one of the visitor's length
  units, or null for gravitational radii) and `gridDrawn` (the grid's spacing as last drawn,
  for labelling its rings).
- `src/render/overlays/anchors.ts`: `labelAnchors(snapshot, camera, frame, width, height, out?)`
  gives, per body, its place in the picture as fractions from the top left and in device
  pixels, its drawn radius in pixels, its distance and whether it is on screen. The shell
  draws the label text. Also `anchorOf`, `drawnRadius`, `SHADOW_RADIUS_M`.
- `src/render/overlays/overlayGeometry.ts`: `horizonWire`, `ergosphereWire`, `ergosphereMesh`,
  `revolveWire`, `revolveMesh`, `horizonProfile`, `ergosphereProfile`, `holeRings`,
  `ringPoints`, `circlePoints`, `spinAxis`, `tidalRing`, `niceStep`, `planGrid`. Points are
  Float64 offsets from the hole in the scene's axes, sim units.
- `src/render/overlays/orbitPath.ts`: `primaryOf(snapshot, i)`, `conicPath(pos, vel, mu, out,
  info)`. `lines.ts`: `LineBatch` (3D or pixel polylines to dashed screen segments),
  `writeDash`, `dashCover`.
- `src/render/bodies/view.ts`: `setFlatView`, `relToCamera`, `projectRel`, `apparentRadiusPx`,
  `pixelScale`: the straight-line camera any rasterized layer can use (T23, T26).
- `src/render/bodies/apparent.ts`: `lensDisplacement(point, camera, holes, out)`: the shift to
  a point's first lensed image, from T02's map, on the CPU.
- `src/render/bodies/appearance.ts` and the chunks `starsurface` and `planetsurface` in
  `bodies.glsl.ts`: `starRadiance(kelvin)`, `STAR_LIMB_U`, `starLimb`, `planetLook(id, mass,
  colour)`, `planetPattern`, `planetShade`, `bodyTint`. Offered to T04 so that a body looks the
  same in the lens stage (see "Open" below).
- `src/render/bodies/trails.ts`: `TrailStore`, `Trail`, `readTrailsPayload` (reads T08's
  `TrailsExtra` from `extras.trails` structurally), `trailDeviation`.
- Notes: `bodies-stars`, `bodies-planets`, `bodies-first-image` (feature `picture`);
  `overlays-diagram`, `overlays-orbit-paths`, `overlays-grid-markers` (feature `overlays`). The
  notes on what the horizon, ergosphere, photon orbit, innermost stable orbit and tidal radius
  mean already exist in T02's and T15's files and are not repeated.

## Checks

- Node: the horizon and ergosphere surfaces satisfy their defining equations at every vertex;
  rings sit at T02's radii; orbit-path conics pass through the body; trail decimation keeps
  the path within a pixel at the test zoom.
- On the GPU (`dev/bodies.html`): a star's summed radiance is the same resolved and
  sub-pixel (within 5 percent); a planet in front of the disk hides it and one behind the hole
  is hidden; bodies do not jitter at 40 au from the origin (camera-relative check: orbit the
  camera around Neptune at 1,000 km and watch the limb).
- With T04: a star passing behind the hole hands over between this layer and the lens pass
  without popping.
- `npm run check:task -- T16` passes.

Results, 2026-12-04:

- `npm run check:task -- T16`: PASS. Typecheck 0 errors in these paths, lint clean, 3 shader
  files with 0 findings, 71 tests in 8 files passed. The whole suite at that moment: 1,421
  tests in 113 files passed.
- Node: every vertex of the horizon and ergosphere wires, for four holes (no spin, two tilted
  spins, spin 0.998), is on its surface to a part in 1e10 or better; the rings are T02's
  radii at Kerr-Schild cylindrical radius sqrt(r^2 + a^2); 200 random states give conics that
  pass through the body and satisfy the orbit equation to 1e-8; a thinned circular trail
  stays within its tolerance (half a pixel at the test zoom) of every one of 7,500 samples.
- GPU, `dev/bodies.html` driven by `shots/t16-probe.mjs` in headless Chromium on ANGLE D3D11
  on the development machine, 960 by 540, through T06's real pipeline over a stand-in lens
  layer (a black ball of radius sqrt(27) M, a flat ring, a speckled sky, seen along straight
  lines, writing the hit distance):
  - Star light: summed radiance over the expected pi theta^2 times the mean intensity, for
    disc radii of 60, 20, 6, 2.5, 1.5, 1, 0.5 (three offsets from the pixel grid), 0.12 and
    0.02 pixels: between 0.9933 and 1.0039. Worst departure 0.67 percent (limit 5).
  - A planet in front of the stand-in disk replaces its colour; one under the disk and one
    exactly behind the hole leave the picture unchanged.
  - Neptune, 40 au from the frame's origin (a one-solar-mass hole; one sim length per render
    unit), seen from 1,000 km above its surface at 48 positions round it: the limb's height
    at five columns varies by at most 0.022 pixels, which is the measurement's own floor (the
    planet's pattern changes the brightness the threshold is taken from).
  - No NaN or infinity in the scene target; no layer switched off; all layers draw again
    after a simulated context loss with nothing remade by this plan's code.
  - GPU time, mean, all overlays on, ten bodies: bodies 0.07 ms, trails under 0.01 ms,
    overlays 0.17 ms. CPU time of the whole `pipeline.render`: 0.72 ms.
  - The same script on the software renderer (SwiftShader): every check passes; worst star
    light departure 0.92 percent.
- NOT RUN: the check with T04. The lens layer did not exist when this plan was built. What
  exists is the rule (bodies in `ctx.lensSpheres` are skipped, tested in Node) and the
  first-image shift on this side of the hand-over. See "Open".

## Progress

- [x] Sphere impostors: stars, planets, probes
- [x] Sub-pixel handling
- [x] Hand-over rule with the lens pass
- [x] Trails
- [x] Overlay geometry builders and layer
- [x] Notes

## Open

- **Hand-over with T04, not yet looked at.** Two things must be made the same before a body
  can cross the lens zone's edge without a change: (1) a star's radiance. Here it is
  `STAR_SUN_RADIANCE` (8) at 5,772 K scaled by the blackbody's luminance; T04's `LENS`
  constants tie brightness to the disk's `peakRadiance` (4) through a log exposure, which
  depends on the scene. One of the two should import the other's rule. The limb darkening
  coefficient already agrees (0.6). (2) A planet's shading: here `planetShade` with albedo
  colour, pattern, `PLANET_LIT_RADIANCE` 0.55 and ambient 0.012; T04's constants name an
  albedo of 0.3 and an ambient of 0.02. The chunks `starsurface` and `planetsurface` exist so
  that the lens shader can include them.
- **A body almost exactly behind a hole is drawn too far out.** T02's `lensmapApparent` puts
  the first image of a far source directly behind a hole at 2.00 times the Einstein radius for
  a camera as far away as the source (sqrt(2) times for a camera at infinity): Beloborodov's
  relation is for light that leaves its source outwards. Reported for T02; the note
  `bodies-first-image` says it; `tests/render/bodies/pack.test.ts` pins it with bounds a
  corrected map also meets.

## Decision log

- 2026-12-04. Overlays are unlensed diagrams, labelled as such. Lensing a wireframe of the
  horizon would draw it where no one expects it and teach nothing.
- 2026-12-04. Positions go to the GPU relative to the camera, not to the frame's origin: the
  origin subtraction of architecture section 4 with the camera subtracted too, in Float64. A
  planet 40 au from a hole-centred origin, seen from 1,000 km, needs it: Float32 steps by 256
  render units there. Measured limb movement with it: under 0.03 pixels.
- 2026-12-04. The sphere is intersected in the billboard's plane coordinates (distance of the
  line of sight from the centre is `rq d / sqrt(d^2 + rq^2)`), never as a discriminant from
  the camera, which cancels to nothing in Float32 for a small distant sphere.
- 2026-12-04. The first-image shift runs on the CPU in Float64 with T02's `lensmapApparent`,
  not in the vertex shader with the `lensmap` chunk: the map rebuilds a direction from an
  angle, and in Float32 a body far from the hole seen from close by would shake. Cost: the
  function allocates a few tuples per call; it is reached only for lines of sight within
  20,000 M of a hole. An allocation-free variant in T02 would remove that garbage.
- 2026-12-04. The shift is blended to nothing between 8 M and 4 M from a hole (the map's
  floor) and between 10,000 and 20,000 M of impact parameter (where the bend is 2e-4 rad).
  The body keeps its round shape and its distance from the camera, so depth is unchanged.
- 2026-12-04. A star below two pixels of radius is cross-faded (1 to 2 pixels) into a
  Gaussian point of standard deviation 0.7 pixels with the disc's total light, rather than
  drawn as a small anti-aliased disc: the Gaussian sums to the same on any pixel grid.
- 2026-12-04. Star radiance: 8 at the Sun's temperature, scaled by T03's blackbody luminance
  (66 times at 30,000 K, a sixtieth at 3,000 K), capped at 60,000. Colour and brightness are
  worked out on the CPU per star with `blackbodyLookup`, so the shader needs no table.
- 2026-12-04. Limb darkening is linear with u = 0.6 for every star and colour. UNVERIFIED:
  written from memory of the Eddington grey atmosphere; marked so in code and in the note.
- 2026-12-04. Planets are shown as if exposed for themselves (lit side 0.55 times the albedo
  colour whatever the distance to the star): true radiance would be 46,000 times below the
  Sun's surface at 1 au. Lamp: nearest star, else nearest hole with a disk, else a light over
  the camera's shoulder. Surface patterns come from an integer hash of the id; ten Earth
  masses and up get bands.
- 2026-12-04. A planet or unresolved cloud is never drawn below 1.5 pixels of radius (the
  sphere is magnified); the marker ring for a sub-pixel planet or hole, the probe's diamond
  and velocity tick and the selection ring are drawn by the overlay layer, after tone mapping,
  so that they keep their colour at any exposure. They are always on: no switch governs them.
- 2026-12-04. Overlay lines are projected on the CPU and drawn as one instanced quad per
  screen segment, because a dash pattern is measured along the line on screen. Segments are
  cut to the picture (10 percent margin) by Liang-Barsky in view space; quads end exactly at
  segment ends, so translucent polylines have no beads at their joints.
- 2026-12-04. Overlays are not depth-tested against the picture (the lensed picture's depth
  and a diagram's coordinate position do not correspond near a hole). The far half of a
  wireframe is drawn at 30 percent opacity instead, from the surface normal.
- 2026-12-04. The ergosphere is a translucent shell (opacity rising towards its rim) plus a
  dashed wireframe; it is skipped for a hole without spin, where it is the horizon. Its
  surface is dimpled at the poles for fast spins: the highest point is not on the axis.
- 2026-12-04. A hole whose horizon is under 0.75 pixels gets no diagrams; a ring marks it.
  Diagrams are drawn for the eight heaviest holes.
- 2026-12-04. Tidal ring: for the selected star, else the star nearest each hole; in the
  plane of the star's motion about that hole, else the hole's equator. T21's `tidalRadius`
  is imported (one implementation), although T21 is a build-out plan: the function is pure
  and already in the tree. Alert style when the radius is below r+.
- 2026-12-04. Orbit paths: the primary is the at-least-as-heavy body with the largest mass
  over distance cubed (the strongest tide), so a moon is drawn about its planet. Ellipses in
  equal steps of eccentric anomaly, 96 pieces or more with eccentricity (up to 512); open
  orbits in true anomaly out to 8 times the larger of the distance and four periapsis
  distances. Every massive body gets a path; of the probes only the selected or piloted one.
- 2026-12-04. The grid cannot know the visitor's length unit (`ViewSettings` has none), so
  the layer exports `overlayOptions.gridUnit` for the shell to set and `gridDrawn` to label.
  Rings at 1, 2 or 5 times a power of ten of that unit, three to seven between centre and
  camera.
- 2026-12-04. Trails: this layer keeps its own store. It takes T08's points from
  `extras.trails` when they are there (obeying `epoch` and `restart`), adds the body's
  position every frame so the tip is on the body, and thins with an opening window to half a
  pixel at the body's distance. A jump faster than light restarts a trail (an edit), with
  slack for the rounding of coordinates far from the origin. 256 points per massive body, 96
  per probe. T08's `createTrailStore` is not used: it has no tolerance and must see every
  snapshot exactly once, while a layer sees a snapshot again on every resize and capture.
- 2026-12-04. Trail radiance is 0.3 times the body's tint, fading with the power 1.5 of age
  to nothing at the oldest point. Trail points get the same first-image shift as bodies.
- 2026-12-04. The dev page's stand-in lens shader is `src/render/bodies/dev.glsl.ts`, since
  shader text must be in a `*.glsl.ts` file and this plan owns no such path under `dev/`.
  Nothing in the app imports it.
- 2026-12-04. The plan's GPU check "one behind the hole is hidden" holds for a body exactly
  behind the hole. A body a little off that line is, correctly, not hidden: it is drawn at
  its first image beside the shadow (the dev page's pink planet shows it).
